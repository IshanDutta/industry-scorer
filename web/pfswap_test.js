// node web/pfswap_test.js
const W = require("./pfswap.js"), Scr = require("./screener.js"), assert = require("assert");

// 1. Sector views and the screener pool.
const rows = [{ name: "Software", sector: "Technology", mkt: 0.1, z: 0.6, exp12: 14 }, { name: "Semis", sector: "Technology", mkt: 0.1, z: 0.2, exp12: 10 },
  { name: "Banks", sector: "Financial Services", mkt: 0.1, z: -0.4, exp12: 2 }, { name: "Utilities", sector: "Utilities", mkt: 0.05, z: 0.1, exp12: 6 }];
const v = W.sectorViews(rows);
assert(Math.abs(v.Technology.exp - 12) < 1e-9 && Math.abs(v["Financial Services"].z + 0.4) < 1e-9, "sector views weighted by market weight");
const etf = (s, o) => ({ s, n: s + " ETF", t: "etf", mc: 5e9, av: 1e6, er: 0.001, age: 10, v3: 0.2, sh3: 0.8, dd: -0.25, y: 0.01, r: { "1Y": 0.1, "3Y": 0.1 }, rg: { us: 100 }, ...o });
const scr = [
  etf("TECH", { sw: { Technology: 95 }, cat: "Sector: Technology" }), etf("TEC2", { sw: { Technology: 90 }, cat: "Sector: Technology", er: 0.004 }),
  etf("BANK", { sw: { "Financial Services": 95 }, cat: "Sector: Financial Services" }), etf("UTIL", { sw: { Utilities: 98 }, cat: "Sector: Utilities", y: 0.03 }),
  etf("SPY", { sw: { Technology: 30, "Financial Services": 13 }, cat: "US stock: Large blend", n: "SPDR S&P 500 ETF" }),
  etf("TQQQ", { sw: { Technology: 60 }, cat: "Trading: leveraged or inverse" }), etf("EFA", { sw: { Technology: 50 }, cat: "International stock", rg: { eu: 70, jp: 30 } }),
  etf("TINY", { sw: { Technology: 99 }, cat: "Sector: Technology", mc: 2e7 }), etf("DEAR", { sw: { Technology: 99 }, cat: "Sector: Technology", er: 0.02 }),
  etf("DIVY", { sw: { Technology: 20, Utilities: 20, "Financial Services": 20 }, cat: "US stock: Large value", n: "High Dividend Yield ETF", y: 0.04 }),
];
const goal = { maxCost: 0.0075, intl: false, excludeSyms: [], vol: 0.2, yieldBonus: 0, focus: "gems", divOk: false };
const isBroad = (s) => s === "SPY";
assert.strictEqual(W.ineligible(scr[4], goal, { isBroad }), "a broad-market index fund");
assert.strictEqual(W.ineligible(scr[5], goal, { isBroad }), "Trading: leveraged or inverse");
assert.strictEqual(W.ineligible(scr[6], goal, { isBroad }), "outside the US");
assert.strictEqual(W.ineligible(scr[7], goal, { isBroad }), "under $100M in assets");
assert.strictEqual(W.ineligible(scr[8], goal, { isBroad }), "costs more than your limit");
assert.strictEqual(W.ineligible(scr[9], goal, { isBroad }), "spread across the whole market");
assert.strictEqual(W.ineligible(scr[9], { ...goal, divOk: true }, { isBroad }), null, "a dividend fund is allowed when income is wanted");
const pool = W.screenPool(scr, { views: v, goal, sectors: ["Utilities"], held: [], isBroad, k: 2, perSector: 1 });
assert.deepStrictEqual(pool.map((x) => x.symbol).slice(0, 2), ["TECH", "TEC2"], "the best view and cost first: " + pool.map((x) => x.symbol));
assert(pool.some((x) => x.symbol === "UTIL" && /Utilities/.test(x.via)), "each target sector gets its best fund");
assert(!pool.some((x) => ["SPY", "TQQQ", "EFA", "TINY", "DEAR"].includes(x.symbol)), "ineligible funds left out");
const pool2 = W.screenPool(scr, { views: v, goal, held: [etf("MINE", { sw: { "Financial Services": 92 }, cat: "Sector: Financial Services" })], similar: Scr.similar, isBroad, k: 0, perHeld: 1, skip: new Set() });
assert.deepStrictEqual(pool2.map((x) => x.symbol), ["BANK"], "the fund most like a held fund: " + JSON.stringify(pool2.map((x) => x.symbol)));
const pool3 = W.screenPool(scr, { views: v, goal, isBroad, k: 5, skip: new Set(["TECH"]) });
assert(!pool3.some((x) => x.symbol === "TECH"), "symbols already in the pool are skipped");

// 2. Shortlist: alike in role, better on view and quality, the mix first among equals.
const stats = (r1, vol) => ({ periods: [{ k: "1Y", ret: r1, spy: 0.12 }, { k: "3Y", ret: r1, spy: 0.1 }, { k: "5Y", ret: r1, spy: 0.11 }], risk: { vol, beta: 1, sharpe: 0.5 }, drawdown: { depth: -0.3, from_high: -0.05 } });
const cands = [
  { symbol: "SOFT", vec: { ind: { Software: 0.9, Semis: 0.1 }, cos: { MSFT: 0.2 } }, mu: 0.12, quality: 80, expense: 0.0035, yield: 0.005, stats: stats(0.2, 0.22), info: { name: "Software ETF", assetsUnderManagement: 3e9 } },
  { symbol: "SEMI", vec: { ind: { Semis: 1 }, cos: { NVDA: 0.2 } }, mu: 0.1, quality: 70, expense: 0.0035, yield: 0.004, stats: stats(0.3, 0.3), info: { name: "Semis ETF" } },
  { symbol: "BNKS", vec: { ind: { Banks: 1 }, cos: { JPM: 0.2 } }, mu: 0.05, quality: 90, expense: 0.001, yield: 0.03, stats: stats(0.15, 0.2), info: { name: "Banks ETF" } },
  { symbol: "AGGB", isBond: true, e: { duration: 6 }, mu: 0.045, quality: 60, expense: 0.0005, yield: 0.04, stats: stats(0.03, 0.06), info: {} },
  { symbol: "VOO", vec: { ind: { Software: 0.3, Banks: 0.3 } }, mu: 0.08, quality: 99, expense: 0.0003, stats: stats(0.12, 0.16), info: {} },
];
const h = { ticker: "IGV", type: "fund", weight: 0.2, industries: [{ name: "Software", weight: 0.8 }], stats: stats(0.1, 0.25), mu: 0.09, expense: 0.004, yield: 0.004, conviction: 0.3, name: "iShares Software" };
const vec = { ind: { Software: 0.8, Semis: 0.2 }, cos: { MSFT: 0.1, NVDA: 0.05 } };
const ov = (a, b) => { let s = 0; for (const [k, x] of Object.entries(a)) s += Math.min(x, b[k] || 0); return s; };
const sl = W.shortlist(h, cands, { vec, inMix: new Map([["SEMI", 0.1]]), goal, isBroad: (s) => s === "VOO", overlap: ov });
assert.strictEqual(sl[0].symbol, "SOFT", "the fund doing the same job best comes first: " + JSON.stringify(sl));
assert(!sl.some((x) => x.symbol === "BNKS"), "a fund in other industries isn't a replacement");
assert(!sl.some((x) => x.symbol === "VOO" || x.symbol === "AGGB"), "no broad index funds, no bonds for a stock fund");
assert(Math.abs(sl[0].overlap - 0.1) < 1e-9 && sl.find((x) => x.symbol === "SEMI").inMix === 0.1, "overlap and mix weight carried");
const slB = W.shortlist({ ...h, ticker: "BND", type: "bond", duration: 6 }, cands, { vec: null, goal, isBroad: () => false });
assert.deepStrictEqual(slB.map((x) => x.symbol), ["AGGB"], "a bond fund is compared with bond funds");
const slBroad = W.shortlist({ ...h, ticker: "SPY", broad: true }, cands, { vec: { ind: { Software: 0.3, Banks: 0.3 } }, goal, isBroad: (s) => s === "VOO" });
assert(slBroad.length === 3 && slBroad[0].symbol === "SOFT", "a broad index fund can be replaced by any industry fund, the most alike first: " + JSON.stringify(slBroad));

// 3. Side by side.
const byRow = new Map([["Software", { z: 0.6, call12: "Overweight", exp12: 14 }], ["Semis", { z: 0.2, call12: "Neutral", exp12: 10 }]]);
const a = W.sideOf(h, byRow), b = W.sideOf(cands[0], byRow);
assert(a.symbol === "IGV" && b.symbol === "SOFT" && b.aum === 3e9 && b.industries[0].call12 === "Overweight", "sides built");
assert(Math.abs(b.conviction - (0.9 * 0.6 + 0.1 * 0.2)) < 1e-9, "a candidate's conviction from its industries");
const sr = W.sideRows(a, b), r1 = sr.find((r) => r.key === "r1"), er = sr.find((r) => r.key === "er"), vol = sr.find((r) => r.key === "vol");
assert(r1.better === "b" && er.better === "b" && vol.better === "b", "better on return, cost and volatility: " + JSON.stringify(sr.map((r) => [r.key, r.better])));
assert(!sr.some((r) => r.key === "q" && r.a !== null), "the holding's quality is blank when unknown");
assert(JSON.parse(JSON.stringify(a)).ret["1Y"] === 0.1, "JSON-safe");

// 4. The review: facts with ids, and a pick only from the holding's own candidates.
const lists = [sl, slB];
const side = Object.fromEntries([...sl, ...slB].map((x) => [x.symbol, W.sideOf(cands.find((c) => c.symbol === x.symbol), byRow)]));
const t = W.swapText([h, { ...h, ticker: "BND" }], lists, side, { via: { SOFT: "the screener: 80% like IGV, which you hold" } });
assert(/^\[R1a\] SOFT .*the screener: 80% like IGV/m.test(t.text) && /^\[R2a\] AGGB/m.test(t.text) && t.idSym.R1a === "SOFT", "facts carry ids and how each was found");
assert(/volatility ceiling 20%/.test(W.swapPrompt({ ...goal, label: "Growth", horizon: "12M" }, t.text)), "the goals are in the prompt");
const ids = ["H1", "H2", "X1", "R1a", "R1b", "R2a"];
const c = W.swapClean({ holdings: [{ id: "H1", action: "Replace", headline: "Swap it [H1] [Z9]", pick: "[R1a]", also: ["R1b", "R2a", "R1a"], switch_why: "Cheaper [R1a].", target: "0%" },
  { id: "H2", action: "keep", pick: "R1a", also: [], target: 12 }, { id: "H7", action: "sell" }] }, ids, t.idSym);
assert.strictEqual(c.length, 2, "unknown holdings dropped");
assert(c[0].action === "replace" && c[0].pick === "SOFT" && c[0].pickId === "R1a" && c[0].headline === "Swap it [H1]", "pick mapped, bad ids removed: " + JSON.stringify(c[0]));
assert.deepStrictEqual(c[0].also, ["SEMI"], "also: only this holding's own, never the pick, never another holding's");
assert(c[0].target === 0 && c[1].target === 0.12, "targets as shares");
assert(c[1].pick === "" && c[1].switch_why === "", "a pick from another holding's list is refused");
console.log("pfswap tests passed", JSON.stringify({ pool: pool.map((x) => x.symbol), shortlist: sl.map((x) => `${x.symbol}:${x.score}`) }));
