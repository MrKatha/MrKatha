// Every Monday: a LinkedIn post about what I shipped last week, as a DRAFT in my UMS LinkedIn queue. Nothing is
// posted: I read it, edit it and approve it in UMS (or delete it).
//
//   GITHUB_TOKEN=... ANTHROPIC_API_KEY=... UMS_LINKEDIN_KEY=... node scripts/linkedin-week.mjs [--dry-run]
//
// Code does the gathering: my public commits of the last seven days (subject and body, chores and merges dropped),
// the live case studies and what I am building now. Claude Haiku 5.5 only writes the post from that, in one call.
// A quiet week (fewer than three commits) gets no draft. UMS_LINKEDIN_KEY is a UMS agent key with LinkedIn write
// access (AI Control Tower > agent keys); without it, or with --dry-run, the draft is printed instead of sent.
import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";

const LOGIN = "MrKatha";
const UMS = process.env.UMS_URL || "https://ums.cuneihive.com";
const ME = "urn:li:person:heME_Yp9kf"; // my own LinkedIn profile, as UMS knows it (linkedin.status)
const DRY = process.argv.includes("--dry-run") || !process.env.UMS_LINKEDIN_KEY;
const MIN_COMMITS = 3;

async function gh(url) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`GitHub answered ${r.status} for ${new URL(url).pathname}`);
  return r.json();
}

// last week's commits, oldest first: "repo: subject" plus the first lines of the body
async function lastWeek() {
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const repos = (await gh(`https://api.github.com/users/${LOGIN}/repos?type=owner&sort=pushed&per_page=30`)).filter((r) => !r.fork && !r.private && r.pushed_at > since);
  const out = [];
  for (const r of repos.slice(0, 8)) {
    for (const c of await gh(`https://api.github.com/repos/${r.full_name}/commits?author=${LOGIN}&since=${since}&per_page=100`)) {
      const [subject, ...body] = String(c.commit?.message || "").split("\n");
      if (!subject.trim() || /^(chore|merge)\b/i.test(subject)) continue;
      const detail = body.filter((l) => l.trim() && !/^co-authored-by:/i.test(l)).join("\n").slice(0, 700);
      out.push({ at: c.commit?.author?.date || "", text: `${r.name}: ${subject.trim()}${detail ? `\n${detail}` : ""}` });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at)).map((c) => c.text);
}

const RULES = `You write LinkedIn posts for Muhammad Sohaib Amin (Sohaib), AI Implementation Engineer & Solution Consultant, founder of Cuneihive (AI automation for businesses) and CuneiHire, co-founder of Konekt (konekt.so). He builds with Claude Code as his partner and is open about it.

Write one post, in his voice, about what he shipped last week, from the commits given. Rules:
- First person, plain and concrete, like a builder telling peers what he made and what he learned. No hype, no buzzwords, no "game changer", no "excited to announce", never "vibe coder" or "I build anything".
- A first line that makes a business owner stop scrolling. Then the one or two things that matter most from the week, what each does for the person using it, and one honest lesson or decision behind it.
- 120 to 220 words, short paragraphs, plain text only: no markdown, no bullet symbols, no emojis, no em dashes.
- Only what the commits say. Never invent numbers, clients or results. Never say Konekt was built with Claude Code.
- Never describe how Konekt works inside: no infrastructure, IP addresses, proxies, account-safety or sending mechanics.
- End with an invitation to see it at github.com/MrKatha, then at most three hashtags on the last line.
Answer with the post text only.`;

async function main() {
  const commits = await lastWeek();
  if (commits.length < MIN_COMMITS) return console.log(`linkedin: ${commits.length} commits last week, a quiet week, no draft`);
  const work = JSON.parse(await readFile(new URL("../data/work.json", import.meta.url), "utf8").catch(() => "{}"));
  const material = [
    `<commits count="${commits.length}">\n${commits.join("\n\n").slice(0, 9000)}\n</commits>`,
    work.now?.length ? `<building_now>${work.now.join("; ")}</building_now>` : "",
    work.live?.length ? `<live_case_studies>${work.live.map((p) => `${p.name} (${p.tagline})`).join("; ")}</live_case_studies>` : "",
  ].filter(Boolean).join("\n");

  const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
    defaultHeaders: process.env.ANTHROPIC_WORKSPACE_ID ? { "anthropic-workspace-id": process.env.ANTHROPIC_WORKSPACE_ID } : {},
  });
  const msg = await client.messages.create({
    model: "claude-haiku-5-5",
    max_tokens: 2048,
    output_config: { effort: "low" },
    system: RULES,
    messages: [{ role: "user", content: material }],
  });
  console.log(`linkedin: ${commits.length} commits, ${msg.usage.input_tokens} in, ${msg.usage.output_tokens} out, stop ${msg.stop_reason}`);
  if (msg.stop_reason === "refusal") return console.log("linkedin: no post (refused)");
  // what LinkedIn shows as typed: no markdown, and no em dashes (my house rule)
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim()
    .replace(/\*\*|__|^#{1,6}\s+/gm, "").replace(/\s*—\s*/g, ", ").slice(0, 2900);
  if (!text) return console.log("linkedin: empty answer, no draft");

  if (DRY) return console.log(`linkedin: draft (not sent${process.env.UMS_LINKEDIN_KEY ? ", dry run" : ", no UMS_LINKEDIN_KEY"}):\n\n${text}`);
  const r = await fetch(`${UMS}/api/v1/tools/linkedin.posts.draft`, {
    method: "POST", headers: { Authorization: `Bearer ${process.env.UMS_LINKEDIN_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ targetUrn: ME, text }), signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.log(`linkedin: UMS answered ${r.status}: ${JSON.stringify(j).slice(0, 200)}`); process.exitCode = 1; return; }
  console.log(`linkedin: draft ${j.data?.id || j.id || ""} is in the UMS queue, waiting for approval`);
}

main().catch((e) => { console.log(`linkedin: ${e.message}`); process.exitCode = 1; });
