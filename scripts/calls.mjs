// What my voice AI's calls produce, every 4 hours:
//  1. Live numbers for the talk card: conversations since launch and how fast it answers, into data/calls.json
//     (counts and timings only, never a transcript; this repo is public).
//  2. Leads for my CRM: every conversation where the caller left a name or an email (or, by phone, wants a
//     follow-up) goes to UMS's lead endpoint as a lead, with the call's summary.
//
//   VAPI_STATS_KEY=... UMS_LEADS_KEY=... node scripts/calls.mjs            both (every 4 h, profile.yml)
//   VAPI_STATS_KEY=... UMS_LEADS_KEY=... node scripts/calls.mjs --leads    only the calls of the last half hour, to UMS,
//                                                                          writing nothing (every 10 min, leads.yml), so a
//                                                                          new lead reaches my CRM, and its WhatsApp alert, fast
//
// In GitHub Actions both keys are repo secrets that only this step sees. Without VAPI_STATS_KEY, or when Vapi doesn't
// answer, the last numbers stay; without UMS_LEADS_KEY no leads are sent (and none are lost: the first run with
// the key sends every call since launch). Nothing about a caller is ever printed, since Action logs are public.
import { readFile, writeFile } from "node:fs/promises";

const KEY = process.env.VAPI_STATS_KEY;
const UMS_KEY = process.env.UMS_LEADS_KEY;
const UMS = process.env.UMS_URL || "https://ums.cuneihive.com";
const ASSISTANTS = { web: "565fd9e8-717f-4720-bcf1-ade6b3c61c67", phone: "9fbf9d62-fb6c-4c42-845b-2364066f9dfc" };
const SINCE = "2026-12-04T09:10:00.000Z"; // launch: my own test calls before it (tuning, booking, Arabic and Urdu) don't count
const out = new URL("../data/calls.json", import.meta.url);
const LEADS_ONLY = process.argv.includes("--leads");

async function calls(assistantId, since = SINCE) {
  const r = await fetch(`https://api.vapi.ai/call?assistantId=${assistantId}&createdAtGt=${since}&limit=1000`, {
    headers: { Authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`Vapi answered ${r.status}`);
  return r.json();
}

// a conversation = the caller said something (not a hang-up while connecting, not a silent test)
const spoke = (c) => (c.messages || []).some((m) => m.role === "user");

// UMS takes a lead at POST /api/v1/leads (an API key with crm:write) and dedupes by source + external_id, here the
// Vapi call id, so sending a call twice is harmless. Each run sends the calls that ended since the last good run,
// with two hours of overlap. Returns the time to start from next run, or the old one if anything failed.
async function sendLeads(list, from, overlap = 2 * 3600e3) {
  if (!UMS_KEY) { console.log("leads: no UMS_LEADS_KEY, not sending"); return from; }
  const start = from ? Date.parse(from) - overlap : 0;
  const ended = list.filter(([, c]) => c.status === "ended" && c.endedAt && Date.parse(c.endedAt) > start && c.analysis);
  let sent = 0, created = 0, skipped = 0, failed = 0;
  for (const [channel, c] of ended) {
    const d = c.analysis.structuredData || {};
    const phone = channel === "phone" ? c.customer?.number || "" : "";
    const wantsMore = d.followUpRequested || d.interest === "hot" || d.interest === "warm";
    if (!d.email && !d.visitorName && !(phone && wantsMore)) { skipped++; continue; }
    const body = {
      source: "github-voice-ai", external_id: c.id, our_company: "cuneihive", site: "https://github.com/MrKatha",
      name: d.visitorName || "Phone caller", email: d.email || undefined, phone: phone || undefined, company: d.company || undefined,
      message: [d.wantsBuilt && `Wants built: ${d.wantsBuilt}`, c.analysis.summary].filter(Boolean).join("\n\n").slice(0, 2000),
      custom: { channel, interest: d.interest || "unclear", follow_up_requested: d.followUpRequested ? "yes" : "no", booked_a_call: d.booked ? "yes" : "no", notes: d.notes || "", vapi_call_id: c.id },
    };
    try {
      const r = await fetch(`${UMS}/api/v1/leads`, {
        method: "POST", headers: { Authorization: `Bearer ${UMS_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
      });
      if (!r.ok) { failed++; console.log(`leads: UMS answered ${r.status}`); continue; }
      sent++;
      if ((await r.json()).data?.created) created++;
    } catch { failed++; }
  }
  console.log(`leads: ${sent} sent to UMS (${created} new), ${skipped} left no contact details, ${failed} failed`);
  return failed ? from : new Date().toISOString();
}

async function main() {
  if (!KEY) return console.log("calls: no VAPI_STATS_KEY, keeping the last numbers");
  if (LEADS_ONLY) {
    if (!UMS_KEY) return console.log("leads: no UMS_LEADS_KEY, not sending");
    const list = [];
    for (const [channel, id] of Object.entries(ASSISTANTS)) for (const c of await calls(id, new Date(Math.max(Date.parse(SINCE), Date.now() - 3 * 3600e3)).toISOString())) list.push([channel, c]);
    return void (await sendLeads(list.filter(([, c]) => spoke(c)), new Date(Date.now() - 30 * 60e3).toISOString(), 0));
  }
  const last = JSON.parse(await readFile(out, "utf8").catch(() => "{}"));
  const list = [];
  for (const [channel, id] of Object.entries(ASSISTANTS)) for (const c of await calls(id)) list.push([channel, c]);
  const talks = list.map(([, c]) => c).filter(spoke);
  const replies = talks.map((c) => c.artifact?.performanceMetrics?.turnLatencyAverage).filter((x) => x > 0);
  const secs = (c) => (c.startedAt && c.endedAt ? (Date.parse(c.endedAt) - Date.parse(c.startedAt)) / 1000 : 0);
  const stats = {
    updated: new Date().toISOString(),
    since: SINCE,
    conversations: talks.length,
    web: list.filter(([ch, c]) => ch === "web" && spoke(c)).length,
    phone: list.filter(([ch, c]) => ch === "phone" && spoke(c)).length,
    minutes: Math.round(talks.reduce((n, c) => n + secs(c), 0) / 60),
    avgReplyMs: replies.length ? Math.round(replies.reduce((a, b) => a + b, 0) / replies.length) : null,
    lastCallAt: talks.map((c) => c.startedAt).filter(Boolean).sort().pop() || null,
    leadsSentUntil: await sendLeads(list.filter(([, c]) => spoke(c)), last.leadsSentUntil || null),
  };
  await writeFile(out, JSON.stringify(stats, null, 1) + "\n");
  console.log(`calls: ${stats.conversations} conversations since launch (${stats.web} web, ${stats.phone} phone)`);
}

main().catch(async (e) => {
  const last = await readFile(out, "utf8").catch(() => null);
  console.log(`calls: ${e.message}; ${last ? "keeping the last numbers" : "no numbers yet"}`);
});
