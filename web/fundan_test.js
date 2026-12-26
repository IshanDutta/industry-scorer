const assert = require("assert");
const P = require("./portfolio.js"), A = require("./fundan.js");
const FX = require("./fixtures/funds.json");
const m = P.mapHoldings(P.fromFmp(FX.fcntx_holdings), [], FX.cos), cov = P.coverage(m, FX.runs, { now: "2026-11-09" });
const sm = P.mapHoldings(P.fromFmp(FX.spy_holdings), [], FX.cos), scov = P.coverage(sm, FX.runs, { now: "2026-11-09" });
const D = FX.digests;
// holdings and concentration
const hold = A.holdings(m, D);
assert.strictEqual(hold[0].ticker, "NVDA"); assert(hold[0].inTop50 && hold[0].rank >= 1, "NVDA is in its industry's top 50");
assert(hold.find((h) => h.ticker === "GOOGL")?.inTop50, "GOOGL finds its row through GOOG");
const conc = A.concentration(m);
assert(conc.top10 > 0.3 && conc.top10 < 0.7 && conc.effective_n > 10, JSON.stringify(conc));
// extras and calendar
const ext = A.extras(cov, D);
assert(ext.F.op_margin.v > 0 && ext.F.op_margin.v < 1 && ext.base["12M"].v > 0.3 && ext.base["12M"].v < 0.95);
const cal = A.calendar(hold, cov, D, "2026-11-09");
assert(cal.every((x, i) => i === 0 || x.date >= cal[i - 1].date), "the calendar is in date order");
// the dossier and prompts
const fd = { sym: "FCNTX", facts: P.facts("FCNTX", [{ name: "Fidelity Contrafund", expenseRatio: 0.63, avgVolume: 0 }], null), cov, look: P.lookThrough(cov, D), act: P.active(cov, scov, D), bench: { symbol: "SPY" }, digests: D, flags: [], mapped: m, hold, conc, ext, cal,
  retRows: [{ label: "1Y", value: 11, bench: 13, spy: 13 }], g1: { beta: 1.1, corr: 0.95, alpha: -0.01, vol: 0.2, tracking_error: 0.05, up_capture: 1.05, down_capture: 1.1, max_dd: -0.18 }, ep: [{ label: "2020 Covid crash", kind: "stress", from: "2020-02-19", to: "2020-03-23", ret: -0.3, spy: -0.34, dd: -0.31, capture: 0.88 }],
  sens: { factors: [{ label: "Oil", shock_label: "+10% oil", total: { effect: -0.004, t: -2 }, partial: { effect: -0.002 } }] } };
const dz = A.dossier(fd, "2026-11-09");
for (const id of ["F1", "I1", "H1", "P1", "P2", "S1", "MF1", "V1", "V6"]) assert(dz.idx[id], `dossier has ${id}`);
for (const part of A.PARTS) { const pr = A.partPrompt(fd, dz, part, "2026-11-09"); assert(pr.length < 70000, `${part} prompt ${pr.length}`); assert(pr.includes("Reply with ONLY this JSON")); }
// cleaning
const core = A.cleanPart("core", { headline: "Chips [I1] and [ZZ9]", verdict: { call: "Attractive" }, fit: { growth: { fit: "Strong", adjust: 12 } }, risks: [{ risk: "Taiwan [C1]", likelihood: "High", ids: ["C1", "Q1"] }], reads: { holdings: "Top 10 [H1]" } }, dz.idx);
assert.strictEqual(core.w.headline, "Chips [I1] and"); assert.strictEqual(core.w.verdict.call, "attractive"); assert.strictEqual(core.w.fit.growth.fit, "strong"); assert(!("adjust" in core.w.fit.growth), "the fit's points come from the fit word"); assert.deepStrictEqual(core.w.risks[0].ids, ["C1"]); assert.strictEqual(core.dropped, 2);
const calls = A.cleanPart("calls", { scenarios: { bull: { probability: 30, narrative: "x", triggers: ["a"], move: [20, 10] }, base: { probability: 50 }, bear: { probability: 30 } },
  horizons: { "1M": { call: "Slightly Bullish", expected_move: [-2, 4], probability_up: 56, drivers: "d [F4]" } } }, dz.idx);
assert(!("move" in calls.w.scenarios.bull) && !("expected_move" in calls.w.horizons["1M"]) && !("call" in calls.w.horizons["1M"]), "no ranges and no calls in the write-up's calls part");
assert.deepStrictEqual(A.checks(calls.w).issues, ["the scenario probabilities add to 110%, not 100%"]);
const ctx = A.cleanPart("context", { industries: [{ id: "I1", effect: "helps", why: "x" }, { id: "I999", effect: "hurts" }], macro: { regime: "Headwind", factors: [{ id: "MF1", effect: "headwind" }] } }, dz.idx);
assert.strictEqual(ctx.w.industries.length, 1); assert.strictEqual(ctx.w.macro.regime, "headwind"); assert.strictEqual(ctx.w.macro.factors[0].id, "MF1");
assert(!A.leanPrompt, "the old outlook prompt is gone");

// Wall Street and sentiment
const hh = [{ ticker: "AAA", weight: 0.6, px: 100 }, { ticker: "BBB", weight: 0.4, px: 50 }];
const stl = A.streetLook(hh, { AAA: { buy: 8, hold: 2, sell: 0, target: 120, consensus: "Buy" }, BBB: { buy: 1, hold: 3, sell: 0, target: 45 } });
assert(Math.abs(stl.buy_share - (0.6 * 0.8 + 0.4 * 0.25)) < 1e-9 && Math.abs(stl.upside - (0.6 * 0.2 + 0.4 * -0.1)) < 1e-9);
const sl = A.sentimentLook(hh, { AAA: [{ date: "2026-11-01", count: 10, normalized: 0.5 }, { date: "2026-08-20", count: 10, normalized: -0.5 }] }, "2026-11-09");
assert(Math.abs(sl.s30 - 0.5) < 1e-9 && Math.abs(sl.s90 - 0) < 1e-9);
// the outlook, like the company page's: six levels, the fund's sixteen components, code's starting point
const pr = A.prior(fd);
assert(pr && pr["12M"] && /^(slightly |strongly )?(bullish|bearish)$/.test(pr["12M"].call), JSON.stringify(pr && pr["12M"]));
assert(pr["12M"].parts[0].label.includes("industries' outlooks"));
const op = A.outlookPrompt({ ...fd, ser: { dates: ["2026-01-02", "2026-11-06"], closes: [100, 110] } }, dz, "2026-11-09", { core: { headline: "h", verdict: { call: "neutral", summary: "s" } } });
assert(op.includes("Six levels, no neutral") && op.includes("CODE'S STARTING POINT") && op.includes('"industries | verdict | holdings'), "the company page's rules and the fund's components");
const raw = { headline: "Up", evidence: A.FUND_INPUTS.map(([k], i) => ({ input: k, points: i % 3 ? "up" : "down", weight: 2, why: "w" })),
  calls: { "1M": { call: "slightly bearish", why: "then it rebounds" }, "3M": { call: "bullish", why: "after earnings" }, "6M": { call: "bullish", why: "y" }, "12M": { call: "Strongly Bullish", why: "z" } }, verdict: { agrees: true, why: "v" } };
const oc = A.cleanOutlook(raw, "2026-11-09");
assert.strictEqual(oc.calls["12M"].call, "strongly bullish"); assert.strictEqual(oc.evidence.length, A.FUND_INPUTS.length); assert(oc.tally.score > 0);
assert(A.cleanOutlook({ calls: { "1M": { call: "neutral" } } }, "x") === null, "neutral isn't a level");
assert.strictEqual(A.provisional(pr, "2026-11-09").calls["12M"].call, pr["12M"].call);
// Times like this, from its industries' runs: HE lines in the dossier; the weighted base rates move code's starting point
{
  const M = require("./fundmore.js");
  const TL = M.timesLook(cov, D, null);
  const dz3 = A.dossier({ ...fd, timesL: TL }, "2026-11-09");
  assert(dz3.idx.HE1 && dz3.idx.HE5 && dz3.blocks.tech.includes("TIMES LIKE THIS, THROUGH ITS INDUSTRIES") && /historian/.test(dz3.blocks.tech), "HE lines with the historians' notes");
  const T2 = JSON.parse(JSON.stringify(TL)); for (const h of ["1M", "3M", "6M", "12M"]) { T2.base[h].pos = 90; T2.base[h].all_pos = 60; }
  const p0 = A.prior({ ...fd, timesL: null }), p2 = A.prior({ ...fd, timesL: T2 });
  assert(Math.abs(p2["12M"].score - p0["12M"].score - 0.5) < 1e-9 && /times like this: its industries' past months/.test(p2["12M"].parts[1].label), "times like this moves the starting point half a notch");
  assert(!("trackLog" in A) && !A.PANELS.calls.track, "no track record");
}
// phase 2: what its biggest industries' reports say, panel by panel
const ir = A.indReads(cov, D, "val", 3);
assert.strictEqual(ir.length, 3); assert.strictEqual(ir[0].industry, cov.industries[0].industry, "biggest first"); assert(ir[0].text.length > 20);
const ib = A.indReadsBlock(fd, "core");
assert(/WHAT ITS BIGGEST INDUSTRIES' OWN REPORTS SAY/.test(ib) && /valuation: Semiconductors/.test(ib), ib.slice(0, 300));
assert(A.partPrompt(fd, dz, "world", "2026-11-09").includes("world events:"), "the world analyst gets the industries' world reads");
console.log("fundan tests passed", JSON.stringify({ top10: +conc.top10.toFixed(3), eff: +conc.effective_n.toFixed(1), cal: cal.length, prompts: A.PARTS.map((p) => A.partPrompt(fd, dz, p, "2026-11-09").length) }));
// phases 3-4: the scorecard, peers, season, debates and cycle go into the dossier, and the analysts' answers are cleaned
{
  const M = require("./fundmore.js");
  const fd2 = { ...fd, card: M.scorecard({ cov, digests: D, own: { ex1y: 0.02, vol: 0.18, yield: 0.004, expense: 0.0063 } }), debates: M.debates(cov, D), cycle: M.cycleLook(cov, D),
    season: { n: 2, on: 0.1, reported: 0.08, beat_share: 1, median_surprise: 0.05, next30: 0.02, recent: [{ ticker: "NVDA", last: "2026-08-27", surprise: 0.05, weight: 0.07 }], upcoming: [], weeks: [] },
    peers: { rows: M.peerTable([{ sym: "FCNTX", self: true, r1y: 0.11, r3y: 0.15, vol: 0.18, max_dd: -0.12, expense: 0.0063 }, { sym: "VUG", r1y: 0.14, r3y: 0.17, vol: 0.2, max_dd: -0.15, expense: 0.0004 }]) } };
  const dz2 = A.dossier(fd2, "2026-11-09");
  for (const id of ["SC1", "PR1", "ES1", "DB1", "CY1"]) assert(dz2.idx[id], `dossier has ${id}`);
  assert(A.partPrompt(fd2, dz2, "core", "2026-11-09").includes("[SC1]") && A.partPrompt(fd2, dz2, "calls", "2026-11-09").includes("[DB1]") && A.partPrompt(fd2, dz2, "context", "2026-11-09").includes("[CY1]"));
  const k2 = A.cleanPart("calls", { debates: [{ id: "DB1", side: "Bull", why: "AI [H1]" }, { id: "DB99", side: "bear" }] }, dz2.idx);
  assert.deepStrictEqual(k2.w.debates.map((x) => x.side), ["bull"]);
  const x2 = A.cleanPart("context", { cycle: { phase: "Late", summary: "late [CY1]", kpis_watch: ["NVDA [KT1]"] } }, dz2.idx);
  assert.strictEqual(x2.w.cycle.phase, "late");
  const c2 = A.cleanPart("core", { peers: { stance: "Lagging", summary: "costs more [PR1]" } }, dz2.idx);
  assert.strictEqual(c2.w.peers.stance, "lagging");
  assert(A.outlookPrompt(fd2, dz2, "2026-11-09", { calls: k2.w, context: x2.w, core: c2.w }).includes("Debates: DB1 bull"));
  assert(A.FUND_INPUTS.some(([k]) => k === "cycle") && A.FUND_INPUTS.some(([k]) => k === "season"));
}
console.log("fundan ok (phases 3-4)");
// fleshed-out reads: a note per panel (text, findings, what it means, what to watch); a fifth analyst on the markets
{
  assert.deepStrictEqual(A.PARTS, ["core", "calls", "markets", "context", "world", "exposures", "money"]);
  const keys = Object.values(A.PANELS).flatMap((x) => Object.keys(x));
  for (const k of ["industries", "income", "coverage", "calendar", "plan", "times", "stress", "tech", "dist", "look"]) assert(keys.includes(k), "a read for " + k);
  for (const k of ["valuation", "risk", "perf", "street", "news", "world", "trade", "regulation", "macro_ind", "score"]) assert(!keys.includes(k), "no second read where a field already covers " + k);
  assert.strictEqual(new Set(keys).size, keys.length, "each panel read by one analyst");
  const mk = A.cleanPart("markets", { returns: { summary: "Lagged SPY [P1]." }, risk_profile: { level: "High", summary: "Beta 1.1 [P2].", worst_case: "-31% in 2020 [S1]." },
    reads: { risk: { text: "Riskier than SPY [P2] [ZZ1].", points: ["Beta 1.1 [P2]", { text: "Max drawdown -18% [P2]" }], means: "Size it smaller.", watch: "Beta above 1.2" }, perf: "Old-style string [P1]." } }, dz.idx);
  assert.strictEqual(mk.w.risk_profile.level, "high"); assert.strictEqual(mk.w.reads.risk.points.length, 2); assert.strictEqual(mk.w.reads.risk.text, "Riskier than SPY [P2]."); assert.strictEqual(mk.w.reads.perf.text, "Old-style string [P1].");
  assert(A.partPrompt(fd, dz, "markets", "2026-11-09").includes('"stress": {"text": "2-3 sentences') && A.partPrompt(fd, dz, "markets", "2026-11-09").includes("never repeat them"));
  const hn = A.cleanPart("core", { holdings_notes: [{ id: "H1", bet: "AI chips", view: "18% of the fund [H1].", stance: "Tailwind" }, { id: "H99", view: "x" }] }, dz.idx);
  assert.deepStrictEqual(hn.w.holdings_notes.map((x) => [x.id, x.stance]), [["H1", "tailwind"]]);
  console.log("fundan ok (fleshed-out reads)");
}
// macro, world, trade and regulation: the industry reports' full tables, row by row, for two analysts
{
  const M = require("./fundmore.js");
  const fd4 = { ...fd, aff: M.affairs(cov, D, hold) }, dz4 = A.dossier(fd4, "2026-11-09");
  for (const id of ["MI1", "WS1", "TC1", "RL1", "LI1"]) assert(dz4.idx[id], "dossier has " + id);
  const pw = A.partPrompt(fd4, dz4, "world", "2026-11-09"), pe = A.partPrompt(fd4, dz4, "exposures", "2026-11-09");
  assert(pw.includes("[MI1]") && pw.includes("[WS1]") && pe.includes("[TC1]") && pe.includes("[RL1]") && pe.includes("[LI1]"), "each analyst gets its tables");
  assert(pw.length < 125000 && pe.length < 110000, `prompt sizes ${pw.length} ${pe.length}`);
  const w = A.cleanPart("world", { macro_overall: { regime: "Headwind", summary: "s [MI1]" }, indicators: [{ id: "MI1", effect: "Headwind", relevance: "high", vs_industries: "stronger", why: "10Y [MI1]" }, { id: "MI999" }],
    world: [{ id: "WS1", effect: "hurts", magnitude: "high", channel: "ads", scenario: "x", watch: "y", why: "z [WS1]" }] }, dz4.idx);
  assert.strictEqual(w.w.macro_overall.regime, "headwind"); assert.deepStrictEqual(w.w.indicators.map((x) => [x.id, x.effect, x.vs_industries]), [["MI1", "headwind", "stronger"]]); assert.strictEqual(w.w.world[0].channel, "ads");
  const e = A.cleanPart("exposures", { trade: [{ id: "TC1", exposure: "high", effect: "hurts", channel: "c", risk: "r", freeze: "f", why: "w" }], regulation: [{ id: "RL1", effect: "hurts", materiality: "medium", link: "l", cost: "$1B", timing: "2027", why: "w" }],
    items: [{ id: "LI1", effect: "mixed", materiality: "low", next: "n", why: "w" }], reg_overall: { stance: "headwind", summary: "s", timeline: [{ date: "2027-01", event: "e", why: "y" }] } }, dz4.idx);
  assert(e.w.trade[0].freeze === "f" && e.w.regulation[0].cost === "$1B" && e.w.items[0].next === "n" && e.w.reg_overall.timeline.length === 1);
  console.log("fundan ok (macro, world, trade, regulation tables)", pw.length, pe.length);
  // the two biggest parts are written as two halves: each half gets only its own tables and fields, and the merged
  // answer cleans to the same part
  const ph = Object.fromEntries(["world_macro", "world_events", "exp_trade", "exp_rules"].map((h) => [h, A.partPrompt(fd4, dz4, h, "2026-11-09")]));
  assert(ph.world_macro.includes("[MI1]") && !ph.world_macro.includes('"world_overall"') && ph.world_macro.includes('"indicators"'), "macro half");
  assert(ph.world_events.includes("[WS1]") && !ph.world_events.includes('"macro_overall"') && ph.world_events.includes('"world"'), "world half");
  assert(ph.exp_trade.includes("[TC1]") && ph.exp_trade.includes('"outside"') && !ph.exp_trade.includes('"regulation"'), "trade half");
  assert(ph.exp_rules.includes("[RL1]") && ph.exp_rules.includes('"items"') && !ph.exp_rules.includes('"trade_overall"'), "rules half");
  assert(ph.world_macro.length < pw.length && ph.world_events.length < pw.length && ph.exp_trade.length < pe.length && ph.exp_rules.length < pe.length, "each half is smaller");
  assert.deepStrictEqual(A.jobsOf("world"), ["world_macro", "world_events"]); assert.deepStrictEqual(A.jobsOf("core"), ["core"]);
  const m = A.mergeHalves([{ macro_overall: { regime: "Headwind", summary: "s [MI1]" }, indicators: [{ id: "MI1", effect: "Headwind", relevance: "high", why: "w" }], reads: {} },
    { world: [{ id: "WS1", effect: "hurts", magnitude: "high", why: "z [WS1]" }], reads: {} }]);
  const wm = A.cleanPart("world", m, dz4.idx);
  assert(wm.w.macro_overall.regime === "headwind" && wm.w.indicators.length === 1 && wm.w.world.length === 1, "halves merge into one part");
  // with 10 or more indicators the macro rows are shared by two calls, and their rows are put together
  const dz10 = { ...dz4, idx: Object.fromEntries(Object.entries(dz4.idx).filter(([k]) => !/^MI\d+$/.test(k))) }; for (let k = 1; k <= 12; k++) dz10.idx["MI" + k] = dz4.idx.MI1;
  assert.deepStrictEqual(A.jobsOf("world", dz10), ["world_macro", "world_ind", "world_events"]); assert.deepStrictEqual(A.jobsOf("world", { idx: { MI1: {} } }), ["world_macro", "world_events"]);
  const pm = A.partPrompt(fd4, dz10, "world_macro", "2026-11-09"), pi = A.partPrompt(fd4, dz10, "world_ind", "2026-11-09");
  assert(/ONLY for MI1, MI2, MI3, MI4, MI5 \(/.test(pm) && /ONLY for MI6, MI7, MI8, MI9, MI10, MI11, MI12;/.test(pi) && pi.includes('"indicators"') && !pi.includes('"macro_overall"'), "macro rows shared");
  const rowsM = A.mergeHalves([{ indicators: [{ id: "MI1" }] }, { indicators: [{ id: "MI6" }] }]).indicators.map((x) => x.id); assert.deepStrictEqual(rowsM, ["MI1", "MI6"]);
  // money and owners through the holdings: weighted figures, the part's prompt and its cleaning
  const fdm = { ...fd4, hold: [{ ticker: "AAA", name: "A", weight: 0.3, inTop50: true, div: 0.02, sh: -0.03, sbc: 0.01, fcf: 0.2, nd: 1, ic: 400, ib: 2, isn: 0.5, oc: 1, sp: 0.02, rv: 0.05 },
    { ticker: "BBB", name: "B", weight: 0.1, inTop50: true, div: 0.04, sh: 0.02, sbc: 0.03, fcf: 0.1, nd: 4, ic: 3, ib: 0, isn: 2, oc: -1, sp: 0.06, rv: -0.05 }, { ticker: "CCC", name: "C", weight: 0.2, inTop50: false }] };
  const mfx = A.moneyFacts(fdm);
  assert(Math.abs(mfx.agg.div.v - 0.025) < 1e-9 && Math.abs(mfx.agg.buyback.v - 0.0175) < 1e-9 && Math.abs(mfx.agg.ic.v - (0.75 * 50 + 0.25 * 3)) < 1e-9, "weighted, capped");
  assert(Math.abs(mfx.agg.buying.v - 0.75) < 1e-9 && Math.abs(mfx.agg.heavy_selling.v - 0.25) < 1e-9 && Math.abs(mfx.agg.stretched.v - 0.25) < 1e-9 && Math.abs(mfx.cover - 0.4) < 1e-9);
  assert.strictEqual(A.moneyFacts({ hold: [{ ticker: "X", weight: 1, inTop50: true }] }), null, "no figures (an older digest): no part");
  const mfs = A.moneyFacts({ hold: [{ ticker: "X", weight: 0.5, inTop50: true, sh: -1, div: 0.01 }, { ticker: "Y", weight: 0.5, inTop50: true, sh: -0.02, div: 0.01 }] });
  assert(Math.abs(mfs.agg.buyback.v - 0.02) < 1e-9 && !isFinite(mfs.rows[0].buyback), "a -100% share count is a data slip, not a buyback");
  const dzm = A.dossier(fdm, "2026-11-09"); assert(/MONEY AND OWNERS THROUGH ITS HOLDINGS/.test(dzm.blocks.money) && /shareholder yield about 4\.25%/.test(dzm.blocks.money), dzm.blocks.money);
  const pmo = A.partPrompt(fdm, dzm, "money", "2026-11-09"); assert(pmo.includes('"standouts"') && pmo.includes("MONEY AND OWNERS THROUGH") && !pmo.includes("## THE BIGGEST HOLDINGS"));
  const cm = A.cleanPart("money", { capital: { verdict: "Balanced", summary: "s [H1]" }, owners: { flow: "accumulating", summary: "o" }, standouts: [{ id: "H1", tone: "good", why: "w" }, { id: "Q9", why: "x" }] }, dzm.idx);
  assert(cm.w.capital.verdict === "balanced" && cm.w.owners.flow === "accumulating" && cm.w.standouts.length === 1, JSON.stringify(cm.w));
  // on GitHub every part starts with the same base material (cached once, read by the rest); pairs share a second block
  const MK = "<<M>>", pp = Object.fromEntries(["core", "markets", "calls", "context", "world_macro", "world_ind", "world_events", "exp_trade", "exp_rules", "money"].map((x) => [x, A.partPrompt(fdm, dzm, x, "2026-11-09", { mark: MK })]));
  const first = (t) => t.split(MK)[0], two = (t) => t.split(MK).slice(0, 2).join(MK);
  assert(Object.values(pp).every((t) => first(t) === first(pp.core)), "one shared base for every part");
  assert(two(pp.core) === two(pp.markets) && two(pp.calls) === two(pp.context) && two(pp.world_macro) === two(pp.world_ind) && two(pp.exp_trade) === two(pp.exp_rules) && two(pp.core) !== two(pp.calls), "pairs share their second block");
  assert(pp.world_events.split(MK).length === 2 && pp.money.split(MK).length === 2 && pp.core.split(MK).length === 3);
  const words = (t) => t.split(MK).join("\n\n").replace(/\s+/g, " ");
  assert.strictEqual(words(A.partPrompt(fdm, dzm, "core", "2026-11-09")), words(pp.core), "the mark is the only difference from the browser's prompt");
  for (const [x, t] of Object.entries(pp)) for (const b of { core: ["hold", "val"], world_events: ["aff_world"], money: ["money"], exp_rules: ["hold", "aff_reg"] }[x] || []) assert(t.includes(dzm.blocks[b] || "@@") || !dzm.blocks[b], `${x} still reads ${b}`);
  console.log("fundan ok (halves)", Object.values(ph).map((x) => x.length).join(" "));
}
// plans never put more than 15% of a portfolio in one fund; the fit carries its comparison with the benchmark
{
  const k = A.cleanPart("calls", { plans: { growth: { size_pct: 25 }, income: { size_pct: -3 }, aggressive: { size_pct: 12.34 } } }, dz.idx);
  assert.strictEqual(k.w.plans.growth.size_pct, 15); assert.strictEqual(k.w.plans.income.size_pct, 0); assert.strictEqual(k.w.plans.aggressive.size_pct, 12.3); assert.strictEqual(A.MAX_SIZE, 15);
  assert(A.partPrompt(fd, dz, "calls", "2026-11-09").includes("never more than 15"));
  const c = A.cleanPart("core", { fit: { growth: { fit: "good", vs_benchmark: "Better", case_for: "x [I1]", case_against: "y", instead: "" } } }, dz.idx);
  assert.strictEqual(c.w.fit.growth.vs_benchmark, "better"); assert.strictEqual(c.w.fit.growth.case_for, "x [I1]");
  console.log("fundan ok (plans capped, fit vs benchmark)");
}
