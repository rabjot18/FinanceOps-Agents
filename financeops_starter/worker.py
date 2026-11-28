"""FinanceOps worker (Milestones 3 and 5): orchestrates, delivers queued messages
and runs due jobs.

    .venv/bin/python worker.py              # one round, then exit
    .venv/bin/python worker.py --loop       # keep going every few seconds
    .venv/bin/python worker.py --loop --agents   # also run the agents (COSTS MONEY, within
                                                 # the policy's daily model budget)

Uses FINANCEOPS_DB like the API. Run ONE worker per database. With
FINANCEOPS_ENABLE_DEMO=1 it follows the demo's simulated clock.

Delivery rules:
- Re-check each message just before sending; cancel it if the case changed.
- If the outcome of a send is unknown (timeout, crash), ask the inbox
  whether it arrived BEFORE sending again. The same idempotency key is used
  every time, so even a repeat is stored once.
- A delivered message changes no money. Only a settlement does.

Milestone 5: each round starts with orchestrator.run_cycle (apply due events,
reminder cadence, autonomy rules) and runs the autonomy rules again after
investigations. In the demo, a playing simulated clock moves forward between
rounds (speed x elapsed real time).
"""
import argparse
import logging
import os
import sys
import time

import orchestrator
from adapters import DispatchRejected, DispatchTimeout, SimulatedInbox
from core import Conflict, FinanceCore

log = logging.getLogger("financeops.worker")
INVESTIGATE_RETRY_MINUTES = 5
STRIPE_EVERY_SECONDS = 15  # how often to create links and look for Stripe payments


def run_once(core, adapter, investigator_factory=None, briefing_factory=None, simulator=None):
    """One round: orchestrate, deliver what is due, then run due jobs.

    investigator_factory(core) -> Investigator, or None to leave
    re-investigation jobs waiting (they cost a model call).
    briefing_factory(core) -> BriefingAgent, or None for no daily briefing.
    Both run only within the policy's daily model budget and the hard caps.
    simulator(core) (Milestone 6, demo only): simulated customers react to
    the messages delivered so far (customer_sim.react).
    """
    result = {"sent": [], "unknown": [], "cancelled": [], "failed": [],
              "follow_ups_elapsed": [], "investigations": [], "errors": []}
    # Orchestration first, so a message queued by an automatic rule is
    # delivered in this same round. Its summary goes to the log; the owner
    # sees it in the activity feed. (The returned shape is a frozen contract.)
    try:
        briefing = briefing_factory(core).run if briefing_factory else None
        log.debug("orchestration: %s", orchestrator.run_cycle(
            core, has_model=investigator_factory is not None, briefing=briefing))
    except Exception as exc:
        log.exception("orchestration failed")
        result["errors"].append({"item": "orchestrator", "error": type(exc).__name__})
    # One broken item must not stop the others: log it, report it, carry on.
    # An item left "sending" is picked up again after SENDING_STALE_SECONDS.
    for item_id in core.dispatch_candidates():
        try:
            _deliver(core, adapter, item_id, result)
        except Exception as exc:
            log.exception("delivery of %s failed", item_id)
            result["errors"].append({"item": item_id, "error": type(exc).__name__})
    if simulator is not None:
        try:
            simulator(core)
        except Exception as exc:
            log.exception("customer simulation failed")
            result["errors"].append({"item": "simulator", "error": type(exc).__name__})
    for job in core.due_jobs():
        try:
            if job["kind"] == "settlement_check":
                if core.run_settlement_check(job["id"])["elapsed"]:
                    result["follow_ups_elapsed"].append(job["id"])
            elif (job["kind"] == "investigate" and investigator_factory is not None
                  and not core.agent_paused(_agent_for(job))
                  and orchestrator.model_allowed(core)):
                _investigate(core, investigator_factory, job["id"], result)
        except Exception as exc:
            log.exception("job %s failed", job["id"])
            result["errors"].append({"job": job["id"], "error": type(exc).__name__})
    if result["investigations"]:
        # The agent's new proposals: apply the autonomy rules and deliver what
        # they queued in this same round, so a short approval window cannot
        # lapse while waiting for the next round.
        orchestrator.run_autonomy(core)
        for item_id in core.dispatch_candidates():
            try:
                _deliver(core, adapter, item_id, result)
            except Exception as exc:
                log.exception("delivery of %s failed", item_id)
                result["errors"].append({"item": item_id, "error": type(exc).__name__})
    result["investigations_waiting"] = core.waiting_jobs("investigate")
    return result


def _deliver(core, adapter, item_id, result):
    item = core.outbox_item(item_id)
    if item["status"] in ("unknown", "sending"):
        # We don't know whether the last attempt arrived. Ask first.
        external_id = adapter.lookup(item_id)
        if external_id:
            core.mark_sent(item_id, external_id)
            result["sent"].append(item_id)
            return
    claimed = core.claim_dispatch(item_id)
    if claimed is None:
        status = core.outbox_item(item_id)["status"]
        if status in ("cancelled", "failed"):
            result[status].append(item_id)
        return
    payload = claimed["payload"]
    try:
        external_id = adapter.send(item_id, payload["to"], payload["subject"], payload["body"])
    except DispatchTimeout as exc:
        core.mark_unknown(item_id, str(exc))
        result["unknown"].append(item_id)
        return
    except DispatchRejected as exc:
        core.mark_failed(item_id, str(exc))
        result["failed"].append(item_id)
        return
    core.mark_sent(item_id, external_id)
    result["sent"].append(item_id)


def _agent_for(job):
    """Milestone 6: disputes go to the disputes agent, everything else to collections."""
    return "disputes" if job["ref"] == "agent:disputes" else "collections"


def _investigate(core, investigator_factory, job_id, result):
    job = core.claim_job(job_id)
    if job is None:
        return
    try:
        investigator = investigator_factory(core)
        if _agent_for(job) != "collections":
            investigator = investigator.as_agent(_agent_for(job))
        run = investigator.investigate(FinanceCore.case_id(job["invoice_id"]))
    except Conflict as exc:  # e.g. another investigation is running: try later
        core.finish_job(job_id, "pending", f"retry: {exc}", retry_minutes=INVESTIGATE_RETRY_MINUTES,
                        count_attempt=False)
        return
    except Exception as exc:
        core.finish_job(job_id, "failed", f"error: {type(exc).__name__}")
        raise  # run_once logs it and moves on to the next job
    if run["status"] == "failed":
        # API error, refusal, truncation: the reply still needs a look. Retry
        # later; claim_job gives up after MAX_JOB_ATTEMPTS.
        core.finish_job(job_id, "pending", f"run {run['id']} failed: {run['detail']}",
                        retry_minutes=INVESTIGATE_RETRY_MINUTES)
    else:
        core.finish_job(job_id, "done", f"run {run['id']}: {run['status']}")
    result["investigations"].append({"job": job_id, "run": run["id"], "status": run["status"]})


def main():
    parser = argparse.ArgumentParser(description="FinanceOps worker")
    parser.add_argument("--loop", action="store_true", help="keep running")
    parser.add_argument("--interval", type=float, default=5.0, help="seconds between rounds")
    parser.add_argument("--agents", "--investigate", dest="investigate", action="store_true",
                        help="run the agents (investigations, daily briefing) with the real "
                             "model, within the policy's daily model budget (costs money)")
    parser.add_argument("--scripted-agents", action="store_true",
                        help="run the agents with the free scripted stand-in for Claude "
                             "(scripted_agent.py): no API key, no cost")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    path = os.environ.get("FINANCEOPS_DB", "financeops.sqlite3")
    simulated = os.environ.get("FINANCEOPS_ENABLE_DEMO", "0") == "1"
    adapter = SimulatedInbox(path)
    factory = briefing_factory = client = None
    if args.investigate:
        import anthropic
        from agent import CLIENT_MAX_RETRIES, CLIENT_TIMEOUT_SECONDS, Investigator
        from briefing import BriefingAgent
        client = anthropic.Anthropic(timeout=CLIENT_TIMEOUT_SECONDS, max_retries=CLIENT_MAX_RETRIES)
        factory = lambda core: Investigator(core, client, enforce_budget=True)  # noqa: E731
        briefing_factory = lambda core: BriefingAgent(core, client)  # noqa: E731

    if args.scripted_agents and not args.investigate:
        from agent import Investigator
        from scripted_agent import ScriptedAgentClient
        scripted = ScriptedAgentClient()
        factory = lambda core: Investigator(core, scripted, enforce_budget=True)  # noqa: E731
    simulator = None
    if simulated:  # demo: simulated customers answer what was delivered (Haiku with --agents)
        import customer_sim
        simulator = lambda core: customer_sim.react(core, client)  # noqa: E731

    stripe = None
    if os.environ.get("STRIPE_API_KEY", "").strip():
        import stripe_connector
        try:  # test keys only; a live or malformed key leaves Stripe off
            stripe = stripe_connector.StripeClient(os.environ["STRIPE_API_KEY"])
            log.info("Stripe connector on (test mode)")
        except ValueError as exc:
            log.error("Stripe connector off: %s", exc)
    last_stripe = None

    last_round = time.monotonic()
    while True:
        core = FinanceCore(path, simulated_time=simulated)
        try:
            now = time.monotonic()
            core.tick_playback(now - last_round)  # demo: a playing clock moves on
            last_round = now
            if stripe is not None and (last_stripe is None or now - last_stripe >= STRIPE_EVERY_SECONDS):
                last_stripe = now
                try:  # before the round, so a payment is applied and verified in it
                    log.info("stripe: %s", stripe_connector.sync(core, stripe))
                except Exception:
                    log.exception("stripe sync failed; retrying later")
            log.info("round: %s", run_once(core, adapter, factory, briefing_factory, simulator))
            if simulated:
                import customer_sim
                if customer_sim.auto_stop(core):
                    log.info("demo month finished: clock paused")
        except Exception:
            if not args.loop:
                raise
            log.exception("worker round failed; retrying next round")
        finally:
            core.close()
        if not args.loop:
            return 0
        time.sleep(args.interval)


if __name__ == "__main__":
    sys.exit(main())
