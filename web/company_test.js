const assert = require("assert");
const C = require("./company.js");
// percentiles and peers
assert.strictEqual(Math.round(C.pctRank(5, [1, 2, 3, 4, 6, 7, 8, 9]) * 100), 50);
const cons = [{ symbol: "A", market_cap: 100e9, pe: 20, op_margin: 0.3 }, { symbol: "B", market_cap: 90e9, pe: 15, op_margin: 0.1 }, { symbol: "C", market_cap: 5e9, pe: 30, op_margin: 0.2 }, { symbol: "D", market_cap: 1e9, pe: 10, op_margin: 0.05 }];
const pt = C.peerTable({ symbol: "A", market_cap: 100e9, pe: 20, op_margin: 0.3 }, cons);
const opm = pt.find((r) => r.key === "op_margin"), pe = pt.find((r) => r.key === "pe");
assert(opm.pct === 100 && opm.good === 100, "highest margin is best"); assert(pe.good < 50 || pe.good === 33, "a higher P/E is worse");
assert.deepStrictEqual(C.closestPeers({ symbol: "A", market_cap: 100e9 }, cons, [{ symbol: "D" }], 2).map((x) => x.symbol), ["B", "C"].includes("B") ? ["B", "C"] : []);
// names
assert.strictEqual(C.nameCore("The Coca-Cola Company"), "Coca-Cola"); assert.strictEqual(C.nameCore("PepsiCo, Inc."), "PepsiCo");
// mentions: ticker fields, ticker lists, text; another company's longer name isn't a match
const run = { reports: { world: { dives: [{ title: "Tariffs", winners: [{ symbol: "KO", why: "pricing power" }], exposure: [{ segment: "Bottlers", names: ["KOF"], why: "Coca-Cola FEMSA pays the tariff" }] }] },
  kpi: { summary: "KO grew volume 5% [T1]." } }, books: [], lead: { opportunity: { best: ["KO"], why: "Best way to play volume" } } };
const m = C.mentions("KO", "The Coca-Cola Company", run, 70, ["Coca-Cola FEMSA, S.A.B. de C.V."]);
assert(m.some((x) => x.role === "winner" && /pricing power/.test(x.text)), "winner found");
assert(m.some((x) => /KO grew volume 5%\.$/.test(x.text)), "text mention, with the industry's citation removed");
assert(!m.some((x) => /FEMSA pays/.test(x.text)), "Coca-Cola FEMSA isn't Coca-Cola");
// implied growth
const ig = C.impliedGrowth({ fcf: 14.3e9, mcap: 399e9, rf: 0.042, beta: 0.3, erp: 0.045 });
assert(Math.abs(ig.r - 0.0645) < 1e-9 && ig.g > 0.02 && ig.g < 0.04, "implied growth " + ig.g);
// thesis cleaning and checks
const idx = { A1: {}, N1: {} };
const t = C.cleanThesis({ headline: "Strong [A1, Z9] .", thesis: "One [N7].\n\nTwo.", drivers: [{ driver: "Volume", effect: "STRONGER", evidence: ["A1", "Q3"] }],
  scenarios: { bull: { probability: 30, eps_change: [10, 14], pe: [26, 28], price_target: [110, 116] }, base: { probability: 50, eps_change: [6, 8], pe: [24, 26], price_target: [97, 103] }, bear: { probability: 20, eps_change: [0, 2], pe: [20, 22], price_target: [80, 86] } },
  horizons: { "12M": { call: "bearish", expected_move: [2, 10], probability_up: 60 } } }, idx);
assert.strictEqual(t.headline, "Strong [A1]."); assert.strictEqual(t.thesis, "One.\n\nTwo."); assert.deepStrictEqual(t.drivers[0].evidence, ["A1"]); assert.strictEqual(t.drivers[0].effect, "stronger");
const ck = C.checks(t, 92, 25);
assert(Math.abs(ck.expected_return - (0.3 * (113 / 92 - 1) + 0.5 * (100 / 92 - 1) + 0.2 * (83 / 92 - 1))) < 1e-9, "expected return");
assert(ck.issues.some((x) => /12M is slightly bearish/.test(x)), "a bearish call centered above zero is flagged");
// money and owners: code's five-year table, the desk's part (reads the core material, with its table after the mark) and its cleaning
{
  const yr = (y, o) => ({ date: `${y}-12-31`, fiscalYear: String(y), ...o });
  const d = { stmts: { annual: {
      inc: [2021, 2022, 2023, 2024, 2025].map((y, i) => yr(y, { netIncome: 1000e6 + i * 100e6, epsDiluted: (1000 + i * 100) / (500 - i * 10) })),
      bs: [2021, 2025].map((y, i) => yr(y, { netDebt: 2000e6 - i * 500e6, cashAndCashEquivalents: 300e6, totalDebt: 2300e6 - i * 500e6 })),
      cf: [2021, 2022, 2023, 2024, 2025].map((y) => yr(y, { operatingCashFlow: 1500e6, capitalExpenditure: -300e6, freeCashFlow: 1200e6, stockBasedCompensation: 60e6, dividendsPaid: -400e6, commonStockRepurchased: -500e6 })) } },
    own: { insiders: [{ date: "2026-10-01", name: "Jane Roe", title: "director", type: "P-Purchase", shares: 1000, price: 50 }, { date: "2026-09-01", name: "Joe Bloggs", title: "CEO", type: "S-Sale", shares: 2000, price: 55 }, { date: "2024-01-01", name: "Old", type: "S-Sale", shares: 1, price: 1 }],
      holders: [{ name: "Vanguard", ownership: 8.1, chg: 2 }], eod: { inst: 71, insiders: 0.4 } },
    rhist: [{ date: "2025-12-01", sb: 2, b: 10, h: 8, s: 1, ss: 0 }, { date: "2026-11-01", sb: 3, b: 12, h: 5, s: 0, ss: 0 }] };
  const mf = C.moneyFacts(d, "2026-12-11");
  assert.strictEqual(mf.rows.length, 5); assert.strictEqual(mf.tot.ocf, 7500e6);
  assert.deepStrictEqual(mf.uses.map((u) => [u.k, Math.round(u.share * 100)]), [["capex", 20], ["dividends", 27], ["buybacks", 33], ["the rest (acquisitions, debt, cash)", 20]]);
  assert(mf.sharesChg < 0, "the share count fell"); assert.deepStrictEqual([mf.insiders.buys, mf.insiders.sells, mf.insiders.bought, mf.insiders.sold], [1, 1, 50000, 110000]);
  assert(/buybacks 2500M \(33%\)/.test(mf.text) && /1 buy worth 50K \(Jane Roe/.test(mf.text) && /Vanguard 8\.1% \(\+2%\)/.test(mf.text) && /12 buy \/ 8 hold \/ 1 sell → 2026-11-01 15 buy/.test(mf.text), mf.text);
  assert.strictEqual(C.moneyFacts(null), null); assert.strictEqual(C.moneyFacts({ stmts: { annual: {} } }), null);
  assert(C.PARTS.includes("money") && C.baseOf("money") === "core");
  const cx = { today: "2026-12-11", sym: "TST", name: "Test", industry: "Tests", money: mf.text, industryDigest: {} };
  const pm = C.thesisPrompt(cx, "money", { mark: "<<M>>" }), pc = C.thesisPrompt(cx, "core", { mark: "<<M>>" });
  assert.strictEqual(pm.split("<<M>>")[0], pc.split("<<M>>")[0], "money shares core's cached material");
  assert(pm.split("<<M>>")[1].includes("MONEY AND OWNERS (code") && !pc.includes("MONEY AND OWNERS (code") && pm.includes('"money": {"capital"') && /one of 9 parts/.test(pm));
  const t2 = C.cleanThesis({ headline: "h", money: { capital: { verdict: "Balanced", summary: "Cash went back [A1] and to [Z9].", uses: [{ use: "buybacks", share: "33%", read: "Fair." }, { use: "magic", read: "x" }] }, owners: { flow: "accumulating", summary: "Insiders buy." }, governance: "Fine." } }, { A1: {} });
  assert.strictEqual(t2.money.capital.verdict, "balanced"); assert.strictEqual(t2.money.capital.summary, "Cash went back [A1] and to."); assert.strictEqual(t2.money.capital.uses.length, 1); assert.strictEqual(t2.money.owners.flow, "accumulating");
  assert.strictEqual(C.cleanThesis({ headline: "h" }, {}).money, null);
  console.log("company money ok");
}
console.log("company tests passed");
