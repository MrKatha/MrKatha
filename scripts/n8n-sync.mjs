// Copies the showcase workflows out of my n8n as a bare skeleton: which nodes, where they sit, how they connect.
// Nothing that makes a workflow work leaves n8n: no prompts, code, URLs, sheet ids, credentials, webhook paths,
// notes or pinned data, and any node name that looks like an address, a domain or a client is replaced by its type.
// What is written (data/workflows/*.json) is public: build.mjs draws the profile's showcase from it and
// mrkatha.github.io/workflows/ opens it in n8n's own preview canvas.
//
//   N8N_URL=https://<my n8n> N8N_API_KEY=... N8N_SYNC_DENY="word,word" node scripts/n8n-sync.mjs
// Locally from the UMS vault (Mr Katha, company-wide, the n8n entry); in GitHub Actions from the repo's
// secrets of the same names, every day. N8N_SYNC_DENY lists client names that must never show (kept out of this
// public repo; the list is in UMS memory). Without a key it does nothing, so the build keeps the copies in the repo.
// It prints every name it replaced. Each workflow gets a "rev" (a hash of its skeleton): n8n-capture.mjs redraws only
// the ones whose rev changed.
//
// What is shown: the list below, then any other workflow tagged "showcase" in n8n (its name as the title and a
// one-line summary made from its nodes), so a new workflow joins by tagging it. featured = in the profile's panel.
import crypto from "node:crypto";
import fs from "node:fs";

// The workflows shown, in order. id = the workflow in n8n; case = its case study on msa.cuneihive.com.
const SHOWCASE = [
  {
    id: "NNnvjuhdjzLdPIi3", slug: "linkedin-growth-engine", kind: "SOCIAL AUTOMATION", case: "linkedin-automation-", featured: true,
    title: "Autonomous LinkedIn growth engine",
    how: "Turns the news into posts with AI, asks me to approve them on Discord, publishes on a schedule, and likes and comments every 30 minutes, paced like a person.",
  },
  {
    id: "mGPppZIpIJFNnT1H", slug: "outbound-ai-calling", kind: "VOICE AI", case: "compliant-high-volume-outbound-ai-calling-architecture", featured: true,
    title: "High-volume outbound AI calling",
    how: "Spreads calls across several voice AI accounts, waits for each call to end, has AI read the summary, and logs every outcome.",
  },
  {
    id: "7GsiH30CvzQ2l861", slug: "whatsapp-assistant", kind: "AI ASSISTANT", featured: true,
    title: "WhatsApp AI assistant",
    how: "Answers WhatsApp messages with an AI agent that has memory, contact search and a document knowledge base, books meetings and sends the reminders.",
  },
  {
    id: "9IG4rHXTXCHkQASM", slug: "crypto-intelligence", kind: "MULTI-AGENT AI", case: "immutable-crypto-knowledge-topic-generator", featured: true,
    title: "Crypto market intelligence",
    how: "Ten specialist AI agents each read one market or news source, then one agent weighs what matters and posts the briefing to Discord.",
  },
  {
    id: "fygcpW89ra78Tr1W", slug: "email-triage", kind: "AI AGENTS + RAG", featured: true,
    title: "AI email triage and replies",
    how: "Sorts every email into meetings, support, leads and jobs. AI agents answer from a Pinecone knowledge base, meeting requests get times from my calendar, and important mail pings me on Discord.",
  },
  {
    id: "ET8N7DMpHUQOiOxc", slug: "ai-hiring-platform", kind: "AI HIRING", featured: true,
    title: "AI hiring platform backend",
    how: "Takes applications from a hiring site, reads each CV, has AI agents score candidates against the job and analyse their video answers, and emails every candidate the next step.",
  },
  {
    id: "vYAElw1CabTGJjud", slug: "social-media-strategist", kind: "SOCIAL AUTOMATION",
    title: "AI social media strategist",
    how: "Scrapes a company's and its top five competitors' Facebook, Instagram, LinkedIn and TikTok, turns that into a strategy and a content calendar with AI, generates posts with images and video, and publishes them from an app.",
  },
  {
    id: "7RfJjp468kXEc6yQ", slug: "ai-recruitment", kind: "AI HIRING",
    title: "AI recruitment over WhatsApp",
    how: "Reads incoming CVs, scores each one like an ATS, invites the qualified people to a final interview and schedules it over WhatsApp and email.",
  },
  {
    id: "sRAYrFEAmLRt6e3E", slug: "ai-calling-erp", kind: "VOICE AI",
    title: "AI calls that book meetings into an ERP",
    how: "Takes pending customers from the ERP, fits calls into the free slots, has a voice AI call each one, reads the summary with AI when the call ends, and sends the booked meeting back.",
  },
  {
    id: "8nierQ55xcTE6y10", slug: "linkedin-engagement", kind: "SOCIAL AUTOMATION",
    title: "LinkedIn engagement loop",
    how: "Every 30 minutes reads my feed, likes posts with human pauses in between, recovers the ones that fail, and writes a relevant comment with AI before cooling down.",
  },
  {
    id: "jS8hqmGxZvJtdhnf", slug: "ai-media-generation", kind: "GENERATIVE AI",
    title: "AI image and video generation API",
    how: "One webhook runs five generation modes on rented GPUs (ComfyUI on RunPod): text or image to image with Flux and Z-Image, and text or image to video with Wan 2.2 and an ElevenLabs voice.",
  },
  {
    id: "T17w5EJCPNnHGLcM", slug: "youtube-content-engine", kind: "GENERATIVE AI",
    title: "Blog and video to a new YouTube script",
    how: "Takes a competitor's YouTube video or a set of blog posts, pulls the transcript or text, has Claude and OpenAI write a new script, voices it with ElevenLabs and saves it all to Google Drive.",
  },
  {
    id: "kV3uCtEegkWALx36", slug: "maps-lead-scraper", kind: "LEAD GENERATION",
    title: "Google Maps lead scraper",
    how: "Runs a Google Maps search through Apify on request, drops the businesses already in the sheet and appends the new leads, spread over three scraper accounts.",
  },
  {
    id: "zKlDXFRkFG3rDJwe", slug: "ai-data-pipeline", kind: "DATA + AI",
    title: "High-volume AI data pipeline",
    how: "Picks up pending report rows in batches of 50, cleans dates and amounts in code, has an AI agent with structured output fix the messy rows, and uploads the result to AWS S3.",
  },
  {
    id: "i0ClmKe9cQdr1Te0", slug: "property-listing-finder", kind: "DATA + AI",
    title: "Property listing finder",
    how: "On a schedule scrapes two property portals page by page, filters the listings by keyword, has AI judge each one, and adds only the new ones to a sheet.",
  },
];
const TAG = "showcase";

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
  discord: "Discord", telegram: "Telegram", telegramTrigger: "Telegram", slack: "Slack", gmail: "Gmail", emailSend: "Email",
  openAi: "OpenAI", lmChatOpenAi: "OpenAI", embeddingsOpenAi: "OpenAI", googleGemini: "Gemini", lmChatGoogleGemini: "Gemini",
  embeddingsGoogleGemini: "Gemini", lmChatGroq: "Groq", lmChatAnthropic: "Claude", anthropic: "Claude",
  vectorStorePinecone: "Pinecone", rssFeedRead: "RSS", rssFeedReadTrigger: "RSS", awsS3: "AWS S3", tavily: "Tavily",
  whatsApp: "WhatsApp", whatsAppTrigger: "WhatsApp", airtable: "Airtable", notion: "Notion", hubspot: "HubSpot",
  facebookGraphApi: "Facebook", linkedIn: "LinkedIn", googleDrive: "Google Drive", googleCalendar: "Google Calendar",
  elevenLabs: "ElevenLabs", apify: "Apify", pdfVector: "PDF Vector", supadata: "Supadata", serpApi: "SerpApi",
  shopify: "Shopify", shopifyTrigger: "Shopify", twilio: "Twilio", twilioTrigger: "Twilio",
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
    if (!safe) replaced.push(label(n.type));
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
  if (replaced.length) console.log(`n8n-sync: ${meta.slug}: replaced ${replaced.length} node names with their type (${[...new Set(replaced)].join(", ")})`);
  const rev = crypto.createHash("sha1").update(JSON.stringify({ nodes, connections })).digest("hex").slice(0, 12);
  return { slug: meta.slug, kind: meta.kind, title: meta.title, how: meta.how, case: meta.case || null, featured: !!meta.featured, rev,
    stats: { nodes: real.length, ai, apps }, nodes, connections };
}

// for a workflow that joined by tag: a title and a one-line summary from what it is made of
function autoMeta(w) {
  const real = w.nodes.filter((n) => !n.type.endsWith("stickyNote"));
  const types = real.map((n) => short(n.type));
  const start = types.some((t) => /schedule|cron/i.test(t)) ? "On a schedule" : types.some((t) => /webhook/i.test(t)) ? "From a webhook"
    : types.some((t) => /chatTrigger/.test(t)) ? "From a chat" : types.some((t) => /formTrigger/.test(t)) ? "From a form" : "On demand";
  const apps = [...new Set(real.map((n) => APPS[short(n.type)]).filter(Boolean))].slice(0, 4);
  const agents = types.filter((t) => /^(agent|chainLlm)$/.test(t)).length;
  const slug = w.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || w.id.toLowerCase();
  const safeName = !RISKY.test(w.name) && !denied(w.name);
  return { id: w.id, slug: safeName ? slug : `workflow-${w.id.toLowerCase()}`, kind: agents ? "AI AUTOMATION" : "AUTOMATION",
    title: safeName ? w.name : "n8n workflow",
    how: `${start}, ${real.length} steps${agents ? `, ${agents} AI agent${agents > 1 ? "s" : ""}` : ""}${apps.length ? `, working with ${apps.join(", ")}` : ""}.` };
}

async function main() {
  const key = process.env.N8N_API_KEY;
  if (!key) { console.log("n8n-sync: no N8N_API_KEY, keeping the copies in data/workflows"); return; }
  if (!process.env.N8N_URL) { console.log("n8n-sync: set N8N_URL to the n8n address"); return; }
  const base = process.env.N8N_URL.replace(/\/+$/, "").replace(/\/api\/v1$/, "");
  const get = async (path) => { const r = await fetch(`${base}/api/v1${path}`, { headers: { "X-N8N-API-KEY": key, accept: "application/json" } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
  fs.mkdirSync("data/workflows", { recursive: true });
  let old = [];
  try { old = JSON.parse(fs.readFileSync("data/workflows/index.json", "utf8")); } catch {}
  const list = [...SHOWCASE];
  try { // workflows tagged "showcase" that are not in the list yet
    const tagged = await get(`/workflows?tags=${TAG}&limit=250`);
    for (const w of tagged.data || []) if (!w.isArchived && !list.some((m) => m.id === w.id)) list.push(autoMeta(w));
  } catch (e) { console.log(`n8n-sync: could not read the "${TAG}" tag (${e.message}); showing the list only`); }
  const index = [];
  for (const meta of list) {
    let out;
    try { out = sanitize(await get(`/workflows/${meta.id}`), meta); } catch (e) {
      // n8n unreachable or the workflow gone: keep what the repo already shows for it
      const keep = old.find((o) => o.slug === meta.slug);
      console.log(`n8n-sync: ${meta.slug}: ${e.message}, ${keep ? "keeping the old copy" : "skipped"}`);
      if (keep) index.push(keep);
      continue;
    }
    fs.writeFileSync(`data/workflows/${meta.slug}.json`, JSON.stringify(out, null, 1) + "\n");
    index.push({ slug: out.slug, kind: out.kind, title: out.title, how: out.how, case: out.case, featured: out.featured, rev: out.rev, stats: out.stats });
    console.log(`n8n-sync: ${meta.slug} ${out.stats.nodes} nodes, rev ${out.rev}`);
  }
  fs.writeFileSync("data/workflows/index.json", JSON.stringify(index, null, 1) + "\n");
}
if (process.argv[1]?.endsWith("n8n-sync.mjs")) await main();
