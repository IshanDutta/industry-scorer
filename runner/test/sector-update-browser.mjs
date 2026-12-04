// Browser test of a sector's Update and Pull buttons, against a fake FMP, a fake page database and a fake GitHub.
//   node test/sector-update-browser.mjs        (from runner/, after npm install)
// The first tap asks to confirm with the cost; the second writes pfjobs/sc-<sector> (kind "sector", industries "*")
// and fires the task with ANALYZE; when the fake run is done, the page gets the newest from GitHub by itself (the
// "Update everything from GitHub" task). Screenshots go to test/.tmp-browser/ (sector-*.png).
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
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1300, height: 1000 } });
  const errs = []; pg.on("pageerror", (e) => errs.push(String(e))); pg.on("console", (m) => { if (m.type() === "error" && !/file:|TUNNEL|ERR_/.test(m.text())) errs.push(m.text()); });
  await pg.addInitScript(brain);
  await pg.goto("file://" + PAGE); await pg.waitForTimeout(1500);
  if (!(await pg.$('button[data-sector="Technology"]'))) { const o = await pg.$("#open-picker"); if (o) await o.click(); await pg.waitForTimeout(300); }
  await pg.click('button[data-sector="Technology"]'); await pg.waitForTimeout(1500);
  ok(await pg.evaluate(() => window.__calls.includes("TRIGGER UPDATE")), "opening the sector starts bringing it in from GitHub");
  ok(!(await pg.$("[data-pull-all]")), "there's no Update everything button at the top");
  const opened = await pg.evaluate(() => window.__calls.filter((x) => x === "TRIGGER UPDATE").length);
  ok(opened === 1, "once (" + opened + ")");
  // The fake copy task finishes at once.
  await pg.evaluate(() => { const d = window.__db["sync/github"]; if (d) { d.state = "done"; d.pending = false; d.done_at = new Date().toISOString(); sessionStorage.setItem("__store", JSON.stringify(window.__db)); } });
  const btn = await pg.$("[data-sec-update]"); ok(!!btn, "the sector box has an Update button");
  ok(!!(await pg.$('[data-sec-pull="Technology"]')), "and a Pull button");
  const industries = await pg.evaluate(() => [...document.querySelectorAll("[data-pick]")].map((e) => e.dataset.pick));
  ok(!industries.includes("Media & Entertainment"), `Media & Entertainment isn't a Technology industry any more (${industries.join(", ")})`);
  const box = await pg.$(".sec-gh"); if (box) await box.screenshot({ path: join(OUT, "sector-buttons.png") });
  console.log("label:", (await btn.textContent()).trim());
  await btn.click(); await pg.waitForTimeout(300);
  const conf = (await pg.textContent("[data-sec-update]")).trim(); console.log("confirm:", conf);
  ok(/Tap again to update all \d+ industries \(about \$\d+\)/.test(conf), "the first tap asks to confirm, with the cost");
  ok(!(await pg.evaluate(() => window.__calls.some((x) => /TRIGGER ANALYZE/.test(x)))), "nothing started yet");
  const box2 = await pg.$(".sec-gh"); if (box2) await box2.screenshot({ path: join(OUT, "sector-confirm.png") });
  await pg.click("[data-sec-update]"); await pg.waitForTimeout(1500);
  const req = await pg.evaluate(() => window.__db["pfjobs/sc-technology"] && JSON.parse(window.__db["pfjobs/sc-technology"].request));
  ok(req?.kind === "sector" && req.sector === "Technology" && req.industries === "*" && req.file === "runs/technology.json.gz", "the request is the whole Technology sector: " + JSON.stringify(req));
  ok(await pg.evaluate(() => window.__calls.includes("TRIGGER ANALYZE sc-technology")), "the task was asked to start it");
  const run = await pg.$(".sec-gh"); if (run) await run.screenshot({ path: join(OUT, "sector-running.png") });
  console.log("running:", (await pg.textContent(".sec-gh")).replace(/\s+/g, " ").slice(0, 300));
  const copies = () => pg.evaluate(() => window.__calls.filter((x) => x === "TRIGGER UPDATE").length);
  for (let i = 0; i < 20 && (await copies()) < 2; i++) await pg.waitForTimeout(500);
  await pg.evaluate(() => { const d = window.__db["sync/github"]; if (d) { d.state = "done"; d.pending = false; d.done_at = new Date().toISOString(); sessionStorage.setItem("__store", JSON.stringify(window.__db)); } });
  ok((await copies()) === 2, "when the run is done, the page gets the newest from GitHub by itself");
  await pg.waitForTimeout(500); const done = await pg.$(".sec-gh"); if (done) await done.screenshot({ path: join(OUT, "sector-done.png") });
  await pg.reload(); await pg.waitForTimeout(1500);
  if (!(await pg.$('button[data-sector="Technology"]'))) { const o = await pg.$("#open-picker"); if (o) await o.click(); await pg.waitForTimeout(300); }
  await pg.click('button[data-sector="Technology"]'); await pg.waitForTimeout(1500);
  ok((await pg.evaluate(() => window.__calls.filter((x) => x === "TRIGGER UPDATE").length)) === 0, "reopening the page right after a copy doesn't copy again");
  await pg.setViewportSize({ width: 390, height: 900 }); await pg.waitForTimeout(300); const ph = await pg.$(".sec-gh"); if (ph) await ph.screenshot({ path: join(OUT, "sector-phone.png") });
  ok(errs.length === 0, "no errors on the page " + JSON.stringify(errs.slice(0, 5)));
  await b.close();
})();
