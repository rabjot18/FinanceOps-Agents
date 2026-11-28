import { lookupAccount, recordBillingIssue } from "@/lib/finance";
import { readToolCall } from "../../calendar/shared";

// Retell (signature-checked like the calendar tools): lookup_account, and record_billing_issue at ?tool=issue.
export async function POST(req: Request) {
  const t = await readToolCall(req);
  if (t instanceof Response) return t;
  if (new URL(req.url).searchParams.get("tool") === "issue")
    return Response.json(await recordBillingIssue(t.businessId, t.args, t.fromNumber, t.callId, t.profile.receptionist.name || "Maya"));
  return Response.json(await lookupAccount(t.businessId, t.args, t.fromNumber, t.callId));
}
