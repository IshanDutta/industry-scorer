// Browser test of a sector's Check all and Update the ticked: a fake page database and a fake GitHub, with a sector
// record whose rows carry each industry's last check (some worth updating, some not).
//   node test/sector-check-browser.mjs        (from runner/, after npm install)
// Screenshots go to test/.tmp-browser/ (seccheck-*.png).
import { chromium } from "playwright";
import fs from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const PAGE = resolve(here, "../../web/industry-scorer.html"), OUT = join(here, ".tmp-browser"); fs.mkdirSync(OUT, { recursive: true });
const brain = `
(function () {
  window.__calls = [];
  const rows = [["AAPL", "Apple Inc.", "Consumer Electronics", 3e12], ["MSFT", "Microsoft", "Software - Infrastructure", 3e12], ["ORCL", "Oracle", "Software - Infrastructure", 5e11], ["NVDA", "NVIDIA", "Semiconductors", 4e12], ["AVGO", "Broadcom", "Semiconductors", 1.5e12], ["LION", "Lionsgate Studios Corp.", "Media & Entertainment", 4e9]]
    .map(([symbol, companyName, industry, marketCap]) => ({ symbol, companyName, industry, sector: "Technology", marketCap, exchangeShortName: "NASDAQ", country: "US", isActivelyTrading: true, price: 100, avgVolume: 1e6 }));
  const mcp = { async listTools() { return { servers: [{ server: "FMP", tools: [] }, { server: "EODHD", tools: [] }, { server: "Claude Code Remote", tools: ["fire_trigger"] }] }; },
    async callTool(server, tool, input) { window.__calls.push(server + ":" + tool + ":" + (input.endpoint || ""));
      if (server === "Claude Code Remote") { window.__calls.push("TRIGGER " + input.text); const [cmd, id] = input.text.split(" "); if (cmd === "ANALYZE" && /^sc-/.test(id)) remote(id); return { payload: { ok: true } }; }
      if (tool === "directory" && input.endpoint === "available-sectors") return { payload: ["Technology", "Communication Services", "Industrials"].map((sector) => ({ sector })) };
      if (tool === "directory" && input.endpoint === "available-industries") return { payload: [...new Set(rows.map((r) => r.industry))].map((industry) => ({ industry })) };
      if (tool === "search" && input.endpoint === "search-company-screener") return { payload: input.industry ? [] : input.sector === "Technology" ? rows : [] };
      return { payload: [] }; } };
  const sample = Object.assign(async () => ({ text: "" }), { json: async () => ({}), limits: () => ({ maxPromptBytes: 262144 }) });
  // The database lasts across a reload, like the real one.
  const store = JSON.parse(sessionStorage.getItem("__store") || "{}"), subs = {}, keep = () => sessionStorage.setItem("__store", JSON.stringify(store));
  const snap = (p) => ({ id: p.split("/").pop(), exists: p in store, data: () => store[p] });
  const doc = (p) => ({ get: async () => snap(p), set: async (v) => { store[p] = JSON.parse(JSON.stringify(v)); keep(); (subs[p] || []).forEach((f) => f(snap(p))); }, update: async (v) => { store[p] = { ...(store[p] || {}), ...v }; keep(); (subs[p] || []).forEach((f) => f(snap(p))); },
    onSnapshot: (f) => { (subs[p] ||= []).push(f); setTimeout(() => f(snap(p)), 0); return () => {}; } });
  const db = { doc, collection: (c) => ({ limit: () => ({ get: async () => ({ docs: Object.keys(store).filter((k) => k.startsWith(c + "/")).map(snap) }) }), doc: (id) => doc(c + "/" + id) }) };
  window.__db = store;
  const remote = async (id) => { const p = "pfjobs/" + id;
    await new Promise((r) => setTimeout(r, 800)); await doc(p).update({ state: "running", started_at: new Date().toISOString(), run_url: "https://github.com/x/y/actions/runs/2" });
    await new Promise((r) => setTimeout(r, 2500)); await doc(p).update({ state: "done", done_at: new Date().toISOString(), parts: 0, path: null, result: "Updated on GitHub" }); };
  window.claude = { use: async (n) => (n === "mcp" ? mcp : n === "sample" ? sample : n === "db" ? db : Promise.reject(new Error("no " + n))) };
})();`;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"} ${m}`); if (!c) process.exitCode = 1; };
const at = new Date(Date.now() - 2 * 3600000).toISOString();
const rv = (o) => ({ date: at.slice(0, 10), at, material: false, horizons: [], why: "", parts: [], edit: 0, high: 0, move: 0.02, spy: 0.01, need: false, lead: false, applied: null, stale: false, ...o });
const rec = { sector: "Technology", names: ["Consumer Electronics", "Software - Infrastructure", "Semiconductors"], finished_at: at, done: { H: ["Consumer Electronics", "Software - Infrastructure", "Semiconductors"] },
  rows: { "Semiconductors": { review: rv({ material: true, horizons: ["1M", "3M"], why: "NVDA delayed its 10-Q and the chip-export bill passed the House.", edit: 5, high: 3, need: true, lead: true, move: 0.095 }) },
    "Software - Infrastructure": { review: rv({ why: "Oracle reported.", edit: 2, high: 0, need: true, lead: false }) },
    "Consumer Electronics": { review: rv({ why: "", edit: 0, need: false }) } } };
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 390, height: 900 } });
  const errs = []; pg.on("pageerror", (e) => errs.push(String(e))); pg.on("console", (m) => { if (m.type() === "error" && !/file:|TUNNEL|ERR_/.test(m.text())) errs.push(m.text()); });
  await pg.addInitScript(brain);
  await pg.goto("file://" + PAGE); await pg.waitForTimeout(800);
  await pg.evaluate(async (rec) => { const db = await new Promise((r) => { const q = indexedDB.open("industry-scorer", 1); q.onupgradeneeded = () => q.result.createObjectStore("runs"); q.onsuccess = () => r(q.result); });
    await new Promise((r) => { const t = db.transaction("runs", "readwrite"); t.objectStore("runs").put(rec, "sector:technology"); t.oncomplete = r; }); }, rec);
  await pg.reload(); await pg.waitForTimeout(1500);
  const tap = (q) => pg.evaluate((q) => { const e = document.querySelector(q); if (e) e.click(); return !!e; }, q);
  if (!(await pg.$('button[data-sector="Technology"]'))) { await tap("#open-picker"); await pg.waitForTimeout(300); }
  await tap('button[data-sector="Technology"]'); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { const d = window.__db["sync/github"]; if (d) { d.state = "done"; d.pending = false; d.done_at = new Date().toISOString(); } });
  const box = await pg.$(".sec-ck"); ok(!!box, "the sector box has the check block");
  const txt = (await pg.textContent(".sec-ck")) || "";
  ok(/Check all \d+ industries/.test(txt), "Check all button: " + (txt.match(/Check all \d+ industries/) || [""])[0]);
  ok(/2 of 3 industries need updating/.test(txt), "the list says 2 of 3 need updating");
  const ticks = await pg.$$eval("[data-sec-tick]", (xs) => xs.map((x) => [x.value, x.checked, x.disabled]));
  ok(JSON.stringify(ticks) === JSON.stringify([["Semiconductors", true, false], ["Software - Infrastructure", true, false], ["Consumer Electronics", false, true]]), "the ones that need it come first and start ticked; a current one can't be ticked: " + JSON.stringify(ticks));
  const btn = async () => ((await pg.textContent("[data-sec-patch]")) || "").trim();
  ok(/Update the 2 ticked on GitHub/.test(await btn()), "the button: " + (await btn()));
  ok(/About \$1\.(1|0)\d in all/.test(txt), "the cost: " + (txt.match(/About \$[\d.]+ in all/) || [""])[0]);
  await box.screenshot({ path: join(OUT, "seccheck-list.png") });
  // Untick one: the count and the cost follow.
  await pg.evaluate(() => { const e = document.querySelector('[data-sec-tick][value="Software - Infrastructure"]'); e.checked = false; e.dispatchEvent(new Event("change", { bubbles: true })); }); await pg.waitForTimeout(300);
  ok(/Update the 1 ticked/.test(await btn()), "unticking one: " + (await btn()));
  await tap("[data-sec-patch]"); await pg.waitForTimeout(300);
  ok(/Tap again to update 1 \(about \$0\.8\d\)/.test(await btn()), "the first tap asks to confirm, with the cost: " + (await btn()));
  ok(!(await pg.evaluate(() => window.__calls.some((x) => /TRIGGER ANALYZE/.test(x)))), "nothing started yet");
  await tap("[data-sec-patch]"); await pg.waitForTimeout(1200);
  const req = await pg.evaluate(() => window.__db["pfjobs/sp-technology"] && JSON.parse(window.__db["pfjobs/sp-technology"].request));
  ok(req?.kind === "secpatch" && JSON.stringify(req.industries) === '["Semiconductors"]' && req.sector === "Technology", "the request: " + JSON.stringify(req));
  ok(await pg.evaluate(() => window.__calls.includes("TRIGGER ANALYZE sp-technology")), "the task was asked to start it");
  ok(/Updating 1 Technology industry from its check/.test((await pg.textContent(".sec-ck")) || ""), "the box says it's updating");
  ok(await pg.evaluate(() => document.querySelector("[data-sec-check]")?.disabled), "Check all waits while it runs");
  await (await pg.$(".sec-ck")).screenshot({ path: join(OUT, "seccheck-running.png") });
  // Check all, on a fresh page with nothing running.
  await pg.evaluate(() => { delete window.__db["pfjobs/sp-technology"]; sessionStorage.setItem("__store", JSON.stringify(window.__db)); });
  await pg.reload(); await pg.waitForTimeout(1500);
  if (!(await pg.$('button[data-sector="Technology"]'))) { await tap("#open-picker"); await pg.waitForTimeout(300); }
  await tap('button[data-sector="Technology"]'); await pg.waitForTimeout(1500);
  await tap("[data-sec-check]"); await pg.waitForTimeout(1200);
  const rq2 = await pg.evaluate(() => window.__db["pfjobs/sk-technology"] && JSON.parse(window.__db["pfjobs/sk-technology"].request));
  ok(rq2?.kind === "seccheck" && rq2.sector === "Technology", "Check all asks for the whole sector: " + JSON.stringify(rq2));
  const over = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(over <= 1, `nothing wider than the phone (${over}px)`);
  ok(errs.length === 0, "no errors " + JSON.stringify(errs.slice(0, 5)));
  await b.close();
})();
