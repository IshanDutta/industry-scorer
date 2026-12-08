// The cost ledger's tables for the admin panel. Run: node test/ledger_test.mjs
import assert from "node:assert";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { tables, kindOf, readLedger, readLive } from "../lib/ledger.mjs";

assert.strictEqual(kindOf("Daily triage"), "Quick read of the day");
assert.strictEqual(kindOf("Lead strategist (Thesis)"), "Full rewrites");
assert.strictEqual(kindOf("Analyst (KPIs and earnings calls)"), "Section rewrites");
assert.strictEqual(kindOf("Regulator rule books"), "Section rewrites");
assert.strictEqual(kindOf("Daily update (balanced model)"), "Updates to the story");
assert.strictEqual(kindOf("Times like this, 1 month"), "Times like this");
assert.strictEqual(kindOf("The outlook"), "Calls and outlook");

const day1 = { v: 1, sector: "Industrials", kind: "daily", date: "2026-12-07", at: "2026-12-07T23:00:00Z", usd: 6.5, url: "u1", trial: true,
  by_step: { "Daily triage": { usd: 0.1 }, "Lead strategist (Thesis)": { usd: 2 }, "Analyst (KPIs and earnings calls)": { usd: 0.4 }, "Daily update": { usd: 1 }, "Times like this, 1 month": { usd: 3 } },
  by_industry: { "Railroads": { usd: 2.5, requests: 9, steps: { "Lead strategist (Thesis)": 2, "Daily update": 0.5 } }, "Trucking": { usd: 0.9, requests: 4, steps: { "Analyst (KPIs and earnings calls)": 0.4, "Daily update": 0.5 } }, "(shared)": { usd: 0.1, requests: 1, steps: {} } },
  day: { revised: ["Railroads", "Trucking"], quiet: ["Waste Management"], sections: ["Railroads: The whole analysis rewritten from scratch", "Trucking: KPIs and earnings calls"],
    cooled: [{ industry: "Airlines, Airports & Air Services", section: "The whole analysis rewritten from scratch", why: "an opinion piece", last: "2026-12-05", until: "2026-12-12" }],
    notes: { Railroads: { via: "rewrite", headline: "The whole analysis was rewritten: UNP's merger was blocked", sections: [] }, Trucking: { via: "update", headline: "ODFL beat", sections: [{ label: "KPIs and earnings calls", why: "ODFL reported" }] } } } };
const day2 = { ...day1, date: "2026-12-08", at: "2026-12-08T23:00:00Z", usd: 1.5, by_step: { "Daily triage": { usd: 0.1 }, "Daily update": { usd: 1.4 } }, by_industry: {}, day: { revised: [], quiet: ["Railroads"], sections: [], cooled: [] } };
const asked = { ...day1, kind: "asked", date: "2026-12-08", at: "2026-12-08T12:00:00Z", usd: 3, trial: false, day: undefined, by_step: { "Lead strategist (x)": { usd: 3 } }, by_industry: { "Railroads": { usd: 3, requests: 5, steps: {} } } };
const old = { ...day2, date: "2026-11-20", at: "2026-11-20T23:00:00Z", usd: 50 };

const t = tables({ entries: [day1, day2, asked, old], trial: { start: "2026-12-07", until: "2026-12-13" }, today: "2026-12-08", now: "2026-12-08T23:30:00Z" });
const tr = t.trial[0];
assert.strictEqual(tr.state, "running"); assert.strictEqual(tr.day_number, 2); assert.strictEqual(tr.days_total, 7);
assert.strictEqual(tr.total_usd, 8, "only the trial's daily checks: not the hand-started update, not last month");
assert.strictEqual(tr.avg_day_usd, 4); assert.strictEqual(tr.month_estimate_usd, 120);
assert.strictEqual(tr.other_runs_usd, 3); assert.strictEqual(tr.full_rewrites, 1); assert.strictEqual(tr.section_rewrites, 1); assert.strictEqual(tr.held_by_cooldown, 1);
assert.strictEqual(tr.by_kind["Times like this"], 3); assert.strictEqual(tr.by_kind["Full rewrites"], 2);
const rr = t.cost_industries.find((x) => x.industry === "Railroads");
assert.strictEqual(rr.usd, 5.5); assert.strictEqual(rr.daily_usd, 2.5); assert.strictEqual(rr.other_usd, 3); assert.strictEqual(rr.full_rewrites, 1);
assert.match(rr.last_why, /merger was blocked/);
assert.ok(!t.cost_industries.some((x) => x.industry === "(shared)"), "shared work isn't an industry");
const full = t.rewrites.find((r) => r.kind === "full"); assert.strictEqual(full.why, "UNP's merger was blocked");
assert.strictEqual(t.rewrites.find((r) => r.kind === "section").why, "ODFL reported");
assert.match(t.rewrites.find((r) => r.kind === "held").note, /2026-12-12/);
const d7 = t.cost_days.find((d) => d.date === "2026-12-07" && d.kind === "daily"); assert.strictEqual(d7.full_rewrites, 1); assert.strictEqual(d7.cooled, 1); assert.strictEqual(d7.revised, 2);
assert.ok(t.cost_days.some((d) => d.kind === "asked"), "hand-started runs are their own rows");

// The compact job list and each industry's latest check.
{ const cmp = { v: 1, sector: null, group: "Compare and analyses", kind: "compare", what: "KO, PEP", date: "2026-12-08", at: "2026-12-08T15:00:00Z", usd: 2.1, by_step: { "Compare desks": { usd: 2.1 } }, by_industry: {} };
  const withChecks = { ...day1, day: { ...day1.day, checks: { Railroads: { move: 0.09, z: 2.8, signals: ["the industry moved +9.0%"], material: true, why: "merger blocked", strength: 2, plan: "lead" }, "Waste Management": { move: 0.001, z: 0.1, signals: [], material: false, why: "nothing new", strength: 0, plan: null } } } };
  const dir2 = mkdtempSync(join(tmpdir(), "ledger2-")); mkdirSync(join(dir2, "ledger", "2026-12-08"), { recursive: true });
  writeFileSync(join(dir2, "ledger", "2026-12-08", "job-cmp-1-1.json"), JSON.stringify(cmp));
  const got = readLedger(dir2); assert.strictEqual(got[0].sector, "Compare and analyses", "a job without a sector goes under its group");
  const t2 = tables({ entries: [withChecks, day2, cmp], trial: null, today: "2026-12-08", now: "2026-12-08T23:30:00Z" });
  assert.strictEqual(t2.ledger.length, 3); const lc = t2.ledger.find((x) => x.kind === "compare"); assert.strictEqual(lc.industry_job, false); assert.strictEqual(lc.what, "KO, PEP");
  const lr = t2.ledger.find((x) => x.date === "2026-12-07"); assert.strictEqual(lr.industries.Railroads.usd, 2.5); assert.strictEqual(lr.shared_usd, 0.1); assert.strictEqual(lr.full_rewrites, 1);
  const cr = t2.checks.find((c) => c.industry === "Railroads"); assert.strictEqual(cr.outcome, "full rewrite"); assert.strictEqual(cr.why, "merger blocked"); assert.strictEqual(cr.cost, 2.5);
  assert.strictEqual(t2.checks.find((c) => c.industry === "Waste Management").outcome, "no change"); }

// No trial: the last 7 days.
const n = tables({ entries: [day1, day2, old], today: "2026-12-08", now: "2026-12-08T23:30:00Z" }).trial[0];
assert.strictEqual(n.state, "none"); assert.strictEqual(n.total_usd, 8);

// Live: only runs still going, and fresh.
const lv = tables({ live: [{ sector: "Energy", run_id: "5", at: "2026-12-08T23:25:00Z", working: ["Coal"], usd: 1 }, { sector: "Utilities", run_id: "6", at: "2026-12-08T23:25:00Z" }, { sector: "Gold", run_id: "7", at: "2026-12-08T22:00:00Z" }],
  runningIds: new Set(["5", "7"]), today: "2026-12-08", now: "2026-12-08T23:30:00Z" }).live;
assert.deepStrictEqual(lv.map((x) => x.sector), ["Energy"]);

// Reading from the status branch's folders.
const dir = mkdtempSync(join(tmpdir(), "ledger-")); mkdirSync(join(dir, "ledger", "2026-12-07"), { recursive: true }); mkdirSync(join(dir, "live"));
writeFileSync(join(dir, "ledger", "2026-12-07", "industrials-1-1.json"), JSON.stringify(day1)); writeFileSync(join(dir, "live", "energy.json"), JSON.stringify({ sector: "Energy", at: "x" })); writeFileSync(join(dir, "live", "coal.json"), JSON.stringify({ done: true }));
assert.strictEqual(readLedger(dir).length, 1); assert.strictEqual(readLive(dir).length, 1);
console.log("ledger tests passed");
