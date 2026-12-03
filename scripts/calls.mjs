// Live numbers for the talk card: how many conversations my voice AI has had since launch and how fast it answers.
// Reads call metadata from Vapi and writes data/calls.json (counts and timings only, never a transcript).
//
//   VAPI_STATS_KEY=... node scripts/calls.mjs
//
// In GitHub Actions the key is the repo secret VAPI_STATS_KEY, and only this step sees it. Without a key, or when
// Vapi doesn't answer, the last numbers stay as they are, so the profile never breaks over it.
import { readFile, writeFile } from "node:fs/promises";

const KEY = process.env.VAPI_STATS_KEY;
const ASSISTANTS = { web: "565fd9e8-717f-4720-bcf1-ade6b3c61c67", phone: "9fbf9d62-fb6c-4c42-845b-2364066f9dfc" };
const SINCE = "2026-12-03T22:00:00.000Z"; // launch: my own test calls before it don't count
const out = new URL("../data/calls.json", import.meta.url);

async function calls(assistantId) {
  const r = await fetch(`https://api.vapi.ai/call?assistantId=${assistantId}&createdAtGt=${SINCE}&limit=1000`, {
    headers: { Authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`Vapi answered ${r.status}`);
  return r.json();
}

async function main() {
  if (!KEY) return console.log("calls: no VAPI_STATS_KEY, keeping the last numbers");
  const byChannel = {};
  for (const [channel, id] of Object.entries(ASSISTANTS)) byChannel[channel] = await calls(id);
  // a conversation = the caller said something (not a hang-up while connecting, not a silent test)
  const spoke = (c) => (c.messages || []).some((m) => m.role === "user");
  const talks = Object.values(byChannel).flat().filter(spoke);
  const replies = talks.map((c) => c.artifact?.performanceMetrics?.turnLatencyAverage).filter((x) => x > 0);
  const secs = (c) => (c.startedAt && c.endedAt ? (Date.parse(c.endedAt) - Date.parse(c.startedAt)) / 1000 : 0);
  const stats = {
    updated: new Date().toISOString(),
    since: SINCE,
    conversations: talks.length,
    web: byChannel.web.filter(spoke).length,
    phone: byChannel.phone.filter(spoke).length,
    minutes: Math.round(talks.reduce((n, c) => n + secs(c), 0) / 60),
    avgReplyMs: replies.length ? Math.round(replies.reduce((a, b) => a + b, 0) / replies.length) : null,
    lastCallAt: talks.map((c) => c.startedAt).filter(Boolean).sort().pop() || null,
  };
  await writeFile(out, JSON.stringify(stats, null, 1) + "\n");
  console.log(`calls: ${stats.conversations} conversations since launch (${stats.web} web, ${stats.phone} phone)`);
}

main().catch(async (e) => {
  const last = await readFile(out, "utf8").catch(() => null);
  console.log(`calls: ${e.message}; ${last ? "keeping the last numbers" : "no numbers yet"}`);
});
