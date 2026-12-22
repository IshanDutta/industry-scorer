// node web/claims_test.js
const assert = require("assert");
const C = require("./claims.js");

const rec = {
  industry: { summary: { ret_cw_3M: -0.18, excess_cw_3M: -0.1, vol_1y: 0.25 }, fund: { pe: 11.5 }, forward: { fwd_pe: 12, rev30: -0.02 }, positioning: { price: { rsi14: 30 } },
    index: { levels: [100, 98, 97] }, constituents: [{ symbol: "NEM", name: "Newmont", weight: 0.18, px: 106, ret_3M: -0.2 }] },
  macro: { rows: [{ id: "I17", label: "Gold futures", value: 3800, unit: "$" }, { id: "I4", label: "10Y TIPS yield", value: 2.89, unit: "%" }] },
  agent: { result: { headline: "Neutral on gold miners", daily: { date: "2026-12-09" } } },
};
const M = C.metrics(rec);
assert.strictEqual(M["ind.ret_3M"].value, -18); assert.strictEqual(M["ind.ret_3M"].unit, "%");
assert.strictEqual(M["macro.I17"].value, 3800); assert.strictEqual(M["val.pe"].value, 11.5); assert.strictEqual(M["co.NEM.px"].value, 106); assert.strictEqual(M["ind.level"].value, 97);
assert(C.menuText(M).includes("macro.I17 | Gold futures: $3800"));

const outlook = { date: "2026-12-09", calls: { "3M": { call: "slightly bullish" }, "12M": { call: "bearish" } } };
const p = C.extractPrompt("Gold", rec, M, "2026-12-21", outlook);
assert(p.includes("## THE NUMBERS CODE REFRESHES EVERY DAY") && p.includes("[verdict] Neutral on gold miners") && p.includes("[calls 3M] slightly bullish"));

// cleaning: unknown keys and tests already true today lose their test; quotes must contain a number and a known key
const cl = C.clean({ claims: [
  { section: "calls", window: "3M", side: "bull", claim: "Gold holds up, so 3M leans up.", breaks: { key: "macro.I17", op: "below", value: 3500 }, breaks_text: "Gold below $3,500." },
  { section: "macro", side: "bear", claim: "Real yields stay high.", breaks: { key: "macro.I4", op: "below", value: 3.5 } }, // already below 3.5: no test
  { section: "verdict", side: "bull", claim: "A made-up key.", breaks: { key: "nope", op: "above", value: 1 } },
  { section: "regulation", side: "bear", claim: "The ruling goes against them.", breaks: null, breaks_text: "A favourable ruling.", dated: "2027-01-05" },
  { section: "calls", window: "3M", side: "bull", claim: "Gold holds up, so 3M leans up." }, // duplicate
], figures: [{ quote: "gold is $3,804", key: "macro.I17", value: 3804 }, { quote: "no number", key: "macro.I17" }, { quote: "P/E 11.5", key: "val.nope" }] }, M, { today: "2026-12-21", made_for: C.fingerprint(rec, outlook) });
assert.strictEqual(cl.claims.length, 4); assert.deepStrictEqual(cl.claims.map((c) => !!c.test), [true, false, false, false]);
assert.strictEqual(cl.claims[0].test.then, 3800); assert.strictEqual(cl.claims[3].dated, "2027-01-05"); assert.strictEqual(cl.figures.length, 1);
assert(C.current(cl, rec, outlook) && !C.current(cl, rec, { ...outlook, date: "2026-12-20" }));

// checks: holding, weakening (60%+ of the way to the line), broken
assert.strictEqual(C.checkOne(cl.claims[0], M).status, "holding");
assert.strictEqual(C.checkOne(cl.claims[0], { "macro.I17": { value: 3600 } }).status, "weakening");
assert.strictEqual(C.checkOne(cl.claims[0], { "macro.I17": { value: 3490 } }).status, "broken");
assert.strictEqual(C.checkOne(cl.claims[0], { "macro.I17": { value: 3900 } }).status, "holding");
assert.strictEqual(C.checkOne(cl.claims[1], M).status, "untested");

// the starting point: 50% up is 0, 65% +1.5, 75% +2.5, capped at +-3
assert.deepStrictEqual(C.indStart([{ h: "3M", anchor: { abs: { prob_up: 65 } } }, { h: "12M", like: { pos: 75 }, base_up: 75 }, { h: "1M", base_up: 99 }]), { "3M": 1.5, "12M": 2.5, "1M": 3 });
assert.strictEqual(C.levelOf(0.4, 1), "slightly bullish"); assert.strictEqual(C.levelOf(-1.6), "bearish"); assert.strictEqual(C.levelOf(0, -1), "slightly bearish"); assert.strictEqual(C.levelOf(3.2), "strongly bullish");

// the first check sets the base; later, a moved starting point and broken claims move the call by today's numbers
const facts0 = [{ h: "3M", base_up: 55 }, { h: "12M", base_up: 40 }];
const d1 = C.check(cl, M, { today: "2026-12-21", outlook, facts: facts0 });
assert.deepStrictEqual(d1.base.start, { "3M": 0.5, "12M": -1 }); assert.strictEqual(d1.status.calls["3M"].now, "slightly bullish"); assert(!d1.status.calls["3M"].changed);
assert.strictEqual(d1.status.counts.holding, 1); assert.strictEqual(d1.status.counts.untested, 3); assert.strictEqual(d1.status.figures[0].moved, false); // 3804 as written, 3800 now: under 1%
const M2 = { ...M, "macro.I17": { ...M["macro.I17"], value: 3400 } };
const d2 = C.check(d1, M2, { today: "2026-12-22", outlook, facts: [{ h: "3M", base_up: 45 }, { h: "12M", base_up: 40 }] });
assert.strictEqual(d2.base.date, "2026-12-21", "the base stays from the first check");
const c3 = d2.status.calls["3M"]; assert.strictEqual(c3.code, -1); assert.strictEqual(c3.claim, -0.5); assert.strictEqual(c3.now, "slightly bearish"); assert(c3.changed); assert.deepStrictEqual(c3.broken, ["C1"]);
assert.strictEqual(d2.status.rows.C1.status, "broken"); assert.strictEqual(d2.status.rows.C1.since, "2026-12-22"); assert.strictEqual(d2.status.trail.length, 2);
assert(/1 broken/.test(C.summary(d2.status)) && /3M slightly bullish → slightly bearish/.test(C.summary(d2.status)));
// new calls (a new outlook date) start a new base
const d3 = C.check(d2, M2, { today: "2026-12-23", outlook: { ...outlook, date: "2026-12-23" }, facts: [{ h: "3M", base_up: 45 }] });
assert.strictEqual(d3.base.date, "2026-12-23");
// code's part moves a call at most one notch
const big = C.liveCalls(outlook, { start: { "3M": 0 } }, { "3M": 2.5 }, [], {});
assert.strictEqual(big["3M"].code, 1); assert.strictEqual(big["3M"].now, "bullish");
// the free daily check: no claims, still each call by today's numbers
const e1 = C.check(null, M, { today: "2026-12-21", outlook, facts: facts0 });
assert.deepStrictEqual(e1.claims, []); assert.strictEqual(e1.status.calls["3M"].now, "slightly bullish"); assert.strictEqual(e1.status.counts.holding, 0);
const e2 = C.check(e1, M, { today: "2026-12-22", outlook, facts: [{ h: "3M", base_up: 70 }] });
assert.strictEqual(e2.status.calls["3M"].code, 1); assert.strictEqual(e2.status.calls["3M"].now, "bullish");
console.log("claims tests passed");
