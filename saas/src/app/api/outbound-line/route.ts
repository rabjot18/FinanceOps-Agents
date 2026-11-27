import { fail, json, withBusiness } from "@/lib/http";
import { RetellError } from "@/lib/retell";
import { buyRetellNumber, syncRetellLines } from "@/lib/retell-lines";

// The outgoing-calls line: incoming calls stay on the business's main (Vapi) number; outgoing calls (Call to confirm)
// go from a Retell number. GET: is it set up. POST: buy the number ($2/month on the Retell account) and build both
// Retell copies of the receptionist, or with {refresh: true} just rebuild them.
export const GET = withBusiness(async (b) => json({ number: b.rt_number ?? null, ready: Boolean(b.rt_number && b.rt_out_agent) }));

export const POST = withBusiness(async (b, req) => {
  const { country = "US", areaCode, refresh, confirmPurchase } = (await req.json().catch(() => ({}))) as { country?: "US" | "CA"; areaCode?: number; refresh?: boolean; confirmPurchase?: boolean };
  try {
    if (refresh || b.rt_number) {
      await syncRetellLines(b);
      return json({ number: b.rt_number ?? null, ready: Boolean(b.rt_number) });
    }
    if (!confirmPurchase) return fail("Confirm the number purchase ($2/month on your Retell account) to continue.");
    const number = await buyRetellNumber(b, country === "CA" ? "CA" : "US", areaCode && /^\d{3}$/.test(String(areaCode)) ? Number(areaCode) : undefined);
    return json({ number, ready: true });
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    console.error("outgoing line setup failed:", m);
    if (e instanceof RetellError && /card|payment|billing|verif|kyc/i.test(m)) return fail(`Retell wouldn't sell a number: ${m}`, 402);
    return fail(e instanceof RetellError ? `Retell: ${m}` : "Couldn't set up the outgoing line right now.", 502);
  }
});
