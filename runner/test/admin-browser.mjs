// The Admin tab in a real browser, on a fake page database holding the status tables.
// Usage: node test/admin-browser.mjs <dash dir>   (a folder of the status branch's dash/*.json tables)
// Screenshots go to test/.tmp-browser/admin-*.png; it fails on any script error or anything wider than the screen.
import { chromium } from "playwright";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), PAGE = join(here, "..", "..", "web", "industry-scorer.html"), OUT = join(here, ".tmp-browser");
mkdirSync(OUT, { recursive: true });
const dir = process.argv[2]; if (!dir) { console.error("Give the folder of dash/*.json tables."); process.exit(2); }
const docs = {}; for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) docs["admin/" + f.replace(/\.json$/, "")] = { rows: JSON.parse(readFileSync(join(dir, f), "utf8")), loaded_at: new Date().toISOString() };
docs["admin/live"] = { rows: [{ sector: "Energy", phase: "daily rewrites", label: "4 of 9 industries updated", working: "Coal, Uranium", calls: 41, usd: 2.31, at: new Date(Date.now() - 180000).toISOString(), started: new Date(Date.now() - 2400000).toISOString() }], loaded_at: new Date().toISOString() };
docs["admin/balance"] = { usd: 240, at: "2026-12-06T12:00:00Z" };

const init = `(() => {
  const store = ${JSON.stringify(docs)}, subs = {};
  const snap = (p) => ({ id: p.split("/").pop(), exists: p in store, data: () => store[p] });
  const doc = (p) => ({ get: async () => snap(p), set: async (v) => { store[p] = JSON.parse(JSON.stringify(v)); }, update: async (v) => { store[p] = { ...(store[p] || {}), ...v }; }, onSnapshot: (f) => { setTimeout(() => f(snap(p)), 0); return () => {}; } });
  const col = (c) => { const all = () => Object.keys(store).filter((k) => k.startsWith(c + "/")).map(snap);
    return { limit: () => ({ get: async () => ({ docs: all() }) }), get: async () => ({ docs: all() }), doc: (id) => doc(c + "/" + id), onSnapshot: (f) => { setTimeout(() => f({ docs: all() }), 0); return () => {}; } }; };
  window.__calls = [];
  const mcp = { callTool: async (server, tool, input) => { window.__calls.push(server + " " + tool + " " + (input?.text || "")); return { content: [] }; } };
  window.claude = { use: async (n) => (n === "db" ? { collection: col, doc } : n === "mcp" ? mcp : Promise.reject(new Error("no " + n))) };
})();`;

const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }); let bad = 0;
for (const [name, w] of [["phone", 390], ["desk", 1366]]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e) + " @ " + String(e.stack || "").split("\n").slice(1, 3).join(" | "))); p.on("console", (m) => { if (m.type() === "error" && !/ERR_|Failed to load resource|CORS policy/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript(init); await p.goto("file://" + PAGE); await p.waitForTimeout(1200);
  await p.click('button[data-tab="admin"]'); await p.waitForTimeout(800);
  const openAtStart = await p.evaluate(() => [...document.querySelectorAll("#adm section.panel[id]:not(.is-folded)")].map((s) => s.id));
  await p.evaluate(() => window.AMS?.foldAll?.(false)); await p.waitForTimeout(300);
  // Use it: the period, a check filter, the rewrites filter, sorting, a sector's industries, the balance form, and a button that fires the task.
  const press = (sel) => p.evaluate((s) => document.querySelector(s)?.click(), sel);
  for (const sel of ['[data-adm="win"][data-k="30d"]', '[data-adm="ck"][data-k=""]', '[data-adm="rwk"][data-k="full"]', '[data-adm="sort"][data-k="industry"]']) { await press(sel); await p.waitForTimeout(150); }
  await p.evaluate(() => window.AMS?.foldAll?.(false));
  await p.evaluate(() => { const i = document.querySelector("#adm-bal"); i.value = "199.5"; i.form.requestSubmit(); }); await p.waitForTimeout(200);
  const balMsg = await p.evaluate(() => document.querySelector("#adm .adm-msg")?.textContent);
  await press('[data-adm="ask"][data-k="DAILY_OFF"]'); await p.waitForTimeout(150);
  const confirmShown = await p.locator('[data-adm="yes"]').count();
  if (confirmShown) { await press('[data-adm="yes"]'); await p.waitForTimeout(300); }
  const info = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, sections: [...document.querySelectorAll("#adm section.panel[id]")].map((s) => s.id), calls: window.__calls,
    bal: document.querySelector("#adm-money .adm-tile:nth-child(2) .v")?.textContent, checks: document.querySelectorAll("#adm-last .adm-card").length, rewrites: document.querySelectorAll("#adm-rw .adm-card").length,
    inds: document.querySelectorAll("#adm-ind tbody tr").length, jobs: document.querySelectorAll("#adm-jobs tbody tr").length, wide: [...document.querySelectorAll("#adm *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((e) => e.className || e.tagName) }));
  await p.evaluate(() => window.AMS?.foldAll?.(false)); await p.waitForTimeout(200);
  await p.screenshot({ path: join(OUT, `admin-${name}.png`), fullPage: true });
  console.log(name, JSON.stringify({ errors: errs, ...info, confirmShown, balMsg, openAtStart }));
  if (errs.length || info.over > 0 || info.sections.length < 13 || !confirmShown || !info.calls.some((c) => /fire_trigger DAILY_OFF/.test(c)) || info.bal !== "$199.50") bad++;
  await p.close();
}
await b.close();
if (bad) { console.error("FAIL"); process.exit(1); }
console.log("admin browser test passed");
