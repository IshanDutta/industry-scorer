// The portfolio analysis's "Actions & replacements" tab in a real browser, from a saved result (no connectors needed).
//   node test/portfolio.mjs <exports dir>        (writes test/.tmp-portfolio/out/portfolio.json.gz), then
//   node test/portfolio-browser.mjs [result.json.gz]
// Screenshots go to test/.tmp-browser/actions-*.png; it fails on any script error, anything wider than the screen, a
// holding without its card, or a comparison chip that doesn't change the side-by-side table.
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), PAGE = join(here, "..", "..", "web", "industry-scorer.html"), OUT = join(here, ".tmp-browser");
mkdirSync(OUT, { recursive: true });
const file = process.argv[2] || join(here, ".tmp-portfolio", "out", "portfolio.json.gz");
const res = JSON.parse(gunzipSync(readFileSync(file)).toString()); delete res.job;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"} ${m}`); if (!c) process.exitCode = 1; };
const init = `window.claude = { use: async (n) => (n === "mcp" ? { listTools: async () => ({ servers: [] }), callTool: async () => ({ payload: [] }) } : Promise.reject(new Error("no " + n))) };`;

const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
for (const [name, w] of [["phone", 390], ["desk", 1366]]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e) + " @ " + String(e.stack || "").split("\n").slice(1, 3).join(" | ")));
  await p.addInitScript(init); await p.goto("file://" + PAGE); await p.waitForTimeout(800);
  // The portfolio and its analysis, saved the way the page saves them.
  await p.evaluate(async (r) => {
    const db = await new Promise((ok2) => { const q = indexedDB.open("industry-scorer", 1); q.onupgradeneeded = () => q.result.createObjectStore("runs"); q.onsuccess = () => ok2(q.result); });
    const put = (k, v) => new Promise((ok2) => { const t = db.transaction("runs", "readwrite"); t.objectStore("runs").put(v, k); t.oncomplete = ok2; });
    const seed = window.PMode.SEED(), pf = { ...seed, id: "pf_test1", name: r.name || "Test", holdings: r.current.holdings.map((h) => ({ ticker: h.ticker, name: h.name, weight: h.weight })), goals: r.goal };
    await put("portfolios", { list: [pf], activeId: "pf_test1" }); await put("pfAna:pf_test1", r);
  }, res);
  await p.reload(); await p.waitForTimeout(1200);
  await p.click('button[data-tab="portfolios"]'); await p.waitForTimeout(800);
  await p.evaluate(() => document.querySelector('[data-pf="tab-changes"]')?.click()); await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('[data-pf="ana-sub-actions"]')?.click()); await p.waitForTimeout(500);
  await p.evaluate(() => window.AMS?.foldAll?.(false)); await p.waitForTimeout(300);
  const cards = await p.evaluate(() => [...document.querySelectorAll(".sw-card")].map((c) => ({ id: c.id, chips: c.querySelectorAll(".sw-chip").length, rows: c.querySelectorAll(".sw-tbl tbody tr").length, cmp: c.querySelector(".sw-tbl th:last-child")?.textContent || "" })));
  ok(cards.length === res.holdings.length, `${name}: a card per holding (${cards.length}/${res.holdings.length})`);
  ok(cards.some((c) => c.rows >= 8), `${name}: side-by-side tables (${cards.map((c) => c.rows).join(", ")} rows)`);
  // Tap another candidate: the comparison switches to it.
  const c0 = cards.find((c) => c.chips > 2);
  if (c0) { const before = c0.cmp, sym = await p.evaluate((id) => { const bs = [...document.querySelectorAll(`#${id} .sw-chip:not(.on)`)].filter((x) => /swsel:[^:]+:[A-Z]/.test(x.dataset.pf)); bs[0]?.click(); return bs[0]?.dataset.pf.split(":")[2]; }, c0.id); await p.waitForTimeout(400);
    const after = await p.evaluate((id) => document.querySelector(`#${id} .sw-tbl th:last-child`)?.textContent || "", c0.id);
    ok(!!sym && after.startsWith(sym) && after !== before, `${name}: tapping ${sym} compares it instead (${before.trim()} → ${after.trim()})`); }
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(wide <= 1, `${name}: nothing wider than the screen (${wide}px over)`);
  ok(!errs.length, `${name}: no script errors${errs.length ? ": " + errs.slice(0, 3).join(" || ") : ""}`);
  const txt = await p.evaluate(() => document.querySelector("#pf")?.innerText || "");
  ok(/Actions and replacements/.test(txt) && /Searched [\d,]+ US ETFs|screener's ETF list wasn't/.test(txt), `${name}: the tab and the search line are shown`);
  ok(!/undefined|NaN|\[object Object\]/.test(txt), `${name}: no undefined, NaN or [object Object] on screen`);
  await p.screenshot({ path: join(OUT, `actions-${name}.png`), fullPage: true });
  const first = await p.$(".sw-card"); if (first) await first.screenshot({ path: join(OUT, `actions-card-${name}.png`) });
  await p.close();
}
await b.close();
