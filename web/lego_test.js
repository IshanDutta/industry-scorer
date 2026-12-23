// node web/lego_test.js
const Lego = require("./lego.js");
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL " + m); } };

const part = { summary: "Rules are stable [R1].", stance: "neutral", score: 3,
  policy: [{ title: "Chip export rule", status: "proposed", text: "BIS proposed it [R2]." }, { title: "Tariff review", status: "open", text: "USTR is reviewing [R3]." }],
  risks: ["Retaliation by China", "A court stay"], sources: [{ id: "R1" }], stats: { n: 1 } };

// Paths
ok(JSON.stringify(Lego.parse("policy[1].status")) === '["policy",1,"status"]', "parses a path");
ok(Lego.parse("policy[x]") === null && Lego.parse("a..b") === null && Lego.parse("") === null, "refuses broken paths");

// Applying edits
const cite = (t) => t.replace(/\[D(\d+)\]/g, "[DU$1]").replace(/\[ZZ\d+\]/g, "");
const a = Lego.apply(part, [
  { op: "set", path: "summary", value: "Congress passed an export bill [D4]; rules are tightening [R1]." },
  { op: "set", path: "policy[0].status", value: "passed" },
  { op: "add", path: "policy", value: { title: "Export Controls Modernization Act", status: "passed", text: "Passed the House unanimously [D6][ZZ9]." } },
  { op: "add", path: "risks", value: "Chinese retaliation before the Jan 15 truce expiry" },
  { op: "remove", path: "risks[1]" },
  { op: "set", path: "score", value: "high" },           // wrong type
  { op: "set", path: "nothere", value: "x" },            // no such field
  { op: "add", path: "policy", value: { foo: 1 } },      // not the list's shape
  { op: "set", path: "sources[0].id", value: "R9" },     // bookkeeping is never edited
  { op: "remove", path: "summary" },                     // not a list item
], { cite });
const r = a.result;
ok(r.summary.includes("[DU4]") && r.summary.includes("[R1]"), "set rewrites a field and maps today's IDs");
ok(r.policy[0].status === "passed" && r.policy[0].text === "BIS proposed it [R2].", "set on one field leaves its neighbours");
ok(r.policy.length === 3 && r.policy[2].title === "Export Controls Modernization Act" && !r.policy[2].text.includes("ZZ9"), "add appends an item of the same shape, unknown IDs dropped");
ok(r.risks.length === 2 && r.risks[0] === "Retaliation by China" && r.risks[1].startsWith("Chinese retaliation"), "remove runs after the adds and only the item named");
ok(r.score === 3 && !("nothere" in r) && r.sources[0].id === "R1", "edits that don't fit are refused");
ok(a.applied.length === 5 && a.rejected.length === 5, `5 applied, 5 refused (${a.applied.length}/${a.rejected.length})`);
ok(part.summary === "Rules are stable [R1]." && part.policy.length === 2, "the original isn't touched");
ok(Lego.apply(part, [{ op: "remove", path: "policy[0]" }, { op: "remove", path: "policy[1]" }]).result.policy.length === 1, "a list never loses its last item");

// The view: long lists fold to what the context names; bookkeeping goes.
const countries = ["China", "Mexico", "Taiwan", "Japan", "Vietnam", "Germany", "India"].map((c) => ({ country: c, headline: `${c} matters`, text: "x".repeat(2000) }));
const big = { summary: "Trade map", countries, sources: [{ id: "T1" }] };
const v = Lego.view(big, "China retaliation; Congress passed chip export bill; BIS");
ok(!("sources" in v.json), "the view leaves sources out");
ok(v.json.countries[0].text && v.json.countries[1]._folded === "Mexico", "the view keeps what the context names and folds the rest");
ok(v.folded.has("countries[3]") && !v.folded.has("countries[0]"), "folded paths are recorded");
const e = Lego.apply(big, [{ op: "set", path: "countries[3].headline", value: "edited" }, { op: "set", path: "countries[0].headline", value: "China retaliates" }], { folded: v.folded });
ok(e.result.countries[3].headline === "Japan matters" && e.result.countries[0].headline === "China retaliates", "a folded item can't be edited; an open one can");
const ind = { indicators: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`I${i + 1}`, { label: i === 4 ? "10-year Treasury yield" : `Series ${i + 1}`, read: "y".repeat(1500) }])) };
const vi = Lego.view(ind, "The 10Y yield is above 5% [I5]");
ok(vi.json.indicators.I5.read && vi.json.indicators.I2._folded, "a map of indicators folds to the ones cited");
const capped = Lego.view({ a: Array.from({ length: 30 }, (_, i) => ({ title: `China item ${i}`, text: "z".repeat(3000) })) }, "China", { cap: 20000 });
ok(JSON.stringify(capped.json).length <= 20000 + 2000, "the view is cut down to its cap");

// The prompt carries the part, the reason and the items.
const p = Lego.prompt({ name: "Gold", label: "Macro", view: { summary: "s" }, why: "Fed hiked", items: "[D1] headline", today: "2026-12-22" });
ok(p.includes("Fed hiked") && p.includes("[D1] headline") && p.includes('"edits"'), "the prompt has the reason, the items and the reply shape");

console.log(fails ? `${fails} failed` : "lego: all passed");
process.exitCode = fails ? 1 : 0;
