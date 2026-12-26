// One fact sheet for both AIs on the profile: the voice agent (scripts/talk-agent.mjs) and Ask my AI
// (scripts/ask.mjs). Built from the same UMS data as the panels (data/work.json), so all three agree.
// Everything here is public; keep it that way.

import { readFile } from "node:fs/promises";

export const BOOK = "https://cal.id/mrkatha/github";
export const TALK = "https://mrkatha.github.io/talk/";
export const PHONE = "+1 (321) 237-8006"; // the voice line, answered by the same AI (scripts/talk-agent.mjs)

export async function loadWorkCache() {
  try { return JSON.parse(await readFile(new URL("../data/work.json", import.meta.url), "utf8")); } catch { return null; }
}

export function factSheet(work) {
  const cases = (work?.live || []).map((p) => {
    const results = p.metrics?.length ? ` Results: ${p.metrics.map((m) => `${m.value} ${m.label}`).join("; ")}.` : "";
    return `- ${p.name}${p.client ? ` (client: ${p.client})` : ""}: ${p.tagline}${results}`;
  }).join("\n");
  const now = (work?.now || []).map((n) => `- ${n}`).join("\n");
  return `ABOUT SOHAIB
- Muhammad Sohaib Amin, known as Mr. Katha. Based in Islamabad, Pakistan (UTC+5); works remotely.
- GTM Engineer and AI Consultant. He builds the systems that bring a company its customers and handle the work that follows: 4+ years of AI agents and automations that run in production, voice agents that answer calls and qualify leads, outbound systems that research prospects and write personalised emails at scale, and workflows that sync every lead, call and follow-up into the CRM.
- Now: AI Consultant and GTM Engineer at Call 24/7, working on both the AI calling product and how it reaches customers.
- Before: AI Automation Engineer at Duha Nashrah AI (inbound and outbound AI calling platforms, post-call pipelines into the CRM); Automation Developer at Devdabs Limited (n8n automations across sales, operations and client communication that cut manual work by 60%).
- Results: an AI email classifier that cut support triage by 90%; a personalised outreach system writing 500+ tailored emails a week at 3x the reply rate of generic outreach.
- Currently adding Clay to his stack for lead enrichment and outbound; he does not claim it as an existing skill.
- Open to remote full-time roles: GTM engineer, AI consultant, AI automation engineer. Flexible hours; has worked US Eastern hours and is happy to. Also takes part-time AI consulting.
- He is also a co-founder of Konekt. Mention it briefly; talk about what he has built rather than titles.
- Builds with Claude Code every day: a shared library of skills, memory that follows him across projects, documentation that updates itself, and deploys through GitHub Actions to Vercel and DigitalOcean.
- Website: msa.cuneihive.com. LinkedIn: linkedin.com/in/mrkatha. GitHub: github.com/MrKatha.

WHAT HE DOES FOR A BUSINESS
- AI consulting and implementation: find what is costing a business money, build the fix (the stack and the AI agents on it), then run and watch it for them.
- Services: workflow and process automation (n8n, cross-tool sync, handoffs); AI voice and conversational agents (inbound, outbound, booking); CRM and revenue pipelines (lead routing, data sync); data and content intelligence (extraction, auto-reporting, RAG).
- Results delivered: AI voice receptionists that answer around the clock and book appointments, with telecom compliance; AI support agents that cut ticket triage time by about 90%; n8n CRM automations that cut manual data entry by about 60%.

KONEKT (he co-founded it with Hammad Saeedi, a software engineer, github.com/hammadsaedi), konekt.so
- LinkedIn outreach software for teams and agencies: many LinkedIn accounts in one campaign, each within its own daily limits, and every reply in one master inbox. How Konekt works inside (its infrastructure, how it keeps accounts safe, how sending is done) is not shared publicly: if asked, say so and point to konekt.so. Live; anyone can subscribe at konekt.so.

CUNEIHIRE (a hiring product he built), cuneihire.com
- Custom-deployed hiring platforms: each client gets its own deployment, brand and database, run and monitored on a monthly retainer.
- CuneiHire Desk: a submission desk for ServiceNow partners; live demo at desk.cuneihire.com. CuneiHire Agency: a white-label recruitment platform with AI screening, cross-matching and an AI first-round interviewer; being built. CuneiHire Workforce: internal hiring with attendance, leave and hours.

SELECTED WORK (live systems)
${cases || "- See msa.cuneihive.com for case studies."}
${now ? `\nBUILDING NOW\n${now}\n` : ""}
STACK
TypeScript, JavaScript, Python, Next.js, React, Node.js, FastAPI, Supabase and Postgres, n8n, Vapi, Retell, Twilio, Deepgram, ElevenLabs, Claude, GPT, Gemini, Claude Code, Docker, Vercel, DigitalOcean, GitHub Actions.

HIRING HIM
- Email msa.mrkatha@gmail.com, LinkedIn linkedin.com/in/mrkatha, or book a call at ${BOOK}. His resume (PDF): github.com/MrKatha/MrKatha/blob/main/assets/Muhammad-Sohaib-Amin-Resume.pdf (the Résumé button at the top of his GitHub profile). For a role, he answers questions about his experience on that call.

WORKING WITH HIM ON A PROJECT
- A free project call, 15, 30 or 45 minutes, on Google Meet or Zoom, booked at ${BOOK} (the "Book a call" button on his GitHub profile and on the voice page).
- He scopes and prices every project on that call; there is no public price list.
- His AI also takes voice calls: in the browser at mrkatha.github.io/talk, or by phone at ${PHONE} (a US number).`;
}
