// Browser test of Check for updates bringing its result in while the industry is open.
//   node test/check-browser.mjs <parts.json>   (from runner/, after npm install)
// parts.json: {"pfparts/ck-<slug>.<i>": {pf, i, data}, ...}, a real check's result as the task leaves it in the page's
// database. The browser already holds the same industry, saved by the page a moment after GitHub (as it does every
// minute while the button shows "Checking"), without the check. Opening the industry must bring the check in and show
// What needs updating. Screenshots go to test/.tmp-browser/ (check-*.png).
import { chromium } from "playwright";
import fs from "node:fs";
import zlib from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const PAGE = resolve(here, "../../web/industry-scorer.html"), OUT = join(here, ".tmp-browser"); fs.mkdirSync(OUT, { recursive: true });
const parts = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const keys = Object.keys(parts).sort((a, b) => Number(a.split(".").pop()) - Number(b.split(".").pop()));
const id = keys[0].replace(/^pfparts\//, "").replace(/\.\d+$/, "");
const res = JSON.parse(zlib.gunzipSync(Buffer.from(keys.map((k) => parts[k].data).join(""), "base64")).toString());
const rk = Object.keys(res.records).find((k) => k.startsWith("run:")); let rec = res.records[rk]; if (typeof rec === "string") rec = JSON.parse(rec);
const name = rec.name, sector = res.sector;
const patch = id.startsWith("pt-"), applied = rec.industry.review?.applied;
// What this browser had: the same industry without the check (for an update from the check: with the check, before
// the update), saved after GitHub's copy.
const local = JSON.parse(JSON.stringify(rec)); local.saved_at = new Date(Date.now() + 60000).toISOString();
if (patch) { delete local.industry.review.applied; if (local.agent) { local.agent.daily_at = "2026-12-01T00:00:00Z"; local.agent.run_at = "2026-11-01T00:00:00Z"; } } else delete local.industry.review;
const job = { state: "done", kind: patch ? "patch" : "check", industry: name, sector, path: "db:pfparts/" + id, parts: keys.length, requested_at: new Date(Date.now() - 6e5).toISOString(),
  started_at: new Date(Date.now() - 5e5).toISOString(), done_at: new Date().toISOString(), result: patch ? "Updated on GitHub" : "Checked on GitHub" };
const store = { ...parts, ["pfjobs/" + id]: job };
const brain = `
(function () {
  window.__calls = [];
  const top = ${JSON.stringify((rec.industry?.top || rec.industry?.companies || []).slice(0, 5).map((c) => ({ symbol: c.symbol || c.sym, companyName: c.name || c.companyName || c.symbol })))}
    .filter((r) => r.symbol).map((r) => ({ ...r, industry: ${JSON.stringify(name)}, sector: ${JSON.stringify(sector)}, marketCap: 5e10, exchangeShortName: "NYSE", country: "US", isActivelyTrading: true, price: 100, avgVolume: 1e6 }));
  const rows = top.length ? top : [{ symbol: "JBL", companyName: "Jabil", industry: ${JSON.stringify(name)}, sector: ${JSON.stringify(sector)}, marketCap: 5e10, exchangeShortName: "NYSE", country: "US", isActivelyTrading: true, price: 100, avgVolume: 1e6 }];
  const mcp = { async listTools() { return { servers: [{ server: "FMP", tools: [] }, { server: "EODHD", tools: [] }, { server: "Claude Code Remote", tools: ["fire_trigger"] }] }; },
    async callTool(server, tool, input) { window.__calls.push(server + ":" + tool + ":" + (input.endpoint || input.text || ""));
      if (server === "Claude Code Remote") return { payload: { ok: true } };
      if (tool === "directory" && input.endpoint === "available-sectors") return { payload: [{ sector: ${JSON.stringify(sector)} }] };
      if (tool === "directory" && input.endpoint === "available-industries") return { payload: [{ industry: ${JSON.stringify(name)} }] };
      if (tool === "search" && input.endpoint === "search-company-screener") return { payload: rows };
      return { payload: [] }; } };
  const sample = Object.assign(async () => ({ text: "" }), { json: async () => ({}), limits: () => ({ maxPromptBytes: 262144 }) });
  const store = ${JSON.stringify(store)}, subs = {};
  const snap = (p) => ({ id: p.split("/").pop(), exists: p in store, data: () => store[p] });
  const doc = (p) => ({ get: async () => snap(p), set: async (v) => { store[p] = JSON.parse(JSON.stringify(v)); (subs[p] || []).forEach((f) => f(snap(p))); }, update: async (v) => { store[p] = { ...(store[p] || {}), ...v }; (subs[p] || []).forEach((f) => f(snap(p))); },
    onSnapshot: (f) => { (subs[p] ||= []).push(f); setTimeout(() => f(snap(p)), 0); return () => {}; } });
  const db = { doc, collection: (c) => ({ limit: () => ({ get: async () => ({ docs: Object.keys(store).filter((k) => k.startsWith(c + "/")).map(snap) }) }), doc: (id) => doc(c + "/" + id) }) };
  window.claude = { use: async (n) => (n === "mcp" ? mcp : n === "sample" ? sample : n === "db" ? db : Promise.reject(new Error("no " + n))) };
})();`;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"} ${m}`); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 900 } }); const pg = await ctx.newPage();
  const errs = []; pg.on("pageerror", (e) => errs.push(String(e))); pg.on("console", (m) => { if (m.type() === "error" && !/file:|TUNNEL|ERR_/.test(m.text())) errs.push(m.text()); });
  await pg.addInitScript(brain);
  await pg.goto("file://" + PAGE); await pg.waitForTimeout(800);
  // The industry as this browser had it.
  await pg.evaluate(async ({ k, local, name }) => {
    const db = await new Promise((r) => { const q = indexedDB.open("industry-scorer", 1); q.onupgradeneeded = () => q.result.createObjectStore("runs"); q.onsuccess = () => r(q.result); });
    const put = (key, v) => new Promise((r) => { const t = db.transaction("runs", "readwrite"); t.objectStore("runs").put(v, key); t.oncomplete = r; });
    await put(k, local); await put("index", [{ slug: k.slice(4), name, saved_at: local.saved_at, missing: [], running: false }]); await put("last", name);
  }, { k: rk, local, name });
  await pg.reload(); await pg.waitForTimeout(2500);
  if (!(await pg.$("#review"))) { // open it from the picker if the page didn't reopen it
    const tap = (sel) => pg.evaluate((q) => { const e = document.querySelector(q); if (e) e.click(); return !!e; }, sel);
    if (!(await pg.$(`button[data-sector="${sector}"]`))) { await tap("#open-picker"); await pg.waitForTimeout(300); }
    console.log("sector:", await tap(`button[data-sector="${sector}"]`)); await pg.waitForTimeout(1500);
    console.log("industry:", await tap(`[data-pick="${name.replace(/"/g, '\\"')}"]`)); await pg.waitForTimeout(3000);
  }
  for (let t = 0; t < 20 && !(await pg.$("#review")); t++) await pg.waitForTimeout(500);
  ok(!!(await pg.$("#review")), `${name}: What needs updating is on the page`);
  const txt = (await pg.textContent("#review").catch(() => "")) || "";
  const n = (rec.industry.review.sections || []).length;
  ok(n > 0 && (rec.industry.review.sections || []).every((s) => txt.includes(s.key === "thesis" ? "The big picture" : s.label)), `every part the check named is listed (${n})`);
  ok(applied ? /Updated/.test(txt) : /Needs updating/.test(txt), applied ? "parts are marked Updated" : "parts are marked Needs updating / Worth updating");
  const links = await pg.$$eval("#review a", (a) => a.length); ok(links > 5, `news links (${links})`);
  const notice = await pg.evaluate((p) => document.body.innerText.includes(p ? "was updated from its check on GitHub" : "was checked on GitHub"), patch); ok(notice, patch ? "the page says it was updated from its check" : "the page says it was checked on GitHub");
  if (applied) {
    ok(/Updated from this check/.test(txt), "What needs updating says it was updated from this check");
    const doneN = (txt.match(/Done/g) || []).length; ok(doneN >= applied.parts.filter((p) => p.ok).length, `every updated part says what it became (${doneN})`);
    ok(!(await pg.$("#review [data-ind-patch]")), "no button to update the same parts again");
    ok(!/Calls moved: [^.]*(\w+) → \1/.test(txt), "a call that kept its direction isn't shown as moved");
  } else {
    const b1 = await pg.$("#review [data-ind-patch]"), b2 = await pg.$("#review [data-ind-update]");
    ok(!!b1 && /Update these \d+ parts on GitHub/.test((await b1.textContent()) || ""), "the main button updates the parts the check named: " + ((await b1?.textContent()) || "").trim());
    ok(!!b2 && /Rewrite the whole analysis instead/.test((await b2.textContent()) || ""), "the full rewrite is still offered, second");
  }
  const over = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(over <= 1, `nothing wider than the phone (${over}px)`);
  await pg.evaluate(() => document.querySelector("#review")?.scrollIntoView()); await pg.waitForTimeout(300);
  await pg.screenshot({ path: join(OUT, `${patch ? "patch" : "check"}-review.png`) });
  const el = await pg.$("#review"); if (el) await el.screenshot({ path: join(OUT, `${patch ? "patch" : "check"}-review-full.png`) });
  ok(!errs.length, "no errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
  await b.close();
})();
