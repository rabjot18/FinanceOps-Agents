"""FinanceOps HTTP API (Milestones 1-5). Business rules live in core.py, not here.
Response and error shapes are frozen in schemas.py / contracts/openapi.json.

Run:  FINANCEOPS_ENABLE_DEMO=1 FINANCEOPS_OWNER_TOKEN=<secret> \\
        .venv/bin/uvicorn api:create_app --factory
Docs: http://127.0.0.1:8000/docs    Owner console: http://127.0.0.1:8000/app/

Environment:
  FINANCEOPS_DB           SQLite file (default financeops.sqlite3)
  FINANCEOPS_OWNER_TOKEN  owner approval token; unset = approvals disabled
  FINANCEOPS_ENABLE_DEMO  "1" exposes /demo/* synthetic-event routes (default off)

The owner token is a single shared secret for a local demo. It is not a user
login system and must not be treated as production authentication. The
/demo/* routes need no token, so enable them only on 127.0.0.1 (uvicorn's
default bind address), never on a shared network.
"""
import hmac
import os
import sqlite3
from typing import List, Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, StrictStr

import schemas
from core import Conflict, FinanceCore, InvalidInput, NotFound

_FROM_ENV = object()  # "read this setting from the environment"
# IDs end up in case events and in outgoing message text, so allow only plain
# identifier characters: no spaces, newlines or punctuation that could read as prose.
ID_PATTERN = r"^[A-Za-z0-9_.:-]+$"


class _Body(BaseModel):
    model_config = ConfigDict(extra="forbid")  # unknown fields are an error, not ignored


class InvoiceIn(_Body):
    invoice_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    customer: StrictStr = Field(min_length=1, max_length=200)
    total_cents: StrictInt = Field(gt=0)
    # ISO 8601 date-time with a time zone; drives the reminder cadence.
    due_at: Optional[StrictStr] = Field(default=None, max_length=40)


class EvidenceIn(_Body):
    evidence_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    invoice_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    body: StrictStr = Field(min_length=1, max_length=10_000)


class OwnerInvoiceIn(_Body):
    """An invoice for completed work (Pulse sends one when the owner marks an appointment done)."""
    invoice_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    customer: StrictStr = Field(min_length=1, max_length=200)
    total_cents: StrictInt = Field(gt=0)
    due_at: Optional[StrictStr] = Field(default=None, max_length=40)
    # Checked here, before anything is written, so a bad address can't leave a half-created invoice behind.
    contact_email: Optional[StrictStr] = Field(default=None, min_length=3, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    contact_phone: Optional[StrictStr] = Field(default=None, max_length=24, pattern=r"^\+?[\d\s().-]{7,22}$")
    # Proof the work happened: what was done, when, and who confirmed it. Stored as evidence on the invoice.
    completion_note: StrictStr = Field(min_length=1, max_length=4_000)


class OwnerPaymentIn(_Body):
    """The owner records money received another way (cash, e-Transfer, card through the office...)."""
    payment_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    amount_cents: StrictInt = Field(gt=0)
    method: Literal["cash", "e-transfer", "card", "cheque", "bank transfer", "other"]
    reference: Optional[StrictStr] = Field(default=None, max_length=100)
    note: Optional[StrictStr] = Field(default=None, max_length=500)


class OwnerAmendIn(_Body):
    """The owner changes the invoice total (a discount or a correction), with the reason."""
    amendment_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    total_cents: StrictInt = Field(gt=0)
    reason: StrictStr = Field(min_length=3, max_length=500)


class OwnerCustomerIn(_Body):
    phone: Optional[StrictStr] = Field(default=None, max_length=24, pattern=r"^\+?[\d\s().-]{7,22}$")


class OwnerReplyIn(_Body):
    """What a customer said about an invoice through another channel (e.g. a phone call Pulse answered)."""
    evidence_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    body: StrictStr = Field(min_length=1, max_length=10_000)


class SettlementIn(_Body):
    settlement_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    invoice_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    amount_cents: StrictInt = Field(gt=0)
    currency: Literal["CAD"] = "CAD"


class DisputeIn(_Body):
    invoice_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    disputed: StrictBool


class ProposalIn(_Body):
    action_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    kind: Literal["collection_reminder", "request_information"]
    evidence_ids: List[StrictStr] = Field(min_length=1, max_length=50)
    rationale: Optional[StrictStr] = Field(default=None, max_length=1000)


class ApproveIn(_Body):
    # Required: the fingerprint of the message the owner reviewed (from
    # GET /actions/{id}), so nobody approves text they have not seen.
    payload_hash: StrictStr = Field(min_length=64, max_length=64)


class RejectIn(_Body):
    note: Optional[StrictStr] = Field(default=None, max_length=500)


class AutonomyRuleIn(_Body):
    id: StrictStr = Field(min_length=1, max_length=40)
    action_kind: Literal["collection_reminder", "request_information"]
    mode: Literal["auto", "approve", "blocked"]
    max_amount_cents: Optional[StrictInt] = Field(default=None, gt=0)
    require_undisputed: StrictBool = True
    require_evidence: StrictBool = True
    description: StrictStr = Field(min_length=1, max_length=200)


class PolicyIn(_Body):
    approval_ttl_minutes: StrictInt
    follow_up_days: StrictInt
    max_reminders: StrictInt
    # Milestone 5. Omitted = keep the current value.
    autonomy_rules: Optional[List[AutonomyRuleIn]] = Field(default=None, max_length=20)
    cadence_days: Optional[List[StrictInt]] = Field(default=None, max_length=10)
    daily_model_budget_cents: Optional[StrictInt] = None

    def core_args(self):
        rules = None if self.autonomy_rules is None else [r.model_dump() for r in self.autonomy_rules]
        return dict(approval_ttl_minutes=self.approval_ttl_minutes,
                    follow_up_days=self.follow_up_days, max_reminders=self.max_reminders,
                    autonomy_rules=rules, cadence_days=self.cadence_days,
                    daily_model_budget_cents=self.daily_model_budget_cents)


class PauseIn(_Body):
    reason: Optional[StrictStr] = Field(default=None, max_length=500)


class ResolveIn(_Body):
    note: Optional[StrictStr] = Field(default=None, max_length=500)


class ClockIn(_Body):
    action: Literal["play", "pause", "speed"]
    speed: Optional[StrictInt] = Field(default=None, ge=1, le=7 * 24 * 60)  # simulated min per real s


class GeneratorIn(_Body):
    seed: StrictInt = Field(ge=0, le=2**31 - 1)
    months: StrictInt = Field(default=6, ge=1, le=12)
    customers: StrictInt = Field(default=25, ge=1, le=200)


class DemoRunIn(_Body):
    """Milestone 6: load a reactive business (customers answer what agents send) and press play."""
    seed: StrictInt = Field(ge=0, le=2**31 - 1)
    customers: StrictInt = Field(default=10, ge=1, le=30)
    months: StrictInt = Field(default=1, ge=1, le=3)
    speed: StrictInt = Field(default=144, ge=1, le=7 * 24 * 60)  # 144 = 1 simulated day per 10 s
    # The Flow board's short run: one customer per story (customer_sim.SHOWCASE) instead of a random mix.
    showcase: StrictBool = False


class WalkthroughIn(_Body):
    """Live demo: a just-raised invoice plays the whole money flow (Collections agent, reply, Stripe test
    payment, verification) after the simulated clock jumps to its first reminder day."""
    invoice_id: str = Field(min_length=1, max_length=64)
    first_name: Optional[str] = Field(default=None, max_length=40)


class ContactIn(_Body):
    invoice_id: StrictStr = Field(min_length=1, max_length=64, pattern=ID_PATTERN)
    address: StrictStr = Field(min_length=3, max_length=254)


class WorkerRunIn(_Body):
    advance_minutes: StrictInt = Field(default=0, ge=0, le=365 * 24 * 60)
    run_investigations: StrictBool = False  # off by default: each one is a paid model call


def _action_out(fc, action_id):
    out = fc.action_detail(action_id)
    out["simulated"] = True  # the only delivery channel is the simulated inbox
    return out


def _invoice_out(invoice):
    return {**invoice, "case_id": FinanceCore.case_id(invoice["id"])}


def _not_built(step):
    """Part of the frozen contract whose logic lands in a later step."""
    raise HTTPException(503, f"Not built yet (Milestone {step})")


def create_app(db_path=_FROM_ENV, owner_token=_FROM_ENV, enable_demo=_FROM_ENV,
               agent_client=None):
    """agent_client: an Anthropic client (or a test fake). None = create the
    real client on first use, so the server starts without model credentials."""
    if db_path is _FROM_ENV:
        db_path = os.environ.get("FINANCEOPS_DB", "financeops.sqlite3")
    if owner_token is _FROM_ENV:
        owner_token = os.environ.get("FINANCEOPS_OWNER_TOKEN") or None
    if enable_demo is _FROM_ENV:
        enable_demo = os.environ.get("FINANCEOPS_ENABLE_DEMO", "0") == "1"

    FinanceCore(db_path).close()  # apply schema migrations once at startup

    app = FastAPI(title="FinanceOps", version="0.5.0",
                  description="Receivables backend. Synthetic data; simulated actions only.",
                  responses=schemas.COMMON_ERRORS)

    # Only answer to local names. Blocks DNS rebinding: a web page that points
    # its own host name at 127.0.0.1 gets a 400 instead of the token-free demo
    # routes. "testserver" is the name FastAPI's TestClient uses.
    from starlette.middleware.trustedhost import TrustedHostMiddleware
    app.add_middleware(TrustedHostMiddleware,
                       allowed_hosts=["127.0.0.1", "localhost", "testserver"])

    # Turn domain errors into HTTP status codes in one place.
    @app.exception_handler(NotFound)
    async def _not_found(_: Request, exc: NotFound):
        return JSONResponse(status_code=404, content={"detail": str(exc)})

    @app.exception_handler(Conflict)
    async def _conflict(_: Request, exc: Conflict):
        return JSONResponse(status_code=409, content={"detail": str(exc)})

    @app.exception_handler(InvalidInput)
    async def _invalid(_: Request, exc: InvalidInput):
        return JSONResponse(status_code=422, content={"detail": str(exc)})

    # Another request holds the write lock for longer than the 5 s timeout.
    # Any other unexpected error stays a plain 500 with no internal details.
    @app.exception_handler(sqlite3.OperationalError)
    async def _busy(_: Request, exc: sqlite3.OperationalError):
        if "locked" not in str(exc) and "busy" not in str(exc):
            raise exc
        return JSONResponse(status_code=503, content={"detail": "Database busy; retry shortly"},
                            headers={"Retry-After": "1"})

    def core():
        """One database connection per request, always closed afterwards.
        In demo mode the clock is the simulated one (/demo/worker/run moves it)."""
        instance = FinanceCore(db_path, simulated_time=enable_demo)
        try:
            yield instance
        finally:
            instance.close()

    def require_owner(authorization: Optional[str] = Header(default=None)) -> str:
        if not owner_token:
            raise HTTPException(503, "Approvals are disabled: no owner token is configured")
        scheme, _, supplied = (authorization or "").partition(" ")
        # compare_digest takes the same time whether the first or last character
        # differs, so the token cannot be guessed by timing responses.
        if scheme.lower() != "bearer" or not hmac.compare_digest(
            supplied.encode(), owner_token.encode()
        ):
            raise HTTPException(401, "Owner authentication required",
                                headers={"WWW-Authenticate": "Bearer"})
        return "owner"

    # --- reads -----------------------------------------------------------

    @app.get("/invoices/{invoice_id}", response_model=schemas.InvoiceOut)
    def get_invoice(invoice_id: str, fc: FinanceCore = Depends(core)):
        return _invoice_out(fc.invoice(invoice_id))

    @app.get("/cases/{case_id}", response_model=schemas.CaseOut)
    def get_case(case_id: str, fc: FinanceCore = Depends(core)):
        return fc.case(case_id)

    # --- owner-only ------------------------------------------------------

    @app.get("/cases", response_model=schemas.CaseListOut, responses=schemas.OWNER_ERRORS)
    def list_cases(state: Optional[schemas.CaseState] = None,
                   q: Optional[str] = Query(default=None, max_length=100),
                   sort: Literal["updated", "outstanding", "overdue", "customer"] = "updated",
                   limit: int = Query(default=50, ge=1, le=200),
                   cursor: Optional[str] = Query(default=None, max_length=9),
                   _: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        """Owner-only: lists customer names and amounts. Filtered, sorted and
        paged by the backend; pass next_cursor back as ?cursor= for more."""
        return fc.case_list(state=state, q=q, sort=sort, limit=limit, cursor=cursor)

    @app.get("/cases/{case_id}/workspace", response_model=schemas.WorkspaceOut, responses=schemas.OWNER_ERRORS)
    def get_workspace(case_id: str, _: str = Depends(require_owner),
                      fc: FinanceCore = Depends(core)):
        """Everything the owner reviews for one case, as one snapshot. Owner-only:
        it holds customer text and the contact address. Evidence is untrusted."""
        return fc.workspace(case_id)

    @app.post("/cases/{case_id}/actions", response_model=schemas.ActionOut, responses=schemas.OWNER_ERRORS)
    def propose_action(case_id: str, body: ProposalIn, proposer: str = Depends(require_owner),
                       fc: FinanceCore = Depends(core)):
        """Manual proposal by the owner. The agent proposes via /investigate."""
        invoice_id = fc.case(case_id)["invoice_id"]
        action = fc.propose(body.action_id, invoice_id, body.kind, body.evidence_ids,
                            proposed_by=proposer, rationale=body.rationale)
        return _action_out(fc, action["id"])

    @app.get("/actions/{action_id}", response_model=schemas.ActionOut, responses=schemas.OWNER_ERRORS)
    def get_action(action_id: str, _: str = Depends(require_owner),
                   fc: FinanceCore = Depends(core)):
        """The approval view: exact message, recipient, hash, approval, delivery."""
        return _action_out(fc, action_id)

    @app.post("/actions/{action_id}/approve", response_model=schemas.ActionOut, responses=schemas.OWNER_ERRORS)
    def approve_action(action_id: str, body: ApproveIn,
                       approver: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        fc.approve(action_id, approver=approver, payload_hash=body.payload_hash)
        return _action_out(fc, action_id)

    @app.post("/actions/{action_id}/reject", response_model=schemas.ActionOut, responses=schemas.OWNER_ERRORS)
    def reject_action(action_id: str, body: Optional[RejectIn] = None,
                      rejecter: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        fc.reject(action_id, rejecter=rejecter, note=body.note if body else None)
        return _action_out(fc, action_id)

    @app.post("/actions/{action_id}/execute", response_model=schemas.ActionOut, responses=schemas.OWNER_ERRORS)
    def execute_action(action_id: str, executor: str = Depends(require_owner),
                       fc: FinanceCore = Depends(core)):
        """Queues the approved message in the outbox; the worker delivers it."""
        fc.execute(action_id, executor=executor)
        return _action_out(fc, action_id)

    @app.get("/policy", response_model=schemas.PolicyOut, responses=schemas.OWNER_ERRORS)
    def get_policy(_: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        policy = fc.policy()
        if policy is None:
            raise HTTPException(404, "No policy stored; sending is disabled")
        return policy

    @app.post("/policy", response_model=schemas.PolicyOut, responses=schemas.OWNER_ERRORS)
    def set_policy(body: PolicyIn, owner: str = Depends(require_owner),
                   fc: FinanceCore = Depends(core)):
        return fc.set_policy(**body.core_args(), created_by=owner)

    @app.post("/policy/preview", response_model=schemas.PolicyPreviewOut, responses=schemas.OWNER_ERRORS)
    def preview_policy(body: PolicyIn, _: str = Depends(require_owner),
                       fc: FinanceCore = Depends(core)):
        """How many open cases a draft policy would handle automatically. Saves nothing."""
        # Omitted autonomy_rules = the current policy's rules.
        rules = body.core_args()["autonomy_rules"]
        if rules is None:
            rules = (fc.policy() or {"autonomy_rules": []})["autonomy_rules"]
        return fc.preview_policy(rules)

    # --- Milestone 5: the owner's overview and controls ------------------

    @app.get("/attention", response_model=schemas.AttentionOut, responses=schemas.OWNER_ERRORS)
    def get_attention(_: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        """The "Needs you" queue: actions to approve or execute, open escalations."""
        return fc.attention()

    @app.get("/summary", response_model=schemas.SummaryOut, responses=schemas.OWNER_ERRORS)
    def get_summary(_: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        return fc.summary()

    @app.get("/activity", response_model=schemas.ActivityOut, responses=schemas.OWNER_ERRORS)
    def get_activity(after: int = Query(default=0, ge=0), limit: int = Query(default=100, ge=1, le=500),
                     _: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        """What the system did, oldest first after the cursor. Poll with ?after=<cursor>."""
        return fc.activity(after=after, limit=limit)

    @app.post("/escalations/{escalation_id}/resolve", response_model=schemas.EscalationOut,
              responses=schemas.OWNER_ERRORS)
    def resolve_escalation(escalation_id: str, body: Optional[ResolveIn] = None,
                           owner: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        return fc.resolve_escalation(escalation_id, resolved_by=owner,
                                     note=body.note if body else None)

    @app.post("/invoices", response_model=schemas.InvoiceOut, responses=schemas.OWNER_ERRORS)
    def owner_invoice(body: OwnerInvoiceIn, _: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        """Raise an invoice for completed work. The completion note is stored as evidence (the authorized
        work-completed event the PRD requires before invoicing); a contact email lets reminders go out.
        Replaying the same request is harmless; reusing an invoice ID with different data is a conflict."""
        fc.create_invoice(body.invoice_id, body.customer, body.total_cents, due_at=body.due_at)
        fc.add_evidence(f"completion-{body.invoice_id}"[:64], body.invoice_id, body.completion_note)
        if body.contact_email:
            fc.set_contact(body.invoice_id, body.contact_email)
        if body.contact_phone:
            fc.set_customer_phone(body.invoice_id, body.contact_phone)
        return _invoice_out(fc.invoice(body.invoice_id))

    @app.post("/invoices/{invoice_id}/payments", response_model=schemas.InvoiceOut, responses=schemas.OWNER_ERRORS)
    def owner_payment(invoice_id: str, body: OwnerPaymentIn, _: str = Depends(require_owner),
                      fc: FinanceCore = Depends(core)):
        """Money the customer paid another way. Counts toward closing the case like any payment; more than is
        owed is refused (overpayments need review). Replaying the same payment_id is harmless."""
        return _invoice_out(fc.record_owner_payment(body.payment_id, invoice_id, body.amount_cents, body.method,
                                                    body.reference, body.note))

    @app.post("/invoices/{invoice_id}/amendments", response_model=schemas.InvoiceOut, responses=schemas.OWNER_ERRORS)
    def owner_amend(invoice_id: str, body: OwnerAmendIn, _: str = Depends(require_owner),
                    fc: FinanceCore = Depends(core)):
        """Change the invoice total (discount or correction), never below what's been paid. The reason and the old
        and new totals are kept as evidence; plans for the old amount go stale; the pay link follows the new balance."""
        return _invoice_out(fc.amend_invoice(body.amendment_id, invoice_id, body.total_cents, body.reason))

    @app.post("/invoices/{invoice_id}/customer", response_model=schemas.InvoiceOut, responses=schemas.OWNER_ERRORS)
    def owner_customer(invoice_id: str, body: OwnerCustomerIn, _: str = Depends(require_owner),
                       fc: FinanceCore = Depends(core)):
        """Set the customer's phone number on the invoice."""
        return _invoice_out(fc.set_customer_phone(invoice_id, body.phone))

    @app.post("/invoices/{invoice_id}/replies", response_model=schemas.ReplyOut, responses=schemas.OWNER_ERRORS)
    def owner_reply(invoice_id: str, body: OwnerReplyIn, _: str = Depends(require_owner),
                    fc: FinanceCore = Depends(core)):
        """A customer reply that came in some other way (Pulse posts what a caller said about this invoice).
        Stored as evidence with a re-investigation job, exactly like a reply to an email. Replaying the same
        evidence_id and body is harmless; a different body under the same evidence_id is a conflict."""
        fc.record_reply(body.evidence_id, invoice_id, body.body)
        return {"evidence": fc.evidence(invoice_id), "case": fc.case_for_invoice(invoice_id)}

    @app.post("/invoices/{invoice_id}/disputes", response_model=schemas.CaseOut, responses=schemas.OWNER_ERRORS)
    def owner_dispute(invoice_id: str, body: OwnerReplyIn, _: str = Depends(require_owner),
                      fc: FinanceCore = Depends(core)):
        """A customer disputes the invoice (Pulse sends this when a verified caller disputes it on the phone). Stores
        their words as an untrusted reply, then marks the invoice disputed: reminders stop, the case is escalated to
        the owner and the disputes agent reviews it. Only the owner can clear a dispute. Replays are harmless."""
        fc.invoice(invoice_id)  # 404 for an unknown invoice
        ref = f"pulse:{body.evidence_id}"
        fc.schedule_event("reply_received", {"evidence_id": body.evidence_id, "invoice_id": invoice_id,
                                             "body": body.body}, source="api", source_ref=ref, synthetic=False)
        fc.schedule_event("dispute_changed", {"invoice_id": invoice_id, "disputed": True},
                          source="api", source_ref=ref + ":dispute", synthetic=False)
        import orchestrator
        orchestrator.apply_events(fc)  # now, so the caller's dispute stops reminders before the next round
        return fc.case(FinanceCore.case_id(invoice_id))

    @app.get("/invoices/{invoice_id}/payment-link", response_model=schemas.PaymentLinkOut,
             responses=schemas.OWNER_ERRORS)
    def owner_payment_link(invoice_id: str, _: str = Depends(require_owner),
                           fc: FinanceCore = Depends(core)):
        """The invoice's active Stripe payment link for what is still owed. 404 when it has none
        (Stripe not connected, the invoice is paid or disputed, or the link is still being made)."""
        fc.invoice(invoice_id)  # 404 for an unknown invoice
        link = fc.payment_link(invoice_id)
        if link is None:
            raise NotFound("No payment link for this invoice")
        return {k: link[k] for k in ("invoice_id", "provider", "url", "amount_cents", "currency",
                                     "created_at")}

    @app.get("/autonomy", response_model=schemas.AutonomyStatus, responses=schemas.OWNER_ERRORS)
    def get_autonomy(_: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        return fc.autonomy_status()

    @app.post("/autonomy/pause", response_model=schemas.AutonomyStatus, responses=schemas.OWNER_ERRORS)
    def pause_autonomy(body: Optional[PauseIn] = None, owner: str = Depends(require_owner),
                       fc: FinanceCore = Depends(core)):
        """Kill switch: nothing executes automatically until resumed."""
        return fc.set_autonomy_paused(True, changed_by=owner, reason=body.reason if body else None)

    @app.post("/autonomy/resume", response_model=schemas.AutonomyStatus, responses=schemas.OWNER_ERRORS)
    def resume_autonomy(owner: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        return fc.set_autonomy_paused(False, changed_by=owner)

    @app.get("/agents", response_model=schemas.AgentListOut, responses=schemas.OWNER_ERRORS)
    def list_agents(_: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        return {"agents": fc.agents()}

    @app.post("/agents/{name}/pause", response_model=schemas.AgentInfo, responses=schemas.OWNER_ERRORS)
    def pause_agent(name: str, owner: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        return fc.set_agent_paused(name, True, changed_by=owner)

    @app.post("/agents/{name}/resume", response_model=schemas.AgentInfo, responses=schemas.OWNER_ERRORS)
    def resume_agent(name: str, owner: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        return fc.set_agent_paused(name, False, changed_by=owner)

    @app.get("/briefings/latest", response_model=schemas.BriefingOut, responses=schemas.OWNER_ERRORS)
    def latest_briefing(_: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        """Model-written text: show as plain text only. 404 until the first briefing."""
        return fc.latest_briefing()

    # --- Milestone 6: the flow and outcomes --------------------------------

    @app.get("/flow", response_model=schemas.FlowOut, responses=schemas.OWNER_ERRORS)
    def get_flow(_: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        """Every case's current stage and the latest recorded steps (who moved what)."""
        return fc.flow()

    @app.get("/cases/{case_id}/flow", response_model=schemas.CaseFlowOut, responses=schemas.OWNER_ERRORS)
    def get_case_flow(case_id: str, _: str = Depends(require_owner),
                      fc: FinanceCore = Depends(core)):
        """One case's path through the stages, oldest step first."""
        return fc.case_flow(case_id)

    @app.get("/outcomes", response_model=schemas.OutcomesOut, responses=schemas.OWNER_ERRORS)
    def get_outcomes(_: str = Depends(require_owner), fc: FinanceCore = Depends(core)):
        """Results of the run, computed from stored facts."""
        import customer_sim
        out = fc.outcomes()
        out["personas"] = customer_sim.results(fc, fc.flow()["cases"])
        out["unauthorized_actions"] = customer_sim.unauthorized(fc)
        return out

    # --- AI investigation (Milestone 2) ----------------------------------

    model_client = {"client": agent_client}

    def get_model_client():
        if model_client["client"] is None:
            import anthropic
            from agent import CLIENT_MAX_RETRIES, CLIENT_TIMEOUT_SECONDS
            try:
                model_client["client"] = anthropic.Anthropic(
                    timeout=CLIENT_TIMEOUT_SECONDS, max_retries=CLIENT_MAX_RETRIES)
            except anthropic.AnthropicError:
                raise HTTPException(503, "Model client is not configured")
        return model_client["client"]

    @app.post("/cases/{case_id}/investigate", response_model=schemas.AgentRunOut, responses=schemas.OWNER_ERRORS)
    def investigate_case(case_id: str, _: str = Depends(require_owner),
                         fc: FinanceCore = Depends(core)):
        """Owner-only because each run calls a paid model. The result is a
        proposal at most; approval stays a separate owner step."""
        from agent import Investigator
        fc.case(case_id)  # 404 before any model call
        return Investigator(fc, get_model_client()).investigate(case_id)

    @app.get("/agent-runs/{run_id}", response_model=schemas.AgentRunOut, responses=schemas.OWNER_ERRORS)
    def get_agent_run(run_id: str, _: str = Depends(require_owner),
                      fc: FinanceCore = Depends(core)):
        """Owner-only: the trace includes full evidence text the agent read."""
        return fc.agent_run(run_id)

    # --- synthetic demo events (never a provider webhook) ----------------

    if enable_demo:
        from demo_routes import build_demo_router
        app.include_router(build_demo_router(core, require_owner, get_model_client, db_path))

    # The built React app (frontend/dist, from `npm run build`), same origin as
    # the API so no cross-site (CORS) rules are needed. Absent until it is built.
    dist = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend", "dist")
    if os.path.isdir(dist):
        from fastapi.staticfiles import StaticFiles
        app.mount("/app", StaticFiles(directory=dist, html=True), name="app")
    # The "inside Pulse" copy (frontend/dist-embed, from `npm run build:embed`). Pulse serves it to the browser at
    # /finance/app/ by forwarding to /embed/ here, and forwards its API calls with the owner token added server-side.
    embed = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend", "dist-embed")
    if os.path.isdir(embed):
        from fastapi.staticfiles import StaticFiles
        app.mount("/embed", StaticFiles(directory=embed, html=True), name="embed")

    return app
