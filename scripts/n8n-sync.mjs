// Copies the showcase workflows out of my n8n as a bare skeleton: which nodes, where they sit, how they connect.
// Nothing that makes a workflow work leaves n8n: no prompts, code, URLs, sheet ids, credentials, webhook paths,
// notes or pinned data, and any node name that looks like an address, a domain or a client is replaced by its type.
// What is written (data/workflows/*.json) is public: build.mjs draws the profile's showcase from it and
// mrkatha.github.io/workflows/ opens it in n8n's own preview canvas.
//
//   N8N_URL=https://<my n8n> N8N_API_KEY=... N8N_SYNC_DENY="word,word" node scripts/n8n-sync.mjs
// Both from the UMS vault (Mr Katha, company-wide, n8n public API); N8N_SYNC_DENY lists client names that must never
// show (kept out of this public repo; the list is in UMS memory). Without a key it does nothing, so the daily build
// keeps the copies already in the repo. It prints every name it replaced: read them before committing.
import fs from "node:fs";

// The workflows shown, in order. id = the workflow in n8n; case = its case study on msa.cuneihive.com.
const SHOWCASE = [
  {
    id: "NNnvjuhdjzLdPIi3", slug: "linkedin-growth-engine", kind: "SOCIAL AUTOMATION", case: "linkedin-automation-",
    title: "Autonomous LinkedIn growth engine",
    how: "Turns the news into posts with AI, asks me to approve them on Discord, publishes on a schedule, and likes and comments every 30 minutes, paced like a person.",
  },
  {
    id: "mGPppZIpIJFNnT1H", slug: "outbound-ai-calling", kind: "VOICE AI", case: "compliant-high-volume-outbound-ai-calling-architecture",
    title: "High-volume outbound AI calling",
    how: "Spreads calls across several voice AI accounts, waits for each call to end, has AI read the summary, and logs every outcome.",
  },
  {
    id: "7GsiH30CvzQ2l861", slug: "whatsapp-assistant", kind: "AI ASSISTANT",
    title: "WhatsApp AI assistant",
    how: "Answers WhatsApp messages with an AI agent that has memory, contact search and a document knowledge base, books meetings and sends the reminders.",
  },
  {
    id: "9IG4rHXTXCHkQASM", slug: "crypto-intelligence", kind: "MULTI-AGENT AI", case: "immutable-crypto-knowledge-topic-generator",
    title: "Crypto market intelligence",
    how: "Ten specialist AI agents each read one market or news source, then one agent weighs what matters and posts the briefing to Discord.",
  },
];

// names never shown, whatever node they sit on: clients (from N8N_SYNC_DENY), and anything that says where a login sits
const DENY = [/cred[ie]a?ntial|password|passwd|token|secret|api[ _-]?key/i,
  ...(process.env.N8N_SYNC_DENY || "").split(",").map((w) => w.trim().toLowerCase()).filter(Boolean)];
const denied = (name) => DENY.some((d) => (typeof d === "string" ? name.toLowerCase().includes(d) : d.test(name)));
const RISKY = /@|https?:|www\.|\.(com|io|ai|net|org|co|so|info|app|dev|pk|uk|site)\b|\+?\d[\d\s()-]{6,}\d/i;
// the only settings kept, because they decide a node's inputs and outputs (and so where its lines attach)
const KEEP = ["resource", "operation", "mode", "numberInputs", "numberOutputs", "hasOutputParser", "needsFallback", "agent"];
// how n8n names its own nodes, for the apps line and for replaced names
const APPS = {
  supabase: "Supabase", postgres: "Postgres", googleSheets: "Google Sheets", googleSheetsTrigger: "Google Sheets",
  discord: "Discord", telegram: "Telegram", telegramTrigger: "Telegram", slack: "Slack", gmail: "Gmail",
  openAi: "OpenAI", lmChatOpenAi: "OpenAI", embeddingsOpenAi: "OpenAI", googleGemini: "Gemini", lmChatGoogleGemini: "Gemini",
  embeddingsGoogleGemini: "Gemini", lmChatGroq: "Groq", lmChatAnthropic: "Claude", anthropic: "Claude",
  vectorStorePinecone: "Pinecone", rssFeedRead: "RSS", rssFeedReadTrigger: "RSS", awsS3: "AWS S3", tavily: "Tavily",
  whatsApp: "WhatsApp", whatsAppTrigger: "WhatsApp", airtable: "Airtable", notion: "Notion", hubspot: "HubSpot",
};
const short = (type) => type.split(".").pop();
const label = (type) => APPS[short(type)] || short(type).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

export function sanitize(wf, meta) {
  const used = new Set(), rename = {}, replaced = [];
  const unique = (base) => { let n = base, i = 1; while (used.has(n)) n = `${base} ${++i}`; used.add(n); return n; };
  const nodes = [];
  for (const n of wf.nodes) {
    if (n.type.endsWith("stickyNote")) continue;
    const safe = !RISKY.test(n.name) && !denied(n.name);
    rename[n.name] = unique(safe ? n.name : label(n.type));
    if (!safe) replaced.push(`${label(n.type)} (was a name with an address, a client or a login in it)`);
  }
  for (const n of wf.nodes) {
    if (n.type.endsWith("stickyNote")) {
      // section labels only: the first line, if it is a short heading and says nothing private
      const head = String(n.parameters?.content || "").split("\n")[0].replace(/^#+\s*/, "").trim();
      if (!head || head.length > 40 || RISKY.test(head) || denied(head)) continue;
      const p = n.parameters;
      nodes.push({ id: `s${nodes.length}`, name: unique(`Note ${nodes.length}`), type: n.type, typeVersion: n.typeVersion, position: n.position,
        parameters: { content: `## ${head}`, height: p.height, width: p.width, ...(p.color ? { color: p.color } : {}) } });
      continue;
    }
    const p = n.parameters || {}, parameters = {};
    for (const k of KEEP) if (typeof p[k] === "string" || typeof p[k] === "number" || typeof p[k] === "boolean") parameters[k] = p[k];
    // a switch has one output per rule: keep how many rules, not what they test
    if (Array.isArray(p.rules?.values)) parameters.rules = { values: p.rules.values.map(() => ({})) };
    if (p.options?.fallbackOutput !== undefined) parameters.options = { fallbackOutput: p.options.fallbackOutput };
    nodes.push({
      id: `n${nodes.length}`, name: rename[n.name], type: n.type, typeVersion: n.typeVersion, position: n.position, parameters,
      ...(n.onError ? { onError: n.onError } : {}), ...(n.disabled ? { disabled: true } : {}),
    });
  }
  const connections = {};
  for (const [src, outs] of Object.entries(wf.connections || {})) {
    if (!rename[src]) continue;
    connections[rename[src]] = Object.fromEntries(Object.entries(outs).map(([kind, lists]) =>
      [kind, lists.map((list) => (list || []).filter((c) => rename[c.node]).map((c) => ({ node: rename[c.node], type: c.type, index: c.index })))]));
  }
  const real = nodes.filter((n) => !n.type.endsWith("stickyNote"));
  const apps = [...new Set(real.map((n) => APPS[short(n.type)]).filter(Boolean))];
  const ai = real.filter((n) => /\.(agent|chainLlm|openAi|googleGemini|anthropic)$|lmChat/i.test(n.type)).length;
  if (replaced.length) console.log(`n8n-sync: ${meta.slug}: replaced ${replaced.length} node names: ${[...new Set(replaced.map((r) => r.split(" (")[0]))].join(", ")}`);
  return { slug: meta.slug, kind: meta.kind, title: meta.title, how: meta.how, case: meta.case || null,
    stats: { nodes: real.length, ai, apps }, nodes, connections };
}

async function main() {
  const key = process.env.N8N_API_KEY;
  if (!key) { console.log("n8n-sync: no N8N_API_KEY, keeping the copies in data/workflows"); return; }
  if (!process.env.N8N_URL) { console.log("n8n-sync: set N8N_URL to the n8n address"); return; }
  const base = process.env.N8N_URL.replace(/\/+$/, "").replace(/\/api\/v1$/, "");
  fs.mkdirSync("data/workflows", { recursive: true });
  const index = [];
  for (const meta of SHOWCASE) {
    const res = await fetch(`${base}/api/v1/workflows/${meta.id}`, { headers: { "X-N8N-API-KEY": key, accept: "application/json" } });
    if (!res.ok) { console.log(`n8n-sync: ${meta.slug} HTTP ${res.status}, keeping the old copy`); continue; }
    const out = sanitize(await res.json(), meta);
    fs.writeFileSync(`data/workflows/${meta.slug}.json`, JSON.stringify(out, null, 1) + "\n");
    index.push({ slug: out.slug, kind: out.kind, title: out.title, how: out.how, case: out.case, stats: out.stats });
    console.log(`n8n-sync: ${meta.slug} ${out.stats.nodes} nodes`);
  }
  if (index.length === SHOWCASE.length) fs.writeFileSync("data/workflows/index.json", JSON.stringify(index, null, 1) + "\n");
}
if (process.argv[1]?.endsWith("n8n-sync.mjs")) await main();
