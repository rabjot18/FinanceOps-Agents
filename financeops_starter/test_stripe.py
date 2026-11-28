"""Stripe test-mode connector: payment links, payments in, and the safety rules.
A fake Stripe stands in for the real one: no network, no key.
Run: .venv/bin/python -m unittest test_stripe -v
"""
import json
import tempfile
import unittest
from pathlib import Path

import orchestrator
import stripe_connector
from core import DEFAULT_AUTONOMY_RULES, DEFAULT_CADENCE_DAYS, FinanceCore


class FakeStripe:
    def __init__(self):
        self.links, self.deactivated, self.events, self.n = {}, [], [], 0

    def create_payment_link(self, invoice_id, amount_cents, currency, version):
        self.n += 1
        link = {"id": f"plink_{self.n}", "url": f"https://buy.stripe.com/test_{self.n}"}
        self.links[link["id"]] = (invoice_id, amount_cents, currency)
        return link

    def deactivate_payment_link(self, link_id):
        self.deactivated.append(link_id)

    def completed_checkouts(self, created_gte):
        return [e for e in self.events if created_gte is None or e["created"] >= created_gte]

    def pay(self, link_id, amount_cents, status="paid", currency="cad"):
        self.n += 1
        self.events.append({"id": f"evt_{self.n}", "created": 1_800_000_000 + self.n,
                            "data": {"object": {"id": f"cs_test_{self.n}", "payment_link": link_id,
                                                "payment_status": status,
                                                "amount_total": amount_cents, "currency": currency}}})


class StripeConnectorTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.core = FinanceCore(str(Path(self.temp.name) / "stripe.sqlite3"), simulated_time=True)
        self.core.set_policy(60, 7, 2, autonomy_rules=DEFAULT_AUTONOMY_RULES,
                             cadence_days=DEFAULT_CADENCE_DAYS, daily_model_budget_cents=0,
                             created_by="test")
        self.core.create_invoice("INV-1", "Demo customer", 14_800)
        self.core.set_contact("INV-1", "ap@customer.example")
        self.core.add_evidence("contract-1", "INV-1", "CAD 148.00 for a haircut and colour.")
        self.stripe = FakeStripe()

    def tearDown(self):
        self.core.close()
        self.temp.cleanup()

    def test_only_test_keys_are_accepted(self):
        self.assertEqual(stripe_connector.test_key_only(" sk_test_abc "), "sk_test_abc")
        for bad in ("sk_live_abc", "rk_live_abc", "pk_test_abc", "", None):
            with self.assertRaises(ValueError):
                stripe_connector.StripeClient(bad)

    def test_form_encoding_matches_stripe(self):
        pairs = stripe_connector._form({"line_items": [{"price": "p1", "quantity": 1}],
                                        "restrictions": {"completed_sessions": {"limit": 1}},
                                        "active": False})
        self.assertIn(("line_items[0][price]", "p1"), pairs)
        self.assertIn(("restrictions[completed_sessions][limit]", 1), pairs)
        self.assertIn(("active", "false"), pairs)

    def test_open_invoice_gets_one_link_and_reminders_carry_it(self):
        stripe_connector.sync(self.core, self.stripe)
        stripe_connector.sync(self.core, self.stripe)  # a second round adds nothing
        self.assertEqual(len(self.stripe.links), 1)
        link = self.core.payment_link("INV-1")
        self.assertEqual(link["amount_cents"], 14_800)
        payload = self.core.propose("a1", "INV-1", "collection_reminder", ["contract-1"])["payload"]
        payload = json.loads(payload) if isinstance(payload, str) else payload
        self.assertIn(f"Pay online: {link['url']}", payload["body"])

    def test_link_added_after_a_proposal_does_not_spoil_the_approval(self):
        self.core.propose("a1", "INV-1", "collection_reminder", ["contract-1"])
        stripe_connector.sync(self.core, self.stripe)
        self.core.approve("a1")  # validates against the message without the link
        self.core.execute("a1")

    def test_payment_closes_the_case_and_switches_the_link_off(self):
        stripe_connector.sync(self.core, self.stripe)
        link_id = self.core.payment_link("INV-1")["link_id"]
        self.stripe.pay(link_id, 14_800)
        out = stripe_connector.sync(self.core, self.stripe)
        self.assertEqual(out["payments"], 1)
        orchestrator.run_cycle(self.core)
        invoice = self.core.invoice("INV-1")
        self.assertEqual(invoice["outstanding_cents"], 0)
        self.assertEqual(self.core.case_for_invoice("INV-1")["state"], "resolved")
        stripe_connector.sync(self.core, self.stripe)  # paid: the link goes off
        self.assertEqual(self.stripe.deactivated, [link_id])
        self.assertIsNone(self.core.payment_link("INV-1"))
        # Reading the same payment again records nothing new.
        stripe_connector.sync(self.core, self.stripe)
        orchestrator.run_cycle(self.core)
        self.assertEqual(self.core.invoice("INV-1")["settled_cents"], 14_800)

    def test_part_payment_page_records_half_and_relinks_the_rest(self):
        stripe_connector.sync(self.core, self.stripe)
        full = self.core.payment_link("INV-1")["link_id"]
        self.stripe.n += 1
        self.stripe.events.append({"id": "evt_part", "created": 1_800_000_500, "data": {"object": {
            "id": "cs_test_part", "payment_link": None, "payment_status": "paid", "amount_total": 7_400,
            "currency": "cad", "metadata": {"financeops_invoice_id": "INV-1"}}}})
        self.assertEqual(stripe_connector.sync(self.core, self.stripe)["payments"], 1)
        orchestrator.run_cycle(self.core)
        self.assertEqual(self.core.invoice("INV-1")["outstanding_cents"], 7_400)
        stripe_connector.sync(self.core, self.stripe)  # old full-amount link replaced by one for the balance
        self.assertIn(full, self.stripe.deactivated)
        self.assertEqual(self.core.payment_link("INV-1")["amount_cents"], 7_400)

    def test_a_used_link_is_switched_off_after_its_payment(self):
        stripe_connector.sync(self.core, self.stripe)
        link_id = self.core.payment_link("INV-1")["link_id"]
        self.stripe.pay(link_id, 14_800)
        stripe_connector.sync(self.core, self.stripe)
        self.assertIn(link_id, self.stripe.deactivated)
        self.assertIsNone(self.core.payment_link("INV-1"))

    def test_unpaid_and_foreign_checkouts_are_ignored(self):
        stripe_connector.sync(self.core, self.stripe)
        link_id = self.core.payment_link("INV-1")["link_id"]
        self.stripe.pay(link_id, 14_800, status="unpaid")
        self.stripe.pay("plink_someone_else", 500)
        self.assertEqual(stripe_connector.sync(self.core, self.stripe)["payments"], 0)

    def test_partial_payment_replaces_the_link_with_the_new_balance(self):
        stripe_connector.sync(self.core, self.stripe)
        old = self.core.payment_link("INV-1")["link_id"]
        self.core.record_settlement("bank-1", "INV-1", 4_800)
        stripe_connector.sync(self.core, self.stripe)
        self.assertIn(old, self.stripe.deactivated)
        self.assertEqual(self.core.payment_link("INV-1")["amount_cents"], 10_000)

    def test_disputed_invoice_has_no_active_link(self):
        stripe_connector.sync(self.core, self.stripe)
        self.core.set_disputed("INV-1", True)
        stripe_connector.sync(self.core, self.stripe)
        self.assertIsNone(self.core.payment_link("INV-1"))

    def test_owner_can_read_the_link_over_http(self):
        from fastapi.testclient import TestClient
        from api import create_app
        client = TestClient(create_app(db_path=self.core.path if hasattr(self.core, "path") else
                                       str(Path(self.temp.name) / "stripe.sqlite3"),
                                       owner_token="t0ken-for-tests"))
        auth = {"Authorization": "Bearer t0ken-for-tests"}
        self.assertEqual(client.get("/invoices/INV-1/payment-link", headers=auth).status_code, 404)
        stripe_connector.sync(self.core, self.stripe)
        res = client.get("/invoices/INV-1/payment-link", headers=auth)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["amount_cents"], 14_800)
        self.assertTrue(res.json()["test_mode"])
        self.assertEqual(client.get("/invoices/INV-1/payment-link").status_code, 401)


if __name__ == "__main__":
    unittest.main()
