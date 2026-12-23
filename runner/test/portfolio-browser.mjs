// Browser test of the Portfolios tab: What to change → Your portfolio is the old Dashboard with the analysis's read in it.
//   node test/portfolio-browser.mjs [analysis.json.gz]   (from runner/, after npm install)
// Fake FMP (made-up prices for every ticker), the starter portfolio. Without an analysis: the grade button, then every
// number about the portfolio. With one (a real result, e.g. exports portfolios/portfolio_seed_1.json.gz): the same
// page with the report card first, the target mix and what to do with each holding in it, and no Dashboard tab.
// Screenshots go to test/.tmp-browser/ (pf-*.png).
import { chromium } from "playwright";
import fs from "node:fs";
import zlib from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const PAGE = resolve(here, "../../web/industry-scorer.html"), OUT = join(here, ".tmp-browser"); fs.mkdirSync(OUT, { recursive: true });
const anaFile = process.argv[2];
const A = anaFile ? JSON.parse(zlib.gunzipSync(fs.readFileSync(anaFile)).toString()) : null;
const brain = `
(function () {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const series = {};
  const chart = (sym, from) => { if (!series[sym]) { const out = []; let px = 50 + rnd() * 100; const d = new Date("2007-01-02T00:00:00Z"), end = new Date();
      for (; d <= end; d.setUTCDate(d.getUTCDate() + 1)) { const wd = d.getUTCDay(); if (wd === 0 || wd === 6) continue; px *= 1 + (rnd() - 0.48) * 0.025; out.push({ date: d.toISOString().slice(0, 10), adjClose: +px.toFixed(2), close: +px.toFixed(2) }); }
      series[sym] = out.reverse(); }
    return series[sym].filter((x) => !from || x.date >= from); };
  const mcp = { async listTools() { return { servers: [{ server: "FMP", tools: [] }, { server: "EODHD", tools: [] }] }; },
    async callTool(server, tool, input) {
      if (tool === "chart" && /historical-price/.test(input.endpoint || "")) return { payload: chart(input.symbol, input.from_date) };
      if (tool === "quote") return { payload: String(input.symbols || input.symbol || "").split(",").filter(Boolean).map((s) => ({ symbol: s, price: 100, changesPercentage: 0.4, name: s })) };
      if (tool === "company" && input.endpoint === "profile") return { payload: [{ symbol: input.symbol, companyName: input.symbol, sector: "Technology", industry: "Software - Infrastructure", country: "US", isEtf: /QQQ|SPY|SCHD/.test(input.symbol) }] };
      return { payload: [] }; } };
  const sample = Object.assign(async () => ({ text: "" }), { json: async () => ({}), limits: () => ({ maxPromptBytes: 262144 }) });
  window.claude = { use: async (n) => (n === "mcp" ? mcp : n === "sample" ? sample : Promise.reject(new Error("no " + n))) };
})();`;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"} ${m}`); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 390, height: 900 } });
  const errs = []; pg.on("pageerror", (e) => errs.push(String(e))); pg.on("console", (m) => { if (m.type() === "error" && !/file:|TUNNEL|ERR_/.test(m.text())) errs.push(m.text()); });
  await pg.addInitScript(brain);
  await pg.goto("file://" + PAGE); await pg.waitForTimeout(800);
  if (A) await pg.evaluate(async (A) => { const db = await new Promise((r) => { const q = indexedDB.open("industry-scorer", 1); q.onupgradeneeded = () => q.result.createObjectStore("runs"); q.onsuccess = () => r(q.result); });
    await new Promise((r) => { const t = db.transaction("runs", "readwrite"); t.objectStore("runs").put(A, "pfAna:portfolio_seed_1"); t.oncomplete = r; }); }, A);
  await pg.reload(); await pg.waitForTimeout(800);
  await pg.evaluate(() => document.querySelector('[data-tab="portfolios"]')?.click());
  for (let i = 0; i < 60 && !(await pg.$("#pfx-glance")); i++) await pg.waitForTimeout(500);
  await pg.evaluate(() => window.AMS?.foldAll?.(false)); await pg.waitForTimeout(300);
  const tabs = await pg.$$eval(".pf-tabs [role=tab]", (xs) => xs.map((x) => x.textContent.trim()));
  ok(!tabs.some((t) => /Dashboard/.test(t)) && /What to change/.test(tabs[0] || ""), "no Dashboard tab; What to change comes first: " + tabs.join(" | "));
  ok(!!(await pg.$("#pfx-glance")) && !!(await pg.$("#pf-perf")) && !!(await pg.$("#pfx-alloc")), "the portfolio's numbers are on What to change (At a glance, Performance, What it owns)");
  if (A) {
    const sub = await pg.$$eval(".ana-nav button", (xs) => xs.map((x) => [x.textContent.trim(), x.classList.contains("on")]));
    ok(sub[0]?.[0] === "Your portfolio" && sub[0][1], "Your portfolio is the first sub-tab and opens first: " + JSON.stringify(sub.map((x) => x[0])));
    ok(JSON.stringify(sub.map((x) => x[0].replace(/\d+$/, ""))) === JSON.stringify(["Your portfolio", "Overview", "New portfolio", "Opportunities"]), "four sub-tabs: no Macro & foreign affairs or Deep dive");
    const why = (await pg.textContent("#pf-why").catch(() => "")) || "";
    ok(/Why it scores \d+/.test(why) && /loses/.test(why) && /To raise it/.test(why), "Why it scores what it does: points lost per grade and what would raise each");
    ok((await pg.$$("#pf-why .why-row")).length >= 6, "a card for every grade (" + (await pg.$$("#pf-why .why-row")).length + ")");
    ok(!!(await pg.$("#pf-analysis")), "the full analysis section is there (or says to analyze again)");
    const sw = await pg.$$eval("#pf-holds details.swap summary", (xs) => xs.map((x) => x.textContent.trim()));
    ok(sw.length >= 1 && /Why [A-Z]+ instead of [A-Z]+/.test(sw[0]) && /wins \d+ of \d+|\w/.test(sw[0]), "each replaced holding says why its replacement is better: " + (sw[0] || "").slice(0, 140));
    const cnt = await pg.$$eval("#pf-holds details.swap .sw-count", (n) => n.map((x) => x.querySelector("b")?.textContent));
    ok(["What it really owns", "Valuation", "Risk inside the portfolio", "Income and cost"].every((k) => cnt.some((c) => (c || "").startsWith(k))), "the case is counted on more than returns: " + [...new Set(cnt)].join(" | "));
    ok(/What you give up/.test((await pg.$$eval("#pf-holds details.swap", (xs) => xs.map((x) => x.textContent).join(" "))) || ""), "each switch says what you give up");
    ok(!!(await pg.$("#pf-card")), "the report card is in it, first");
    const order = await pg.$$eval(".stream > section[id]", (xs) => xs.map((x) => x.id));
    ok(order[0] === "pf-card" && order[1] === "pf-why" && order[2] === "pf-analysis" && order[3] === "pfx-glance", "the report card, why it scores what it does, the full analysis, then At a glance: " + order.slice(0, 4).join(", "));
    ok(order.includes("pf-holds") && order.indexOf("pf-holds") > order.indexOf("pfx-alloc"), "what to do with each holding comes after what it owns");
    ok(order.includes("pf-mix"), "you vs the target mix is in it");
    const side = ((await pg.textContent(".shell .sidenav")) || "").replace(/\s+/g, " ");
    ok(/Our verdict/.test(side) && /Each holding/.test(side) && /You vs the target mix/.test(side), "the sidebar lists the new sections: " + side.slice(0, 160));
    await pg.evaluate(() => document.querySelector('.ana-nav [data-pf="ana-sub-overview"]')?.click()); await pg.waitForTimeout(600);
    ok(!(await pg.$("#pfx-glance")), "Overview is still its own sub-tab (without the numbers)");
    // Overview: what happens to each holding, and why.
    const ovh = await pg.$$(".ov-hold"); ok(ovh.length >= 3, `Overview lists what happens to each holding (${ovh.length})`);
    ok(/Takes money from [A-Z]+.*wins \d+ of \d+/.test((await pg.textContent(".ov-grid").catch(() => "")) || ""), "Overview's new ETFs say what they replace and why they're better");
    ok(/What the change does to your whole portfolio/.test((await pg.textContent("#ov-impact").catch(() => "")) || ""), "Overview starts with what the change does to the whole portfolio");
    ok(/How each ETF was chosen/.test((await pg.textContent(".pf-body")) || ""), "Overview has how it was built (from the old Deep dive)");
    // New portfolio: the same dashboard on the recommended mix, with the analysis in it.
    await pg.evaluate(() => document.querySelector('.ana-nav [data-pf="ana-sub-new"]')?.click());
    for (let i = 0; i < 60 && !(await pg.$("#pfx-glance")); i++) await pg.waitForTimeout(500);
    await pg.evaluate(() => window.AMS?.foldAll?.(false)); await pg.waitForTimeout(300);
    ok(!!(await pg.$("#pfx-glance")) && !!(await pg.$("#pf-perf")) && !!(await pg.$("#pfx-alloc")), "New portfolio shows the dashboard (At a glance, Performance, What it owns) for the recommended mix");
    const nOrder = await pg.$$eval(".stream > section[id]", (xs) => xs.map((x) => x.id));
    ok(nOrder[0] === "rec-sum" && nOrder.includes("rec-why") && nOrder.includes("pf-holds"), "it leads with the mix and why it scores what it does: " + nOrder.slice(0, 5).join(", "));
    const nt = (await pg.textContent(".stream")) || "";
    ok(/today [A-F][+-]? →/.test(nt), "each grade shows today's letter beside the new one");
    ok(/Takes money from:/.test(nt) && /Why [A-Z]+ instead of [A-Z]+/.test(nt), "each ETF says what it replaces and why it's better");
    ok(/QQQ|SPY/.test(await pg.evaluate(() => document.querySelector("#pfx-glance")?.textContent || "")) === false, "the dashboard is the new mix's, not today's holdings");
    const nside = ((await pg.textContent(".shell .sidenav")) || "").replace(/\s+/g, " ");
    ok(/The ETFs/.test(nside) && /The record/.test(nside), "the sidebar lists the mix's sections: " + nside.slice(0, 200));
    await pg.screenshot({ path: join(OUT, "pf-new-top.png") });
    await pg.evaluate(() => document.querySelector('.ana-nav [data-pf="ana-sub-portfolio"]')?.click()); await pg.waitForTimeout(600);
  } else {
    ok(/Grade this portfolio/.test((await pg.textContent(".pf-body")) || ""), "without an analysis: the button that grades it, then the numbers");
    ok(!!(await pg.$(".ana-solo-h")), "under a Your portfolio heading");
  }
  const over = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(over <= 1, `nothing wider than the phone (${over}px)`);
  await pg.screenshot({ path: join(OUT, `pf-${A ? "with" : "without"}-top.png`) });
  if (A) { const w = await pg.$("#pf-why"); if (w) await w.screenshot({ path: join(OUT, "pf-why.png") }); const h = await pg.$("#pf-holds"); if (h) { await pg.evaluate(() => document.querySelectorAll("#pf-holds details.swap").forEach((d) => (d.open = true))); await h.screenshot({ path: join(OUT, "pf-holds.png") }); } }
  await pg.setViewportSize({ width: 1300, height: 1000 }); await pg.waitForTimeout(400);
  await pg.screenshot({ path: join(OUT, `pf-${A ? "with" : "without"}-desk.png`) });
  ok(errs.length === 0, "no errors " + JSON.stringify(errs.slice(0, 4)));
  await b.close();
})();
