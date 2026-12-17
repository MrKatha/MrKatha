// Pictures of the showcase workflows as n8n's own canvas draws them, plus where every node and connection landed,
// so build.mjs can run light along the real lines. Works from the public skeletons in data/workflows (written by
// n8n-sync.mjs), never from n8n itself: what the pictures show is exactly what the repo already publishes.
//
// Two views per workflow: "all", the whole workflow as laid out in my editor, and "close", six nodes of its main path
// in a row (with the models, memory and tools plugged into them), big enough to read.
//
// n8n's preview canvas (the <n8n-demo> web component, ISC, n8n.io; it loads n8n's hosted preview service in a frame)
// renders each view in headless Chrome; the Chrome DevTools protocol reads the frame and takes the picture.
//   node scripts/n8n-capture.mjs   -> assets/flows/<slug>-<view>-<theme>.jpg, data/workflows/<slug>.geo.json
// CHROME_PATH overrides where Chrome is. Run it after n8n-sync.mjs whenever a workflow changed.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";

// the frame build.mjs draws in (FW x FH), and picture pixels per frame pixel. The canvas is rendered at the full
// picture size (n8n fits the workflow to whatever size it gets) and the positions are scaled back to the frame.
const FW = 744, FH = 400, DPR = 1.5, PW = FW * DPR, PH = FH * DPR;
const DEMO = "https://cdn.jsdelivr.net/npm/@n8n_io/n8n-demo-component@1.0.20/n8n-demo.bundled.js";
const CHROME = process.env.CHROME_PATH || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "google-chrome");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const attr = (s) => s.replace(/&/g, "&amp;").replace(/'/g, "&#39;");

// ---------------------------------------------------------------- the close-up: six nodes of the main path
const GENERIC = /^(code|code in javascript|if|merge|get a row|get many rows?|update a row|create a row|http request|wait|set|edit fields|loop over items|switch|filter|no operation, do nothing|aggregate|done)\s*\d*$/i;
const AI = /\.(agent|chainLlm|chainSummarization|textClassifier|informationExtractor)$/;
function closeUp(wf, K = 6) {
  const byName = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));
  const out = {}, into = new Set();
  for (const [src, o] of Object.entries(wf.connections)) for (const list of o.main || []) for (const c of list || []) { (out[src] ??= []).push(c.node); into.add(c.node); }
  const reach = (s) => { const seen = new Set([s]), q = [s]; while (q.length) for (const c of out[q.shift()] || []) if (!seen.has(c)) { seen.add(c); q.push(c); } return seen.size; };
  const start = wf.nodes.filter((n) => !n.type.endsWith("stickyNote") && !into.has(n.name) && out[n.name]).sort((a, b) => reach(b.name) - reach(a.name))[0];
  // the longest run from the start that does not loop back
  const memo = {};
  const longest = (n, stack) => {
    if (memo[n]) return memo[n];
    stack.add(n); let best = [n];
    for (const c of out[n] || []) if (!stack.has(c)) { const p = longest(c, stack); if (p.length + 1 > best.length) best = [n, ...p]; }
    stack.delete(n); return (memo[n] = best);
  };
  const path = longest(start.name, new Set());
  // the stretch of K nodes that says the most: named nodes, an AI agent, a trigger, named ends
  const subs = (name) => Object.entries(wf.connections).filter(([, o]) => Object.entries(o).some(([k, l]) => k !== "main" && l.flat().some((c) => c?.node === name))).map(([s]) => s);
  let pick = 0, top = -1;
  for (let i = 0; i + Math.min(K, path.length) <= path.length; i++) {
    const w = path.slice(i, i + K), named = (n) => !GENERIC.test(n);
    const score = w.filter(named).length + (w.some((n) => AI.test(byName[n].type)) ? 2 : 0) + (i === 0 ? 0.6 : 0) + (named(w[0]) ? 0.8 : 0) + (named(w[w.length - 1]) ? 0.5 : 0) - i * 0.01;
    if (score > top) { top = score; pick = i; }
  }
  const chain = path.slice(pick, pick + K);
  // laid out in one row, with what plugs into a node (model, memory, tools) in a row under it
  const nodes = [], connections = {};
  let x = 0;
  for (const name of chain) {
    const n = byName[name], wide = AI.test(n.type);
    nodes.push({ ...n, position: [x, 0] });
    subs(name).slice(0, 4).forEach((s, j) => nodes.push({ ...byName[s], position: [x - 60 + j * 150, 240] }));
    x += wide ? 380 : 240;
  }
  const keep = new Set(nodes.map((n) => n.name));
  for (const [src, o] of Object.entries(wf.connections)) {
    if (!keep.has(src)) continue;
    const kinds = {};
    // main lines only between neighbours on the path; model, memory and tool lines as they are
    for (const [k, lists] of Object.entries(o)) kinds[k] = lists.map((list) => (list || []).filter((c) => keep.has(c.node) && (k !== "main" || chain[chain.indexOf(src) + 1] === c.node)));
    connections[src] = kinds;
  }
  return { nodes, connections };
}

// ---------------------------------------------------------------- pages, Chrome, and reading n8n's frame
const index = JSON.parse(fs.readFileSync("data/workflows/index.json", "utf8"));
const views = {};
for (const { slug } of index) {
  const wf = JSON.parse(fs.readFileSync(`data/workflows/${slug}.json`, "utf8"));
  views[slug] = { all: { nodes: wf.nodes, connections: wf.connections }, close: closeUp(wf) };
}
const page = (wf, theme) => `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;overflow:hidden;background:${theme === "dark" ? "#0A0A0A" : "#FAFAFA"}">
<script type="module" src="${DEMO}"></script>
<n8n-demo style="display:block;width:${PW}px;--n8n-workflow-min-height:${PH}px;--n8n-iframe-border-radius:0" theme="${theme}" hidecanvaserrors="true" collapseformobile="false" clicktointeract="false" workflow='${attr(JSON.stringify(wf))}'></n8n-demo></body></html>`;
// a local page per workflow, view and theme (the preview frame does not load from a file:// page)
const server = http.createServer((q, r) => {
  const [, slug, view, theme] = q.url.split("/");
  if (!views[slug]?.[view]) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(page(views[slug][view], theme));
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", "--no-first-run", `--remote-debugging-port=${port}`, `--window-size=${PW},${PH}`,
  `--user-data-dir=${fs.mkdtempSync((process.env.RUNNER_TEMP || process.env.TEMP || "/tmp") + "/n8n-capture-")}`, "about:blank"], { stdio: "ignore" });
async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0; const waits = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; waits.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  send.close = () => ws.close();
  return send;
}
const evaluate = async (cdp, expression) => (await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
const targets = () => fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json());

// runs inside n8n's frame: hide the zoom buttons, the warning badges (a skeleton has no settings or logins, so n8n
// flags nodes that are fine in my editor) and the striped background (a plain canvas is a third the size
// as a JPEG), then read every node box and sample every connection line
const READ = `(() => {
  for (const el of document.querySelectorAll('.vue-flow__panel, .vue-flow__background, [data-test-id="node-issues"]')) el.style.display = 'none';
  const r1 = (n) => Math.round((n / ${DPR}) * 10) / 10;
  const nodes = [...document.querySelectorAll('.vue-flow__node')].map((n) => {
    const b = n.getBoundingClientRect(), inner = n.querySelector('[data-node-type]');
    return { id: n.dataset.id, type: inner?.dataset.nodeType || '', x: r1(b.x), y: r1(b.y), w: r1(b.width), h: r1(b.height) };
  });
  const edges = [...document.querySelectorAll('.vue-flow__edge')].map((e) => {
    const m = /^\\[([^/]+)\\/outputs\\/([^/]+)\\/(\\d+)\\]\\[([^/]+)\\/inputs\\/([^/]+)\\/(\\d+)\\]$/.exec(e.dataset.id || '');
    const p = e.querySelector('path.vue-flow__edge-path') || e.querySelector('path');
    if (!m || !p) return null;
    const ctm = p.getScreenCTM(), len = p.getTotalLength(), k = Math.max(4, Math.min(16, Math.round(len * ctm.a / 14)));
    const pts = [];
    for (let i = 0; i <= k; i++) { const q = p.getPointAtLength((len * i) / k).matrixTransform(ctm); pts.push([r1(q.x), r1(q.y)]); }
    return { s: m[1], t: m[4], kind: m[2], pts };
  }).filter(Boolean);
  return JSON.stringify({ nodes, edges });
})()`;

try {
  let list;
  for (let i = 0; i < 60 && !list; i++) { await sleep(250); list = await targets().catch(() => null); }
  const cdp = await connect(list.find((t) => t.type === "page").webSocketDebuggerUrl);
  await cdp("Page.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: PW, height: PH, deviceScaleFactor: 1, mobile: false });
  fs.mkdirSync("assets/flows", { recursive: true });
  for (const { slug } of index) {
    const geo = { w: FW, h: FH, views: {} };
    for (const view of ["all", "close"]) {
      for (const theme of ["dark", "light"]) {
        await cdp("Page.navigate", { url: `${base}/${slug}/${view}/${theme}` });
        // wait for n8n's frame, then for its canvas to have drawn the nodes
        let frame = null;
        for (let i = 0; i < 80 && !frame; i++) { await sleep(500); frame = (await targets()).find((t) => t.type === "iframe" && /n8n/.test(t.url)); }
        if (!frame) throw new Error(`${slug}: n8n's preview frame never loaded`);
        const f = await connect(frame.webSocketDebuggerUrl);
        let count = 0;
        for (let i = 0; i < 90 && !count; i++) { await sleep(1000); count = await evaluate(f, "document.querySelectorAll('.vue-flow__node').length"); }
        if (!count) throw new Error(`${slug}: the canvas drew no nodes`);
        await sleep(2500); // fonts, icons and the fit-to-view settle
        const read = JSON.parse(await evaluate(f, READ));
        await sleep(400);
        const shot = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 82, clip: { x: 0, y: 0, width: PW, height: PH, scale: 1 } });
        fs.writeFileSync(`assets/flows/${slug}-${view}-${theme}.jpg`, Buffer.from(shot.result.data, "base64"));
        if (theme === "dark") geo.views[view] = read;
        console.log(`n8n-capture: ${slug} ${view} ${theme}: ${read.nodes.length} nodes, ${read.edges.length} lines`);
        f.close();
      }
    }
    fs.writeFileSync(`data/workflows/${slug}.geo.json`, JSON.stringify(geo) + "\n");
  }
  cdp.close();
} finally {
  chrome.kill(); server.close();
}
