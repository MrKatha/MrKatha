// Builds every SVG on the profile, in a dark and a light version.
//
//   GH_TOKEN=$(gh auth token) node scripts/build.mjs   full run, as the profile owner (private stats too)
//   GITHUB_TOKEN=... node scripts/build.mjs             daily run in GitHub Actions (public data; private
//                                                       numbers are kept from data/stats.json)
//
// No dependencies: Node 20+ only. Output goes to assets/*.svg and data/stats.json.

import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";

const LOGIN = process.env.PROFILE_LOGIN || "MrKatha";
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const root = new URL("../", import.meta.url);
const at = (p) => new URL(p, root);

// ---------------------------------------------------------------- design tokens
// One accent (Claude orange) on a monochrome base. Contrast checked: fg/bg >= 15:1,
// fg2/bg >= 7:1, accentText/bg >= 5:1 in both themes.
const THEMES = {
  dark: {
    bg: "#0A0A0A", surface: "#121212", fg: "#EDEDED", fg2: "#A3A3A3", fg3: "#5C5C5C",
    line: "#262626", accent: "#D97757", accentText: "#D97757", onAccent: "#0A0A0A",
    levels: ["#1C1C1C", "#3D3D3D", "#6E6E6E", "#A8A8A8", "#EDEDED"],
  },
  light: {
    bg: "#FAFAFA", surface: "#FFFFFF", fg: "#0A0A0A", fg2: "#525252", fg3: "#A3A3A3",
    line: "#E5E5E5", accent: "#D97757", accentText: "#A8502F", onAccent: "#0A0A0A",
    levels: ["#E8E8E8", "#C4C4C4", "#8F8F8F", "#525252", "#0A0A0A"],
  },
};
const W = 840; // every panel shares one width so the column lines up
const EASE = "0.4 0 0.2 1"; // standard curve
const EASE_IN = "0 0 0.2 1"; // entering curve

// ---------------------------------------------------------------- content
const PROFILE = {
  name: ["Muhammad", "Sohaib Amin"],
  handle: "MR. KATHA",
  role: ["GTM Engineer", "& AI Consultant"],
  phrases: [
    "{N} AI systems running in production",
    "voice agents that answer, qualify, book",
    "outbound that writes 500+ emails a week",
    "every lead and call synced to the CRM",
    "open to remote roles, flexible hours",
  ],
  web: "msa.cuneihive.com",
};
const STACK = [
  ["typescript", "TypeScript"], ["javascript", "JavaScript"], ["python", "Python"], ["nextdotjs", "Next.js"],
  ["react", "React"], ["nodedotjs", "Node.js"], ["tailwindcss", "Tailwind"], ["fastapi", "FastAPI"],
  ["supabase", "Supabase"], ["postgresql", "Postgres"], ["claude", "Claude Code"], ["anthropic", "Claude API"],
  ["n8n", "n8n"], ["elevenlabs", "ElevenLabs"], ["twilio", "Twilio"], ["deepgram", "Deepgram"],
  ["docker", "Docker"], ["vercel", "Vercel"], ["digitalocean", "DigitalOcean"], ["githubactions", "Actions"],
];
const LINKS = [
  { id: "resume", label: "Résumé", primary: true },
  { id: "linkedin", label: "LinkedIn" },
  { id: "email", label: "Email me" },
  { id: "website", label: "Website" },
];
// Cal ID event type made for visitors from GitHub (hidden on the public Cal ID page)
// the voice line: a phone number answered by the same AI as the talk page (set up by scripts/talk-agent.mjs)
const PHONE = "+1 (321) 237-8006";
const EMAIL = "msa.mrkatha@gmail.com";
const CAL = { eventTypeId: 126870, url: "https://cal.id/mrkatha/github", short: "cal.id/mrkatha/github" };
// companies whose UMS projects may appear here (client companies only with his word)
const OWN = new Set(["cuneihive", "cuneihire", "mr-katha", "konekt"]);

// ---------------------------------------------------------------- helpers
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n) => Number(n).toLocaleString("en-US");
const r1 = (n) => Math.round(n * 10) / 10;
const FONT = { I: "", M: "" };

// frame: draw the panel as a box (terminal windows and small cards); everything else sits straight on the page
function svg(width, height, t, body, { title, extraCss = "", fonts = "IM", frame = false, top = 0 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height - top}" viewBox="0 ${top} ${width} ${height - top}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<style>
${[...fonts].map((f) => FONT[f]).join("\n")}
.s{font-family:I,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
.m{font-family:M,ui-monospace,Consolas,Menlo,monospace}
.e{animation:in .3s cubic-bezier(${EASE_IN.split(" ").join(",")}) both}
@keyframes in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.f{animation:fade .3s cubic-bezier(${EASE_IN.split(" ").join(",")}) both}
@keyframes fade{from{opacity:0}to{opacity:1}}
.pulse{animation:pulse 1.6s cubic-bezier(${EASE.split(" ").join(",")}) infinite alternate}
@keyframes pulse{from{opacity:1}to{opacity:.35}}
${extraCss}
@media (prefers-reduced-motion:reduce){.e,.f,.g,.pulse{animation:none!important}}
</style>
${frame ? `<rect width="${width}" height="${height}" rx="16" fill="${t.bg}"/>
<rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="15.5" fill="none" stroke="${t.line}"/>` : ""}
${body}
</svg>
`;
}
const delay = (ms) => `style="animation-delay:${ms}ms"`;
const text = (x, y, s, cls, attrs = "") => `<text x="${x}" y="${y}" class="${cls}" ${attrs}>${esc(s)}</text>`;

// ---------------------------------------------------------------- data
async function gql(query, variables = {}, attempt = 1) {
  let res;
  try {
    res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json", "User-Agent": "profile-build" },
      body: JSON.stringify({ query, variables }),
    });
  } catch (e) {
    if (attempt >= 2) throw e; // one retry after a pause, then fail fast
    await new Promise((r) => setTimeout(r, 3000));
    return gql(query, variables, attempt + 1);
  }
  const json = await res.json();
  if (json.errors || !json.data) throw new Error(JSON.stringify(json.errors || json));
  return json.data;
}

async function loadStats() {
  const cached = JSON.parse(await readFile(at("data/stats.json"), "utf8").catch(() => "{}"));
  if (!TOKEN) { console.log("no token: using cached stats"); return cached; }

  let viewer = "";
  try { viewer = (await gql("{ viewer { login } }")).viewer.login; } catch { /* app tokens may not have a viewer */ }
  const owner = viewer.toLowerCase() === LOGIN.toLowerCase();

  const base = await gql(`query($login:String!){ user(login:$login){ createdAt contributionsCollection{
      contributionYears contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } } } } }`,
    { login: LOGIN });
  const user = base.user;
  const lastYear = user.contributionsCollection.contributionCalendar;

  // every day since the account opened, for all-time totals and streaks
  const days = new Map();
  for (const year of user.contributionsCollection.contributionYears) {
    const d = await gql(`query($login:String!,$from:DateTime!,$to:DateTime!){ user(login:$login){
        contributionsCollection(from:$from,to:$to){ contributionCalendar{ weeks{ contributionDays{ date contributionCount } } } } } }`,
      { login: LOGIN, from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` });
    for (const w of d.user.contributionsCollection.contributionCalendar.weeks)
      for (const day of w.contributionDays) days.set(day.date, day.contributionCount);
  }
  for (const w of lastYear.weeks) for (const day of w.contributionDays) days.set(day.date, day.contributionCount);
  const sorted = [...days.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const today = new Date().toISOString().slice(0, 10);
  const upToToday = sorted.filter(([d]) => d <= today);
  let longest = 0, run = 0;
  for (const [, c] of upToToday) { run = c > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  let current = 0, i = upToToday.length - 1;
  if (i >= 0 && upToToday[i][1] === 0) i--; // today may simply not have started yet
  for (; i >= 0 && upToToday[i][1] > 0; i--) current++;
  const allTime = upToToday.reduce((s, [, c]) => s + c, 0);
  const year = today.slice(0, 4);
  const thisYear = upToToday.filter(([d]) => d.startsWith(year)).reduce((s, [, c]) => s + c, 0);
  const lastYearDays = lastYear.weeks.map((w) => w.contributionDays.map((d) => [d.date, d.contributionCount]));
  const best = lastYearDays.flat().reduce((b, d) => (d[1] > b[1] ? d : b), ["", 0]);

  const stats = {
    ...cached,
    updated: new Date().toISOString(),
    createdAt: user.createdAt,
    year,
    contributionsAllTime: allTime,
    contributionsThisYear: thisYear,
    contributionsLastYear: lastYear.totalContributions,
    currentStreak: current,
    longestStreak: longest,
    bestDay: { date: best[0], count: best[1] },
    calendar: lastYearDays,
  };

  if (owner) {
    // only the owner's own token can see private repositories
    let after = null, repos = [];
    do {
      const d = await gql(`query($after:String){ viewer{ repositories(ownerAffiliations:OWNER, first:100, after:$after){
          pageInfo{ hasNextPage endCursor } nodes{ isPrivate isFork
          languages(first:10, orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } } } } } }`, { after });
      repos = repos.concat(d.viewer.repositories.nodes);
      after = d.viewer.repositories.pageInfo.hasNextPage ? d.viewer.repositories.pageInfo.endCursor : null;
    } while (after);
    const skip = new Set(["HTML", "CSS", "SCSS", "Less", "Dockerfile", "Jupyter Notebook", "Makefile", "Batchfile", "PowerShell"]);
    const bytes = {};
    for (const r of repos.filter((r) => !r.isFork))
      for (const e of r.languages.edges) if (!skip.has(e.node.name)) bytes[e.node.name] = (bytes[e.node.name] || 0) + e.size;
    const total = Object.values(bytes).reduce((a, b) => a + b, 0) || 1;
    const commits = await gql(`query($from:DateTime!){ viewer{ contributionsCollection(from:$from){ totalCommitContributions } } }`,
      { from: `${year}-01-01T00:00:00Z` });
    Object.assign(stats, {
      repos: repos.length,
      privateRepos: repos.filter((r) => r.isPrivate).length,
      commitsThisYear: commits.viewer.contributionsCollection.totalCommitContributions,
      commitsYear: year,
      languages: Object.entries(bytes).sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([name, b]) => ({ name, pct: Math.round((b / total) * 100) })),
    });
  }
  console.log(`stats: ${owner ? "owner" : "public"} mode, ${stats.contributionsLastYear} contributions in the last year`);
  return stats;
}

function uptime(createdAt) {
  const a = new Date(createdAt), b = new Date();
  let y = b.getUTCFullYear() - a.getUTCFullYear(), m = b.getUTCMonth() - a.getUTCMonth(), d = b.getUTCDate() - a.getUTCDate();
  if (d < 0) { m--; d += new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), 0)).getUTCDate(); }
  if (m < 0) { y--; m += 12; }
  const p = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  return `${p(y, "year")}, ${p(m, "month")}, ${p(d, "day")}`;
}

// ---------------------------------------------------------------- 1. hero
function hero(t, live = 0) {
  const phrasesNow = PROFILE.phrases.filter((p) => live || !p.includes("{N}")).map((p) => p.replace("{N}", live));
  const H = 400;
  const body = [];
  body.push(`<defs>
<pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="${t.fg3}"/></pattern>
<radialGradient id="fadeR" cx="640" cy="200" r="300" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<mask id="gridMask"><rect width="${W}" height="${H}" fill="url(#fadeR)"/></mask>
</defs>
<rect width="${W}" height="${H}" rx="16" fill="url(#dots)" mask="url(#gridMask)"/>`);

  // left column: who
  let d = 0;
  body.push(`<g class="e" ${delay(d)}><circle class="pulse" cx="54" cy="83" r="4" fill="${t.accent}"/>${text(66, 88, `${PROFILE.handle} · OPEN TO REMOTE ROLES`, "m", `font-size="13" font-weight="700" letter-spacing="2" fill="${t.accentText}"`)}</g>`);
  body.push(`<g class="e" ${delay((d += 60))}>${text(48, 148, PROFILE.name[0], "s", `font-size="44" font-weight="700" letter-spacing="-0.9" fill="${t.fg}"`)}</g>`);
  body.push(`<g class="e" ${delay((d += 60))}>${text(48, 196, PROFILE.name[1], "s", `font-size="44" font-weight="700" letter-spacing="-0.9" fill="${t.fg}"`)}</g>`);
  body.push(`<g class="e" ${delay((d += 60))}>${text(48, 244, PROFILE.role[0], "s", `font-size="20" font-weight="500" fill="${t.fg2}"`)}${text(48, 272, PROFILE.role[1], "s", `font-size="20" font-weight="500" fill="${t.fg2}"`)}</g>`);

  // typing line: each phrase types, holds, deletes; one cursor follows
  const cw = 9, tx = 72, ty = 336, slot = 4.2, T = slot * phrasesNow.length;
  const cursorPts = [];
  const phrases = phrasesNow.map((p, i) => {
    const pts = [[0, 0]];
    const s0 = i * slot, typeEnd = s0 + 0.35 + p.length * 0.05, delStart = s0 + slot - 0.9;
    for (let c = 1; c <= p.length; c++) pts.push([s0 + 0.35 + c * 0.05, c * cw]);
    for (let c = p.length - 1; c >= 0; c--) pts.push([delStart + (p.length - c) * 0.018, c * cw]);
    const clean = [];
    for (const pt of pts) { if (clean.length && pt[0] <= clean[clean.length - 1][0]) continue; clean.push(pt); }
    if (clean[clean.length - 1][0] < T - 0.001) clean.push([T - 0.001, 0]);
    for (const pt of clean) if (pt[0] >= s0 - 1e-9 && pt[0] < s0 + slot) cursorPts.push(pt);
    const kt = clean.map(([s]) => r1((s / T) * 1000) / 1000);
    for (let k = 1; k < kt.length; k++) if (kt[k] <= kt[k - 1]) kt[k] = +(kt[k - 1] + 0.0001).toFixed(4);
    return `<clipPath id="c${i}"><rect x="${tx}" y="${ty - 16}" width="0" height="22"><animate attributeName="width" dur="${T}s" repeatCount="indefinite" calcMode="discrete" keyTimes="${kt.join(";")}" values="${clean.map(([, w]) => w).join(";")}"/></rect></clipPath>
${text(tx, ty, p, "m", `font-size="15" fill="${t.fg}" clip-path="url(#c${i})"`)}`;
  });
  cursorPts.sort((a, b) => a[0] - b[0]);
  const ck = [], cv = [];
  for (const [s, w] of cursorPts) { const k = Math.round((s / T) * 10000) / 10000; if (ck.length && k <= ck[ck.length - 1]) continue; ck.push(k); cv.push(tx + w + 2); }
  if (ck[0] !== 0) { ck.unshift(0); cv.unshift(tx + 2); }
  body.push(`<g class="f" ${delay((d += 120))}>
<rect x="48" y="310" width="400" height="40" rx="8" fill="${t.surface}" stroke="${t.line}"/>
${text(58, ty, ">", "m", `font-size="15" font-weight="700" fill="${t.accentText}"`)}
${phrases.join("\n")}
<rect y="${ty - 13}" width="8" height="17" fill="${t.accent}" x="${tx + 2}"><animate attributeName="x" dur="${T}s" repeatCount="indefinite" calcMode="discrete" keyTimes="${ck.join(";")}" values="${cv.join(";")}"/><animate attributeName="opacity" dur="1s" repeatCount="indefinite" calcMode="discrete" values="1;0"/></rect>
</g>`);

  // right column: an agent wired into the systems a business runs on
  const cx = 640, cy = 196, rx = 138, ry = 118;
  const nodes = ["CRM", "Voice", "n8n", "Inbox", "Data", "LLM"].map((label, i) => {
    const a = (-90 + i * 60) * (Math.PI / 180);
    return { label, x: Math.round(cx + rx * Math.cos(a)), y: Math.round(cy + ry * Math.sin(a)) };
  });
  const net = [];
  nodes.forEach((n, i) => {
    net.push(`<line x1="${n.x}" y1="${n.y}" x2="${cx}" y2="${cy}" stroke="${t.line}" stroke-width="1.5"/>`);
    const inP = `M${n.x},${n.y} L${cx},${cy}`, outP = `M${cx},${cy} L${n.x},${n.y}`;
    const b1 = r1(i * 0.45), b2 = r1(i * 0.45 + 1.3);
    net.push(`<circle r="3" fill="${t.fg2}"><animateMotion dur="2.6s" begin="${b1}s" repeatCount="indefinite" path="${inP}" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="${EASE}"/><animate attributeName="opacity" dur="2.6s" begin="${b1}s" repeatCount="indefinite" values="0;1;1;0" keyTimes="0;.15;.85;1"/></circle>`);
    net.push(`<circle r="3.5" fill="${t.accent}"><animateMotion dur="2.6s" begin="${b2}s" repeatCount="indefinite" path="${outP}" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="${EASE}"/><animate attributeName="opacity" dur="2.6s" begin="${b2}s" repeatCount="indefinite" values="0;1;1;0" keyTimes="0;.15;.85;1"/></circle>`);
  });
  net.push(`<circle cx="${cx}" cy="${cy}" r="36" fill="none" stroke="${t.accent}" stroke-width="1.5"><animate attributeName="r" values="36;70" dur="2.6s" repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines="${EASE_IN}"/><animate attributeName="opacity" values=".6;0" dur="2.6s" repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines="${EASE_IN}"/></circle>`);
  net.push(`<circle cx="${cx}" cy="${cy}" r="36" fill="${t.surface}" stroke="${t.accent}" stroke-width="1.5"/>`);
  net.push(text(cx, cy + 5, "AGENT", "m", `font-size="13" font-weight="700" letter-spacing="1.5" text-anchor="middle" fill="${t.accentText}"`));
  nodes.forEach((n, i) => {
    net.push(`<g class="e" ${delay(200 + i * 50)}><rect x="${n.x - 36}" y="${n.y - 16}" width="72" height="32" rx="8" fill="${t.surface}" stroke="${t.line}"/>${text(n.x, n.y + 5, n.label, "s", `font-size="13" font-weight="600" text-anchor="middle" fill="${t.fg}"`)}</g>`);
  });
  body.push(`<g class="f" ${delay(150)}>${net.join("\n")}</g>`);
  return svg(W, H, t, body.join("\n"), { title: "Muhammad Sohaib Amin (Mr. Katha), GTM Engineer and AI Consultant" });
}

// ---------------------------------------------------------------- 2. link buttons
function button(link, t) {
  // width follows the label (system font, about 8.4 px a character at 14 px); one orange button, the rest plain
  const h = 44, p = link.primary, lx = p ? 30 : 16;
  const w = Math.round(lx + link.label.length * 8.4 + 38);
  const fill = p ? t.accent : t.surface, color = p ? t.onAccent : t.fg, stroke = p ? t.accent : t.line;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(link.label)}">
<title>${esc(link.label)}</title>
<style>.s{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}.pulse{animation:pulse 1.6s cubic-bezier(.4,0,.2,1) infinite alternate}@keyframes pulse{from{opacity:1}to{opacity:.35}}@media (prefers-reduced-motion:reduce){.pulse{animation:none}}</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="8" fill="${fill}" stroke="${stroke}"/>
${p ? `<circle class="pulse" cx="17" cy="22" r="4" fill="${t.onAccent}"/>` : ""}
<text x="${lx}" y="27" class="s" font-size="14" font-weight="600" fill="${color}">${esc(link.label)}</text>
<text x="${w - 16}" y="27" class="s" font-size="14" font-weight="600" text-anchor="end" fill="${p ? t.onAccent : t.fg2}">↗</text>
</svg>
`;
}

// ---------------------------------------------------------------- 3. neofetch
function neofetch(t, s, shapes, now = "", live = 0) {
  const rows = shapes[0].rows; // the portrait sets the size; the logos sit centred in it
  const lh = 20, x0 = 392, top = 88;
  const KEY = 13;
  const lines = [];
  const kv = (k, v) => lines.push({ k, v });
  const rule = (label) => lines.push({ rule: label });
  const langs = (s.languages || []).map((l) => `${l.name === "JavaScript" ? "JS" : l.name} ${l.pct}%`).join(" · ");
  lines.push({ title: true });
  kv("Role", "GTM Engineer & AI Consultant");
  kv("At", "Call 24/7");
  kv("Before", "Duha Nashrah AI · Devdabs Limited");
  kv("Status", "Open to remote roles");
  kv("Hours", "Flexible · US time zones fine");
  if (live) kv("Shipped", `${live} AI systems in production`);
  if (now) kv("Building", now);
  kv("Co-founder", "Konekt");
  kv("Location", "Islamabad, Pakistan · remote");
  kv("Uptime", uptime(s.createdAt));
  kv("IDE", "Claude Code");
  if (langs) kv("Languages", langs);
  kv("AI", "Claude · GPT · Gemini");
  kv("Stack", "Next.js · Python · Supabase");
  kv("Automation", "n8n · webhooks · REST APIs");
  kv("Voice AI", "Vapi · Retell · Twilio");
  kv("Adding", "Clay (enrichment, outbound)");
  rule("Contact");
  kv("Web", PROFILE.web);
  kv("LinkedIn", "in/mrkatha");
  kv("Email", EMAIL);
  rule("GitHub");
  if (s.repos) kv("Repos", `${fmt(s.repos)} (${fmt(s.privateRepos)} private)`);
  if (s.commitsThisYear) kv("Commits", `${fmt(s.commitsThisYear)} in ${s.commitsYear}`);
  kv("Contrib.", `${fmt(s.contributionsAllTime)} all-time · ${fmt(s.contributionsThisYear)} in ${s.year}`);
  kv("Streak", `${fmt(s.currentStreak)} day${s.currentStreak === 1 ? "" : "s"} · longest ${fmt(s.longestStreak)}`);
  lines.push({ palette: true });

  const H = top + lines.length * lh + 40;
  const out = [];
  // window bar
  out.push(`<line x1="0" y1="48" x2="${W}" y2="48" stroke="${t.line}"/>`);
  [24, 44, 64].forEach((x) => out.push(`<circle cx="${x}" cy="24" r="6" fill="none" stroke="${t.fg3}" stroke-width="1.5"/>`));
  out.push(text(W / 2, 29, "sohaib@mrkatha: ~ $ neofetch", "m", `font-size="13" text-anchor="middle" fill="${t.fg2}"`));

  // portrait
  const ah = rows.length * 12, ay = top - 12 + Math.max(0, (lines.length * lh - ah) / 2);
  out.push(`<defs><linearGradient id="pg" x1="0" y1="${ay}" x2="0" y2="${ay + ah}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${t.accent}"/><stop offset=".4" stop-color="${t.fg}"/><stop offset="1" stop-color="${t.fg2}"/></linearGradient></defs>`);
  // the portrait, then my logo and Konekt's, each rendered the way a diffusion model makes an image: pure noise,
  // a little less each step, until only the shape is left (x_t = sqrt(a) * shape + sqrt(1 - a) * noise, a from 0 to 1).
  // A shape holds, dissolves back into the same noise, and the next one renders out of it. The noise is seeded, so
  // every build draws the same frames.
  const RAMP = " .:-=+*#%@", L = RAMP.length - 1;
  const R = rows.length, C = Math.max(...shapes.flatMap((sh) => sh.rows.map((r) => r.length)));
  const rowY = (i) => r1(ay + 10 + i * 12);
  const grid = (sr) => { // a shape's characters as -1..1, centred in the portrait's R x C box
    const w = Math.max(...sr.map((r) => r.length)), top = Math.floor((R - sr.length) / 2), left = Math.floor((C - w) / 2);
    return Array.from({ length: R }, (_, i) => [...(" ".repeat(left) + (sr[i - top] ?? "")).padEnd(C).slice(0, C)].map((c) => (Math.max(0, RAMP.indexOf(c)) / L) * 2 - 1));
  };
  const rand = rng(1990);
  const gauss = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
  const noise = Array.from({ length: R }, () => Array.from({ length: C }, () => gauss()));
  const N = 12, STEP = 0.12, BACK = 0.08; // N noise levels; seconds per level rendering in, and dissolving out
  const frame = (g, k) => {
    const a = 1 - Math.pow(1 - k / (N - 1), 2), sa = Math.sqrt(a), sn = Math.sqrt(1 - a); // the shape shows early, then sharpens
    return g.map((r, i) => r.map((x, j) => RAMP[Math.round(Math.min(1, Math.max(0, (sa * x + sn * noise[i][j] + 1) / 2)) * L)]).join("").trimEnd());
  };
  // the timeline: per shape, levels 0..N-1 in (STEP each), the clean shape for its hold, levels N-2..1 out (BACK each)
  let at0 = 0;
  const seg = shapes.map((sh) => {
    const g = { t0: at0, clean: at0 + STEP * (N - 1) };
    g.out = g.clean + sh.hold;
    g.end = g.out + BACK * (N - 2);
    at0 = g.end;
    return g;
  });
  const T = Math.round(at0 * 100) / 100;
  const show = (ws) => {
    const pts = [[0, 0]];
    for (const [a, b] of ws) pts.push([a, 1], [b, 0]);
    if (ws[0][0] === 0) pts.shift();
    return anim("opacity", T, pts.sort((p, q) => p[0] - q[0]), true);
  };
  // each row starts where its first character is (10 px JetBrains Mono advances 6 px), so no run of spaces is stored
  const lines0 = (fr) => fr.map((r, i) => {
    const body = r.trimStart();
    return body ? `<tspan x="${r1(32 + (r.length - body.length) * 6)}" y="${rowY(i)}">${esc(body)}</tspan>` : "";
  }).join("");
  const layer = (ws, fr) => `<g opacity="${ws[0][0] === 0 ? 1 : 0}">${show(ws)}<text class="m" font-size="10" fill="url(#pg)" xml:space="preserve">${lines0(fr)}</text></g>`;
  // pure noise is the same for every shape: one layer, shown at the start of each
  out.push(layer(seg.map((g) => [g.t0, g.t0 + STEP]), frame(grid(rows), 0)));
  shapes.forEach((sh, s) => {
    const g = seg[s], fg = grid(sh.rows);
    for (let k = 1; k < N; k++) {
      // level k shows once on the way in and once on the way out; the clean shape holds in between
      const ws = k === N - 1 ? [[g.clean, g.out]] : [[g.t0 + STEP * k, g.t0 + STEP * (k + 1)], [g.out + BACK * (N - 2 - k), g.out + BACK * (N - 1 - k)]];
      out.push(layer(ws, frame(fg, k)));
    }
  });
  // the sampler's progress, as a model's log line under the picture
  const ly = r1(ay + R * 12 + 24), steps = 50;
  const log = (ws, s, color = t.fg3) => `<g opacity="${ws[0][0] === 0 ? 1 : 0}">${show(ws)}${text(32, ly, s, "m", `font-size="11" fill="${color}"`)}</g>`;
  for (let k = 0; k < N - 1; k++) {
    out.push(log(seg.map((g) => [g.t0 + STEP * k, g.t0 + STEP * (k + 1)]), `denoising · step ${String(Math.round(((k + 1) / N) * steps)).padStart(2, "0")}/${steps}`));
  }
  shapes.forEach((sh, s) => {
    out.push(log([[seg[s].clean, seg[s].out]], `✓ "${sh.label}" · ${steps} steps · diffusion`, t.accentText));
    out.push(log([[seg[s].out, seg[s].end]], `adding noise · next: "${shapes[(s + 1) % shapes.length].label}"`));
  });

  // info lines
  lines.forEach((l, i) => {
    const y = top + i * lh;
    const g = (inner) => out.push(`<g class="e" ${delay(80 + i * 30)}>${inner}</g>`);
    if (l.title) {
      g(`<text x="${x0}" y="${y}" class="m" font-size="15" font-weight="700"><tspan fill="${t.accentText}">sohaib</tspan><tspan fill="${t.fg}">@</tspan><tspan fill="${t.accentText}">mrkatha</tspan></text>`);
    } else if (l.rule) {
      g(`${text(x0, y, `─ ${l.rule} `, "m", `font-size="13" font-weight="700" fill="${t.fg}"`)}<line x1="${x0 + (l.rule.length + 3) * 7.8}" y1="${y - 4}" x2="${W - 32}" y2="${y - 4}" stroke="${t.line}"/>`);
    } else if (l.palette) {
      const sw = [...t.levels, t.fg2, t.accent];
      g(sw.map((c, k) => `<rect x="${x0 + k * 28}" y="${y - 10}" width="24" height="14" rx="3" fill="${c}" stroke="${t.line}"/>`).join(""));
    } else {
      const key = l.k ? `${l.k} ${".".repeat(Math.max(2, KEY - l.k.length))}` : "";
      g(`<text x="${x0}" y="${y}" class="m" font-size="13" xml:space="preserve"><tspan fill="${t.accentText}" font-weight="700">${esc(l.k)}</tspan><tspan fill="${t.fg3}">${esc(key.slice(l.k.length))}</tspan><tspan x="${x0 + (KEY + 2) * 7.8}" fill="${t.fg}">${esc(l.v)}</tspan></text>`);
    }
  });
  const upd = new Date(s.updated || Date.now()).toISOString().slice(0, 10);
  out.push(text(W - 32, H - 24, `updated ${upd} · refreshed every 4 hours by GitHub Actions`, "m", `font-size="11" text-anchor="end" fill="${t.fg3}"`));
  return svg(W, H, t, out.join("\n"), { title: "Neofetch-style card where my ASCII portrait, then my logo and the Konekt logo, render out of noise like a diffusion model: role, experience, what I am building, stack and live GitHub stats", fonts: "M", frame: true });
}

// ---------------------------------------------------------------- 4. isometric skyline
function skyline(t, s) {
  const H = 380;
  const weeks = s.calendar || [];
  const counts = weeks.flat().map((d) => d[1]);
  const max = Math.max(1, ...counts);
  const nz = counts.filter((c) => c > 0).sort((a, b) => a - b);
  const q = (p) => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] || 1;
  const cut = [q(0.25), q(0.5), q(0.75)];
  const topCut = q(0.97);
  const level = (c) => (c === 0 ? 0 : c <= cut[0] ? 1 : c <= cut[1] ? 2 : c <= cut[2] ? 3 : 4);
  const u = [10.2, -3.1], v = [6.2, 6.6], gap = 0.8, maxH = 100;
  const x0 = 232, y0 = 300;
  const shade = (hex, k) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c * k));
    return `#${ch.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
  };
  const cells = [];
  weeks.forEach((week, w) => week.forEach(([date, c], i) => {
    const d = new Date(date + "T00:00:00Z").getUTCDay();
    cells.push({ w, d, c, date });
  }));
  cells.sort((a, b) => b.w - a.w || a.d - b.d); // far to near
  const P = (pt) => `${r1(pt[0])},${r1(pt[1])}`;
  const bars = cells.map(({ w, d, c }) => {
    const bx = x0 + w * u[0] + d * v[0], by = y0 + w * u[1] + d * v[1];
    const h = c === 0 ? 1.5 : Math.max(4, maxH * Math.sqrt(c / max));
    const a = [bx, by], b = [bx + u[0] * gap, by + u[1] * gap], cc = [b[0] + v[0] * gap, b[1] + v[1] * gap], dd = [bx + v[0] * gap, by + v[1] * gap];
    const up = (p) => [p[0], p[1] - h];
    const lv = level(c);
    const col = c >= topCut && c > 0 ? t.accent : t.levels[lv];
    const dark = t === THEMES.dark;
    const front = shade(col, dark ? 0.62 : 0.78), right = shade(col, dark ? 0.42 : 0.62);
    const shape = `<polygon points="${P(dd)} ${P(cc)} ${P(up(cc))} ${P(up(dd))}" fill="${front}"/><polygon points="${P(b)} ${P(cc)} ${P(up(cc))} ${P(up(b))}" fill="${right}"/><polygon points="${P(up(a))} ${P(up(b))} ${P(up(cc))} ${P(up(dd))}" fill="${col}"/>`;
    return c === 0 ? shape : `<g class="g" style="animation-delay:${Math.round(200 + w * 16)}ms">${shape}</g>`;
  });
  const best = s.bestDay || { date: "", count: 0 };
  const bestLabel = best.date ? new Date(best.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";
  const body = [
    `<g class="e">${text(48, 72, "THE LAST 12 MONTHS", "m", `font-size="13" font-weight="700" letter-spacing="2" fill="${t.accentText}"`)}</g>`,
    `<g class="e" ${delay(60)}>${text(48, 124, fmt(s.contributionsLastYear || 0), "s", `font-size="44" font-weight="700" letter-spacing="-0.9" fill="${t.fg}"`)}</g>`,
    `<g class="e" ${delay(120)}>${text(48, 152, "contributions on GitHub", "s", `font-size="15" fill="${t.fg2}"`)}</g>`,
    `<g class="e" ${delay(180)}>${text(48, 200, `${fmt(s.currentStreak || 0)}-day streak`, "s", `font-size="15" font-weight="600" fill="${t.fg}"`)}${text(48, 222, `longest ${fmt(s.longestStreak || 0)} days`, "s", `font-size="15" fill="${t.fg2}"`)}</g>`,
    best.count ? `<g class="e" ${delay(240)}>${text(48, 262, `best day: ${fmt(best.count)}`, "s", `font-size="15" font-weight="600" fill="${t.fg}"`)}${text(48, 284, bestLabel, "s", `font-size="15" fill="${t.fg2}"`)}</g>` : "",
    `<g>${bars.join("")}</g>`,
    text(W - 32, H - 20, "each tower is a day · orange marks the busiest", "m", `font-size="11" text-anchor="end" fill="${t.fg3}"`),
  ];
  return svg(W, H, t, body.join("\n"), {
    title: `Isometric contribution skyline: ${fmt(s.contributionsLastYear || 0)} contributions in the last 12 months`,
    extraCss: `.g{transform-box:fill-box;transform-origin:50% 100%;animation:grow .3s cubic-bezier(${EASE_IN.split(" ").join(",")}) both}@keyframes grow{from{transform:scaleY(0)}to{transform:scaleY(1)}}`,
  });
}

// ---------------------------------------------------------------- 6. how I build
function system(t) {
  const H = 360, y = 262;
  const out = [];
  out.push(`<g class="e">${text(48, 72, "HOW I BUILD", "m", `font-size="13" font-weight="700" letter-spacing="2" fill="${t.accentText}"`)}</g>`);
  out.push(`<g class="e" ${delay(60)}>${text(48, 112, "One system behind every project", "s", `font-size="28" font-weight="700" letter-spacing="-0.5" fill="${t.fg}"`)}</g>`);
  out.push(`<g class="e" ${delay(120)}>${text(48, 142, "Claude Code on a shared layer of skills, memory and docs.", "s", `font-size="15" fill="${t.fg2}"`)}${text(48, 164, "Each build starts from what the last one learned.", "s", `font-size="15" fill="${t.fg2}"`)}</g>`);
  const pill = (x, yy, w, label, opts = {}) => {
    const fill = opts.accent ? t.accent : t.surface, stroke = opts.accent ? t.accent : t.line, color = opts.accent ? t.onAccent : t.fg;
    return `<rect x="${x - w / 2}" y="${yy - 18}" width="${w}" height="36" rx="${opts.round ? 18 : 8}" fill="${fill}" stroke="${stroke}"/>${text(x, yy + 5, label, "s", `font-size="15" font-weight="${opts.accent ? 700 : 600}" text-anchor="middle" fill="${color}"`)}`;
  };
  const N = { idea: [96, y], cc: [292, y], gh: [486, y], vc: [652, y - 40], dox: [652, y + 40], live: [778, y] };
  const sats = [["Skills", 200], ["Memory", 292], ["Docs", 384]];
  const satY = 200;
  const paths = [
    `M${N.idea[0] + 48},${y} L${N.cc[0] - 76},${y}`,
    `M${N.cc[0] + 76},${y} L${N.gh[0] - 70},${y}`,
    `M${N.gh[0] + 70},${y} C${N.gh[0] + 110},${y} ${N.vc[0] - 100},${N.vc[1]} ${N.vc[0] - 60},${N.vc[1]}`,
    `M${N.gh[0] + 70},${y} C${N.gh[0] + 110},${y} ${N.dox[0] - 100},${N.dox[1]} ${N.dox[0] - 70},${N.dox[1]}`,
    `M${N.vc[0] + 60},${N.vc[1]} C${N.vc[0] + 90},${N.vc[1]} ${N.live[0] - 70},${y} ${N.live[0] - 40},${y}`,
    `M${N.dox[0] + 70},${N.dox[1]} C${N.dox[0] + 90},${N.dox[1]} ${N.live[0] - 70},${y} ${N.live[0] - 40},${y}`,
  ];
  const sPaths = sats.map(([, x]) => `M${x},${satY + 16} C${x},${satY + 40} ${N.cc[0]},${y - 50} ${N.cc[0]},${y - 24}`);
  const g = [];
  [...paths, ...sPaths].forEach((p) => g.push(`<path d="${p}" fill="none" stroke="${t.line}" stroke-width="1.5"/>`));
  // a relay: one signal runs the whole pipeline, segment by segment, every 4.5 s
  const C = 4.5;
  paths.forEach((p, i) => {
    const s0 = i < 2 ? 0.1 + i * 0.9 : i < 4 ? 1.9 : 2.8, s1 = s0 + 0.9;
    const a = (s0 / C).toFixed(3), b = (s1 / C).toFixed(3), a2 = ((s0 + 0.08) / C).toFixed(3), b2 = ((s1 - 0.08) / C).toFixed(3);
    g.push(`<circle r="3.5" fill="${t.accent}" opacity="0"><animateMotion dur="${C}s" repeatCount="indefinite" path="${p}" calcMode="spline" keyPoints="0;0;1;1" keyTimes="0;${a};${b};1" keySplines="0 0 1 1;${EASE};0 0 1 1"/><animate attributeName="opacity" dur="${C}s" repeatCount="indefinite" values="0;0;1;1;0;0" keyTimes="0;${a};${a2};${b2};${b};1"/></circle>`);
  });
  sPaths.forEach((p, i) => {
    g.push(`<circle r="3" fill="${t.fg2}"><animateMotion dur="1.6s" begin="${r1(i * 0.5)}s" repeatCount="indefinite" path="${p}" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="${EASE}"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.15;.85;1" dur="1.6s" begin="${r1(i * 0.5)}s" repeatCount="indefinite"/></circle>`);
  });
  out.push(`<g class="f" ${delay(200)}>${g.join("\n")}</g>`);
  sats.forEach(([label, x], i) => out.push(`<g class="e" ${delay(240 + i * 40)}>${pill(x, satY, 84, label, { round: true })}</g>`));
  out.push(`<g class="e" ${delay(200)}>${pill(N.idea[0], y, 96, "Idea", { round: true })}</g>`);
  out.push(`<g class="e" ${delay(260)}>${pill(N.cc[0], y, 152, "Claude Code", { accent: true })}</g>`);
  out.push(`<g class="e" ${delay(320)}>${pill(N.gh[0], y, 140, "GitHub Actions")}</g>`);
  out.push(`<g class="e" ${delay(380)}>${pill(N.vc[0], N.vc[1], 120, "Vercel")}</g>`);
  out.push(`<g class="e" ${delay(420)}>${pill(N.dox[0], N.dox[1], 140, "DigitalOcean")}</g>`);
  out.push(`<g class="e" ${delay(480)}>${pill(N.live[0], y, 80, "Live", { round: true })}<circle class="pulse" cx="${N.live[0] - 22}" cy="${y}" r="4" fill="${t.accent}"/></g>`);
  return svg(W, H, t, out.join("\n"), { title: "How I build: Idea, Claude Code with skills, memory and docs, GitHub Actions, Vercel and DigitalOcean, live" });
}

// ---------------------------------------------------------------- shared animation parts
// Every loop below is SMIL with a fixed period T (seconds). Points are [second, value].
function anim(attr, T, pts, discrete = false) {
  const p = pts.map(([s, v]) => [s, v]).sort((a, b) => a[0] - b[0]);
  if (p[0][0] > 0) p.unshift([0, p[0][1]]);
  const keys = [], vals = [];
  for (const [s, v] of p) {
    let k = Math.round(Math.min(1, Math.max(0, s / T)) * 10000) / 10000;
    if (keys.length && k <= keys[keys.length - 1]) k = Math.round((keys[keys.length - 1] + 0.0001) * 10000) / 10000;
    if (k > 1) break;
    keys.push(k); vals.push(v);
  }
  if (!discrete && keys[keys.length - 1] < 1) { keys.push(1); vals.push(vals[vals.length - 1]); }
  return `<animate attributeName="${attr}" dur="${T}s" repeatCount="indefinite"${discrete ? ` calcMode="discrete"` : ""} keyTimes="${keys.join(";")}" values="${vals.join(";")}"/>`;
}
// a signal dot that travels a path between second a and second b of the loop
function dot(T, path, a, b, fill, r = 3.5) {
  const ka = (a / T).toFixed(4), kb = (b / T).toFixed(4);
  return `<circle r="${r}" fill="${fill}" opacity="0"><animateMotion dur="${T}s" repeatCount="indefinite" path="${path}" calcMode="spline" keyPoints="0;0;1;1" keyTimes="0;${ka};${kb};1" keySplines="0 0 1 1;${EASE};0 0 1 1"/>${anim("opacity", T, [[0, 0], [a, 0], [a + 0.06, 1], [b - 0.06, 1], [b, 0]])}</circle>`;
}
// monospace text that types itself out, one character per step, starting at second t0
function typed(id, x, y, inner, len, T, t0, step, size) {
  const cw = size * 0.6, pts = [[0, 0], [t0, 0]];
  for (let c = 1; c <= len; c++) pts.push([t0 + c * step, r1(c * cw + 2)]);
  return {
    def: `<clipPath id="${id}"><rect x="${x - 1}" y="${y - size - 4}" width="0" height="${size * 1.8}">${anim("width", T, pts, true)}</rect></clipPath>`,
    el: `<text x="${x}" y="${y}" class="m" font-size="${size}" clip-path="url(#${id})" xml:space="preserve">${inner}</text>`,
  };
}
// visible (discrete) from second a until second b
const during = (T, a, b) => anim("opacity", T, a <= 0 ? [[0, 1], [b, 0]] : [[0, 0], [a, 1], [b, 0]], true);
// seeded random, so the daily build writes the same file when nothing changed
function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const label11 = (t, fill) => `font-size="11" font-weight="700" letter-spacing="1.5" fill="${fill}"`;
function liveTag(t, label, right = W - 48) {
  const w = label.length * 6.6 + (label.length - 1) * 1.5;
  return `<circle class="pulse" cx="${r1(right - w - 12)}" cy="68" r="4" fill="${t.accent}"/>${text(right, 72, label, "m", `${label11(t, t.fg2)} text-anchor="end"`)}`;
}
// Cards whose only link is their website: GitHub shows an SVG as one picture with one link, so for these the header
// row (logo, label, tag) and the website chip are their own pictures (headPieces), the chip being the link, and the
// card itself starts below the header (HEAD_H). panelHead hands the header over in lastHead; main() collects it.
const HEAD_H = 88;
let lastHead = null;
function panelHead(t, label, title, sub, tag, brand, site) {
  if (site) lastHead = { label, tag, brand, site };
  return [
    site ? "" : `<g class="e">${brand ? logo(t, brand, 48, 55, 24) : ""}${text(brand ? 84 : 48, 72, label, "m", `font-size="13" font-weight="700" letter-spacing="2" fill="${t.accentText}"`)}${tag ? liveTag(t, tag) : ""}</g>`,
    `<g class="e" ${delay(60)}>${text(48, 112, title, "s", `font-size="28" font-weight="700" letter-spacing="-0.5" fill="${t.fg}"`)}</g>`,
    `<g class="e" ${delay(120)}>${sub.map((l, i) => text(48, 142 + i * 22, l, "s", `font-size="15" fill="${t.fg2}"`)).join("")}</g>`,
  ].filter(Boolean).join("\n");
}
// the header row as two pictures: logo, label and tag; then the website chip at the right edge (the link)
function headPieces(t, h) {
  const s = `${h.site} ↗`, cw = r1(s.length * 7.2 + 20), cx = W - 48 - cw, at = Math.floor(cx - 12);
  const head = svg(at, HEAD_H, t, `<g class="e">${h.brand ? logo(t, h.brand, 48, 55, 24) : ""}${text(h.brand ? 84 : 48, 72, h.label, "m", `font-size="13" font-weight="700" letter-spacing="2" fill="${t.accentText}"`)}${h.tag ? liveTag(t, h.tag, at - 4) : ""}</g>`,
    { title: [h.label, h.tag].filter(Boolean).join(" · "), fonts: "M" });
  const chip = svg(W - at, HEAD_H, t, `<g class="e" ${delay(60)}><rect x="${r1(cx - at) + 0.5}" y="57.5" width="${cw}" height="22" rx="11" fill="none" stroke="${t.fg3}"/>${text(r1(cx - at + cw / 2), 72, s, "m", `font-size="12" text-anchor="middle" fill="${t.fg2}"`)}</g>`,
    { title: `${h.site}, opens the site`, fonts: "M" });
  return { head, chip, at };
}
// Konekt's co-founders as three pictures under its card, so each of us links to our own GitHub: me, the Konekt mark
// joining us (once a loop a dot leaves each side, they meet in it and it lights up), Hammad. GitHub avatars, embedded
// by main(); initials if GitHub did not answer
const FOUNDERS_H = 88;
function foundersPieces(t, founders) {
  const PW = W / 3, cy = 44, AR = 22, T = 9, meet = [3.2, 4.0], mid = PW / 2;
  const face = (src, cx, initials, id) => src
    ? `<clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${AR}"/></clipPath><image href="${src}" x="${cx - AR}" y="${cy - AR}" width="${AR * 2}" height="${AR * 2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/><circle cx="${cx}" cy="${cy}" r="${AR}" fill="none" stroke="${t.line}"/>`
    : `<circle cx="${cx}" cy="${cy}" r="${AR}" fill="${t.surface}" stroke="${t.line}"/>${text(cx, cy + 5, initials, "m", `font-size="14" font-weight="700" text-anchor="middle" fill="${t.fg2}"`)}`;
  const person = (src, right, name, handle, initials, id) => {
    const cx = right ? PW - 48 - AR : 48 + AR, tx = right ? cx - AR - 14 : cx + AR + 14, end = right ? ' text-anchor="end"' : "";
    return svg(PW, FOUNDERS_H, t, `<g class="e" ${delay(120)}>${face(src, cx, initials, id)}${text(tx, cy - 2, name, "s", `font-size="15" font-weight="600"${end} fill="${t.fg}"`)}${text(tx, cy + 17, handle, "m", `font-size="11"${end} fill="${t.fg3}"`)}</g>`,
      { title: `${name}, co-founder of Konekt, on GitHub`, fonts: "M" });
  };
  const L = `M8,${cy} L${mid - 18},${cy}`, R = `M${PW - 8},${cy} L${mid + 18},${cy}`;
  const link = svg(PW, FOUNDERS_H, t, `<g class="f" ${delay(120)}>${dotted(t, L)}${dotted(t, R)}</g>${dot(T, L, meet[0], meet[1], t.accent)}${dot(T, R, meet[0], meet[1], t.accent)}<g class="e" ${delay(120)}>${text(mid, 18, "CO-FOUNDERS", "m", `${label11(t, t.fg3)} text-anchor="middle"`)}${logo(t, "konekt", mid - 14, cy - 14, 28)}<g opacity="0">${anim("opacity", T, [[0, 0], [meet[1], 0], [meet[1] + 0.15, 1], [meet[1] + 1.2, 0]])}${logo({ ...t, fg: t.accent }, "konekt", mid - 14, cy - 14, 28)}</g></g>`,
    { title: "Konekt's two co-founders, joined through the Konekt mark", fonts: "M" });
  return { me: person(founders.me, false, "Sohaib Amin", "@MrKatha", "SA", "fme"), link, him: person(founders.him, true, "Hammad Saeedi", "@hammadsaedi", "HS", "fhim") };
}
// company logos in the theme's ink: masks from scripts/make-logos.py, Konekt's mark drawn as vector
const LOGO = { cuneihive: "", cuneihire: "" };
let logoN = 0;
function logo(t, name, x, y, s) {
  if (name === "konekt") {
    const petals = [0, 60, 120, 180, 240, 300].map((a, i) => `<ellipse cx="32" cy="17.5" rx="7" ry="12.5" transform="rotate(${a} 32 32)" fill="${t.fg}"${i % 2 ? ' opacity=".55"' : ""}/>`).join("");
    return `<g transform="translate(${x} ${y}) scale(${r1((s / 64) * 1000) / 1000})">${petals}</g>`;
  }
  const id = `lg${++logoN}`;
  return `<mask id="${id}"><image href="data:image/png;base64,${LOGO[name]}" x="${x}" y="${y}" width="${s}" height="${s}"/></mask><rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${t.fg}" mask="url(#${id})"/>`;
}
// a card's call to action, drawn as an outlined button (orange stays for booking, asking and talking)
function cta(t, y, label, note = "", primary = false) {
  const w = Math.round(40 + label.length * 8.4);
  return `<g class="e" ${delay(200)}><rect x="48.5" y="${y + 0.5}" width="${w - 1}" height="43" rx="8" fill="${primary ? t.accent : t.surface}" stroke="${primary ? t.accent : t.fg3}"/>${text(68, y + 27, label, "s", `font-size="15" font-weight="600" fill="${primary ? t.onAccent : t.fg}"`)}${note ? text(48 + w + 16, y + 27, note, "m", `font-size="12" fill="${t.fg2}"`) : ""}</g>`;
}
const dotted = (t, d) => `<path d="${d}" fill="none" stroke="${t.fg3}" stroke-width="2" stroke-linecap="round" stroke-dasharray="0 6"/>`;
const caption = (t, H, s) => text(W - 32, H - 20, s, "m", `font-size="11" text-anchor="end" fill="${t.fg3}"`);

// ---------------------------------------------------------------- 9. Konekt: every account as one
function konekt(t) {
  const H = 432, T = 9, hold = 8.3;
  const out = [panelHead(t, "KONEKT · LINKEDIN OUTREACH PLATFORM", "Every LinkedIn account, run as one",
    ["One campaign spread across every account, each within its own", "daily limits. Every reply lands in one inbox."], "LIVE", "konekt", "konekt.so")];
  const defs = [], lines = [], dots = [], boxes = [];
  const rows = [0, 1, 2, 3, 4].map((i) => 228 + i * 36);
  const C = { x: 48, y: 256, w: 168, h: 88 }, cy = 300;
  const A = { x: 288, w: 248 };
  const I = { x: 584, y: 214, w: 208, h: 172 };
  const fan = rows.map((ry) => `M${C.x + C.w},${cy} C${C.x + C.w + 40},${cy} ${A.x - 40},${ry} ${A.x},${ry}`);
  const back = rows.map((ry) => `M${A.x + A.w},${ry} L${I.x},${ry}`);
  [...fan, ...back].forEach((d) => lines.push(dotted(t, d)));

  // sends: three waves, each spread across every account
  const waves = [0.4, 3.4, 6.4], travel = 0.7, sends = [], arrivals = rows.map(() => []);
  waves.forEach((w0) => rows.forEach((_, i) => {
    const a = w0 + i * 0.1, b = a + travel;
    sends.push(a); arrivals[i].push(b);
    dots.push(dot(T, fan[i], a, b, t.accent));
  }));
  // replies: one per account, all landing in the master inbox
  const order = [2, 0, 4, 1, 3];
  const msgs = ["Sounds good, Tue?", "Send me the deck.", "Not now. Try Q1.", "Yes, let's talk.", "Who else uses it?"];
  const replyAt = [1.6, 2.9, 4.2, 5.5, 6.8], rt = 0.45, landed = replyAt.map((s) => s + rt);
  order.forEach((acc, k) => dots.push(dot(T, back[acc], replyAt[k], landed[k], t.fg2)));

  // campaign
  sends.sort((a, b) => a - b);
  defs.push(`<clipPath id="cbar"><rect x="${C.x + 16}" y="${C.y + 56}" width="0" height="22">${anim("width", T, [[0, 0], ...sends.map((s, i) => [s, r1((i + 1) * 7.2)])], true)}</rect></clipPath>`);
  boxes.push(`<g class="e" ${delay(160)}><rect x="${C.x}" y="${C.y}" width="${C.w}" height="${C.h}" rx="12" fill="${t.surface}" stroke="${t.line}"/>
${text(C.x + 16, C.y + 26, "ONE CAMPAIGN", "m", label11(t, t.fg3))}
${text(C.x + 16, C.y + 50, "5 accounts", "s", `font-size="15" font-weight="600" fill="${t.fg}"`)}
${text(C.x + 16, C.y + 72, "░".repeat(sends.length), "m", `font-size="12" fill="${t.fg3}"`)}
${text(C.x + 16, C.y + 72, "█".repeat(sends.length), "m", `font-size="12" fill="${t.accent}" clip-path="url(#cbar)"`)}</g>`);

  // accounts, each within its own limits, counting what it has sent
  boxes.push(`<g class="e" ${delay(180)}>${text(A.x + 26, 200, "ACCOUNT", "m", label11(t, t.fg3))}${text(A.x + 112, 200, "LIMITS", "m", label11(t, t.fg3))}${text(A.x + A.w - 12, 200, "SENT", "m", `${label11(t, t.fg3)} text-anchor="end"`)}</g>`);
  rows.forEach((ry, i) => {
    const n = String(i + 1).padStart(2, "0"), x = A.x;
    const flash = [[0, t.fg3]];
    arrivals[i].forEach((s) => flash.push([s, t.accent], [s + 0.35, t.fg3]));
    const rs = replyAt[order.indexOf(i)];
    flash.push([rs, t.fg], [rs + 0.35, t.fg3]);
    defs.push(`<clipPath id="lim${i}"><rect x="${x + 112}" y="${ry - 14}" width="0" height="22">${anim("width", T, [[0, 0], ...arrivals[i].map((s, k) => [s, r1((k + 1) * 7.2)])], true)}</rect></clipPath>`);
    boxes.push(`<g class="e" ${delay(200 + i * 40)}><rect x="${x}" y="${ry - 14}" width="${A.w}" height="28" rx="8" fill="${t.surface}" stroke="${t.line}"/>
<circle cx="${x + 14}" cy="${ry}" r="3.5" fill="${t.fg3}">${anim("fill", T, flash, true)}</circle>
${text(x + 26, ry + 4, `account ${n}`, "m", `font-size="12" fill="${t.fg}"`)}
${text(x + 112, ry + 4, "░░░░░", "m", `font-size="12" fill="${t.fg3}"`)}
${text(x + 112, ry + 4, "█████", "m", `font-size="12" fill="${t.fg2}" clip-path="url(#lim${i})"`)}
${[0, ...arrivals[i]].map((s, k, all) => `<g opacity="${k ? 0 : 1}">${k ? during(T, s, k + 1 < all.length ? all[k + 1] : hold + 0.3) : anim("opacity", T, [[0, 1], [all[1], 0], [hold + 0.3, 1]], true)}${text(x + A.w - 12, ry + 4, String(k), "m", `font-size="12" text-anchor="end" fill="${k ? t.fg : t.fg3}"`)}</g>`).join("")}</g>`);
  });

  // master inbox
  const ib = [`<rect x="${I.x}" y="${I.y}" width="${I.w}" height="${I.h}" rx="12" fill="${t.surface}" stroke="${t.line}"/>`,
    text(I.x + 16, I.y + 24, "MASTER INBOX", "m", label11(t, t.accentText)),
    `<line x1="${I.x}" y1="${I.y + 36}" x2="${I.x + I.w}" y2="${I.y + 36}" stroke="${t.line}"/>`];
  const cnt = (s, fill) => text(I.x + I.w - 16, I.y + 24, s, "m", `font-size="11" text-anchor="end" fill="${fill}"`);
  ib.push(`<g>${anim("opacity", T, [[0, 1], [landed[0], 0], [hold + 0.3, 1]], true)}${cnt("0 replies", t.fg3)}</g>`);
  landed.forEach((s, k) => ib.push(`<g opacity="0">${during(T, s, k < 4 ? landed[k + 1] : hold + 0.3)}${cnt(`${k + 1} ${k ? "replies" : "reply"}`, t.fg)}</g>`));
  order.forEach((acc, k) => {
    const y = I.y + 58 + k * 24, s = landed[k];
    const k1 = (s / T).toFixed(4), k2 = ((s + 0.25) / T).toFixed(4);
    ib.push(`<g opacity="0">${anim("opacity", T, [[0, 0], [s, 0], [s + 0.2, 1], [hold, 1], [hold + 0.3, 0]])}<animateTransform attributeName="transform" type="translate" dur="${T}s" repeatCount="indefinite" calcMode="spline" keyTimes="0;${k1};${k2};1" values="0 8;0 8;0 0;0 0" keySplines="0 0 1 1;${EASE_IN};0 0 1 1"/><text x="${I.x + 16}" y="${y}" class="m" font-size="12" xml:space="preserve"><tspan fill="${t.accentText}">↩</tspan><tspan fill="${t.fg3}"> ${String(acc + 1).padStart(2, "0")} </tspan><tspan fill="${t.fg}">${esc(msgs[k])}</tspan></text></g>`);
  });
  boxes.push(`<g class="e" ${delay(420)}>${ib.join("\n")}</g>`);


  const body = [out.join("\n"), `<defs>${defs.join("")}</defs>`, `<g class="f" ${delay(200)}>${lines.join("")}</g>`, dots.join("\n"), boxes.join("\n"),
    caption(t, H, "works with ChatGPT, Claude, Cursor and Grok")];
  return svg(W, H, t, body.join("\n"), { title: "Konekt: one campaign spread across every LinkedIn account, each within its own daily limits, every reply in one master inbox", top: HEAD_H });
}

// ---------------------------------------------------------------- 10. Cuneihive: a voice agent on a call
function voice(t) {
  const H = 532, T = 14, hold = 13.2, sysAt = 10.1;
  const out = [panelHead(t, "VOICE AI AGENT", "An agent that picks up the phone",
    ["It answers questions, qualifies the lead, books the visit", "and logs every call to the CRM, day or night."], "DEMO CALL")];
  const defs = [], g = [], tr = [];
  const L = [
    ["AI", "Hi, thanks for calling. How can I help?", 0.8],
    ["CALLER", "Do you do kitchen remodels?", 2.3],
    ["AI", "We do. Roughly how big is the kitchen?", 3.6],
    ["CALLER", "About 200 square feet.", 5.0],
    ["AI", "Good fit. Free site visit Thursday at 10?", 6.1],
    ["CALLER", "Perfect, book it.", 7.6],
    ["AI", "Booked. A text confirmation is on its way.", 8.5],
  ];
  const step = (who) => (who === "AI" ? 0.028 : 0.034);
  const segs = L.map(([who, s, t0]) => ({ who, t0, t1: t0 + s.length * step(who) + 0.1 }));

  // transcript
  L.forEach(([who, s, t0], i) => {
    const y = 224 + i * 26, ai = who === "AI";
    const ty = typed(`v${i}`, 440, y, `<tspan fill="${ai ? t.fg : t.fg2}">${esc(s)}</tspan>`, s.length, T, t0, step(who), 13);
    defs.push(ty.def);
    tr.push(`<g opacity="0">${anim("opacity", T, [[0, 0], [t0 - 0.15, 1]], true)}${text(360, y, who, "m", label11(t, ai ? t.accentText : t.fg3))}</g>`, ty.el);
  });
  tr.push(`<g opacity="0">${anim("opacity", T, [[0, 0], [sysAt, 0], [sysAt + 0.25, 1]])}<text x="360" y="410" class="m" font-size="12" xml:space="preserve"><tspan fill="${t.accentText}" font-weight="700">✓ </tspan><tspan fill="${t.fg2}">lead qualified · visit booked · call logged to CRM</tspan></text></g>`);
  g.push(`<g>${anim("opacity", T, [[0, 1], [hold, 1], [hold + 0.4, 0]])}${tr.join("\n")}</g>`);

  // the phone card: timer, a dot-matrix waveform, who is talking, where the call is
  const card = [`<rect x="48" y="196" width="280" height="220" rx="12" fill="${t.surface}" stroke="${t.line}"/>`,
    `<circle class="pulse" cx="66" cy="220" r="4" fill="${t.accent}"/>`, text(78, 224, "ON CALL", "m", label11(t, t.fg2))];
  for (let s = 0; s < T; s++) card.push(`<g opacity="${s ? 0 : 1}">${during(T, s, s + 1)}${text(312, 224, `00:${String(s).padStart(2, "0")}`, "m", `font-size="13" text-anchor="end" fill="${t.fg}"`)}</g>`);
  const cyW = 292, cols = 29, x0 = 76;
  [["dA", t.accent], ["dC", t.fg2], ["dI", t.fg3]].forEach(([id, c]) =>
    defs.push(`<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse"><rect x="2" y="2" width="4" height="4" rx="1" fill="${c}"/></pattern>`));
  const rand = rng(7);
  const wave = (pat, maxL) => {
    const colsOut = [];
    for (let i = 0; i < cols; i++) {
      const env = Math.pow(Math.sin((Math.PI * (i + 0.5)) / cols), 0.7);
      const lv = Array.from({ length: 8 }, () => Math.round(env * maxL * (0.2 + 0.8 * rand())));
      colsOut.push(`<rect x="${x0 + i * 8 - 4}" width="8" y="${cyW - 4 - 8 * lv[0]}" height="${8 + 16 * lv[0]}" fill="url(#${pat})"><animate attributeName="y" dur="0.96s" repeatCount="indefinite" calcMode="discrete" values="${lv.map((l) => cyW - 4 - 8 * l).join(";")}"/><animate attributeName="height" dur="0.96s" repeatCount="indefinite" calcMode="discrete" values="${lv.map((l) => 8 + 16 * l).join(";")}"/></rect>`);
    }
    return colsOut.join("");
  };
  const vis = (who) => { const p = [[0, 0]]; segs.filter((s) => s.who === who).forEach((s) => p.push([s.t0, 1], [s.t1, 0])); return anim("opacity", T, p, true); };
  const idle = () => { const p = [[0, 1]]; segs.forEach((s) => p.push([s.t0, 0], [s.t1, 1])); return anim("opacity", T, p, true); };
  card.push(`<g>${idle()}<rect x="${x0 - 4}" y="${cyW - 4}" width="${cols * 8}" height="8" fill="url(#dI)"/>${text(188, 356, "LISTENING", "m", `${label11(t, t.fg3)} text-anchor="middle"`)}</g>`);
  card.push(`<g opacity="0">${vis("AI")}${wave("dA", 5)}${text(188, 356, "AI AGENT", "m", `${label11(t, t.accentText)} text-anchor="middle"`)}</g>`);
  card.push(`<g opacity="0">${vis("CALLER")}${wave("dC", 4)}${text(188, 356, "CALLER", "m", `${label11(t, t.fg2)} text-anchor="middle"`)}</g>`);
  [["ANSWER", 0.8], ["QUALIFY", 6.1], ["BOOK", 8.5], ["LOG", sysAt]].forEach(([lab, at], i) => {
    const x = 64 + i * 64, y = 372;
    card.push(`<rect x="${x}" y="${y}" width="56" height="28" rx="8" fill="none" stroke="${t.line}"/>${text(x + 28, y + 18, lab, "m", `font-size="11" font-weight="700" text-anchor="middle" fill="${t.fg3}"`)}`);
    card.push(`<g opacity="0">${anim("opacity", T, [[0, 0], [at, 1], [hold + 0.4, 0]], true)}<rect x="${x}" y="${y}" width="56" height="28" rx="8" fill="${t.accent}"/>${text(x + 28, y + 18, lab, "m", `font-size="11" font-weight="700" text-anchor="middle" fill="${t.onAccent}"`)}</g>`);
  });
  const body = [out.join("\n"), `<defs>${defs.join("")}</defs>`, `<g class="e" ${delay(160)}>${card.join("\n")}</g>`, g.join("\n"),
    cta(t, H - 86, "Start a demo call ↗", "", true),
    `<g class="e" ${delay(220)}>${text(264, H - 59, "or call", "m", `font-size="12" fill="${t.fg2}"`)}${text(322, H - 58, PHONE, "m", `font-size="15" font-weight="700" fill="${t.fg}"`)}${text(490, H - 59, "· the same AI, any time", "m", `font-size="12" fill="${t.fg2}"`)}</g>`,
    caption(t, H, "an illustrative call · try the real one: in your browser or by phone")];
  return svg(W, H, t, body.join("\n"), { title: "Voice AI: a demo call where the agent answers, qualifies the lead, books a visit and logs the call", fonts: "IM" });
}

// ---------------------------------------------------------------- 11. CuneiHire: applicants to hires
function cuneihire(t) {
  const H = 456, T = 12, hold = 11.3;
  const out = [panelHead(t, "CUNEIHIRE · HIRING PLATFORM", "Custom-deployed hiring platforms",
    ["Every client gets its own deployment, brand and database, run and", "monitored for them. Desk is live with a demo; Agency adds AI screening."], "LIVE DEMO", "cuneihire", "cuneihire.com")];
  const stages = ["APPLY", "AI SCREEN", "SHORTLIST", "INTERVIEW", "OFFER", "ONBOARD"];
  const xs = stages.map((_, i) => 48 + 124 * (i + 0.5));
  const lanes = [0, 1, 2, 3, 4].map((j) => 248 + j * 24);
  const v = 124 / 0.8, x0 = 56;
  const stops = [1, 3, 1, 2, 5, 1, 4, 1, 2, 3, 1, 5, 2, 1];
  const g = [], cand = [];
  // the board
  g.push(`<rect x="${xs[1] - 30}" y="228" width="60" height="132" rx="8" fill="${t.accent}" opacity=".08"/>`);
  lanes.forEach((y) => g.push(dotted(t, `M${x0},${y} L${W - 56},${y}`)));
  xs.forEach((x) => g.push(`<line x1="${x}" y1="232" x2="${x}" y2="356" stroke="${t.line}" stroke-width="1.5"/>`));
  g.push(`<rect x="${xs[1] - 22}" width="44" height="2" rx="1" fill="${t.accent}" y="236"><animate attributeName="y" values="236;352;236" dur="2.4s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines="${EASE};${EASE}"/></rect>`);
  stages.forEach((s, i) => g.push(text(xs[i], 212, s, "m", `${label11(t, i === 1 ? t.accentText : t.fg2)} text-anchor="middle"`)));
  // candidates move along the lanes; most stop at a stage, a few are hired
  const passed = stages.map(() => []);
  stops.forEach((s, c) => {
    const lane = lanes[c % lanes.length], b = 0.3 + c * 0.55, end = xs[s], arr = b + (end - x0) / v;
    for (let k = 0; k <= s; k++) passed[k].push(b + (xs[k] - x0) / v);
    const hired = s === stages.length - 1;
    const fade = hired ? [[0, 0], [b, 0], [b + 0.15, 1], [hold, 1], [hold + 0.3, 0]] : [[0, 0], [b, 0], [b + 0.15, 1], [arr, 1], [arr + 0.5, 0]];
    cand.push(`<circle r="5" fill="${t.fg2}" opacity="0"><animateMotion dur="${T}s" repeatCount="indefinite" path="M${x0},${lane} L${end},${lane}" calcMode="linear" keyPoints="0;0;1;1" keyTimes="0;${(b / T).toFixed(4)};${(arr / T).toFixed(4)};1"/>${anim("opacity", T, fade)}${anim("fill", T, [[0, t.fg2], [arr, hired ? t.accent : t.fg3]], true)}</circle>`);
    if (hired) cand.push(`<circle cx="${end}" cy="${lane}" r="5" fill="none" stroke="${t.accent}" stroke-width="1.5" opacity="0">${anim("r", T, [[0, 5], [arr, 5], [arr + 0.7, 18]])}${anim("opacity", T, [[0, 0], [arr, 0], [arr + 0.01, 0.9], [arr + 0.7, 0]])}</circle>`);
  });
  // live counters under each stage
  const counters = [];
  stages.forEach((_, k) => {
    const ts = passed[k].sort((a, b) => a - b);
    const num = (s, fill) => text(xs[k], 388, s, "m", `font-size="15" font-weight="700" text-anchor="middle" fill="${fill}"`);
    counters.push(`<g>${anim("opacity", T, [[0, 1], [ts[0], 0], [hold + 0.3, 1]], true)}${num("0", t.fg3)}</g>`);
    ts.forEach((s, n) => counters.push(`<g opacity="0">${during(T, s, n + 1 < ts.length ? ts[n + 1] : hold + 0.3)}${num(String(n + 1), k === stages.length - 1 ? t.accentText : t.fg)}</g>`));
  });
  const body = [out.join("\n"), `<g class="f" ${delay(160)}>${g.join("\n")}</g>`, cand.join("\n"), `<g class="f" ${delay(240)}>${counters.join("\n")}</g>`,
    caption(t, H, "an illustrative flow")];
  return svg(W, H, t, body.join("\n"), { top: HEAD_H, title: "CuneiHire: applicants flow through AI screening, shortlist, interview and offer to onboarding" });
}

// ---------------------------------------------------------------- 12. a Claude Code session, replayed
function session(t) {
  const H = 512, T = 16, hold = 15.2;
  const out = [];
  out.push(`<line x1="0" y1="48" x2="${W}" y2="48" stroke="${t.line}"/>`);
  [24, 44, 64].forEach((x) => out.push(`<circle cx="${x}" cy="24" r="6" fill="none" stroke="${t.fg3}" stroke-width="1.5"/>`));
  out.push(text(W / 2, 29, "claude · ~/voice-agent", "m", `font-size="13" text-anchor="middle" fill="${t.fg2}"`));
  out.push(text(W - 24, 29, "a typical session, replayed", "m", `font-size="11" text-anchor="end" fill="${t.fg3}"`));
  out.push(`<g class="e" ${delay(60)}><rect x="32" y="72" width="400" height="64" rx="8" fill="none" stroke="${t.accent}" stroke-width="1.5"/>
${text(48, 99, "✶", "m", `font-size="15" fill="${t.accent}"`)}${text(68, 98, "Welcome to Claude Code", "m", `font-size="13" font-weight="700" fill="${t.fg}"`)}
${text(68, 120, "cwd: ~/voice-agent", "m", `font-size="12" fill="${t.fg3}"`)}</g>`);

  const defs = [], run = [];
  const prompt = "add a voice agent that books visits into the CRM";
  const p = typed("pr", 52, 172, `<tspan fill="${t.fg}">${esc(prompt)}</tspan>`, prompt.length, T, 0.6, 0.04, 13);
  defs.push(p.def);
  run.push(text(32, 172, ">", "m", `font-size="13" font-weight="700" fill="${t.accentText}"`), p.el);
  const tools = [
    ["Read", "docs/memory.md · skills/voice-ai", "context loaded", 4.0],
    ["Plan", "webhook → agent → calendar → CRM", "4 steps", 4.8],
    ["Write", "src/voice/agent.ts", "+184 lines", 5.6],
    ["Write", "src/voice/booking.ts", "+96 lines", 6.3],
    ["Bash", "npm test", "✓ 14 passed", 7.0, 8.0],
    ["Update", "docs/public/voice.md", "docs current", 8.4],
    ["Bash", "vercel deploy --prod", "✓ live", 9.0, 10.0],
  ];
  tools.forEach(([verb, what, result, at, doneAt], i) => {
    const y = 212 + i * 24, done = doneAt || at + 0.35;
    const res = (s, fill) => text(W - 32, y, s, "m", `font-size="13" text-anchor="end" fill="${fill}"`);
    run.push(`<g opacity="0">${anim("opacity", T, [[0, 0], [at, 0], [at + 0.15, 1]])}
<circle cx="37" cy="${y - 4}" r="4" fill="${t.fg3}">${anim("fill", T, [[0, t.fg3], [done, t.accent]], true)}</circle>
${text(50, y, verb, "m", `font-size="13" font-weight="700" fill="${t.fg}"`)}${text(108, y, what, "m", `font-size="13" fill="${t.fg2}"`)}
${doneAt ? `<g>${during(T, 0, doneAt)}${res("running…", t.fg3)}</g>` : ""}<g opacity="0">${anim("opacity", T, [[0, 0], [done, 1]], true)}${res(result, result.startsWith("✓") ? t.accentText : t.fg3)}</g></g>`);
  });
  run.push(`<g opacity="0">${anim("opacity", T, [[0, 0], [10.6, 0], [10.8, 1]])}<text x="32" y="392" class="m" font-size="13" xml:space="preserve"><tspan fill="${t.accentText}" font-weight="700">✓</tspan><tspan fill="${t.fg}">  Shipped. It answers, qualifies, books and logs every call.</tspan></text></g>`);

  // the status line with Claude Code's spinner while it works
  const glyphs = ["·", "•", "✶", "✶", "•", "·"];
  const spin = glyphs.map((c, j) => {
    const a = (j / glyphs.length).toFixed(4), b = ((j + 1) / glyphs.length).toFixed(4);
    const keys = j === 0 ? `0;${b}` : j === glyphs.length - 1 ? `0;${a}` : `0;${a};${b}`;
    const vals = j === 0 ? "1;0" : j === glyphs.length - 1 ? "0;1" : "0;1;0";
    return `<text x="32" y="432" class="m" font-size="15" fill="${t.accent}" opacity="${j ? 0 : 1}">${c}<animate attributeName="opacity" dur="0.9s" repeatCount="indefinite" calcMode="discrete" keyTimes="${keys}" values="${vals}"/></text>`;
  }).join("");
  const verbs = [["Thinking…", 2.7, 4.8], ["Writing…", 4.8, 7.0], ["Testing…", 7.0, 8.4], ["Documenting…", 8.4, 9.0], ["Deploying…", 9.0, 10.3]];
  const status = verbs.map(([w, a, b]) => `<g opacity="0">${during(T, a, b)}${text(52, 431, w, "m", `font-size="13" fill="${t.accentText}"`)}${text(r1(52 + (w.length + 1) * 7.8), 431, "(esc to interrupt)", "m", `font-size="12" fill="${t.fg3}"`)}</g>`).join("");
  run.push(`<g opacity="0">${anim("opacity", T, [[0, 0], [2.7, 1], [10.3, 0]], true)}${spin}${status}</g>`);

  out.push(`<defs>${defs.join("")}</defs>`);
  out.push(`<g>${anim("opacity", T, [[0, 1], [hold, 1], [hold + 0.4, 0]])}${run.join("\n")}</g>`);
  out.push(`<rect x="32" y="452" width="${W - 64}" height="36" rx="8" fill="none" stroke="${t.line}"/>${text(48, 475, ">", "m", `font-size="13" fill="${t.fg3}"`)}`);
  out.push(`<rect x="64" y="463" width="8" height="16" fill="${t.fg2}"><animate attributeName="opacity" dur="1s" repeatCount="indefinite" calcMode="discrete" values="1;0"/></rect>`);
  return svg(W, H, t, out.join("\n"), { title: "A Claude Code session, replayed: from one prompt to a tested, documented, deployed voice agent", fonts: "M", frame: true });
}

// ---------------------------------------------------------------- 14. the hive: everything I run, in one ASCII honeycomb
function hive(t) {
  const H = 400, cw = 7.8, lh = 16, top = 52;
  const TPL = ["   ________   ", "  /        \\  ", " /          \\ ", "/            \\", "\\            /", " \\          / ", "  \\________/  "];
  const ox = W - 48 - 36 * cw; // the flower is 36 characters wide, 19 rows tall
  const base = (r) => top + r * lh + 12;
  const cells = [
    { c: 1, r: 6, name: "UMS", role: "the hub", center: true },
    { c: 1, r: 0, name: "Konekt", role: "outreach" },
    { c: 2, r: 3, name: "Outbound", role: "emails" },
    { c: 2, r: 9, name: "Voice AI", role: "calls" },
    { c: 1, r: 12, name: "n8n", role: "workflows" },
    { c: 0, r: 9, name: "Claude Code", role: "building" },
    { c: 0, r: 3, name: "CRM", role: "lead sync" },
  ];
  cells.forEach((h) => { h.x = r1(ox + h.c * 11 * cw); h.cx = r1(h.x + 7 * cw); h.cy = base(h.r + 3) - 2; });
  const C = cells[0], ring = cells.slice(1);
  const out = [panelHead(t, "THE HIVE", "One hive, every system",
    ["The systems I build and run, in one", "honeycomb. UMS sits in the middle: CRM,", "projects, agent memory and one inbox.", "The moving dots are agents at work."], null)];
  [["500+", "emails a week", 48], ["3x", "reply rate", 192], ["24/7", "agents at work", 320]].forEach(([n, l, x], i) =>
    out.push(`<g class="e" ${delay(180 + i * 60)}>${text(x, 296, n, "s", `font-size="28" font-weight="700" letter-spacing="-0.5" fill="${i === 2 ? t.accentText : t.fg}"`)}${text(x, 322, l, "s", `font-size="15" fill="${t.fg2}"`)}</g>`));

  // outlines: the ring first, the center last so its orange edges win where they touch
  const hex = (h, fill, extra = "") => `<text class="m" font-size="13" fill="${fill}" xml:space="preserve" ${extra}>${TPL.map((row, i) => `<tspan x="${h.x}" y="${base(h.r + i)}">${esc(row)}</tspan>`).join("")}</text>`;
  const honey = [1, 2, 3, 4, 5].map((i) => {
    const inner = TPL[i].trim().length - 2, pad = TPL[i].indexOf(TPL[i].trim()) + 1;
    return `<tspan x="${r1(C.x + pad * cw)}" y="${base(C.r + i)}">${esc(Array.from({ length: inner }, (_, k) => ((k + i) % 2 ? " " : "·")).join(""))}</tspan>`;
  }).join("");
  const comb = [...ring.map((h) => hex(h, t.fg3)), `<text class="m" font-size="13" fill="${t.accent}" opacity=".55" xml:space="preserve">${honey}</text>`, hex(C, t.accent)];

  // agents: each ring cell trades with the center on its own loop; one more patrols the ring
  const bees = [];
  const trail = (path, dur, begin) => [[3, 1, 0], [2.2, 0.5, 0.07], [1.6, 0.25, 0.14]].map(([r, o, lag]) =>
    `<circle r="${r}" fill="${t.accent}" opacity="${o}"><animateMotion dur="${dur}s" begin="${r1(-begin - lag)}s" repeatCount="indefinite" path="${path}"/></circle>`).join("");
  ring.forEach((h, i) => {
    const dx = C.cx - h.cx, dy = C.cy - h.cy, len = Math.hypot(dx, dy), px = (-dy / len) * 26, py = (dx / len) * 26;
    const mx = (h.cx + C.cx) / 2, my = (h.cy + C.cy) / 2;
    const path = `M${h.cx},${h.cy} Q${r1(mx + px)},${r1(my + py)} ${C.cx},${C.cy} Q${r1(mx - px)},${r1(my - py)} ${h.cx},${h.cy}`;
    bees.push(trail(path, r1(2.6 + (i % 3) * 0.4), r1(i * 0.55)));
  });
  bees.push(trail(`M${ring.map((h) => `${h.cx},${h.cy}`).join(" L")} Z`, 9, 0));

  // label plates sit on top, so agents fly "into" a cell
  const labels = cells.map((h) => {
    const w = Math.max(h.name.length, h.role.length) * cw + 12;
    return `<rect x="${r1(h.cx - w / 2)}" y="${base(h.r + 3) - 15}" width="${r1(w)}" height="38" rx="6" fill="${t.bg}"/>`
      + text(h.cx, base(h.r + 3), h.name, "m", `font-size="13" font-weight="700" text-anchor="middle" fill="${h.center ? t.accentText : t.fg}"`)
      + text(h.cx, base(h.r + 4), h.role, "m", `font-size="11" text-anchor="middle" fill="${t.fg3}"`);
  });
  const body = [out.join("\n"), `<g class="f" ${delay(120)}>${comb.join("\n")}</g>`, `<g class="f" ${delay(300)}>${bees.join("\n")}</g>`, `<g class="f" ${delay(160)}>${labels.join("\n")}</g>`];
  return svg(W, H, t, body.join("\n"), { title: "The hive: UMS in the center of an ASCII honeycomb with Konekt, outbound, voice AI, n8n, Claude Code and the CRM around it, agents moving between them" });
}

// ---------------------------------------------------------------- 13. guestbook
// Visitors sign by opening an issue titled "guestbook". The issues are the database: every build
// re-reads them (public data), so concurrent signatures never conflict. Label an issue "hide" to drop it.
async function loadGuestbook() {
  const cached = JSON.parse(await readFile(at("data/guestbook.json"), "utf8").catch(() => "[]"));
  if (!TOKEN) return cached;
  const headers = { Authorization: `bearer ${TOKEN}`, "User-Agent": "profile-build", Accept: "application/vnd.github+json" };
  let issues = [];
  for (let page = 1; page <= 5; page++) {
    let res;
    try { res = await fetch(`https://api.github.com/repos/${LOGIN}/${LOGIN}/issues?state=all&per_page=100&page=${page}&sort=created&direction=asc`, { headers }); }
    catch { console.log("guestbook: network error, using cache"); return cached; }
    if (!res.ok) { console.log(`guestbook: HTTP ${res.status}, using cache`); return cached; }
    const batch = await res.json();
    issues = issues.concat(batch);
    if (batch.length < 100) break;
  }
  const seen = new Set(), list = [];
  for (const i of issues) {
    if (i.pull_request || !/^\s*guestbook\b/i.test(i.title || "")) continue;
    if (i.user?.type !== "User" || (i.labels || []).some((l) => l.name === "hide")) continue;
    const login = i.user.login;
    if (!/^[A-Za-z0-9-]{1,39}$/.test(login) || seen.has(login.toLowerCase())) continue;
    seen.add(login.toLowerCase());
    list.push({ login, id: i.user.id, date: i.created_at.slice(0, 10) });
  }
  const keep = list.reverse().slice(0, 48); // newest first
  for (const g of keep) {
    const hit = cached.find((c) => c.login === g.login && c.avatar);
    if (hit) { g.avatar = hit.avatar; continue; }
    try {
      const r = await fetch(`https://avatars.githubusercontent.com/u/${g.id}?s=64&v=4`);
      const type = (r.headers.get("content-type") || "").split(";")[0];
      if (r.ok && /^image\/(png|jpeg|gif|webp)$/.test(type)) g.avatar = `data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
    } catch { /* drawn as an initial instead */ }
  }
  console.log(`guestbook: ${keep.length} signature${keep.length === 1 ? "" : "s"}`);
  return keep;
}

function guestbook(t, entries) {
  const per = 12, cell = 62, top = 216, rowH = 84;
  const slots = Math.ceil((entries.length + 1) / per) * per; // always one open seat
  const H = top + (slots / per) * rowH + 24;
  const n = entries.length;
  const out = [panelHead(t, "GUESTBOOK", "Sign the wall",
    ["Open an issue titled guestbook and your avatar lands here in about", "a minute. A GitHub Action reads it, redraws this wall and closes it."], null)];
  out.push(`<g class="e">${text(W - 48, 72, `${n} signature${n === 1 ? "" : "s"}`, "m", `${label11(t, t.fg2)} text-anchor="end"`)}</g>`);
  const defs = [], cells = [];
  const short = (s) => (s.length > 8 ? s.slice(0, 7) + "…" : s);
  for (let k = 0; k < slots; k++) {
    const cx = 48 + cell * (k % per) + cell / 2, cy = top + Math.floor(k / per) * rowH + 20, e = entries[k];
    const d = delay(160 + Math.min(k, 24) * 20);
    if (e) {
      defs.push(`<clipPath id="av${k}"><circle cx="${cx}" cy="${cy}" r="20"/></clipPath>`);
      const face = e.avatar
        ? `<image href="${e.avatar}" x="${cx - 20}" y="${cy - 20}" width="40" height="40" preserveAspectRatio="xMidYMid slice" clip-path="url(#av${k})"/>`
        : `<circle cx="${cx}" cy="${cy}" r="20" fill="${t.surface}"/>${text(cx, cy + 5, e.login[0].toUpperCase(), "s", `font-size="15" font-weight="700" text-anchor="middle" fill="${t.fg}"`)}`;
      cells.push(`<g class="e" ${d}>${face}<circle cx="${cx}" cy="${cy}" r="20.5" fill="none" stroke="${k === 0 ? t.accent : t.line}" stroke-width="${k === 0 ? 2 : 1}"/>${text(cx, cy + 38, short(e.login), "m", `font-size="11" text-anchor="middle" fill="${k === 0 ? t.accentText : t.fg2}"`)}</g>`);
    } else if (k === n) {
      cells.push(`<g class="e" ${d}><circle cx="${cx}" cy="${cy}" r="20" fill="none" stroke="${t.accent}" stroke-width="1.5" stroke-dasharray="3 4"><animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="12s" repeatCount="indefinite"/></circle>${text(cx, cy + 6, "+", "s", `font-size="20" font-weight="500" text-anchor="middle" fill="${t.accentText}"`)}${text(cx, cy + 38, "you?", "m", `font-size="11" font-weight="700" text-anchor="middle" fill="${t.accentText}"`)}</g>`);
    } else {
      cells.push(`<circle class="f" ${d} cx="${cx}" cy="${cy}" r="20" fill="none" stroke="${t.line}" stroke-dasharray="2 4"/>`);
    }
  }
  return svg(W, H, t, [out.join("\n"), `<defs>${defs.join("")}</defs>`, cells.join("\n")].join("\n"),
    { title: `Guestbook: ${n} signature${n === 1 ? "" : "s"}. Open an issue titled guestbook to sign.` });
}

// ---------------------------------------------------------------- 7. stack grid
async function stack(t) {
  const cols = 10, cellW = (W - 64) / cols, top = 108, rowH = 88;
  const out = [];
  out.push(`<g class="e">${text(48, 72, "STACK", "m", `font-size="13" font-weight="700" letter-spacing="2" fill="${t.accentText}"`)}</g>`);
  for (let i = 0; i < STACK.length; i++) {
    const [slug, label] = STACK[i];
    const raw = await readFile(at(`scripts/icons/${slug}.svg`), "utf8");
    const path = raw.match(/<path d="([^"]+)"/)[1];
    const col = i % cols, row = Math.floor(i / cols);
    const cx = 32 + cellW * col + cellW / 2, y = top + row * rowH;
    const fill = slug === "claude" ? t.accent : t.fg;
    out.push(`<g class="e" ${delay(i * 30)}><g transform="translate(${r1(cx - 14)},${y}) scale(${28 / 24})"><path d="${path}" fill="${fill}"/></g>${text(r1(cx), y + 52, label, "s", `font-size="12" font-weight="500" text-anchor="middle" fill="${t.fg2}"`)}</g>`);
  }
  const H = top + Math.ceil(STACK.length / cols) * rowH + 12;
  return svg(W, H, t, out.join("\n"), { title: `Stack: ${STACK.map((s) => s[1]).join(", ")}` });
}

// ---------------------------------------------------------------- 8. footer
function footer(t) {
  const H = 96;
  const label = "Designed and built with Claude Code", tw = 268, x = W / 2 - (tw + 16) / 2;
  const body = `<g class="e"><circle class="pulse" cx="${x + 4}" cy="48" r="4" fill="${t.accent}"/>${text(x + 16, 53, label, "s", `font-size="15" font-weight="600" fill="${t.fg}"`)}</g>`;
  return svg(W, H, t, body, { title: "Designed and built with Claude Code", fonts: "I" });
}

// ---------------------------------------------------------------- main
// ---------------------------------------------------------------- live data: UMS projects, reviews, Cal ID slots
// Each loader keeps its last good answer in data/*.json, so a failed call or a missing secret never blanks a panel.
// Text from UMS is normalised to what the embedded fonts can draw (straight quotes, no long dashes).
const ch = (...c) => String.fromCharCode(...c);
const DASHES = new RegExp(` *[${ch(0x2014, 0x2013)}] *`, "g"), SQ = new RegExp(`[${ch(0x2018, 0x2019)}]`, "g"), DQ = new RegExp(`[${ch(0x201c, 0x201d)}]`, "g");
const clean = (s) => String(s ?? "").replace(DASHES, ", ").replace(SQ, "'").replace(DQ, '"').replace(/\s+/g, " ").trim();
function wrap(s, n, max = 99) {
  const lines = [];
  for (const w of clean(s).split(" ")) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + " " + w).length <= n) lines[lines.length - 1] = last + " " + w;
    else lines.push(w);
  }
  if (lines.length > max) { lines.length = max; lines[max - 1] = lines[max - 1].replace(/[\s,.;:]*\S*$/, "") + "…"; }
  return lines;
}
async function cached(file, fetcher) {
  try {
    const v = await fetcher();
    if (v) { await writeFile(at(file), JSON.stringify(v, null, 1) + "\n"); return v; }
  } catch (e) { console.log(`${file}: ${e.message}; using the last good copy`); }
  try { return JSON.parse(await readFile(at(file), "utf8")); } catch { return null; }
}
const shorten = (s, n) => {
  let v = clean(s);
  if (v.length > n) v = v.replace(/^(Interactive|Autonomous|Custom|Compliant)\s+/i, "");
  return v.length > n ? v.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : v;
};

async function loadWork() {
  return cached("data/work.json", async () => {
    const r = await fetch("https://ums.cuneihive.com/api/v1/gallery/projects?site=mrkatha", { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`the UMS gallery answered ${r.status}`);
    const all = ((await r.json()).data?.projects || []).filter((p) => OWN.has(p.company?.slug));
    const ai = (p) => p.category === "AI Automation";
    const rank = (a, b) => (b.featured - a.featured) || ((b.metrics || []).length - (a.metrics || []).length) || ((a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    const isLive = (p) => p.status === "live";
    const live = [...all.filter((p) => isLive(p) && ai(p)).sort(rank), ...all.filter((p) => isLive(p) && !ai(p)).sort(rank)].slice(0, 12).map((p) => ({
      slug: p.siteSlug || p.slug, name: clean(p.name), industry: clean(p.industry), client: clean(p.clientName),
      tagline: clean(p.tagline || p.summary).replace(/^AI consultant and implementor, and founder of Cuneihive\.?$/i, "My portfolio: case studies, services and contact."), tags: (p.tags || []).slice(0, 4).map(clean),
      metrics: (p.metrics || []).slice(0, 3).map((m) => ({ value: clean(m.value), label: clean(m.label) })),
    }));
    const now = all.filter((p) => p.status === "building" && ai(p)).sort(rank).map((p) => shorten(p.name, 36));
    if (!live.length) throw new Error("no live projects came back");
    return { live, now };
  });
}

async function loadReviews() {
  const url = process.env.CUNEIHIVE_SITE_SUPABASE_URL, key = process.env.CUNEIHIVE_SITE_SUPABASE_ANON_KEY;
  return cached("data/reviews.json", async () => {
    if (!url || !key) return null;
    const q = "select=reviewer_name,reviewer_company,review_text,rating&is_approved=eq.true&archived_at=is.null&order=featured_rank.asc.nullslast,created_at.desc&limit=4";
    const r = await fetch(`${url}/rest/v1/testimonials?${q}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`the reviews table answered ${r.status}`);
    const rows = await r.json();
    return rows.length ? rows.map((x) => ({ name: clean(x.reviewer_name), company: clean(x.reviewer_company), text: clean(x.review_text), rating: x.rating || 5 })) : null;
  });
}

async function loadSlots() {
  const key = process.env.CALID_API_KEY;
  const times = await cached("data/slots.json", async () => {
    if (!key) return null;
    const start = new Date().toISOString(), end = new Date(Date.now() + 14 * 864e5).toISOString();
    const r = await fetch(`https://api.cal.id/slots?eventTypeId=${CAL.eventTypeId}&start=${start}&end=${end}&timeZone=UTC`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`Cal ID answered ${r.status}`);
    return Object.values((await r.json()).data?.slots || {}).flat().map((x) => x.time).sort();
  });
  const soon = Date.now() + 2 * 3600e3; // the event needs two hours' notice
  return (times || []).filter((x) => Date.parse(x) > soon);
}

// ---------------------------------------------------------------- selected work: one card per live case, from UMS
function cardBody(p, t) {
  const w = 412, h = 320;
  const out = [];
  out.push(`<g class="e">${text(24, 40, p.industry.toUpperCase(), "m", label11(t, t.accentText))}${text(w - 24, 40, (p.client || "Live").toUpperCase(), "m", `${label11(t, t.fg3)} text-anchor="end"`)}</g>`);
  const name = wrap(p.name, 32, 2);
  out.push(`<g class="e" ${delay(60)}>${name.map((l, i) => text(24, 76 + i * 26, l, "s", `font-size="20" font-weight="700" letter-spacing="-0.3" fill="${t.fg}"`)).join("")}</g>`);
  const y0 = 76 + name.length * 26 + 4;
  out.push(`<g class="e" ${delay(120)}>${wrap(p.tagline, 50, 3).map((l, i) => text(24, y0 + i * 20, l, "s", `font-size="14" fill="${t.fg2}"`)).join("")}</g>`);
  if (p.metrics.length) {
    // one row per metric: the number, then what it measures
    out.push(`<g class="e" ${delay(180)}>${p.metrics.map((m, i) => `${text(24, 214 + i * 24, m.value, "s", `font-size="18" font-weight="700" fill="${i === 0 ? t.accentText : t.fg}"`)}${text(100, 213 + i * 24, shorten(m.label, 42), "m", `font-size="11" fill="${t.fg2}"`)}`).join("")}</g>`);
  } else {
    let x = 24;
    const chips = p.tags.map((tag) => {
      const cw = tag.length * 6.6 + 20;
      if (x + cw > w - 24) return "";
      const c = `<rect x="${x}" y="226" width="${r1(cw)}" height="26" rx="13" fill="none" stroke="${t.line}"/>${text(r1(x + cw / 2), 243, tag, "m", `font-size="11" text-anchor="middle" fill="${t.fg2}"`)}`;
      x += cw + 8;
      return c;
    });
    out.push(`<g class="e" ${delay(180)}>${chips.join("")}</g>`);
  }
  out.push(`<line x1="24" y1="${h - 42}" x2="${w - 24}" y2="${h - 42}" stroke="${t.line}"/>`);
  out.push(`<g class="e" ${delay(240)}>${text(24, h - 18, "Read the case ↗", "m", `font-size="12" font-weight="700" fill="${t.accentText}"`)}<circle class="pulse" cx="${w - 64}" cy="${h - 22}" r="3.5" fill="${t.accent}"/>${text(w - 24, h - 18, "LIVE", "m", `${label11(t, t.fg2)} text-anchor="end"`)}</g>`);
  return out.join("\n");
}
// ---------------------------------------------------------------- inside the workflows: my n8n, as n8n draws it
// The showcase workflows leave my n8n as bare skeletons (scripts/n8n-sync.mjs: nodes, positions and lines; no prompts,
// code, URLs or keys) and n8n's own preview canvas draws them (scripts/n8n-capture.mjs: the pictures in assets/flows
// and where every node and line landed, data/workflows/*.geo.json). Each workflow gets two views: the whole of it as
// laid out in my editor, then six nodes of its main path up close. Light runs along the real lines in the order the
// workflow runs; then the next workflow fades in over it.
const FLOWS = []; // the featured ones, filled by main() from data/workflows
let FLOWS_ALL = 0; // how many the page at mrkatha.github.io/workflows shows
const SUBNODE = /lmChat|embeddings|memory|outputParser|vectorStore|tool|Model/i;
// when each node is reached, in steps: breadth-first from the nodes nothing runs into, along the main lines;
// models, memory and tools light up with the node they plug into
function flowSteps(geo) {
  const out = {}, into = {}, step = {};
  for (const e of geo.edges) if (e.kind === "main") { (out[e.s] ??= []).push(e.t); into[e.t] = true; }
  let q = geo.nodes.filter((n) => !into[n.id] && out[n.id]).map((n) => n.id);
  for (const id of q) step[id] = 0;
  while (q.length) {
    const next = [];
    for (const id of q) for (const to of out[id] || []) if (step[to] === undefined) { step[to] = step[id] + 1; next.push(to); }
    q = next;
  }
  for (const e of geo.edges) if (e.kind !== "main" && step[e.t] !== undefined && step[e.s] === undefined) step[e.s] = step[e.t];
  return step;
}
// a dot of light with a soft halo, travelling a path between second a and second b of the loop
function spark(T, path, a, b, fill, r) {
  const ka = (a / T).toFixed(4), kb = (b / T).toFixed(4);
  return `<g opacity="0"><animateMotion dur="${T}s" repeatCount="indefinite" path="${path}" calcMode="spline" keyPoints="0;0;1;1" keyTimes="0;${ka};${kb};1" keySplines="0 0 1 1;${EASE};0 0 1 1"/>${anim("opacity", T, [[0, 0], [a, 0], [a + 0.06, 1], [b - 0.06, 1], [b, 0]])}<circle r="${r1(r * 2.4)}" fill="${fill}" opacity=".3"/><circle r="${r}" fill="${fill}"/></g>`;
}
// one view of a workflow: n8n's picture, zoomed to the nodes (at most 1.3x, the picture has 1.5x the pixels), with the
// light running through it from second a to second b
function flowView(t, img, geo, T, a, b, top, fw, fh) {
  const step = flowSteps(geo), steps = Math.max(1, ...Object.values(step)), hop = Math.min(0.7, (b - a) / (steps + 1));
  const at = (id) => a + step[id] * hop;
  const xs = geo.nodes.flatMap((n) => [n.x, n.x + n.w]), ys = geo.nodes.flatMap((n) => [n.y, n.y + n.h]);
  const bx = [Math.min(...xs) - 40, Math.max(...xs) + 40], by = [Math.min(...ys) - 44, Math.max(...ys) + 16]; // room for node names at the sides, the label at the top
  const z = Math.max(1, Math.min(1.3, fw / (bx[1] - bx[0]), fh / (by[1] - by[0])));
  // the zoom centres on the nodes, but never so far that the picture's edge shows
  const cx = Math.min(Math.max((bx[0] + bx[1]) / 2, fw / (2 * z)), fw - fw / (2 * z)), cy = Math.min(Math.max((by[0] + by[1]) / 2, fh / (2 * z)), fh - fh / (2 * z));
  const sizes = geo.nodes.filter((n) => !/stickyNote/.test(n.type)).map((n) => Math.min(n.w, n.h)).sort((p, q) => p - q);
  const unit = (sizes[Math.floor(sizes.length / 2)] || 8) * z, r = Math.max(1.8, Math.min(3.6, unit * 0.12)) / z;
  const dots = geo.edges.filter((e) => step[e.s] !== undefined).map((e) => {
    const d = "M" + e.pts.map(([px, py]) => `${r1(px)},${r1(py)}`).join(" L");
    const t0 = e.kind === "main" ? at(e.s) : at(e.t) - hop * 0.8;
    return spark(T, d, r1(t0), r1(t0 + hop), t.accent, r);
  });
  // each node outlined in orange as the light reaches it (too small to see on the biggest workflows, so left out)
  const glows = unit < 6 ? [] : geo.nodes.filter((n) => step[n.id] !== undefined && !/stickyNote/.test(n.type)).map((n) => {
    const g = 1.5 / z, round = SUBNODE.test(n.type) && Math.abs(n.w - n.h) < 2 ? n.w / 2 + g : Math.min(n.w, n.h) * 0.16 + g, t1 = r1(at(n.id));
    return `<rect x="${r1(n.x - g)}" y="${r1(n.y - g)}" width="${r1(n.w + 2 * g)}" height="${r1(n.h + 2 * g)}" rx="${r1(round)}" fill="none" stroke="${t.accent}" stroke-width="${r1(1.6 / z)}" opacity="0">${anim("opacity", T, [[0, 0], [t1, 0], [t1 + 0.12, 1], [t1 + 1.1, 0]])}</rect>`;
  });
  return `<g transform="translate(${r1(48 + fw / 2)} ${r1(top + fh / 2)}) scale(${r1(z * 100) / 100}) translate(${r1(-cx)} ${r1(-cy)})"><image href="data:image/jpeg;base64,${img}" x="0" y="0" width="${fw}" height="${fh}"/>${glows.join("")}${dots.join("")}</g>`;
}
function flows(t, theme) {
  const N = FLOWS.length, P = 11, S = 0.6, T = N * P, top = 196, fw = W - 96, fh = 400;
  const out = [panelHead(t, "INSIDE THE WORKFLOWS", "Real workflows from my n8n, running", ["Synced from my n8n and drawn by n8n's own canvas: the whole workflow, then its", "main path up close. The light follows the order it runs in. Click for all of them."], `${FLOWS_ALL} WORKFLOWS`)];
  out.push(`<defs><clipPath id="flowclip"><rect x="48" y="${top}" width="${fw}" height="${fh}" rx="12"/></clipPath></defs>`);
  // a small label over the picture saying which view it is
  const pill = (label, k) => `<g opacity="${k}"><rect x="60" y="${top + 12}" width="${r1(label.length * 7.6 + 22)}" height="22" rx="11" fill="${t.bg}" opacity=".85"/>${text(72, top + 27, label, "m", `font-size="11" font-weight="700" letter-spacing="1" fill="${t.fg2}"`)}</g>`;
  // later slides sit on top: each fades in over the one before, which stays solid until it is covered;
  // the last fades out to uncover the first, so the loop has no gap. Inside a slide the close-up fades in over the
  // whole view halfway through, and goes again once the next slide covers it
  const slides = FLOWS.map((fl, k) => {
    const s0 = k * P, mid = s0 + 5.4, end = (k + 1) * P;
    const pts = k === 0 ? null : k === N - 1 ? [[0, 0], [s0 - S, 0], [s0, 1], [T - S, 1], [T, 0]] : [[0, 0], [s0 - S, 0], [s0, 1], [end, 1], [end + 0.02, 0]];
    const closePts = k === N - 1 ? [[0, 0], [mid, 0], [mid + 0.5, 1], [T, 1]] : [[0, 0], [mid, 0], [mid + 0.5, 1], [end, 1], [end + 0.02, 0]];
    const whole = flowView(t, fl.img.all[theme], fl.geo.views.all, T, s0 + 0.8, mid - 0.4, top, fw, fh);
    const close = flowView(t, fl.img.close[theme], fl.geo.views.close, T, mid + 0.7, end - 0.9, top, fw, fh);
    return `<g${k ? ' opacity="0"' : ""}>${pts ? anim("opacity", T, pts) : ""}${whole}${pill(`WHOLE WORKFLOW  ·  ${fmt(fl.stats.nodes)} NODES`, 1)}<g opacity="0">${anim("opacity", T, closePts)}${close}${pill("UP CLOSE  ·  THE MAIN PATH", 1)}</g></g>`;
  });
  out.push(`<g clip-path="url(#flowclip)">${slides.join("\n")}</g><rect x="48.5" y="${top + 0.5}" width="${fw - 1}" height="${fh - 1}" rx="11.5" fill="none" stroke="${t.line}"/>`);
  // the caption under the frame: what it is, what it does, what it is built from. Dips out and back in at each
  // change, so two captions never overlap
  const cy = top + fh + 34;
  out.push(FLOWS.map((fl, k) => {
    const a = k * P, b = k === N - 1 ? T - S : (k + 1) * P - S;
    const pts = k === 0 ? [[0, 1], [b, 1], [b + 0.3, 0], [T - 0.3, 0], [T, 1]] : [[0, 0], [a - 0.3, 0], [a, 1], [b, 1], [b + 0.3, 0]];
    const how = wrap(fl.how, 104, 2);
    const facts = [`${fmt(fl.stats.nodes)} nodes`, ...fl.stats.apps.slice(0, 6)].join("  ·  ");
    return `<g opacity="${k ? 0 : 1}">${anim("opacity", T, pts)}${text(48, cy, fl.kind, "m", `font-size="12" font-weight="700" letter-spacing="1.5" fill="${t.accentText}"`)}${text(48 + fl.kind.length * 8.6 + 16, cy, fl.title, "s", `font-size="15" font-weight="600" fill="${t.fg}"`)}${how.map((l, i) => text(48, cy + 26 + i * 20, l, "s", `font-size="13" fill="${t.fg2}"`)).join("")}${text(48, cy + 26 + how.length * 20 + 6, facts, "m", `font-size="11" fill="${t.fg3}"`)}</g>`;
  }).join(""));
  const dy = cy + 26 + 2 * 20 + 6 + 34;
  out.push(FLOWS.map((_, k) => {
    const pts = k === 0 ? [[0, t.accent], [P - S / 2, t.fg3], [T - S / 2, t.accent]] : [[0, t.fg3], [k * P - S / 2, t.accent], [(k + 1) * P - S / 2, t.fg3]];
    return `<rect x="${48 + k * 16}" y="${dy - 8}" width="8" height="8" rx="4" fill="${k === 0 ? t.accent : t.fg3}">${anim("fill", T, pts, true)}</rect>`;
  }).join("") + text(48 + N * 16 + 8, dy, `structure only: prompts, code and keys stay in my n8n  ·  ${FLOWS_ALL} on the page, click to open`, "m", `font-size="11" fill="${t.fg3}"`));
  return svg(W, dy + 40, t, out.join("\n"), { title: "Inside the workflows: real n8n workflows drawn by n8n's own canvas, with light showing the order they run in", frame: true });
}

// ---------------------------------------------------------------- tiles: one small card per project or case study
// GitHub gives each picture one link, so every project and every case study is its own small picture in a grid of
// three (32.5% each). The card is drawn inset in its canvas, so the grid gets gaps without any CSS.
const TW = 400, TH = 214;
const TALK_URL = "https://mrkatha.github.io/talk/";
const ASK_URL = "https://github.com/MrKatha/MrKatha/issues/new?title=ask%3A%20&body=Write%20your%20question%20after%20ask%3A%20in%20the%20title%2C%20or%20here.%20Press%20Create%3B%20the%20answer%20arrives%20as%20a%20comment%20in%20about%20a%20minute.";
// my own products and tools: each card opens the thing itself
const PROJECTS = [
  { label: "VOICE AI", title: "AI voice agent", sub: "Answers, qualifies and books calls", status: "LIVE", cta: "Talk to it", mark: "voice", href: TALK_URL },
  { label: "LINKEDIN OUTREACH", title: "Konekt", sub: "Every LinkedIn account, run as one", status: "LIVE", cta: "konekt.so", brand: "konekt", href: "https://konekt.so" },
  { label: "HIRING", title: "CuneiHire Desk", sub: "Submission desk for ServiceNow partners", status: "LIVE DEMO", cta: "Try the demo", brand: "cuneihire", href: "https://desk.cuneihire.com" },
  { label: "HIRING", title: "CuneiHire Agency", sub: "AI recruitment platform for agencies", status: "EARLY ACCESS", cta: "cuneihire.com", brand: "cuneihire", href: "https://cuneihire.com" },
  { label: "COMMAND CENTER", title: "UMS", sub: "CRM, agent memory, vault and inbox", status: "IN DAILY USE", cta: "See my work", mark: "grid", href: "https://msa.cuneihive.com" },
  { label: "GITHUB AI", title: "Ask my AI", sub: "Open an issue, Claude answers it", status: "LIVE", cta: "Ask a question", mark: "ask", href: ASK_URL },
];
// small marks for projects that have no logo, 32 px
function mark(t, kind, x, y) {
  if (kind === "voice") return [8, 18, 28, 16, 6].map((h, i) => `<rect x="${x + 1 + i * 6.5}" y="${y + 16 - h / 2}" width="4" height="${h}" rx="2" fill="${t.fg}"/>`).join("");
  if (kind === "grid") return [[0, 0], [17, 0], [0, 17], [17, 17]].map(([dx, dy], i) => `<rect x="${x + dx}" y="${y + dy}" width="14" height="14" rx="3" fill="${i === 3 ? t.accent : t.fg}"/>`).join("");
  if (kind === "ask") return `<rect x="${x + 1.25}" y="${y + 2.25}" width="29.5" height="21" rx="6" fill="none" stroke="${t.fg}" stroke-width="2.5"/><path d="M${x + 8},${y + 23} v8 l8,-8 z" fill="${t.fg}"/>${text(x + 16, y + 19, "?", "m", `font-size="15" font-weight="700" text-anchor="middle" fill="${t.fg}"`)}`;
  return "";
}
function tile(t, { head, titleY, title, sub, foot, status, statusTop = false, live = true, alt, maxLines = 2 }) {
  const lines = wrap(title, 22, maxLines), sy = statusTop ? 52 : 190;
  const statusSvg = status ? `<circle ${live ? 'class="pulse" ' : ""}cx="${r1(TW - 30 - status.length * 9.4 - 10)}" cy="${sy - 5}" r="4" fill="${live ? t.accent : t.fg3}"/>${text(TW - 30, sy, status, "m", `font-size="14" font-weight="700" letter-spacing="1" text-anchor="end" fill="${t.fg2}"`)}` : "";
  const body = [
    `<rect x="6.5" y="6.5" width="${TW - 13}" height="${TH - 13}" rx="14" fill="${t.surface}" stroke="${t.line}"/>`,
    head,
    lines.map((l, i) => text(30, titleY + i * 32, l, "s", `font-size="27" font-weight="700" letter-spacing="-0.3" fill="${t.fg}"`)).join(""),
    sub && lines.length < 3 ? text(30, titleY + (lines.length - 1) * 32 + 28, sub, "s", `font-size="17" fill="${t.fg2}"`) : "",
    text(30, 190, `${foot} ↗`, "m", `font-size="15" font-weight="700" fill="${t.accentText}"`),
    statusSvg,
  ];
  return svg(TW, TH, t, `<g class="e">${body.join("")}</g>`, { title: alt, fonts: "IM" });
}
const clip = (v, n) => (v.length > n ? v.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : v);
function projectTile(t, p) {
  const m = p.brand ? logo(t, p.brand, 30, 28, 32) : mark(t, p.mark, 30, 28);
  const label = text(30, 96, p.label, "m", label11(t, t.accentText).replace('font-size="11"', 'font-size="14"'));
  return tile(t, { head: m + label, titleY: 132, title: p.title, sub: p.sub, foot: p.cta, status: p.status, statusTop: true, live: !["BUILDING", "EARLY ACCESS"].includes(p.status), alt: `${p.title}: ${p.sub}. ${p.status.toLowerCase()}; opens ${p.href.replace(/^https?:\/\//, "").replace(/\?.*$/, "")}` });
}
function caseTile(t, p) {
  const label = text(30, 52, clip((p.industry || (/web/.test(p.slug) ? "website" : "case study")).toUpperCase(), 22), "m", label11(t, t.accentText).replace('font-size="11"', 'font-size="14"'))
    + (p.client ? text(TW - 30, 52, clip(p.client.toUpperCase(), 18), "m", `font-size="13" font-weight="700" letter-spacing="1" text-anchor="end" fill="${t.fg3}"`) : "");
  return tile(t, { head: label, titleY: 96, maxLines: 3, title: p.name, sub: clip(p.tagline || "", 40), foot: "Read the case", status: "LIVE", alt: `${p.name}: ${p.tagline}` });
}
function projectsHead(t) {
  return svg(W, 170, t, panelHead(t, "PROJECTS", "Things I built and run", ["My own products and tools, live or in daily use. Each card opens one."], `${PROJECTS.length} PROJECTS`), { title: "Projects: things I built and run" });
}

// ---------------------------------------------------------------- selected work: every live case study, sliding by
// One card shows at a time with the next peeking in from the right; every 4 s the row slides one card to the left,
// and after the last card it is back at the first (the first two are drawn again at the end, so the loop is seamless).
// An image on GitHub can carry only one link, so the panel opens the case-study index; the cards underneath open each case.
function carousel(t, list) {
  const N = list.length, cw = 412, ch = 320, gap = 24, step = cw + gap, P = 4, S = 0.6, T = N * P, top = 196;
  const r4 = (n) => Math.round(n * 10000) / 10000;
  const out = [panelHead(t, "SELECTED WORK", "Case studies, live in production", ["Systems I built and still run, pulled from my command center (UMS).", `All ${N} slide by here; every card underneath opens one.`], `${N} LIVE`, null, "msa.cuneihive.com/projects")];
  const cards = [...list, ...list.slice(0, 2)].map((p, i) => `<g transform="translate(${48 + i * step} ${top})"><rect x=".5" y=".5" width="${cw - 1}" height="${ch - 1}" rx="15.5" fill="${t.surface}" stroke="${t.line}"/>${cardBody(p, t)}</g>`);
  const vals = [], keys = [], splines = [];
  for (let k = 0; k < N; k++) {
    vals.push(`${-k * step} 0`, `${-k * step} 0`);
    keys.push(r4((k * P) / T), r4((k * P + P - S) / T));
    splines.push("0 0 1 1", EASE);
  }
  vals.push(`${-N * step} 0`); keys.push(1);
  const slide = `<animateTransform attributeName="transform" type="translate" dur="${T}s" repeatCount="indefinite" calcMode="spline" keyTimes="${keys.join(";")}" values="${vals.join(";")}" keySplines="${splines.join(";")}"/>`;
  out.push(`<defs><clipPath id="wclip"><rect x="47" y="${top - 8}" width="${W - 48 - 47}" height="${ch + 16}"/></clipPath>
<linearGradient id="wfade" x1="0" x2="${W}" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop offset="${r4(700 / W)}" stop-color="#fff"/><stop offset="${r4((W - 48) / W)}" stop-color="#fff" stop-opacity="0"/></linearGradient>
<mask id="wmask"><rect x="0" y="${top - 8}" width="${W}" height="${ch + 16}" fill="url(#wfade)"/></mask></defs>`);
  out.push(`<g clip-path="url(#wclip)" mask="url(#wmask)"><g>${slide}${cards.join("\n")}</g></g>`);
  // which card is in front: one dot each, orange while its card leads
  const dy = top + ch + 28;
  out.push(list.map((_, k) => {
    const pts = k === 0 ? [[0, t.accent], [P - S / 2, t.fg3], [T - S / 2, t.accent]] : [[0, t.fg3], [k * P - S / 2, t.accent], [(k + 1) * P - S / 2, t.fg3]];
    return `<rect x="${48 + k * 16}" y="${dy - 8}" width="8" height="8" rx="4" fill="${k === 0 ? t.accent : t.fg3}">${anim("fill", T, pts, true)}</rect>`;
  }).join("") + text(48 + N * 16 + 8, dy, `${N} case studies · a new one every ${P} seconds`, "m", `font-size="11" fill="${t.fg3}"`));
  const H = dy + 40;
  return svg(W, H, t, out.join("\n"), { top: HEAD_H, title: `Selected work, ${N} case studies live in production: ${list.map((p) => `${p.name} (${p.tagline})`).join("; ")}` });
}

// ---------------------------------------------------------------- what clients say (approved reviews from cuneihive.com)
function reviews(t, list) {
  const T = 8, star = (x, y, r) => {
    const pts = [];
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r; pts.push(`${r1(x + rr * Math.cos(a))},${r1(y + rr * Math.sin(a))}`); }
    return pts.join(" ");
  };
  const out = [panelHead(t, "CLIENTS", "What clients say", ["Reviews clients left on cuneihive.com, word for word."], null, "cuneihive", "cuneihive.com")];
  let y = 196;
  list.forEach((r, n) => {
    const lines = wrap(r.text, 88);
    const top = y;
    out.push(`<g class="e" ${delay(160 + n * 100)}>
<rect x="48" y="${top - 16}" width="3" height="${lines.length * 24 + 40}" rx="1.5" fill="${t.accent}"/>
${lines.map((l, i) => text(68, top + i * 24, l, "s", `font-size="15" fill="${t.fg}"`)).join("")}
${text(68, top + lines.length * 24 + 16, `${r.name}${r.company ? ` · ${r.company}` : ""}`, "m", `font-size="12" font-weight="700" fill="${t.fg2}"`)}
${[0, 1, 2, 3, 4].map((k) => `<polygon points="${star(W - 120 + k * 16, top + lines.length * 24 + 12, 6)}" fill="${k < r.rating ? t.fg3 : "none"}" stroke="${t.fg3}" stroke-width="1">${k < r.rating ? anim("fill", T, [[0, t.fg3], [0.4 + n * 0.8 + k * 0.12, t.accent], [T - 0.3, t.fg3]], true) : ""}</polygon>`).join("")}</g>`);
    y = top + lines.length * 24 + 64;
  });
  const H = y;
  return svg(W, H, t, out.join("\n"), { top: HEAD_H, title: `What clients say: ${list.map((r) => `"${r.text}" (${r.name}${r.company ? `, ${r.company}` : ""})`).join(" ")}` });
}

// ---------------------------------------------------------------- work with me: book a call, with the next open slots
function book(t, slots) {
  const H = 476;
  const out = [panelHead(t, "LET'S TALK", "Book a call", ["Hiring for an AI role, or need something built? Pick an open time below;", "it goes straight into my calendar, with a Google Meet link."], "OPEN TO ROLES")];
  const days = [];
  for (const s of slots) {
    const d = s.slice(0, 10);
    let day = days.find((x) => x.d === d);
    if (!day) { if (days.length === 3) break; day = { d, times: [] }; days.push(day); }
    if (day.times.length < 6) day.times.push(s.slice(11, 16));
  }
  const g = [text(48, 204, "NEXT OPEN SLOTS · UTC", "m", label11(t, t.fg3))];
  const chips = [];
  days.forEach((day, i) => {
    const x = 48 + i * 256;
    const label = new Date(`${day.d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    g.push(text(x, 236, label, "m", `font-size="13" font-weight="700" fill="${t.fg}"`));
    day.times.forEach((tm, k) => chips.push({ x: x + (k % 2) * 120, y: 252 + Math.floor(k / 2) * 40, tm }));
  });
  if (!days.length) g.push(text(48, 248, "No open slots in the next two weeks. Message me on LinkedIn.", "s", `font-size="15" fill="${t.fg2}"`));
  // an orange cursor walks the open slots, one at a time
  const step = 0.9, T = Math.max(4, chips.length * step);
  chips.forEach((c, n) => {
    const on = n * step, off = on + step;
    g.push(`<rect x="${c.x}" y="${c.y}" width="108" height="32" rx="8" fill="${t.surface}" stroke="${t.line}">${anim("stroke", T, [[0, n === 0 ? t.accent : t.line], [on, t.accent], [off, t.line]], true)}</rect>`);
    g.push(`<text x="${c.x + 54}" y="${c.y + 21}" class="m" font-size="13" text-anchor="middle" fill="${t.fg}">${anim("fill", T, [[0, n === 0 ? t.accentText : t.fg], [on, t.accentText], [off, t.fg]], true)}${esc(c.tm)}</text>`);
  });
  // the call to action, drawn as the one orange button on the page
  g.push(`<rect x="48" y="384" width="184" height="44" rx="8" fill="${t.accent}"/>${text(68, 411, "Pick a time ↗", "s", `font-size="15" font-weight="600" fill="${t.onAccent}"`)}`);
  g.push(text(248, 411, `${CAL.short} · Google Meet or Zoom · 15, 30 or 45 min`, "m", `font-size="12" fill="${t.fg2}"`));
  const body = [out.join("\n"), `<g class="f" ${delay(160)}>${g.join("\n")}</g>`, caption(t, H, "slots refresh every 4 hours · the booking page shows your time zone")];
  const first = days.length ? `Next open slots (UTC): ${days.map((d) => `${d.d} ${d.times.join(", ")}`).join("; ")}.` : "";
  return svg(W, H, t, body.join("\n"), { title: `Book a free 30-minute project call at ${CAL.short}. ${first}` });
}

// ---------------------------------------------------------------- ask my AI: an issue that answers itself
// (the real thing is .github/workflows/ask.yml + scripts/ask.mjs; this panel is an illustrative thread)
function ask(t) {
  const H = 528, T = 14, end = T - 0.4;
  const out = [panelHead(t, "ASK MY AI", "Ask me anything, right here", ["Open an issue that starts with ask: and my AI answers it as a comment in", "about a minute, from what is public on this profile. I read every question."], "ONLINE")];
  const q = "ask: Could you build a WhatsApp agent that books viewings?";
  const ty = typed("aq", 96, 229, `<tspan fill="${t.fg}">${esc(q)}</tspan>`, q.length, T, 0.6, 0.04, 15);
  const answer = [
    "Yes, this is close to work Sohaib does: agents that answer around the clock",
    "and book appointments, wired to your calendar and CRM through n8n. He would",
    "map your enquiry flow first, then build the agent, then run and watch it.",
  ];
  const closedAt = 6.4;
  const g = [
    `<rect x="48" y="196" width="744" height="56" rx="12" fill="${t.surface}" stroke="${t.line}"/>`,
    // open-issue icon, then the closed (answered) one
    `<g>${during(T, 0, closedAt)}<circle cx="74" cy="224" r="8" fill="none" stroke="${t.fg2}" stroke-width="2"/><circle cx="74" cy="224" r="2" fill="${t.fg2}"/>${text(772, 228, "OPEN", "m", `${label11(t, t.fg3)} text-anchor="end"`)}</g>`,
    `<g opacity="0">${during(T, closedAt, end)}<circle cx="74" cy="224" r="9" fill="${t.accent}"/><path d="M70 224.5 l3 3 l6 -6.5" fill="none" stroke="${t.onAccent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${text(772, 228, "ANSWERED", "m", `${label11(t, t.accentText)} text-anchor="end"`)}</g>`,
    ty.el,
    `<g opacity="0">${during(T, 3.2, 4.2)}${text(72, 300, "my AI is reading the question...", "m", `font-size="13" fill="${t.fg3}"`)}</g>`,
    `<g opacity="0">${during(T, 4.2, end)}
<rect x="48" y="268" width="744" height="150" rx="12" fill="${t.surface}" stroke="${t.line}"/>
<rect x="72" y="284" width="3" height="98" rx="1.5" fill="${t.accent}"/>
${text(92, 298, "SOHAIB'S AI · CLAUDE HAIKU 5.5", "m", label11(t, t.accentText))}</g>`,
    ...answer.map((l, i) => `<g opacity="0">${during(T, 4.6 + i * 0.5, end)}${text(92, 326 + i * 24, l, "s", `font-size="15" fill="${t.fg}"`)}</g>`),
    `<g opacity="0">${during(T, closedAt, end)}${text(92, 402, "answered in 52 seconds · every answer ends with a link to book a call", "m", `font-size="12" fill="${t.fg3}"`)}</g>`,
    // the call to action
    `<rect x="48" y="442" width="196" height="44" rx="8" fill="${t.accent}"/>${text(68, 469, "Ask a question ↗", "s", `font-size="15" font-weight="600" fill="${t.onAccent}"`)}`,
    text(260, 469, "opens a new issue · 3 questions a day each", "m", `font-size="12" fill="${t.fg2}"`),
  ];
  const body = [out.join("\n"), `<defs>${ty.def}</defs>`, `<g class="f" ${delay(160)}>${g.join("\n")}</g>`, caption(t, H, "an illustrative thread · real answers come from Claude Haiku 5.5")];
  return svg(W, H, t, body.join("\n"), { title: "Ask my AI: open a GitHub issue whose title starts with ask: and my AI (Claude Haiku 5.5) answers it as a comment in about a minute, from what is public on this profile. Click to ask a question." });
}

// ---------------------------------------------------------------- talk to my AI: the voice page, in miniature
// (the real thing is mrkatha.github.io/talk, a Vapi voice agent set up by scripts/talk-agent.mjs)
function talk(t, calls) {
  const H = calls ? 676 : 548, T = 14, end = T - 0.4, startAt = 1.0, liveAt = 1.6, endAt = 9.8;
  const out = [panelHead(t, "TALK TO MY AI", "Or just talk to it", ["A voice assistant that knows my work and experience, in English, Arabic or", "Urdu. Ask it anything, and it books our call while you talk. No sign-up."], "LIVE")];
  const defs = [], g = [];
  const L = [
    ["AI", "Hi, I'm Sohaib's AI. What brings you here?", 1.8],
    ["YOU", "We need an agent for our support inbox.", 3.4],
    ["AI", "He builds those. One cut triage by about 90%.", 5.1],
    ["YOU", "How would he start?", 6.8],
    ["AI", "He maps your inbox first. Shall I book it?", 7.9],
  ];
  const step = (who) => (who === "AI" ? 0.028 : 0.034);
  const segs = L.map(([who, s, t0]) => ({ who, t0, t1: t0 + s.length * step(who) + 0.1 }));

  // the browser window
  g.push(`<rect x="48" y="196" width="744" height="240" rx="12" fill="${t.surface}" stroke="${t.line}"/>`,
    `<path d="M48.5 236.5 H791.5" stroke="${t.line}"/>`,
    [72, 88, 104].map((x) => `<circle cx="${x}" cy="216" r="5" fill="${t.line}"/>`).join(""),
    `<rect x="300" y="206" width="240" height="20" rx="10" fill="${t.bg}" stroke="${t.line}"/>`,
    text(420, 220, "mrkatha.github.io/talk", "m", `font-size="12" text-anchor="middle" fill="${t.fg2}"`),
    `<path d="M336.5 252 V420" stroke="${t.line}"/>`);

  // the bars: flat while nobody talks, orange for the AI, ink for you (the page does the same)
  const bars = 17, bx = 92, base = 332, rand = rng(11);
  const wave = (fill, maxH) => {
    const r = [];
    for (let i = 0; i < bars; i++) {
      const env = Math.pow(Math.sin((Math.PI * (i + 0.5)) / bars), 0.8);
      const hs = Array.from({ length: 8 }, () => Math.round(4 + env * maxH * (0.15 + 0.85 * rand())));
      r.push(`<rect x="${bx + i * 12}" width="8" rx="4" y="${base - hs[0]}" height="${hs[0]}" fill="${fill}"><animate attributeName="y" dur="0.96s" repeatCount="indefinite" calcMode="discrete" values="${hs.map((h) => base - h).join(";")}"/><animate attributeName="height" dur="0.96s" repeatCount="indefinite" calcMode="discrete" values="${hs.join(";")}"/></rect>`);
    }
    return r.join("");
  };
  const vis = (who) => { const p = [[0, 0]]; segs.filter((s) => s.who === who).forEach((s) => p.push([s.t0, 1], [s.t1, 0])); return anim("opacity", T, p, true); };
  const idle = () => { const p = [[0, 1]]; segs.forEach((s) => p.push([s.t0, 0], [s.t1, 1])); return anim("opacity", T, p, true); };
  g.push(`<g>${idle()}${Array.from({ length: bars }, (_, i) => `<rect x="${bx + i * 12}" y="${base - 4}" width="8" height="4" rx="2" fill="${t.fg3}"/>`).join("")}</g>`,
    `<g opacity="0">${vis("AI")}${wave(t.accent, 68)}</g>`, `<g opacity="0">${vis("YOU")}${wave(t.fg, 52)}</g>`);

  // status line and countdown, as on the page
  const status = (a, b, label, color, pulse) => `<g opacity="${a ? 0 : 1}">${during(T, a, b)}<circle${pulse ? ` class="pulse"` : ""} cx="76" cy="358" r="4" fill="${pulse ? t.accent : t.fg3}"/>${text(88, 362, label, "m", label11(t, color))}</g>`;
  g.push(status(0, startAt, "READY", t.fg3), status(startAt, liveAt, "CONNECTING", t.fg2), status(liveAt, endAt, "LIVE", t.accentText, true), status(endAt, end, "CALL ENDED", t.fg3));
  for (let s = 0; liveAt + s < endAt; s++) {
    const left = 420 - s; // a call lasts at most seven minutes
    g.push(`<g opacity="0">${during(T, liveAt + s, Math.min(endAt, liveAt + s + 1))}${text(312, 362, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`, "m", `font-size="12" text-anchor="end" fill="${t.fg2}"`)}</g>`);
  }

  // the one button: Start the call (orange), a press, End the call (outlined), then Start again
  const btn = (a, b, label, live) => `<g opacity="${a ? 0 : 1}">${during(T, a, b)}<rect x="72.5" y="376.5" width="239" height="39" rx="8" fill="${live ? t.surface : t.accent}" stroke="${t.accent}"/>${text(192, 401, label, "s", `font-size="14" font-weight="600" text-anchor="middle" fill="${live ? t.fg : t.onAccent}"`)}</g>`;
  g.push(btn(0, startAt, "Start the call"), btn(startAt, liveAt, "Connecting...", false), btn(liveAt, endAt, "End the call", true), btn(endAt, end, "Start the call"));
  g.push(`<circle cx="192" cy="396" r="6" fill="none" stroke="${t.accent}" stroke-width="2" opacity="0">${anim("r", T, [[0, 6], [startAt - 0.25, 6], [startAt, 30]])}${anim("opacity", T, [[0, 0], [startAt - 0.25, 0.9], [startAt, 0]])}</circle>`);

  // the transcript, typed as it is heard
  L.forEach(([who, s, t0], i) => {
    const y = 268 + i * 30, ai = who === "AI";
    const ty = typed(`k${i}`, 404, y, `<tspan fill="${ai ? t.fg : t.fg2}">${esc(s)}</tspan>`, s.length, T, t0, step(who), 13);
    defs.push(ty.def);
    g.push(`<g opacity="0">${anim("opacity", T, [[0, 0], [t0 - 0.15, 1], [end, 0]], true)}${text(360, y, who, "m", label11(t, ai ? t.accentText : t.fg3))}</g>`,
      `<g>${anim("opacity", T, [[0, 1], [end, 0]], true)}${ty.el}</g>`);
  });
  g.push(`<g opacity="0">${anim("opacity", T, [[0, 0], [endAt + 0.2, 0], [endAt + 0.45, 1], [end, 1], [end + 0.3, 0]])}<text x="360" y="420" class="m" font-size="12" xml:space="preserve"><tspan fill="${t.accentText}" font-weight="700">✓ </tspan><tspan fill="${t.fg2}">call ended · a summary goes to Sohaib</tspan></text></g>`);

  // the call to action
  g.push(`<rect x="48" y="460" width="212" height="44" rx="8" fill="${t.accent}"/>${text(68, 487, "Start a voice call ↗", "s", `font-size="15" font-weight="600" fill="${t.onAccent}"`)}`,
    text(276, 480, "mrkatha.github.io/talk · uses your microphone · free", "m", `font-size="12" fill="${t.fg2}"`),
    `${text(276, 498, "or call", "m", `font-size="12" fill="${t.fg2}"`)}${text(334, 498, PHONE, "m", `font-size="13" font-weight="700" fill="${t.fg}"`)}`);
  // the real one, in numbers: scripts/calls.mjs reads them from Vapi every 4 hours
  if (calls) {
    const n = calls.conversations || 0, reply = calls.avgReplyMs || 1180; // 1180 ms = measured after the turn-taking tuning, 2026-12-04
    const stat = (x, big, small) => text(x, 604, big, "s", `font-size="28" font-weight="700" letter-spacing="-0.5" fill="${t.fg}"`) + text(x, 628, small, "m", `font-size="12" fill="${t.fg2}"`);
    g.push(`<path d="M48 532.5 H792" stroke="${t.line}"/>`,
      text(48, 564, "THE REAL ONE, SO FAR", "m", label11(t, t.fg3)),
      text(792, 564, `${n && calls.lastCallAt ? `last call ${ago(calls.lastCallAt)} · ` : ""}live from Vapi, every 4 hours`, "m", `font-size="11" text-anchor="end" fill="${t.fg3}"`),
      stat(48, n ? fmt(n) : "New", n ? `conversation${n === 1 ? "" : "s"} since ${fmtDay(calls.since)}` : `line opened ${fmtDay(calls.since)}`),
      stat(312, `${(reply / 1000).toFixed(1)} s`, calls.avgReplyMs ? "average time to answer" : "time to answer, measured"),
      stat(576, "24/7", "in the browser or by phone"));
  }
  const body = [out.join("\n"), `<defs>${defs.join("")}</defs>`, `<g class="f" ${delay(160)}>${g.join("\n")}</g>`, caption(t, H, "the call above is illustrative · the real one runs on Claude Haiku 5.5 and Vapi")];
  return svg(W, H, t, body.join("\n"), { title: "Talk to my AI: a voice assistant in your browser at mrkatha.github.io/talk that knows my work and tells you how I would approach your project. Click to start a call." });
}

// ---------------------------------------------------------------- dates, for the live panels
const fmtDay = (d) => new Date(Date.parse(d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
function ago(iso) {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}

// ---------------------------------------------------------------- the questions wall: ask: issues I label "featured"
// The issues are the database, as for the guestbook. Only questions I label "featured" appear, so nothing a stranger
// types reaches the profile unless I pick it; remove the label to take one down (the profile redraws at once).
// the opening of my AI's answer as plain text: no greeting, lists, links or the booking footer
function excerpt(md, n = 340) {
  const paras = String(md || "").split(/\n\s*---\s*\n/)[0].split(/\n\s*\n/).map((p) => p.trim())
    .filter((p) => p && !/^hi\b[^\n]*,$/i.test(p) && !/^(\d+\.|[-*])\s/.test(p) && !/:$/.test(p));
  let s = clean(paras.join(" ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*`#>]/g, ""));
  if (s.length > n) {
    const cut = s.slice(0, n), stop = cut.lastIndexOf(". ");
    s = stop > n / 2 ? cut.slice(0, stop + 1) : cut.replace(/\s+\S*$/, "") + "…";
  }
  return s;
}
const ghGet = async (url) => {
  const r = await fetch(url, { headers: { Authorization: `bearer ${TOKEN}`, "User-Agent": "profile-build", Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  return r.json();
};
async function loadQuestions() {
  return cached("data/questions.json", async () => {
    if (!TOKEN) return null;
    const list = [];
    for (const i of await ghGet(`https://api.github.com/repos/${LOGIN}/${LOGIN}/issues?labels=featured&state=all&per_page=30&sort=created&direction=desc`)) {
      if (i.pull_request || !/^\s*ask\b/i.test(i.title || "") || (i.labels || []).some((l) => l.name === "hide")) continue;
      const answer = (await ghGet(`${i.comments_url}?per_page=30`)).find((c) => c.user?.login === "github-actions[bot]");
      if (!answer) continue;
      list.push({ n: i.number, date: i.created_at, q: clean(i.title.replace(/^\s*ask\s*:?\s*/i, "")), a: excerpt(answer.body) });
      if (list.length === 3) break;
    }
    return list; // [] is a real answer: nothing is featured, so the wall stays hidden
  });
}
function questions(t, list) {
  const out = [panelHead(t, "ASK MY AI · ANSWERED", "Questions people asked", ["Real questions from this profile and the start of what my AI answered.", "Open the wall to read every thread in full."], null)];
  let y = 222;
  list.forEach((x, k) => {
    const q = wrap(x.q, 80, 2), a = wrap(x.a, 88, 4);
    const qh = q.length * 24, ah = a.length * 24;
    out.push(`<g class="e" ${delay(160 + k * 100)}>
${text(48, y, "Q", "m", `font-size="13" font-weight="700" fill="${t.accentText}"`)}
${q.map((l, i) => text(68, y + i * 24, l, "s", `font-size="15" font-weight="600" fill="${t.fg}"`)).join("")}
<rect x="68" y="${y + qh - 8}" width="3" height="${ah + 4}" rx="1.5" fill="${t.accent}"/>
${a.map((l, i) => text(84, y + qh + 12 + i * 24, l, "s", `font-size="15" fill="${t.fg2}"`)).join("")}
${text(84, y + qh + ah + 22, `issue #${x.n} · ${fmtDay(x.date)} · answered by Claude Haiku 5.5`, "m", `font-size="12" fill="${t.fg3}"`)}</g>`);
    y += qh + ah + 72;
  });
  out.push(cta(t, y - 24, "Read every answer ↗", "or ask your own with the button above"));
  const H = y + 60;
  return svg(W, H, t, out.join("\n"), { title: `Questions people asked my AI on this profile: ${list.map((x) => `"${x.q}" ${x.a}`).join(" ")}` });
}
async function writeQuestionsBlock(list) {
  const raw = "https://raw.githubusercontent.com/MrKatha/MrKatha/main/assets";
  const pic = list.length
    ? `\n<a href="https://github.com/${LOGIN}/${LOGIN}/issues?q=label%3Afeatured"><picture><source media="(prefers-color-scheme: dark)" srcset="${raw}/questions-dark.svg"><img alt="${esc(`Questions people asked my AI: ${list.map((x) => x.q).join(" / ")}. Click to read every answer.`)}" src="${raw}/questions-light.svg" width="100%"></picture></a>\n`
    : "\n";
  const block = `<!-- questions:start (written by scripts/build.mjs from ask: issues labelled featured; label one to add it) -->${pic}<!-- questions:end -->`;
  const readme = await readFile(at("README.md"), "utf8");
  const next = readme.replace(/<!-- questions:start[\s\S]*?<!-- questions:end -->/, block);
  if (next !== readme) await writeFile(at("README.md"), next);
}

// ---------------------------------------------------------------- README: cards whose only link is their website chip
// One paragraph per card: the header row and the chip (a link) side by side, then the card, with percent widths so the
// pieces stay in one row at any width. Konekt adds its co-founders row, each of us linking to our own GitHub.
const RAW = "https://raw.githubusercontent.com/MrKatha/MrKatha/main/assets";
const readmePic = (f, alt, width) => `<picture><source media="(prefers-color-scheme: dark)" srcset="${RAW}/${f}-dark.svg"><img alt="${esc(alt)}" src="${RAW}/${f}-light.svg" width="${width}"></picture>`;
const pct = (n) => `${Math.floor(n * 100) / 100}%`;
function cardHtml(id, cut, alt, extra = "") {
  return `<p>${readmePic(`${id}-head`, [cut.label, cut.tag].filter(Boolean).join(" · "), pct((cut.at / W) * 100))}<a href="https://${cut.site}">${readmePic(`${id}-chip`, `${cut.site}, opens the site`, pct(((W - cut.at) / W) * 100 - 0.1))}</a><br>${readmePic(id, alt, "100%")}${extra}</p>`;
}
const CARD_ALT = {
  konekt: "Konekt, a LinkedIn outreach platform, animated: one campaign spreads across five LinkedIn accounts, each within its own daily limits, and every reply lands in one master inbox.",
  cuneihire: "CuneiHire, animated: applicants move through AI screening, shortlist, interview and offer to onboarding, with live counters under each stage.",
  reviews: "What clients say: reviews left on cuneihive.com.",
};
async function writeCardBlocks(cuts) {
  const before = await readFile(at("README.md"), "utf8");
  let readme = before;
  for (const [id, alt] of Object.entries(CARD_ALT)) {
    if (!cuts[id]) continue;
    const extra = id === "konekt"
      ? `<br><a href="https://github.com/MrKatha">${readmePic("konekt-me", "Sohaib Amin, co-founder of Konekt, on GitHub", "33.3%")}</a>${readmePic("konekt-founders", "Konekt's two co-founders, joined through the Konekt mark", "33.3%")}<a href="https://github.com/hammadsaedi">${readmePic("konekt-him", "Hammad Saeedi, co-founder of Konekt, on GitHub", "33.3%")}</a>`
      : "";
    const block = `<!-- card:${id}:start (written by scripts/build.mjs) -->\n${cardHtml(id, cuts[id], alt, extra)}\n<!-- card:${id}:end -->`;
    readme = readme.replace(new RegExp(`<!-- card:${id}:start[^>]*-->[\\s\\S]*?<!-- card:${id}:end -->`), () => block);
  }
  if (readme !== before) await writeFile(at("README.md"), readme);
}

// ---------------------------------------------------------------- README: the projects, one card (and link) each
async function writeProjectsBlock() {
  const block = [
    "<!-- projects:start (written by scripts/build.mjs from PROJECTS) -->",
    `<p>${readmePic("proj-head", "Projects: things I built and run", "100%")}</p>`,
    '<p align="center">',
    ...PROJECTS.map((p, k) => `  <a href="${p.href}">${readmePic(`proj-${k + 1}`, `${p.title}: ${p.sub}`, "32.5%")}</a>`),
    "</p>",
    "<!-- projects:end -->",
  ].join("\n");
  const readme = await readFile(at("README.md"), "utf8");
  const next = readme.replace(/<!-- projects:start[\s\S]*?<!-- projects:end -->/, () => block);
  if (next !== readme) await writeFile(at("README.md"), next);
}

// ---------------------------------------------------------------- README: the Selected work block, drawn from UMS
async function writeWorkBlock(work, cut) {
  const raw = "https://raw.githubusercontent.com/MrKatha/MrKatha/main/assets";
  const pic = (f, alt, width) => `<picture><source media="(prefers-color-scheme: dark)" srcset="${raw}/${f}-dark.svg"><img alt="${esc(alt)}" src="${raw}/${f}-light.svg" width="${width}"></picture>`;
  const n = work.live.length;
  const block = [
    "<!-- work:start (written by scripts/build.mjs from the UMS gallery; edit there, not here) -->",
    cardHtml("work", cut, `Selected work: ${n} case studies live in production, sliding by one at a time: ${work.live.map((p) => p.name).join(", ")}.`),
    "",
    '<p align="center">',
    ...work.live.map((p, k) => `  <a href="https://msa.cuneihive.com/projects/${encodeURIComponent(p.slug)}">${pic(`work-${k + 1}`, `${p.name}: ${p.tagline}`, "32.5%")}</a>`),
    "</p>",
    "<!-- work:end -->",
  ].join("\n");
  const readme = await readFile(at("README.md"), "utf8");
  const next = readme.replace(/<!-- work:start[\s\S]*?<!-- work:end -->/, block);
  if (next !== readme) await writeFile(at("README.md"), next);
}

async function main() {
  const b64 = async (p) => (await readFile(at(p))).toString("base64");
  FONT.I = `@font-face{font-family:I;src:url(data:font/woff2;base64,${await b64("scripts/fonts/inter.woff2")}) format("woff2");font-weight:100 900}`;
  for (const k of Object.keys(LOGO)) LOGO[k] = await b64(`scripts/logos/${k}.png`);
  // the workflow showcase: written by scripts/n8n-sync.mjs and n8n-capture.mjs, read here as they are
  // (the panel shows the featured ones; a workflow whose pictures are missing is left out rather than breaking the build)
  const flowIndex = JSON.parse(await readFile(at("data/workflows/index.json"), "utf8"));
  FLOWS_ALL = flowIndex.length;
  for (const fl of flowIndex.some((f) => f.featured) ? flowIndex.filter((f) => f.featured) : flowIndex.slice(0, 6))
    try { FLOWS.push({ ...fl, geo: JSON.parse(await readFile(at(`data/workflows/${fl.slug}.geo.json`), "utf8")), img: Object.fromEntries(await Promise.all(["all", "close"].map(async (v) => [v, { dark: await b64(`assets/flows/${fl.slug}-${v}-dark.jpg`), light: await b64(`assets/flows/${fl.slug}-${v}-light.jpg`) }]))) }); } catch (e) { console.log(`flows: ${fl.slug} left out (${e.code || e.message})`); }
  FONT.M = `@font-face{font-family:M;src:url(data:font/woff2;base64,${await b64("scripts/fonts/jetbrains-mono.woff2")}) format("woff2");font-weight:400 800}`;
  const signed = await loadGuestbook();
  await writeFile(at("data/guestbook.json"), JSON.stringify(signed, null, 1) + "\n");
  if (process.argv[2] === "guestbook") { // fast path for the guestbook workflow: only the wall
    for (const [name, t] of Object.entries(THEMES)) await writeFile(at(`assets/guestbook-${name}.svg`), guestbook(t, signed));
    console.log("wrote the guestbook wall");
    return;
  }
  const stats = await loadStats();
  // the neofetch picture: my portrait, then my logo and Konekt's (scripts/make-ascii.py, make-logo-ascii.py); seconds each holds
  const SHAPES = [["sohaib", "assets/ascii.txt", 5], ["mrkatha", "assets/ascii-mrkatha.txt", 3], ["konekt", "assets/ascii-konekt.txt", 3]];
  // the Konekt card's founders row: our GitHub pictures, embedded so the card loads nothing from outside
  const avatar = async (login) => {
    try {
      const r = await fetch(`https://avatars.githubusercontent.com/${login}?s=96`, { signal: AbortSignal.timeout(15000) });
      const type = r.headers.get("content-type") || "";
      return r.ok && /^image\/(png|jpeg|gif|webp)$/.test(type) ? `data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}` : "";
    } catch { return ""; }
  };
  const founders = { me: await avatar("MrKatha"), him: await avatar("hammadsaedi") };
  const shapes = await Promise.all(SHAPES.map(async ([label, file, hold]) => ({ label, hold, rows: (await readFile(at(file), "utf8")).trimEnd().split("\n") })));
  const [work, revs, slots, asked] = await Promise.all([loadWork(), loadReviews(), loadSlots(), loadQuestions()]);
  const calls = JSON.parse(await readFile(at("data/calls.json"), "utf8").catch(() => "null")); // from scripts/calls.mjs
  console.log(`live data: ${work?.live?.length ?? 0} cases, ${revs?.length ?? 0} reviews, ${slots.length} open slots, ${asked?.length ?? 0} featured questions, ${calls ? calls.conversations : "no"} calls`);
  await mkdir(at("assets/"), { recursive: true });
  const files = {}, cuts = {}; // cuts: the cards split into header, chip and body, for the README
  for (const [name, t] of Object.entries(THEMES)) {
    // a card whose only link is its website chip: the card, its header row and its chip, as three files
    const card = (id, body) => {
      files[`${id}-${name}.svg`] = body;
      const h = lastHead;
      lastHead = null;
      if (!h) return;
      const p = headPieces(t, h);
      files[`${id}-head-${name}.svg`] = p.head;
      files[`${id}-chip-${name}.svg`] = p.chip;
      cuts[id] = { ...h, at: p.at };
    };
    files[`hero-${name}.svg`] = hero(t, work?.live?.length || 0);
    files[`neofetch-${name}.svg`] = neofetch(t, stats, shapes, work?.now?.[0] || "", work?.live?.length || 0);
    if (revs?.length) card("reviews", reviews(t, revs));
    files[`book-${name}.svg`] = book(t, slots);
    files[`ask-${name}.svg`] = ask(t);
    files[`talk-${name}.svg`] = talk(t, calls);
    if (asked?.length) files[`questions-${name}.svg`] = questions(t, asked);
    (work?.live || []).forEach((p, i) => { files[`work-${i + 1}-${name}.svg`] = caseTile(t, p); });
    files[`proj-head-${name}.svg`] = projectsHead(t);
    files[`flows-${name}.svg`] = flows(t, name);
    PROJECTS.forEach((p, i) => { files[`proj-${i + 1}-${name}.svg`] = projectTile(t, p); });
    if (work?.live?.length) card("work", carousel(t, work.live));
    files[`skyline-${name}.svg`] = skyline(t, stats);
    files[`system-${name}.svg`] = system(t);
    card("konekt", konekt(t));
    const fp = foundersPieces(t, founders);
    files[`konekt-me-${name}.svg`] = fp.me;
    files[`konekt-founders-${name}.svg`] = fp.link;
    files[`konekt-him-${name}.svg`] = fp.him;
    files[`voice-${name}.svg`] = voice(t);
    card("cuneihire", cuneihire(t));
    files[`session-${name}.svg`] = session(t);
    files[`hive-${name}.svg`] = hive(t);
    files[`guestbook-${name}.svg`] = guestbook(t, signed);
    files[`stack-${name}.svg`] = await stack(t);
    files[`footer-${name}.svg`] = footer(t);
    for (const l of LINKS) files[`btn-${l.id}-${name}.svg`] = button(l, t);
  }
  for (const [f, content] of Object.entries(files)) await writeFile(at(`assets/${f}`), content);
  await writeFile(at("data/stats.json"), JSON.stringify(stats, null, 1) + "\n");
  if (work?.live?.length) await writeWorkBlock(work, cuts.work);
  await writeCardBlocks(cuts);
  await writeProjectsBlock();
  if (asked) await writeQuestionsBlock(asked);
  const sizes = await Promise.all(Object.keys(files).map(async (f) => (await readFile(at(`assets/${f}`))).length));
  console.log(`wrote ${Object.keys(files).length} SVGs, ${Math.round(sizes.reduce((a, b) => a + b, 0) / 1024)} KB in total`);
}

main().catch((e) => { console.error(e); process.exit(1); });
