// Pictures of the showcase workflows as n8n's own canvas draws them, plus where every node and connection landed,
// so build.mjs can run light along the real lines. Works from the public skeletons in data/workflows (written by
// n8n-sync.mjs), never from n8n itself: what the pictures show is exactly what the repo already publishes.
//
// Two views per workflow: "all", the whole workflow as laid out in my editor, and "close", six nodes of its main path
// in a row (with the models, memory and tools plugged into them), big enough to read.
//
// n8n's preview canvas (the <n8n-demo> web component, ISC, n8n.io; it loads n8n's hosted preview service in a frame)
// renders each view in headless Chrome; the Chrome DevTools protocol reads the frame and takes the picture.
//   node scripts/n8n-capture.mjs [--all]   -> assets/flows/<slug>-<view>-<theme>.jpg, data/workflows/<slug>.geo.json
// Only workflows whose skeleton changed (its "rev" in index.json differs from the one its pictures were made from)
// are drawn again; --all redraws every one. n8n's frame loads once per theme and each view is opened in it in turn
// (loading it costs about 9 MB and 10 s; switching costs a second or two). CHROME_PATH overrides where Chrome is.
// Pictures of a workflow taken off the showcase are not deleted here: remove them by hand if wanted.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";

// the frame build.mjs draws in (FW x FH), and picture pixels per frame pixel. The canvas is rendered at the full
// picture size (n8n fits the workflow to whatever size it gets) and the positions are scaled back to the frame.
const FW = 744, FH = 400, DPR = 1.5, PW = FW * DPR, PH = FH * DPR;
const DEMO = "https://cdn.jsdelivr.net/npm/@n8n_io/n8n-demo-component@1.0.20/n8n-demo.bundled.js";
const CHROME = process.env.CHROME_PATH || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "google-chrome");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
const views = {}, todo = [];
const geoOf = (slug) => { try { return JSON.parse(fs.readFileSync(`data/workflows/${slug}.geo.json`, "utf8")); } catch { return null; } };
const pictures = (slug) => ["all", "close"].flatMap((v) => ["dark", "light"].map((t) => `assets/flows/${slug}-${v}-${t}.jpg`));
for (const { slug, rev } of index) {
  const wf = JSON.parse(fs.readFileSync(`data/workflows/${slug}.json`, "utf8"));
  views[slug] = { all: { nodes: wf.nodes, connections: wf.connections }, close: closeUp(wf) };
  if (process.argv.includes("--all") || geoOf(slug)?.rev !== rev || !pictures(slug).every((p) => fs.existsSync(p))) todo.push({ slug, rev });
}
if (!todo.length) { console.log("n8n-capture: every picture is up to date"); process.exit(0); }
console.log(`n8n-capture: drawing ${todo.map((t) => t.slug).join(", ")}`);
// one page per theme with one n8n canvas; show() opens a workflow in it (or clears it)
const EMPTY = JSON.stringify({ nodes: [], connections: {} });
const page = (theme) => `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;overflow:hidden;background:${theme === "dark" ? "#0A0A0A" : "#FAFAFA"}">
<script type="module" src="${DEMO}"></script>
<n8n-demo id="v" style="display:block;width:${PW}px;--n8n-workflow-min-height:${PH}px;--n8n-iframe-border-radius:0" theme="${theme}" hidecanvaserrors="true" collapseformobile="false" clicktointeract="false" workflow='${EMPTY}'></n8n-demo>
<script>
window.ready = false;
addEventListener("message", (e) => { try { if (JSON.parse(e.data).command === "n8nReady") window.ready = true; } catch {} });
window.show = async (path) => { const v = document.getElementById("v"); v.workflow = path ? JSON.stringify(await (await fetch(path)).json()) : '${EMPTY}'; v.loadWorkflow(); };
</script></body></html>`;
// served locally (the preview frame does not load from a file:// page): /page/<theme>, /wf/<slug>/<view>
const server = http.createServer((q, r) => {
  const [, kind, a, b] = q.url.split("/");
  const body = kind === "page" ? page(a) : kind === "wf" && views[a]?.[b] ? JSON.stringify(views[a][b]) : null;
  if (!body) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { "content-type": kind === "page" ? "text/html; charset=utf-8" : "application/json" }); r.end(body);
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
  const geos = Object.fromEntries(todo.map(({ slug, rev }) => [slug, { w: FW, h: FH, rev, views: {} }]));
  const nodeCount = (f) => evaluate(f, "document.querySelectorAll('.vue-flow__node').length");
  for (const theme of ["dark", "light"]) {
    // load n8n's frame once for this theme
    await cdp("Page.navigate", { url: `${base}/page/${theme}` });
    for (let i = 0; i < 240 && !(await evaluate(cdp, "window.ready === true")); i++) await sleep(500);
    const frame = (await targets()).find((t) => t.type === "iframe" && /n8n/.test(t.url));
    if (!frame) throw new Error(`n8n's preview frame never loaded (${theme})`);
    const f = await connect(frame.webSocketDebuggerUrl);
    for (const { slug } of todo) {
      for (const view of ["all", "close"]) {
        // clear the canvas, open this view, wait until every node is drawn, then for the fit-to-view to settle
        await evaluate(cdp, "show(null)");
        for (let i = 0; i < 100 && (await nodeCount(f)) > 0; i++) await sleep(100);
        const want = views[slug][view].nodes.length;
        await evaluate(cdp, `show("/wf/${slug}/${view}")`);
        let count = 0, same = 0;
        for (let i = 0; i < 600 && count !== want; i++) { await sleep(100); const c = await nodeCount(f); same = c === count ? same + 1 : 0; count = c; if (count > 0 && same >= 30) break; }
        if (!count) throw new Error(`${slug} ${view}: the canvas drew no nodes`);
        if (count !== want) console.log(`n8n-capture: ${slug} ${view}: n8n drew ${count} of ${want} nodes`);
        await sleep(1500 + Math.min(2500, want * 8));
        const read = JSON.parse(await evaluate(f, READ));
        await sleep(300);
        const shot = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 82, clip: { x: 0, y: 0, width: PW, height: PH, scale: 1 } });
        fs.writeFileSync(`assets/flows/${slug}-${view}-${theme}.jpg`, Buffer.from(shot.result.data, "base64"));
        if (theme === "dark") geos[slug].views[view] = read;
        console.log(`n8n-capture: ${slug} ${view} ${theme}: ${read.nodes.length} nodes, ${read.edges.length} lines`);
      }
    }
    f.close();
  }
  for (const [slug, geo] of Object.entries(geos)) fs.writeFileSync(`data/workflows/${slug}.geo.json`, JSON.stringify(geo) + "\n");
  cdp.close();
} finally {
  chrome.kill(); server.close();
}
