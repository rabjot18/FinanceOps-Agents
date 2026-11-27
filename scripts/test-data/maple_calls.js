// Maple Comfort test call history (all fictitious; 416-555-01xx are reserved fictional numbers).
const D = require(require("path").join(__dirname, "../../saas/node_modules/better-sqlite3"));
const db = new D(require("path").join(__dirname, "../../saas/data/app.db"));
const BIZ = "biz_9cfd63cbe4f641e5a7ea";
const at = (iso) => Date.parse(iso);
const rows = [
 // id, booked on, name, number, service, appointment, invoice, outcome, urgency, summary, extra
 ["mch-c01", "2026-10-31T14:10:00-04:00", "Olivia Chen", "0101", "Furnace tune-up", "Tuesday Nov 3, 9am", "MCH-1001", "Booked", "normal", "Olivia booked her yearly furnace tune-up for Tuesday Nov 3 at 9am."],
 ["mch-c02", "2026-11-21T10:05:00-05:00", "Marcus Williams", "0102", "Water heater repair", "Tuesday Nov 24, 1pm", "MCH-1002", "Booked", "normal", "Marcus has no hot water; booked a water heater repair for Tuesday Nov 24 at 1pm."],
 ["mch-c03", "2026-11-02T16:40:00-05:00", "Fatima Hassan", "0103", "Drain cleaning", "Wednesday Nov 4, 3pm", "MCH-1003", "Booked", "normal", "Fatima's kitchen sink is blocked; booked drain cleaning for Wednesday Nov 4 at 3pm."],
 ["mch-c04", "2026-10-26T09:15:00-04:00", "Daniel Kowalski", "0104", "Water heater replacement", "Thursday Oct 29, 8am", "MCH-1004", "Booked", "normal", "Daniel's 14-year-old water heater is leaking; booked a replacement for Thursday Oct 29 at 8am."],
 ["mch-c05", "2026-10-31T17:50:00-04:00", "Grace Okonkwo", "0105", "Emergency call-out (burst pipe, no heat)", "Saturday Oct 31, tonight", "MCH-1005", "Booked", "urgent", "Grace called at 5:50pm with a burst pipe in the basement; emergency call-out sent the same evening."],
 ["mch-c06", "2026-10-28T11:30:00-04:00", "Ethan Murphy", "0106", "Furnace repair", "Friday Oct 30, 10am", "MCH-1006", "Booked", "normal", "Ethan's furnace won't ignite; booked a furnace repair for Friday Oct 30 at 10am."],
 ["mch-c07", "2026-10-02T13:00:00-04:00", "Sophie Martin", "0107", "AC tune-up", "Tuesday Oct 6, 2pm", "MCH-1007", "Booked", "low", "Sophie booked an AC tune-up for Tuesday Oct 6 at 2pm."],
 ["mch-c08", "2026-11-05T08:45:00-05:00", "Sophie Martin", "0107", "Leak repair", "Saturday Nov 7, 10am", "MCH-1008", "Booked", "normal", "Sophie has a leak under the bathroom sink; booked a leak repair for Saturday Nov 7 at 10am."],
 ["mch-c09", "2026-10-05T15:20:00-04:00", "Liam O'Brien", "0108", "Furnace installation", "Thursday Oct 15, all day", "MCH-1009", "Booked", "normal", "Liam accepted the quote for a high-efficiency furnace installation on Thursday Oct 15."],
 ["mch-c10", "2026-11-26T18:30:00-05:00", "Ava Singh", "0109", "Furnace tune-up", "Tuesday Dec 1, 10am", null, "Booked", "normal", "Ava wants a furnace tune-up on Tuesday Dec 1 at 10am. Not confirmed yet."],
 ["mch-c11", "2026-11-23T12:10:00-05:00", "Noah Tremblay", "0110", "Furnace repair", "Wednesday Nov 25, 11am", "MCH-1010", "Booked", "normal", "Noah's furnace keeps shutting off; booked a furnace repair for Wednesday Nov 25 at 11am."],
 ["mch-c12", "2026-11-03T10:00:00-05:00", "Chloe Dubois", "0111", "Drain cleaning", "Thursday Nov 5, 9am", "MCH-1011", "Booked", "normal", "Chloe has a slow main drain; booked drain cleaning with a camera inspection for Thursday Nov 5 at 9am."],
 ["mch-c13", "2026-11-07T14:25:00-05:00", "Ryan Patel", "0112", "Furnace tune-up", "Tuesday Nov 10, 1pm", "MCH-1012", "Booked", "normal", "Ryan booked a furnace tune-up for Tuesday Nov 10 at 1pm."],
 // Not about invoices
 ["mch-c14", "2026-11-25T15:05:00-05:00", "Ben Carter", "0113", "Heat pump installation", null, null, "Request", "normal", "Ben wants a free on-site quote for a cold-climate heat pump; prefers weekday mornings."],
 ["mch-c15", "2026-11-26T22:40:00-05:00", "Hannah Lee", "0114", "Emergency call-out (burst pipe, no heat)", null, null, "Message", "urgent", "After hours: Hannah has no heat and a baby at home. Took an urgent message for the on-call technician."],
 ["mch-c16", "2026-11-26T11:12:00-05:00", null, "0199", null, null, null, "Spam", "low", "Robocall about duct cleaning offers. Ended politely."],
];
const ins = db.prepare(`INSERT OR REPLACE INTO calls (id, business_id, started_at, duration_ms, call_type, from_number, caller_name, reason, summary, outcome, urgency,
  after_hours, follow_up, done, appointment_time, service, analysis_json, status, notified_at, wa_notified_at, finance_status, invoice_id, invoiced_at)
  VALUES (@id, @biz, @started, @dur, 'phone_call', @from, @name, @reason, @summary, @outcome, @urgency, @after, @follow, @done, @appt, @service, @analysis, 'ended', 1, 0, 'not_money', @inv, @invAt)`);
const tx = db.transaction(() => {
  for (const [id, when, name, num, service, appt, inv, outcome, urgency, summary] of rows) {
    const email = name ? name.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "") + "@example.com" : undefined;
    ins.run({ id, biz: BIZ, started: at(when), dur: 95000 + id.length * 1000, from: "+1416555" + num, name, reason: service || "Robocall",
      summary: summary + " (Synthetic test data.)", outcome, urgency, after: id === "mch-c15" ? 1 : 0, follow: ["Request", "Message"].includes(outcome) ? 1 : 0,
      done: id === "mch-c10" || id === "mch-c14" || id === "mch-c15" ? 0 : 1, appt, service,
      analysis: JSON.stringify({ custom_analysis_data: { caller_name: name, callback_number: "416555" + num, caller_email: email, service_requested: service, appointment_time: appt, outcome, urgency, about_money: false } }),
      inv, invAt: inv ? at(when) + 5 * 86400000 : null });
  }
});
tx();
console.log("calls added:", db.prepare("select count(*) n from calls where business_id=?").get(BIZ).n);
