import "server-only";
import { saveBusiness, type Business } from "./auth";
import { toolOptsFor } from "./agent";
import { buildAgentConfig } from "./prompt";
import { MODEL_CONFIG, retell } from "./retell";
import { db } from "./db";
import { upsertCall, type RetellCall } from "./calls";
import { linkMoneyCall, markConfirmation } from "./finance";
import { vapi } from "./vapi";
import { toPulseCall, type VapiCall } from "./vapi-agent";

// Incoming calls stay on Vapi; outgoing calls go through a Retell number. On Retell the business gets two copies of
// Maya built from the same profile and tools as the Vapi one:
//   • "out": places outgoing calls (confirming a booking) and can answer anything else the customer asks;
//   • "in":  answers anyone who rings the Retell number back, exactly like the main line.
// Both are rebuilt whenever Maya is (syncAgent), so they never drift from the Vapi receptionist.

const VOICE = "11labs-Marissa"; // Retell's closest match to the Vapi voice (young American female)

const OUTBOUND = (name: string, business: string) => `## This call: you phoned them
You placed this call. You're calling {{customer_name}} to confirm their booking: {{booking}}. The number you dialled is {{user_number}}.
- Your first job is the confirmation. If the booking still works: thank them, repeat the day and time, and say the team will see them then. If they want another time: ask which days and times suit them and say the team will call back to confirm the new time (never promise a slot). If they want to cancel: say that's fine and you've noted it; only if they ask, mention the cancellation policy, and never charge anything.
- If it's an answering machine or voicemail: leave one short message (you're ${name} from ${business}, which booking, and to call the main line back to confirm or change it), then end the call.
- If it's the wrong person: apologise, don't share any booking details, and end the call.
- They may ask anything else (prices, hours, what's on their account, a payment, a new booking). Help them exactly as the rest of these instructions say. For their account, use their name and the number you dialled ({{user_number}}) with the account tools; still confirm their name first.
- Keep it friendly and short; don't keep them longer than they want.

`;

const CONFIRM_FIELDS = [
  { type: "enum", name: "confirmation", description: "confirmed: keeps the booking; reschedule: wants another time; cancel: cancels; no_answer: voicemail or nobody; unclear: anything else", choices: ["confirmed", "reschedule", "cancel", "no_answer", "unclear"] },
  { type: "string", name: "new_time", description: "If they want another time: what they said suits them" },
  { type: "string", name: "confirm_note", description: "Anything the team should know about the booking, under 25 words" },
];

function agentBody(b: Business, llmId: string, kind: "in" | "out", cfg: ReturnType<typeof buildAgentConfig>) {
  const p = b.profile;
  const base = process.env.APP_URL?.startsWith("https://") ? process.env.APP_URL.replace(/\/$/, "") : null;
  return {
    agent_name: `${p.name || "Business"} – ${p.receptionist.name || "Maya"} (${kind === "out" ? "outgoing" : "callbacks"})`.slice(0, 60),
    response_engine: { type: "retell-llm", llm_id: llmId },
    voice_id: VOICE,
    language: "en-US",
    timezone: p.timezone,
    boosted_keywords: cfg.boosted_keywords,
    post_call_analysis_data: kind === "out" ? [...cfg.post_call_analysis_data, ...CONFIRM_FIELDS] : cfg.post_call_analysis_data,
    end_call_after_silence_ms: 30000,
    max_call_duration_ms: kind === "out" ? 600000 : 900000,
    enable_dnc_detection: true,
    guardrail_config: {
      output_topics: ["harassment", "self_harm", "sexual_exploitation", "violence", "defense_and_national_security", "illicit_and_harmful_activity", "gambling", "regulated_professional_advice", "child_safety_and_exploitation"],
      input_topics: ["platform_integrity_jailbreaking"],
    },
    data_storage_setting: ["clinic", "dental"].includes(p.type) ? "everything_except_pii" : "everything",
    data_storage_retention_days: 365,
    ...(base ? { webhook_url: `${base}/api/retell/webhook`, webhook_events: ["call_analyzed", "transfer_started"] } : {}),
  };
}

async function upsert(b: Business, kind: "in" | "out", cfg: ReturnType<typeof buildAgentConfig>) {
  const p = b.profile;
  const name = p.receptionist.name || "Maya";
  const llmBody = kind === "out"
    ? {
        start_speaker: "agent",
        begin_message: `Hi, this is ${name}, the virtual assistant from ${p.name}, calling for {{customer_name}} about {{booking}}. This call is recorded. Is that booking still good for you?`,
        general_prompt: OUTBOUND(name, p.name) + cfg.general_prompt,
        general_tools: cfg.general_tools.filter((t) => (t as { type?: string }).type !== "transfer_call"),
        default_dynamic_variables: { customer_name: "there", booking: "your booking" },
        model_config: MODEL_CONFIG,
      }
    : { start_speaker: "agent", begin_message: cfg.begin_message, general_prompt: cfg.general_prompt, general_tools: cfg.general_tools, model_config: MODEL_CONFIG };
  const llmKey = kind === "out" ? "rt_out_llm" : "rt_in_llm";
  const agentKey = kind === "out" ? "rt_out_agent" : "rt_in_agent";
  type AgentV = { version: number; is_published?: boolean; response_engine: { llm_id: string; version?: number } };
  let llmId = b[llmKey] ?? null;
  let agentId = b[agentKey] ?? null;
  let version: number;
  if (agentId && llmId) {
    // Retell versions (2026): a published version is read-only. Make a draft from it, edit the draft's LLM and
    // agent settings, then publish the draft.
    const latest = await retell<AgentV>("GET", `/get-agent/${agentId}`);
    const draft = latest.is_published
      ? await retell<AgentV>("POST", `/create-agent-version/${agentId}`, { base_version: latest.version })
      : latest;
    version = draft.version;
    const llmVersion = draft.response_engine.version ?? version;
    await retell("PATCH", `/update-retell-llm/${llmId}?version=${llmVersion}`, llmBody);
    const { response_engine: _skip, ...upd } = agentBody(b, llmId, kind, cfg);
    void _skip;
    await retell("PATCH", `/update-agent/${agentId}?version=${version}`, upd);
  } else {
    llmId = (await retell<{ llm_id: string }>("POST", "/create-retell-llm", llmBody)).llm_id;
    const created = await retell<AgentV & { agent_id: string }>("POST", "/create-agent", agentBody(b, llmId, kind, cfg));
    agentId = created.agent_id;
    version = created.version ?? 0;
  }
  saveBusiness(b.id, { [llmKey]: llmId, [agentKey]: agentId } as Partial<Business>);
  await retell("POST", `/publish-agent-version/${agentId}`, { version });
  return { agentId, version };
}


// Build or refresh both Retell agents, and point the Retell number (if bought) at their new versions.
export async function syncRetellLines(b: Business) {
  const cfg = buildAgentConfig(b.profile, toolOptsFor(b.id));
  const out = await upsert(b, "out", cfg);
  const inn = await upsert({ ...b, rt_out_llm: b.rt_out_llm, rt_out_agent: out.agentId }, "in", cfg);
  if (b.rt_number) {
    await retell("PATCH", `/update-phone-number/${encodeURIComponent(b.rt_number)}`, {
      inbound_agents: [{ agent_id: inn.agentId, agent_version: inn.version, weight: 1 }],
      outbound_agents: [{ agent_id: out.agentId, agent_version: out.version, weight: 1 }],
    });
  }
  return { in: inn, out };
}

// Buy the Retell number for outgoing calls ($2/month on the Retell account) and bind both agents to it.
export async function buyRetellNumber(b: Business, country: "US" | "CA" = "US", areaCode?: number): Promise<string> {
  const { in: inn, out } = await syncRetellLines(b);
  const num = await retell<{ phone_number: string }>("POST", "/create-phone-number", {
    country_code: country, number_provider: "twilio", ...(areaCode ? { area_code: areaCode } : {}),
    nickname: `${b.profile.name} outgoing`.slice(0, 40),
    inbound_agents: [{ agent_id: inn.agentId, agent_version: inn.version, weight: 1 }],
    outbound_agents: [{ agent_id: out.agentId, agent_version: out.version, weight: 1 }],
  });
  saveBusiness(b.id, { rt_number: num.phone_number } as Partial<Business>);
  return num.phone_number;
}

// Place the confirmation call from the Retell number. The answer comes back on the Retell webhook (call_analyzed).
export async function retellConfirmationCall(b: Business, booking: { id: string; caller_name: string | null; service: string | null; appointment_time: string | null }, toNumber: string): Promise<string> {
  if (!b.rt_number || !b.rt_out_agent) throw new Error("No Retell line for outgoing calls yet.");
  const what = [booking.service, booking.appointment_time].filter(Boolean).join(", ") || "your appointment";
  const call = await retell<{ call_id: string }>("POST", "/v2/create-phone-call", {
    from_number: b.rt_number,
    to_number: toNumber,
    override_agent_id: b.rt_out_agent,
    retell_llm_dynamic_variables: { customer_name: booking.caller_name || "there", booking: what },
    metadata: { business_id: b.id, pulse_kind: "confirm", booking_id: booking.id },
  });
  return call.call_id;
}

// ───────── Recording the answer from an outgoing confirmation call ─────────
// The outgoing call itself is kept in call history, but it's not a new booking or anything to follow up.
function markOutboundLog(callId: string) {
  db.prepare("UPDATE calls SET call_type = 'outbound_call', reason = 'Appointment confirmation call', outcome = 'Info', follow_up = 0, done = 1 WHERE id = ?").run(callId);
}
type RetellOutCall = RetellCall & { to_number?: string; disconnection_reason?: string; call_status?: string; metadata?: Record<string, unknown> };
const NO_ANSWER_RT = /voicemail|no_answer|dial_no_answer|dial_busy|dial_failed|machine/i;

// Used by the Retell webhook and by syncConfirmationCalls. Returns true once the answer is recorded.
export async function recordRetellConfirmation(b: Business, bookingId: string, call: RetellOutCall): Promise<boolean> {
  upsertCall(b.id, { ...call, from_number: call.to_number ?? call.from_number });
  markOutboundLog(call.call_id);
  const d = (call.call_analysis?.custom_analysis_data ?? {}) as { confirmation?: string; new_time?: string; confirm_note?: string };
  if (!call.call_analysis && !/error|not_connected/.test(call.call_status ?? "")) return false; // not analysed yet
  const status = d.confirmation ? String(d.confirmation) : NO_ANSWER_RT.test(call.disconnection_reason ?? "") || /not_connected|error/.test(call.call_status ?? "") ? "no_answer" : "unclear";
  await markConfirmation(b, bookingId, { status, newTime: d.new_time, note: d.confirm_note, callId: call.call_id });
  await linkMoneyCall(b.id, call.call_id, b.profile.receptionist.name);
  return true;
}

// Belt and braces: for bookings still showing "Maya is calling…", ask Retell or Vapi for the finished call and
// record its answer, so a lost webhook never leaves a booking stuck. Called when Appointments loads.
export async function syncConfirmationCalls(b: Business): Promise<number> {
  const rows = db.prepare("SELECT id, confirm_call_id FROM calls WHERE business_id = ? AND confirm_status = 'calling' AND confirm_call_id IS NOT NULL").all(b.id) as { id: string; confirm_call_id: string }[];
  let done = 0;
  for (const r of rows) {
    try {
      if (r.confirm_call_id.startsWith("call_")) {
        const call = await retell<RetellOutCall>("GET", `/v2/get-call/${r.confirm_call_id}`);
        if (call.call_status === "ongoing" || call.call_status === "registered") continue;
        if (await recordRetellConfirmation(b, r.id, call)) done++;
      } else {
        const call = await vapi<VapiCall>("GET", `/call/${r.confirm_call_id}`);
        if (call.status !== "ended") continue;
        upsertCall(b.id, { ...toPulseCall(call), call_analysis: undefined });
        markOutboundLog(call.id);
        const sd = (call.analysis?.structuredData ?? {}) as { confirmation?: string; new_time?: string; note?: string };
        const status = sd.confirmation ? String(sd.confirmation) : /no-answer|did-not-answer|busy|voicemail|failed/i.test(call.endedReason ?? "") ? "no_answer" : "unclear";
        await markConfirmation(b, r.id, { status, newTime: sd.new_time, note: sd.note, callId: call.id });
        done++;
      }
    } catch (e) {
      console.error("checking a confirmation call failed:", e instanceof Error ? e.message : e);
    }
  }
  return done;
}

