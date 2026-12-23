// node web/pfwhy_test.js
const W = require("./pfwhy.js");
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + m); } };
const P = (r1, r3, r5) => [{ k: "1Y", ret: r1 }, { k: "3Y", ret: r3 }, { k: "5Y", ret: r5 }];
const A = {
  goalFull: { label: "Balanced", vol: 0.14, bonds: [0.2, 0.43] }, current: { bonds: 0 },
  grades: { current: { score: 45, letter: "D", parts: { risk: { label: "Risk vs the goal", letter: "C-", score: 57, weight: 0.24, note: "volatility 16.6% against a 14% ceiling" }, cost: { label: "Cost", letter: "A", score: 95, weight: 0.1, note: "0.08% a year" }, income: { label: "Income", letter: "F", score: 32, weight: 0.16, note: "yield 0.98%" } } },
    improved: { score: 80, letter: "B+", parts: { risk: { label: "Risk vs the goal", letter: "A", score: 92, weight: 0.24, note: "volatility 12.5% against a 14% ceiling" }, cost: { label: "Cost", letter: "A", score: 93, weight: 0.1, note: "0.10% a year" }, income: { label: "Income", letter: "B", score: 75, weight: 0.16, note: "yield 2.1%" } } } },
  holdings: [{ ticker: "QQQ", weight: 0.3, expense: 0.0018, yield: 0.005, mu: 0.045, action: "replace", broad: true, alternative: { symbol: "VGT" }, stats: { periods: P(0.017, 0.181, 0.105), risk: { vol: 0.22, sharpe: 0.64 }, drawdown: { depth: -0.35 } } },
    { ticker: "SCHD", weight: 0.12, expense: 0.0006, yield: 0.031, mu: 0.04, action: "keep", stats: { periods: P(0.05, 0.08, 0.1), risk: { vol: 0.15 } } }],
  cands: [{ symbol: "VGT", expense: 0.0009, yield: 0.0047, mu: 0.056, stats: { periods: P(0.046, 0.208, 0.127), risk: { vol: 0.265, sharpe: 0.63 }, drawdown: { depth: -0.351 } } }, { symbol: "XLF", expense: 0.0009 }],
  sels: { improved: { w: [0.15, 0] } }, pf: { current: { track: { risk: { beta: 1.02 }, drawdown: { depth: -0.27 } } } },
};
const p = W.parts(A, "current");
ok(p.rows.map((r) => r.key).join() === "income,risk,cost", "worst first by points lost: " + p.rows.map((r) => r.key));
ok(Math.abs(p.rows[0].lose - 0.16 * 68) < 1e-9 && Math.abs(p.rows[0].earn - 0.16 * 32) < 1e-9, "points earned and lost are weight × score");
ok(/16\.6%.*14% ceiling/.test(p.rows[1].why) && /beta of 1\.02/.test(p.rows[1].why) && /0\.0% in bonds|0% in bonds/.test(p.rows[1].why), "risk's reason has the volatility, beta and bonds: " + p.rows[1].why);
ok(/gets A here/.test(p.rows[1].lift), "what would raise it names the better version's grade: " + p.rows[1].lift);
const w = W.parts(A, "current", { parts: [{ label: "Risk vs the goal", why: "Written why [M2].", lift: "Written lift." }] });
ok(w.rows.find((r) => r.key === "risk").why === "Written why [M2]." && w.rows.find((r) => r.key === "risk").written, "the strategist's reason replaces the code's");
const v = W.parts(A, "improved");
ok(v.rows.find((r) => r.key === "risk").vs.letter === "C-" && Math.abs(v.rows.find((r) => r.key === "risk").vs.gain - 0.24 * 35) < 1e-9, "a version's grade shows today's letter and the points gained");
const c = W.compare({ label: "QQQ", ...A.holdings[0] }, { label: "VGT", ...A.cands[0] });
ok(c.wins.includes("3-year return") && c.wins.includes("cost") && c.gives.includes("volatility"), "compare: wins and trade-offs " + c.line);
ok(!c.rows.find((r) => r.label === "Worst drop").better, "level within a hair is level");
ok(/^VGT is better on .*; QQQ is better on volatility/.test(c.line), "the line: " + c.line);
const R = W.replacements(A, "improved", [{ id: "H1", action: "replace", instead: "VGT (15%) and XLF" }]);
ok(R.byHolding.get("QQQ") === "VGT" && JSON.stringify(R.byEtf.get("VGT")) === '["QQQ"]' && !R.byHolding.has("SCHD"), "replacements: the review's first held ETF, kept holdings left out");
const R2 = W.replacements(A, "improved", []);
ok(R2.byHolding.get("QQQ") === "VGT", "without a review: the code's alternative");

// The switch, count by count, and the whole portfolio before and after (a small analysis built for it).
const B = {
  goalFull: { label: "Balanced", vol: 0.14, bonds: [0.2, 0.43] },
  holdings: [{ ticker: "QQQ", weight: 0.6, expense: 0.002, yield: 0.005, mu: 0.05, action: "replace", broad: true, industries: [{ name: "Software", weight: 0.6 }, { name: "Chips", weight: 0.4 }], stats: { periods: P(0.1, 0.18, 0.12), risk: { vol: 0.22, beta: 1.3 }, drawdown: { depth: -0.35 } } },
    { ticker: "SCHD", weight: 0.4, expense: 0.0006, yield: 0.031, mu: 0.04, action: "keep", industries: [{ name: "Banks", weight: 1 }], stats: { periods: P(0.05, 0.08, 0.1), risk: { vol: 0.15 } } }],
  cands: [{ symbol: "SMH", expense: 0.0035, yield: 0.003, mu: 0.09, vec: { ind: { Chips: 0.95, Software: 0.05 } }, stats: { periods: P(0.3, 0.37, 0.24), risk: { vol: 0.41, beta: 2.06 }, drawdown: { depth: -0.45 } } },
    { symbol: "SHY", expense: 0.0015, yield: 0.04, mu: 0.03, bond: true, vec: { ind: { "(cash)": 1 } } }, { symbol: "SCHD", vec: { ind: { Banks: 1 } } }],
  sels: { improved: { w: [0.3, 0.3, 0.4], vol: 0.12 } },
  grades: { current: { score: 50, letter: "D", parts: {} }, improved: { score: 80, letter: "B+", parts: {} } },
  rows: [{ name: "Software", exp12: -0.02, z: -0.5, p_up: 0.45, pe_pct: 0.8, fwd_pe: 30, roe: 0.3, opm: 0.3 }, { name: "Chips", exp12: 0.1, z: 0.6, p_up: 0.62, pe_pct: 0.1, fwd_pe: 12, roe: 0.4, opm: 0.5 }, { name: "Banks", exp12: 0.03, z: 0.1 }],
  tgt: { held: [{ name: "Chips", target: 0.3, reasons: [{ label: "valuation vs its history", pts: 1 }] }], avoided: [{ name: "Software", target: 0, reasons: [{ label: "valuation vs its history", pts: -1 }] }] },
  current: { vec: { ind: { Software: 0.36, Chips: 0.24, Banks: 0.4 } }, vol: 0.18, bonds: 0, yield: 0.0154, cost: 0.0014 },
  views: { improved: { bonds: 0.3, yield: 0.0223, cost: 0.0025 } },
  pf: { current: { track: {} }, versions: { improved: { track: {} } } },
};
const pr = W.pairs(B, "improved", [{ id: "H1", action: "replace", instead: "SMH (30%) and SHY" }]);
ok(pr.length === 1 && pr[0].h.ticker === "QQQ" && pr[0].sym === "SMH", "pairs: the review's ETF, kept holdings left out: " + JSON.stringify(pr.map((x) => [x.h.ticker, x.sym])));
const pr2 = W.pairs(B, "improved", []);
ok(pr2[0]?.sym === "SMH", "pairs without a review: the most alike ETF, never the bond fund");
const cs = W.swapCase(B, "improved", pr[0]);
ok(cs && cs.rows.length >= 6, "swapCase: several counts, not just returns: " + cs?.rows.map((r) => r.name));
ok(cs.rows.some((r) => /own/i.test(r.name)) && cs.rows.some((r) => /valuation/i.test(r.name)) && cs.rows.some((r) => /inside the portfolio/i.test(r.name)), "swapCase: what it owns, valuation and risk inside the portfolio are counted");
ok(cs.rows.find((r) => /valuation/i.test(r.name)).edge === "b", "cheaper industries give the replacement the valuation count");
ok(cs.rows.find((r) => r.name === "Risk on its own").edge === "a", "the riskier replacement loses risk on its own (honest)");
ok(/SMH wins \d+ of \d+/.test(cs.line) && /QQQ keeps the edge on/.test(cs.line), "the line says what each side wins: " + cs.line);
const im = W.impact(B, "improved");
ok(im && im.rows.some((r) => /grade/i.test(r.label)) && im.rows.find((r) => /grade/i.test(r.label)).edge === "b", "impact: the grade goes up");
ok(im.rows.find((r) => /volatility/i.test(r.label))?.edge === "b", "impact: the mix's volatility falls even though SMH alone is riskier");
ok(im.worse.some((x) => /cost/i.test(x)), "impact: higher cost shows as worse: " + im.worse);
const sf = W.swapFacts(B, "improved", cs);
ok(/\[S1\]/.test(sf) && sf.split("\n").length >= 8, "swapFacts: numbered fact lines for the analyst");
console.log(fails ? `${fails} failed` : "pfwhy: all passed"); process.exitCode = fails ? 1 : 0;
