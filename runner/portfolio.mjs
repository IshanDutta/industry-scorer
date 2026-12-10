#!/usr/bin/env node
// Industry Scorer: analyze one portfolio on GitHub (the page's "Analyze" button, run on your own API keys).
//
//   node portfolio.mjs --request request.json --exports <checkout of the exports branch> [--out out] [--deadline-min 60]
//
// It opens the real page in headless Chromium, loads every sector's saved industry runs from the exports branch,
// and runs the same portfolio analysis the page runs in the browser: the report card for today's holdings against
// what the industry runs say a portfolio for the goal should own, the target industry distribution, the best
// companies, every ETF holding them (FMP's reverse lookup), the ETF mixes, stress tests and the strategists' write-up.
// out/portfolio.json.gz is the result the page loads.
//
// request.json: { id, name, total, holdings: [{ ticker, weight (%), name?, price? }], goal: { type, horizon, ... } }
//   or, for one company's or one fund's analysis (the Companies and Funds tabs): { id, kind: "company" | "fund", symbol }.
//   Those open the company (or fund) in the page the same way and write its analysis and 1M-12M calls; out/portfolio.json.gz
//   is then { kind, sym, at, rec } with rec what the page saves for it (co:<SYM> or fundFull:<SYM>).
//   Or, for the Compare tab: { id, kind: "compare", symbols: [2-4 tickers] }. The page reads each ticker the way the tab
//   does, with any company or fund analysis already saved in the exports branch (portfolios/co-<SYM>.json.gz,
//   fd-<SYM>.json.gz), and writes the verdict; rec is the verdict record the tab keeps (cmp:<SYMS>).
// Environment: ANTHROPIC_API_KEY, FMP_MCP_URL, EODHD_MCP_URL (optional), *_MCP_HEADERS (optional),
//   CLAUDE_MODEL_COMPLEX (default claude-opus-5-5), CLAUDE_MODEL_DEFAULT (claude-sonnet-5-5), CLAUDE_MODE (direct by
//   default here: a handful of calls, wanted quickly), CLAUDE_BUDGET_USD (default 15), JOB_FMP_GAP_MS.
// Exit codes: 0 done · 1 failed.
import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { gzipSync, gunzipSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Sampler, setCacheTtl } from "./lib/sampler.mjs";
import { McpBridge } from "./lib/mcp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith("--") ? [...a, [x.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "true"]] : a), []));
const env = process.env, t0 = Date.now();
const log = (...m) => console.log(`[${new Date().toISOString().slice(11, 19)} +${Math.round((Date.now() - t0) / 60000)}m]`, ...m);
const need = (k) => { if (!env[k]) { console.error(`Missing ${k}. Add it as a GitHub Actions secret.`); process.exit(2); } return env[k]; };
const json = (s) => { if (!s) return {}; try { return JSON.parse(s); } catch { console.error("Couldn't read a *_HEADERS secret as JSON."); process.exit(2); } };
const readMaybeGz = (p) => { const b = readFileSync(p); return JSON.parse((b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b).toString("utf8")); };
const summary = (md) => { if (env.GITHUB_STEP_SUMMARY) writeFileSync(env.GITHUB_STEP_SUMMARY, md + "\n", { flag: "a" }); };

/** The request, checked: an id, holdings with tickers and weights, a goal. Anything else in it is dropped. */
/** What a comparison reads from every industry run without opening it: its name, date, constituents, macro table, lead
 * strategist and macro report (the company index, the rate rows and the saved-run list), and whether its macro and
 * research are there (so the list shows no false gaps). The rest (sections, rule books, research, wire) comes on demand. */
export const LITE_V = 1;
export function liteRun(sl, v) {
  const mr = v.reports?.[`${sl}--macro`];
  return { name: v.name, saved_at: v.saved_at, v: v.v, industry: v.industry, macro: v.macro, agent: v.agent, missing: v.missing, running: v.running, usOnly: v.usOnly,
    reports: mr ? { [`${sl}--macro`]: mr } : {}, __lite: { macro: !!mr?.result && !mr.result.partial && !!v.macro?.rows?.length, research: !!v.research } };
}
export function cleanRequest(r) {
  if (!r || typeof r !== "object") throw new Error("the request isn't JSON");
  const id = String(r.id || ""); if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error("the request has no valid id");
  const holdings = (Array.isArray(r.holdings) ? r.holdings : []).slice(0, 200).map((h) => ({ ticker: String(h?.ticker || "").toUpperCase().slice(0, 12), weight: Number(h?.weight), name: String(h?.name || "").slice(0, 120), price: Number(h?.price) || null }))
    .filter((h) => /^[A-Z0-9.\-^]{1,12}$/.test(h.ticker) && h.weight > 0);
  const G = r.goal && typeof r.goal === "object" ? r.goal : {}, pick = (k, ok) => (ok(G[k]) ? G[k] : undefined);
  const goal = Object.fromEntries(Object.entries({ type: pick("type", (x) => ["income", "conservative", "growth", "aggressive"].includes(x)), horizon: pick("horizon", (x) => ["1M", "3M", "6M", "12M", "long"].includes(x)),
    maxVol: pick("maxVol", (x) => x === "" || (Number(x) > 0 && Number(x) < 60)), minN: pick("minN", (x) => Number(x) >= 7 && Number(x) <= 15), maxN: pick("maxN", (x) => Number(x) >= 7 && Number(x) <= 15),
    maxCost: pick("maxCost", (x) => Number(x) > 0 && Number(x) <= 2), intl: pick("intl", (x) => typeof x === "boolean"), bonds: pick("bonds", (x) => typeof x === "boolean"),
    exclude: pick("exclude", (x) => typeof x === "string" && x.length < 300), amount: pick("amount", (x) => Number(x) > 0),
    // The questionnaire's answers (EtfRec.UG): without them every GitHub run used the default goals.
    primaryObjective: pick("primaryObjective", (x) => ["preservation", "income", "balanced", "growth"].includes(x)), timeHorizon: pick("timeHorizon", (x) => ["1M", "3M", "6M", "1Y", "3Y", "5Y", "5Y+"].includes(x)),
    aggressiveness: pick("aggressiveness", (x) => Number(x) >= 0 && Number(x) <= 100), incomeNeeds: pick("incomeNeeds", (x) => ["none", "some", "priority", "maximum"].includes(x)),
    recommendationFocus: pick("recommendationFocus", (x) => ["hiddenGems", "reduceRisk", "boostIncome", "fillGaps"].includes(x)) }).filter(([, v]) => v !== undefined));
  if (r.kind === "compare") { const symbols = [...new Set((Array.isArray(r.symbols) ? r.symbols : []).map((x) => String(x || "").toUpperCase()))].filter((x) => /^[A-Z0-9.\-]{1,12}$/.test(x)).slice(0, 4);
    if (symbols.length < 2) throw new Error("a comparison needs two to four valid tickers");
    return { id, kind: "compare", symbols, symbol: symbols.join(","), name: symbols.join(" vs "), holdings: [], goal: {} }; }
  if (r.kind === "company" || r.kind === "fund") { const symbol = String(r.symbol || "").toUpperCase();
    if (!/^[A-Z0-9.\-]{1,12}$/.test(symbol)) throw new Error("the request has no valid symbol");
    return { id, kind: r.kind, symbol, name: symbol, holdings: [], goal: {} }; }
  return { id, kind: "portfolio", name: String(r.name || "").slice(0, 120), total: Number(r.total) > 0 ? Number(r.total) : 10000, holdings, goal };
}

async function main() {
  if (!args.request || !existsSync(args.request)) { console.error("Usage: node portfolio.mjs --request request.json --exports <dir> [--out out]"); process.exit(2); }
  const rawReq = JSON.parse(readFileSync(args.request, "utf8")), req = cleanRequest(rawReq);
  const pressed = Date.parse(rawReq.requested_at || ""); if (pressed) log(`asked for at ${new Date(pressed).toISOString().slice(11, 19)} UTC; the analysis started ${((t0 - pressed) / 60000).toFixed(1)} min later (GitHub start-up included)`);
  const outDir = resolve(args.out || "out"); mkdirSync(outDir, { recursive: true });
  const deadline = Date.now() + Number(args["deadline-min"] || 60) * 60000;
  const one = req.kind !== "portfolio";
  const label = req.kind === "compare" ? "Compare" : req.kind === "company" ? "Company" : "Fund";
  log(one ? `${label} ${req.symbol} (${req.id})` : `Portfolio "${req.name}" (${req.id}): ${req.holdings.length} holdings, goal ${req.goal.type || "growth"} ${req.goal.horizon || "12M"}`);

  const mcp = new McpBridge({ FMP: { url: need("FMP_MCP_URL"), headers: json(env.FMP_MCP_HEADERS) }, ...(env.EODHD_MCP_URL ? { EODHD: { url: env.EODHD_MCP_URL, headers: json(env.EODHD_MCP_HEADERS) } } : {}) }, { log });
  await mcp.connectAll();
  let page = null;
  setCacheTtl(env.CLAUDE_CACHE_TTL || "5m");
  const sampler = new Sampler({ apiKey: need("ANTHROPIC_API_KEY"), baseUrl: env.ANTHROPIC_BASE_URL || undefined,
    models: { complex: env.CLAUDE_MODEL_COMPLEX || "claude-opus-5-5", default: env.CLAUDE_MODEL_DEFAULT || "claude-sonnet-5-5", quick: env.CLAUDE_MODEL_QUICK || "claude-sonnet-5-5", lead: env.CLAUDE_MODEL_COMPLEX || "claude-opus-5-5" },
    effort: {}, budgetUsd: env.CLAUDE_BUDGET_USD || 15, directConcurrency: 8, mode: env.CLAUDE_MODE === "batch" ? "batch" : "direct", log,
    logCalls: true, flushMs: 2000, pollMs: 15000, stragglerMin: 10, directAfterMin: 0, execTool: (id, name, input) => page.evaluate(([a, b, c]) => window.__job_tool(a, b, c), [id, name, input]) });

  // GitHub's runners come with Google Chrome; the workflow sets PW_CHANNEL=chrome then, so no browser download is needed.
  const browser = await (env.PW_CHANNEL ? chromium.launch({ channel: env.PW_CHANNEL }).catch((e) => { log(`[browser] ${env.PW_CHANNEL} didn't start (${String(e.message || e).slice(0, 120)}); using Playwright's Chromium`); return chromium.launch(); }) : chromium.launch());
  page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  page.on("pageerror", (e) => log("[page error]", String(e).slice(0, 300)));
  await page.exposeFunction("__job_sample", (id, payload) => sampler.ask(id, payload));
  await page.exposeFunction("__job_cancel", (id) => sampler.cancel(id));
  await page.exposeFunction("__job_spent", () => Math.round((sampler.usage.usd - sampler.usdAtStart) * 10000) / 10000);
  await page.exposeFunction("__job_mcp_list", async (server) => { try { return { value: await mcp.listTools(server) }; } catch (e) { return { error: e }; } });
  await page.exposeFunction("__job_mcp_call", async (server, tool, input) => { try { return { value: await mcp.callTool(server, tool, input) }; } catch (e) { return { error: e }; } });
  // A comparison's data calls are few and wanted at once: FMP's pace there is 120 ms between calls (500 a minute), with
  // retries on a rate limit; JOB_FMP_GAP_MS overrides it (raise it for a small FMP plan).
  const job = { industries: 4, pool: 4, bodies: 4, fmpGapMs: Number(env.JOB_FMP_GAP_MS || (req.kind === "compare" ? 120 : 230)) };
  await page.addInitScript(`window.__JOB_CFG__ = ${JSON.stringify({ job })};\n` + readFileSync(join(here, "lib/shim.js"), "utf8"));
  const html = readFileSync(resolve(here, "../web/industry-scorer.html"), "utf8"), pagePath = join(outDir, "industry-scorer-job.html");
  writeFileSync(pagePath, "<!doctype html><html><head><meta charset=utf8><meta name=viewport content='width=device-width,initial-scale=1'></head><body>" + html + "</body></html>");
  await page.goto("file://" + pagePath);
  await page.waitForFunction(() => window.__industryScorer?.ready(), null, { timeout: 120000 });

  // Every sector's saved industry runs, in pieces of about 8 MB. A comparison reads only a few industries in full, so it
  // gets every run "lite" (what the indexes, the company map and the rate rows read) and the page asks for a whole run
  // when it opens one (window.__job_run). On GitHub (EXPORTS_REF set) the sector files aren't even downloaded up front:
  // the lite runs come from cache/runs-lite.json.gz (rebuilt here for any sector file that changed since), and a sector
  // file is read from git the first time one of its runs is opened.
  const expDir = resolve(args.exports || "exports"), runsDir = join(expDir, "runs"), ref = env.EXPORTS_REF || "";
  const lite = req.kind === "compare" && env.JOB_LITE_RUNS !== "0", fullText = new Map(), fileOf = new Map(), parsed = new Set();
  const gitMode = lite && !!ref;
  const listFiles = () => {
    if (gitMode) return execFileSync("git", ["-C", expDir, "ls-tree", ref, "runs/"], { encoding: "utf8" }).split("\n").map((l) => l.match(/^\d+ blob ([0-9a-f]+)\truns\/(.+)$/)).filter(Boolean).map((m) => ({ file: m[2], sha: m[1] }));
    return existsSync(runsDir) ? readdirSync(runsDir).map((file) => ({ file, sha: null })) : [];
  };
  const readFile = (f) => gitMode ? JSON.parse(gunzipSync(execFileSync("git", ["-C", expDir, "cat-file", "blob", f.sha], { maxBuffer: 2 ** 31 - 1 })).toString()) : readMaybeGz(join(runsDir, f.file));
  const keepFull = (j) => { for (const [k, v] of Object.entries(j.records || {})) if (k.startsWith("run:") && v) fullText.set(k.slice(4), JSON.stringify(v)); };
  let opened = 0;
  if (lite) await page.exposeFunction("__job_run", async (sl) => {
    if (!fullText.has(sl)) { const f = fileOf.get(sl); if (f && !parsed.has(f.file)) { parsed.add(f.file); try { keepFull(readFile(f)); } catch (e) { log(`${f.file}: unreadable (${e.message})`); } } }
    const t = fullText.get(sl); if (t) opened++; return t || null; });
  const files = listFiles().filter((f) => /\.json\.gz$/.test(f.file) && !/-\d{6,}\.json\.gz$/.test(f.file)).sort((x, y) => (x.file < y.file ? -1 : 1));
  const bundleFile = join(expDir, "cache", "runs-lite.json.gz");
  let bundle = null, bundleDirty = false;
  if (gitMode && existsSync(bundleFile)) try { bundle = readMaybeGz(bundleFile); if (bundle?.v !== LITE_V) bundle = null; } catch (e) { log(`lite bundle unreadable (${e.message}); rebuilding it`); }
  if (gitMode) { bundle ||= { v: LITE_V, files: {} }; for (const k of Object.keys(bundle.files)) if (!files.some((f) => f.file === k)) { delete bundle.files[k]; bundleDirty = true; } }
  let industries = 0, fromBundle = 0;
  for (const f of files) {
    let head, recs;
    const B = bundle?.files[f.file];
    if (B && B.sha === f.sha) { head = B.head; recs = B.records; fromBundle++; }
    else {
      let j; try { j = readFile(f); } catch (e) { log(`${f.file}: unreadable (${e.message}); skipped`); continue; }
      if (!j?.records) continue;
      const { records, sampler: _s, library: _l, ...h } = j; head = h; head.format ||= "industry-scorer/results";
      if (lite) { parsed.add(f.file); keepFull(j); recs = {};
        for (const [k, v] of Object.entries(records)) { if (!/^(run|sector):/.test(k) || /^sector:[^:]+:store:/.test(k)) continue; recs[k] = k.startsWith("run:") && v ? liteRun(k.slice(4), v) : v; }
        if (bundle) { bundle.files[f.file] = { sha: f.sha, head, records: recs }; bundleDirty = true; } }
      else recs = records;
    }
    if (lite) for (const k of Object.keys(recs)) if (k.startsWith("run:")) fileOf.set(k.slice(4), f);
    let chunk = {}, size = 0;
    const flush = async () => { if (!Object.keys(chunk).length) return; industries += await page.evaluate((x) => window.__industryScorer.importRecords(x), { ...head, records: chunk }); chunk = {}; size = 0; };
    for (const [k, v] of Object.entries(recs)) { if (!/^(run|sector):/.test(k)) continue;
      const z = JSON.stringify(v).length; if (size && size + z > 8e6) await flush(); chunk[k] = v; size += z; }
    await flush();
  }
  log(`${industries} industry runs loaded from ${files.length} sectors${lite ? ` (lite${gitMode ? `; ${fromBundle} sectors from the saved bundle, ${files.length - fromBundle} rebuilt` : ""}; opened in full when read)` : ""}`);
  if (bundleDirty) { writeFileSync(join(outDir, "runs-lite.json.gz"), gzipSync(Buffer.from(JSON.stringify(bundle)), { level: 6 })); log("lite bundle saved for later jobs"); }
  // The industry digests earlier jobs built (a fund's look-through reads one per industry it holds): kept in the exports
  // branch as cache/indDigest.json.gz, each tied to its run's save time, so a new save rebuilds only that one.
  const cacheFile = join(resolve(args.exports || "exports"), "cache", "indDigest.json.gz");
  let digestIn = 0;
  if (existsSync(cacheFile)) try { const dc = readMaybeGz(cacheFile); digestIn = await page.evaluate((x) => window.__industryScorer.cachePut("indDigest", x), dc); log(`${digestIn} industry digests from earlier jobs`); } catch (e) { log(`industry digest cache unreadable (${e.message}); building them`); }
  if (industries < 8) { console.error("Too few industry runs in the exports branch to build a target distribution."); process.exit(1); }
  // A portfolio analysis also searches the screener's ETFs (the daily "Screener data" build, saved in the exports branch).
  if (req.kind === "portfolio") {
    const sf = join(resolve(args.exports || "exports"), "screener", "universe.json.gz");
    if (existsSync(sf)) try { const u = readMaybeGz(sf), rows = (u?.rows || []).filter((o) => o?.t === "etf" || o?.t === "fund");
      const got = await page.evaluate((x) => window.__industryScorer.screenerPut(x), { v: u.v, at: u.at, as_of: u.as_of, rows }); log(`${got} screener funds from ${String(u.at || "").slice(0, 10)}`); } catch (e) { log(`screener data unreadable (${e.message}); searching without it`); }
    else log("no screener data in the exports branch; searching without it");
  }

  // A comparison reads the analyses already written for its tickers (saved in the exports branch by earlier runs).
  if (req.kind === "compare") {
    const pdir = join(resolve(args.exports || "exports"), "portfolios"); req.saved = {};
    for (const sym of req.symbols) { const tag = sym.replace(/[^A-Z0-9]/g, "_");
      for (const [pre, kind] of [["co-", "company"], ["fd-", "fund"]]) { const f = join(pdir, `${pre}${tag}.json.gz`); if (!existsSync(f)) continue;
        try { const j = readMaybeGz(f), rec = j?.rec; if (!rec || String(j.sym || "").toUpperCase() !== sym) continue;
          req.saved[(kind === "company" ? "co:" : rec.bond ? "bondFull:" : "fundFull:") + sym] = rec; log(`${sym}: its ${kind} analysis from ${String(j.at || rec.at || "").slice(0, 10)}`); } catch (e) { log(`${f}: unreadable (${e.message})`); } } }
  }
  await page.evaluate((r) => (r.kind === "portfolio" ? window.__industryScorer.portfolio(r) : window.__industryScorer.analyzeOne(r)), req);
  let last = "";
  for (;;) {
    await new Promise((r) => setTimeout(r, 10000));
    const st = await page.evaluate((o) => (o ? window.__industryScorer.oneStatus() : window.__industryScorer.portfolioStatus()), one);
    const line = `${st.label} · $${sampler.usage.usd.toFixed(2)}`; if (line !== last) { log(line); last = line; }
    if (!st.busy) { if (st.error) { console.error("The analysis failed: " + st.error); summary(`### ${one ? req.symbol : "Portfolio " + req.name}: failed\n\n> ${st.error}`); process.exit(1); } break; }
    if (Date.now() > deadline) { console.error("Out of time."); process.exit(1); }
  }
  if (opened) log(`${opened} industry runs opened in full`);
  try { const dc = await page.evaluate(() => window.__industryScorer.cacheGet("indDigest")), n = Object.keys(dc?.runs || {}).length;
    if (n > digestIn) { writeFileSync(join(outDir, "indDigest.json.gz"), gzipSync(Buffer.from(JSON.stringify(dc)), { level: 9 })); log(`${n} industry digests kept for later jobs (${n - digestIn} new)`); } } catch (e) { log(`couldn't keep the industry digests (${e.message})`); }
  const res = await page.evaluate((o) => (o ? window.__industryScorer.oneResult() : window.__industryScorer.portfolioResult()), one);
  if (!res) { console.error("No result came back."); process.exit(1); }
  res.job = { id: req.id, cost_usd: Math.round(sampler.usage.usd * 100) / 100, requests: sampler.usage.requests, mcp_calls: mcp.calls, minutes: Math.round((Date.now() - t0) / 60000), run: env.GITHUB_RUN_ID || null, industries };
  writeFileSync(join(outDir, "portfolio.json.gz"), gzipSync(Buffer.from(JSON.stringify(res)), { level: 9 }));
  // The ledger entry for the admin tab: what this job was and what it cost (the workflow copies it to the status branch).
  try {
    const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
    const what = req.kind === "compare" ? (req.symbols || req.syms || req.tickers || []).join(", ") || req.symbol || req.id : req.kind === "portfolio" ? req.name || req.id : req.symbol || req.id;
    writeFileSync(join(outDir, "ledger.json"), JSON.stringify({ v: 1, sector: null, group: "Compare and analyses", kind: req.kind, what: String(what || "").slice(0, 200), id: req.id,
      date: new Date().toISOString().slice(0, 10), at: new Date().toISOString(), run_id: env.GITHUB_RUN_ID || null, attempt: env.GITHUB_RUN_ATTEMPT || null,
      url: env.GITHUB_RUN_ID ? `${env.GITHUB_SERVER_URL || "https://github.com"}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : null,
      usd: r4(sampler.usage.usd), requests: sampler.usage.requests, minutes: res.job.minutes, finished: true,
      by_step: Object.fromEntries(Object.entries(sampler.byStep || {}).map(([k, v]) => [k, { usd: r4(v.usd), requests: v.requests }])), by_industry: {} }));
  } catch (e) { log(`couldn't write the ledger entry (${e.message})`); }
  if (one) { summary(`### ${label} ${req.symbol}: ${req.kind === "compare" ? `verdict written (${res.rec?.v?.overall?.pick || "?"} overall)` : "analysis written"}${res.warn ? ` (with a gap: ${res.warn})` : ""}\n\n- Claude $${res.job.cost_usd} (${res.job.requests} requests) · ${res.job.minutes} min`);
    log(`Done: ${req.symbol}, Claude $${res.job.cost_usd}, ${res.job.minutes} min`); await browser.close(); await mcp.close(); process.exit(0); }
  const g = res.grades || {};
  summary([`### Portfolio ${req.name}: graded ${g.current?.letter || "—"}${g.current ? ` (${Math.round(g.current.score)}/100)` : ""}`, "",
    ...Object.entries(res.sels || {}).filter(([, v]) => v).map(([k, v]) => `- **${k}**: grade ${g[k]?.letter || "—"} · ${v.w.filter((x) => x > 0).length} ETFs · volatility ${(v.vol * 100).toFixed(1)}%`),
    `- ${industries} industry runs · ${res.discovered} ETFs found holding the target companies · Claude $${res.job.cost_usd} (${res.job.requests} requests) · ${res.job.minutes} min`].join("\n"));
  log(`Done: grade ${g.current?.letter || "—"}, Claude $${res.job.cost_usd}, ${res.job.minutes} min`);
  await browser.close(); await mcp.close();
  process.exit(0);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e?.stack || e?.message || JSON.stringify(e)); process.exit(1); });
