// The daily fetch's pieces in daily.js: the analysis baseline (prevState with d.base) and the day's digest (todayDigest).
// node web/today_test.js
const assert = require("assert");
const D = require("./daily.js");
const rec = { industry: { index: { dates: ["2026-12-01", "2026-12-02", "2026-12-03"], levels: [100, 101, 99] }, constituents: [{ symbol: "A", px: 10 }, { symbol: "B", px: 20 }], summary: {} },
  agent: { result: { daily: { as_of: "2026-12-01" } } }, research: { items: [{ title: "Old story" }] } };
// No fetch yet: both views compare with the analysis's date; Today shows news the analysis already read too.
assert.strictEqual(D.prevState(rec).as_of, "2026-12-01");
assert.deepStrictEqual(D.prevState(rec, { fetch: true }).items, []);
assert.deepStrictEqual(D.prevState(rec, { fetch: true }).cons, { A: 10, B: 20 });
// After a fetch: the analysis still compares with its own date and prices; the next fetch compares with the last fetch.
rec.industry.base = { as_of: "2026-12-01", cons: { A: 9, B: 21 } };
rec.industry.today = { to: "2026-12-03", news: [{ title: "Fetched story" }], filings: [] };
const pb = D.prevState(rec), pf = D.prevState(rec, { fetch: true });
assert.strictEqual(pb.as_of, "2026-12-01"); assert.deepStrictEqual(pb.cons, { A: 9, B: 21 }); assert.deepStrictEqual(pb.items, ["old story"]);
assert.strictEqual(pf.as_of, "2026-12-03"); assert.deepStrictEqual(pf.cons, { A: 10, B: 20 }); assert.deepStrictEqual(pf.items, ["fetched story"], "only what the last digest showed counts as seen");
const cur = { doc: { index: { dates: ["2026-12-03", "2026-12-04"], levels: [99, 97] }, constituents: [{ symbol: "A", name: "Alpha", px: 11, weight: 0.6 }, { symbol: "B", name: "Beta", px: 18, weight: 0.4 }], summary: { vol_1y: 0.25 } },
  pack: { items: [{ kind: "N", title: "Fetched story", date: "2026-12-04" }, { kind: "N", title: "Alpha wins big contract", date: "2026-12-04", symbol: "A", url: "https://x/1", source: "Reuters" },
    { kind: "N", title: "Alpha wins big contract!", date: "2026-12-04", symbol: "A" }, { kind: "N", title: "Too old", date: "2026-12-01" }] },
  world: { items: [] }, filings: [{ symbol: "B", filingDate: "2026-12-04 08:00:00", hasFinancials: true, finalLink: "https://sec/1" }, { symbol: "Z", filingDate: "2026-12-04" }],
  earnings: [{ symbol: "A", date: "2026-12-04", epsActual: 1.1, epsEstimated: 1.0, revenueActual: 110, revenueEstimated: 100 }, { symbol: "A", date: "2026-12-10", epsEstimated: 1 }],
  grades: { A: [{ date: "2026-12-04", gradingCompany: "Citi", previousGrade: "Hold", newGrade: "Buy", action: "upgrade" }, { date: "2026-12-04", gradingCompany: "MS", action: "maintain" }, { date: "2026-11-01", action: "downgrade" }] } };
const t = D.todayDigest(pf, cur, "2026-12-04", ["A moved"]);
assert.strictEqual(t.since, "2026-12-03");
assert.deepStrictEqual(t.moves.map((m) => [m.symbol, +m.ret.toFixed(2)]), [["A", 0.1], ["B", -0.1]], "every company's move since the last fetch, biggest first");
assert.deepStrictEqual(t.news.map((n) => n.title), ["Alpha wins big contract"], "new headlines only, duplicates merged, older ones left out");
assert.deepStrictEqual(t.filings.map((f) => f.symbol), ["B"], "8-Ks of the industry's own companies");
assert.strictEqual(t.earnings.length, 1); assert.ok(Math.abs(t.earnings[0].eps_surprise - 0.1) < 1e-9, "reported earnings with the surprise");
assert.deepStrictEqual(t.ratings.map((r) => [r.symbol, r.action, r.from, r.to]), [["A", "upgrade", "Hold", "Buy"]], "rating changes, not maintained ratings");
assert.deepStrictEqual(t.signals, ["A moved"]);
assert.deepStrictEqual(t.counts, { companies: 2, news: 1, filings: 1, earnings: 1, ratings: 1 });
// The weekend rule: only real events for industries already looked at with the last session; one whose analysis hasn't
// seen that session yet is read as on a weekday.
{ const rows = [{ name: "Seen", strength: 1, score: 3, looked: true }, { name: "Behind", strength: 1, score: 2, looked: false }, { name: "Event", strength: 2, score: 9, looked: true }, { name: "Quiet", strength: 0, score: 0, looked: false }];
  assert.deepStrictEqual(Object.keys(D.allot(rows, Infinity, { weekend: true }).plans).sort(), ["Behind", "Event"]);
  assert.deepStrictEqual(Object.keys(D.allot(rows, Infinity).plans).sort(), ["Behind", "Event", "Seen"]); }
// The cool-down: a full rewrite asked for by the news alone waits a week after the last one; what code finds never waits.
{ const news = { key: "thesis", label: "The whole analysis rewritten from scratch", why: "an opinion piece", by: "news" }, code = { ...news, why: "the industry moved 9%", by: "code" }, kpi = { key: "kpi", label: "KPIs", why: "x", by: "news" };
  let r = D.coolDown([news, kpi], { thesis: "2026-12-05" }, "2026-12-06");
  assert.deepStrictEqual(r.keep.map((c) => c.key), ["kpi"]); assert.strictEqual(r.cooled[0].until, "2026-12-12");
  r = D.coolDown([code], { thesis: "2026-12-05" }, "2026-12-06"); assert.strictEqual(r.keep.length, 1, "code's reasons never wait");
  r = D.coolDown([news], { thesis: "2026-11-28" }, "2026-12-06"); assert.strictEqual(r.keep.length, 1, "8 days after: the news may ask for it");
  r = D.coolDown([news], {}, "2026-12-06"); assert.strictEqual(r.keep.length, 1, "no full rewrite on record: nothing to wait for"); }
console.log("today tests passed");
