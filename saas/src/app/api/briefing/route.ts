import { fail, json, withBusiness } from "@/lib/http";
import { sendBriefing } from "@/lib/briefing";

// "Send it to me now": the morning briefing email, on demand (the scheduled one goes out at 7am local time).
export const POST = withBusiness(async (b) => {
  try {
    return json({ sentTo: await sendBriefing(b) });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Couldn't send the briefing", 502);
  }
});
