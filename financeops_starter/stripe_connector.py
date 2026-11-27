"""Stripe connector, TEST MODE ONLY (the Milestone 6 "Stripe test-mode adapter").

What it does, each time the worker calls sync():
1. Gives every open, undisputed invoice a Stripe payment link for exactly what
   is still owed (a new link replaces the old one when that amount changes), and
   switches links off once an invoice is paid or disputed. Reminder emails then
   carry the link (core._render adds it; the agent never writes links).
2. Reads Stripe's completed-checkout events and turns each payment on one of
   our links into a `settlement_received` event (source "stripe", not
   synthetic). The orchestrator applies it like any other payment: verify,
   then close the case. A repeat read is a no-op (dedupe on the session ID).

Plain HTTPS calls to Stripe's REST API with the standard library; no SDK.
Live keys (sk_live_/rk_live_) are refused: the prototype moves no real money.
"""
import json
import logging
import urllib.error
import urllib.parse
import urllib.request

from core import Conflict, InvalidInput, NotFound

log = logging.getLogger("financeops.stripe")
API = "https://api.stripe.com/v1"
CURSOR = "stripe:events_created"
TIMEOUT_SECONDS = 20


class StripeError(Exception):
    def __init__(self, status, message):
        super().__init__(f"Stripe {status}: {message}")
        self.status = status


def test_key_only(key):
    """The key, if it is a Stripe TEST key; otherwise raises ValueError."""
    key = (key or "").strip()
    if key.startswith(("sk_test_", "rk_test_")):
        return key
    if key.startswith(("sk_live_", "rk_live_")):
        raise ValueError("Stripe live keys are refused: FinanceOps uses test mode only")
    raise ValueError("Not a Stripe secret key (expected sk_test_...)")


def _form(data, prefix=""):
    """Stripe's form encoding: nested dicts/lists become a[b][0]=... pairs."""
    pairs = []
    for k, v in data.items():
        name = f"{prefix}[{k}]" if prefix else str(k)
        if isinstance(v, dict):
            pairs += _form(v, name)
        elif isinstance(v, list):
            for i, item in enumerate(v):
                pairs += _form(item, f"{name}[{i}]") if isinstance(item, dict) else [(f"{name}[{i}]", item)]
        elif isinstance(v, bool):
            pairs.append((name, "true" if v else "false"))
        else:
            pairs.append((name, v))
    return pairs


class StripeClient:
    def __init__(self, key):
        self._key = test_key_only(key)

    def request(self, method, path, data=None, params=None, idempotency_key=None):
        url = API + path
        if params:
            url += "?" + urllib.parse.urlencode(_form(params))
        body = urllib.parse.urlencode(_form(data)).encode() if data is not None else None
        req = urllib.request.Request(url, data=body, method=method)
        req.add_header("Authorization", f"Bearer {self._key}")
        if body is not None:
            req.add_header("Content-Type", "application/x-www-form-urlencoded")
        if idempotency_key:
            req.add_header("Idempotency-Key", idempotency_key)
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as res:
                return json.loads(res.read())
        except urllib.error.HTTPError as exc:
            try:
                message = json.loads(exc.read())["error"]["message"]
            except Exception:
                message = exc.reason
            raise StripeError(exc.code, message) from None

    # The few calls the connector needs.
    def create_payment_link(self, invoice_id, amount_cents, currency, version):
        key = f"financeops-{invoice_id}-v{version}-{amount_cents}"
        price = self.request("POST", "/prices", {
            "currency": currency.lower(), "unit_amount": amount_cents,
            "product_data": {"name": f"Invoice {invoice_id}"},
        }, idempotency_key=key + "-price")
        link = self.request("POST", "/payment_links", {
            "line_items": [{"price": price["id"], "quantity": 1}],
            "metadata": {"invoice_id": invoice_id},
            "payment_intent_data": {"metadata": {"invoice_id": invoice_id}},
            "restrictions": {"completed_sessions": {"limit": 1}},
        }, idempotency_key=key + "-link")
        return {"id": link["id"], "url": link["url"]}

    def create_part_payment(self, invoice_id, amount_cents, currency):
        """A one-off Stripe Checkout page for part of an invoice (any amount up to what's owed). Returns its URL.
        The invoice is named in the session's metadata, which only our secret key can set."""
        session = self.request("POST", "/checkout/sessions", {
            "mode": "payment",
            "line_items": [{"quantity": 1, "price_data": {
                "currency": currency.lower(), "unit_amount": amount_cents,
                "product_data": {"name": f"Part payment, invoice {invoice_id}"}}}],
            "metadata": {"financeops_invoice_id": invoice_id},
            "payment_intent_data": {"metadata": {"invoice_id": invoice_id}},
            "success_url": "https://example.com/paid",
        })
        return {"id": session["id"], "url": session["url"]}

    def deactivate_payment_link(self, link_id):
        self.request("POST", f"/payment_links/{link_id}", {"active": False})

    def completed_checkouts(self, created_gte):
        """Completed-checkout events at or after a Unix time, oldest first."""
        params = {"type": "checkout.session.completed", "limit": 100}
        if created_gte is not None:
            params["created"] = {"gte": int(created_gte)}
        found, after = [], None
        while True:
            page = self.request("GET", "/events",
                                params={**params, **({"starting_after": after} if after else {})})
            found += page["data"]
            if not page.get("has_more") or not page["data"]:
                break
            after = page["data"][-1]["id"]
        return sorted(found, key=lambda e: e["created"])


def sync(core, client, link_limit=10):
    """One round. Returns counts; an error on one item never stops the others."""
    out = {"links_created": 0, "links_retired": 0, "payments": 0, "errors": 0}
    work = core.payment_link_work(limit=link_limit)
    for link_id in work["retire"]:
        try:
            client.deactivate_payment_link(link_id)
            core.retire_payment_link(link_id)
            out["links_retired"] += 1
        except Exception as exc:
            out["errors"] += 1
            log.warning("could not switch off %s: %s", link_id, exc)
    for item in work["create"]:
        try:
            link = client.create_payment_link(item["invoice_id"], item["amount_cents"],
                                              item["currency"], item["version"])
            core.save_payment_link(item["invoice_id"], "stripe", link["id"], link["url"],
                                   item["amount_cents"], item["currency"], item["version"])
            out["links_created"] += 1
        except Exception as exc:
            out["errors"] += 1
            log.warning("could not create a link for %s: %s", item["invoice_id"], exc)

    since = core.cursor(CURSOR)
    # Re-read the last minute too: events can share a second. Dedupe makes it safe.
    events = client.completed_checkouts(int(since) - 60 if since else None)
    newest = int(since) if since else 0
    for event in events:
        newest = max(newest, int(event["created"]))
        session = event["data"]["object"]
        invoice_id = (core.invoice_for_payment_link(session.get("payment_link") or "")
                      or (session.get("metadata") or {}).get("financeops_invoice_id"))  # a part-payment page
        if not invoice_id or session.get("payment_status") != "paid":
            continue  # not one of ours, or not paid yet (e.g. a delayed bank debit)
        try:
            core.invoice(invoice_id)
        except NotFound:
            continue  # no such invoice here (yet): don't log a refused payment that can never be retried
        try:
            core.schedule_event("settlement_received", {
                "settlement_id": f"stripe-{session['id']}", "invoice_id": invoice_id,
                "amount_cents": int(session["amount_total"]),
                "currency": str(session["currency"]).upper(),
            }, source="stripe", source_ref=session["id"], synthetic=False)
            out["payments"] += 1
        except (Conflict, InvalidInput, NotFound) as exc:
            out["errors"] += 1
            log.warning("payment %s not recorded: %s", session["id"], exc)
            continue
        active = core.payment_link(invoice_id)
        if session.get("payment_link") and active and active["link_id"] == session["payment_link"]:
            # A link takes one payment: switch it off now; a new one follows if money is still owed.
            try:
                client.deactivate_payment_link(session["payment_link"])
            except Exception as exc:
                log.warning("could not switch off used link %s: %s", session["payment_link"], exc)
            core.retire_payment_link(session["payment_link"])
    if events:
        core.set_cursor(CURSOR, newest)
    return out


if __name__ == "__main__":
    # Owner tool: a part-payment page.  python stripe_connector.py part-pay INVOICE_ID AMOUNT_CENTS
    import os
    import sys
    from core import FinanceCore
    if len(sys.argv) != 4 or sys.argv[1] != "part-pay":
        sys.exit("usage: python stripe_connector.py part-pay INVOICE_ID AMOUNT_CENTS")
    invoice_id, cents = sys.argv[2], int(sys.argv[3])
    fc = FinanceCore(os.environ.get("FINANCEOPS_DB", "demo.sqlite3"))
    try:
        inv = fc.invoice(invoice_id)
        if inv["disputed"] or not 0 < cents < inv["outstanding_cents"]:
            sys.exit(f"Amount must be more than 0 and less than what's owed ({inv['outstanding_cents']}), "
                     "on an undisputed invoice. For the full amount, use the invoice's pay link.")
        page = StripeClient(os.environ.get("STRIPE_API_KEY")).create_part_payment(invoice_id, cents, inv["currency"])
        print(page["url"])
    finally:
        fc.close()

