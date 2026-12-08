// The cost ledger: every GitHub run writes what it did and what it cost (ledger/<date>/<sector>-<run>-<attempt>.json in the
// "status" branch, from run.mjs), and its live progress while it runs (live/<sector>.json). This turns them into the
// admin panel's tables: the daily-check trial, the cost of each day and sector, of each industry, every rewrite and
// why, and what is running now. Pure functions, so they can be tested without GitHub.
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const r4 = (x) => Math.round((Number(x) || 0) * 10000) / 10000;
const readJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/** Every ledger entry under <statusDir>/ledger (newest first). */
export function readLedger(statusDir) {
  const root = join(statusDir, "ledger"), out = [];
  if (!existsSync(root)) return out;
  for (const day of readdirSync(root)) {
    const dir = join(root, day); if (!statSync(dir).isDirectory()) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) { const e = readJson(join(dir, f)); if (e?.usd !== undefined && (e.sector || e.group)) out.push({ ...e, sector: e.sector || e.group, file: `${day}/${f}` }); }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : -1));
}
/** The runs' live progress files (<statusDir>/live/*.json), without the ones marked done. */
export function readLive(statusDir) {
  const dir = join(statusDir, "live"); if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((x) => x.endsWith(".json")).map((f) => readJson(join(dir, f))).filter((x) => x?.sector && !x.done);
}

/** What kind of work a step was, in plain words, from the sampler's step names. */
export function kindOf(step) {
  const s = String(step || "");
  if (/^Daily triage/i.test(s)) return "Quick read of the day";
  if (/^Lead strategist/i.test(s)) return "Full rewrites";
  if (/^Analyst \(|^Regulator rule books|^Rule book/i.test(s)) return "Section rewrites";
  if (/^Daily update/i.test(s)) return "Updates to the story";
  if (/^The outlook|^Calls/i.test(s)) return "Calls and outlook";
  if (/^Times like this|^Market historian/i.test(s)) return "Times like this";
  if (/^single industry/i.test(s)) return "Section and full rewrites (not itemized)";
  return "Other";
}
export const KINDS = ["Quick read of the day", "Updates to the story", "Section rewrites", "Full rewrites", "Calls and outlook", "Times like this", "Section and full rewrites (not itemized)", "Other"];
const kindsOf = (byStep) => { const k = {}; for (const [s, v] of Object.entries(byStep || {})) { const n = kindOf(s); k[n] = r4((k[n] || 0) + (Number(v?.usd ?? v) || 0)); } return k; };
const addTo = (a, b) => { for (const [k, v] of Object.entries(b || {})) a[k] = r4((a[k] || 0) + v); return a; };
/** "Industry: Section label" from a day's sections list. */
const splitSec = (s) => { const i = String(s).indexOf(": "); return i > 0 ? [s.slice(0, i), s.slice(i + 2)] : ["", String(s)]; };
const isFull = (label) => /whole analysis|from scratch/i.test(label || "");
/** Runs that belong to the daily checks (the daily update and its fetch), as opposed to manual work. */
export const isDailyCheck = (e) => e.kind === "daily" || e.kind === "fetch";

/**
 * The admin panel's tables. entries: ledger entries; trial: control.daily_trial ({start, until, ended_at}) or null;
 * live: live progress files; runningIds: ids of GitHub runs still running (a live file whose run ended is dropped);
 * today: "YYYY-MM-DD"; now: ISO time; sectorOf: industry -> sector (for industries in shared work).
 */
export function tables({ entries: raw = [], trial = null, live = [], runningIds = null, today, now, sectorOf = {} }) {
  const entries = raw.map((e) => ({ ...e, sector: e.sector || e.group || "Other" })).sort((a, b) => (a.at < b.at ? 1 : -1));
  const win = trial?.start ? { from: trial.start, to: trial.ended_at ? String(trial.ended_at).slice(0, 10) : trial.until } : { from: addDays(today, -6), to: today };
  const inWin = (e) => e.date >= win.from && e.date <= win.to;
  // Each day and sector: what the runs cost, by kind, and what they did.
  const days = {};
  for (const e of entries) {
    const k = `${e.date}|${e.sector}|${isDailyCheck(e) ? "daily" : e.kind}`;
    const d = (days[k] ||= { date: e.date, sector: e.sector, kind: isDailyCheck(e) ? "daily" : e.kind, usd: 0, runs: 0, kinds: {}, revised: 0, quiet: 0, full_rewrites: 0, sections: 0, cooled: 0, failed: 0,
      stopped: [], urls: [], trial: false });
    d.usd = r4(d.usd + (Number(e.usd) || 0)); d.runs++; addTo(d.kinds, kindsOf(e.by_step)); d.trial = d.trial || !!e.trial;
    if (e.url && !d.urls.includes(e.url)) d.urls.push(e.url);
    if (e.stopped) d.stopped.push(e.stopped);
    const day = e.day; if (day) {
      d.revised += (day.revised || []).length; d.quiet += (day.quiet || []).length; d.failed += (day.failed || []).length; d.cooled += (day.cooled || []).length;
      for (const s of day.sections || []) { const [, lab] = splitSec(s); if (isFull(lab)) d.full_rewrites++; else d.sections++; }
    }
  }
  const cost_days = Object.values(days).map((d) => ({ ...d, usd: r2(d.usd), kinds: Object.fromEntries(Object.entries(d.kinds).map(([k, v]) => [k, r2(v)])), stopped: d.stopped.join("; ") || null }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.sector.localeCompare(b.sector)));

  // Each industry over the window: what it cost and what was done to it.
  const inds = {};
  for (const e of entries.filter(inWin)) {
    for (const [name, v] of Object.entries(e.by_industry || {})) {
      if (name === "(shared)") continue;
      const x = (inds[name] ||= { industry: name, sector: sectorOf[name] || e.sector, usd: 0, requests: 0, daily_usd: 0, other_usd: 0, kinds: {}, full_rewrites: 0, sections: 0, updates: 0, held: 0, last_date: null, last_why: null });
      x.usd = r4(x.usd + v.usd); x.requests += v.requests || 0; if (isDailyCheck(e)) x.daily_usd = r4(x.daily_usd + v.usd); else x.other_usd = r4(x.other_usd + v.usd);
      addTo(x.kinds, kindsOf(v.steps));
    }
    const day = e.day; if (!day) continue;
    for (const s of day.sections || []) { const [n, lab] = splitSec(s); if (!n) continue; const x = (inds[n] ||= { industry: n, sector: sectorOf[n] || e.sector, usd: 0, requests: 0, daily_usd: 0, other_usd: 0, kinds: {}, full_rewrites: 0, sections: 0, updates: 0, held: 0, last_date: null, last_why: null });
      if (isFull(lab)) x.full_rewrites++; else x.sections++; }
    for (const n of day.revised || []) { const x = inds[n]; if (x) { x.updates++; const note = day.notes?.[n]; if (!x.last_date || e.date >= x.last_date) { x.last_date = e.date; x.last_why = note?.headline || null; } } }
    for (const c of day.cooled || []) { const x = inds[c.industry]; if (x) x.held++; }
  }
  const cost_industries = Object.values(inds).map((x) => ({ ...x, usd: r2(x.usd), daily_usd: r2(x.daily_usd), other_usd: r2(x.other_usd), kinds: Object.fromEntries(Object.entries(x.kinds).map(([k, v]) => [k, r2(v)])) }))
    .sort((a, b) => b.usd - a.usd || a.industry.localeCompare(b.industry));

  // Every rewrite in the window, with its reason; and the full rewrites the cool-down held back.
  const rewrites = [];
  for (const e of entries.filter(inWin)) {
    const day = e.day; if (!day) continue;
    for (const s of day.sections || []) {
      const [n, lab] = splitSec(s); const note = day.notes?.[n];
      const why = (note?.sections || []).find((q) => q.label === lab)?.why || (isFull(lab) ? String(note?.headline || "").replace(/^The whole analysis was rewritten:\s*/i, "") : "") || null;
      rewrites.push({ date: e.date, sector: e.sector, industry: n, what: isFull(lab) ? "Full rewrite" : lab, kind: isFull(lab) ? "full" : "section", why, url: e.url || null });
    }
    for (const c of day.cooled || []) rewrites.push({ date: e.date, sector: e.sector, industry: c.industry, what: "Full rewrite held (cool-down)", kind: "held", why: c.why || null,
      note: `last full rewrite ${c.last}; the news alone can ask again from ${c.until}`, url: e.url || null });
    for (const n of day.revised || []) { const note = day.notes?.[n]; if (note && note.via !== "rewrite") rewrites.push({ date: e.date, sector: e.sector, industry: n, what: "Update to the story", kind: "update", why: note.headline || null, url: e.url || null }); }
  }
  rewrites.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.industry.localeCompare(b.industry)));

  // The trial (or, without one, the last 7 days): totals, each day, by kind and by sector, and what a month would cost.
  const tw = entries.filter((e) => inWin(e) && isDailyCheck(e)), other = entries.filter((e) => inWin(e) && !isDailyCheck(e));
  const byDay = {}, byKind = {}, bySector = {};
  for (const e of tw) { byDay[e.date] = r4((byDay[e.date] || 0) + (Number(e.usd) || 0)); addTo(byKind, kindsOf(e.by_step)); bySector[e.sector] = r4((bySector[e.sector] || 0) + (Number(e.usd) || 0)); }
  const total = r2(Object.values(byDay).reduce((a, v) => a + v, 0));
  const lastDay = trial?.start ? (trial.ended_at ? String(trial.ended_at).slice(0, 10) : today < trial.until ? today : trial.until) : today;
  const daysElapsed = Math.max(1, Math.round((Date.parse(lastDay) - Date.parse(win.from)) / 864e5) + 1);
  const daysRun = Object.keys(byDay).length;
  const avg = daysRun ? total / daysRun : 0;
  const trialRow = {
    has_trial: !!trial?.start, start: win.from, until: trial?.until || win.to, ended_at: trial?.ended_at || null,
    state: !trial?.start ? "none" : trial.ended_at ? "ended" : today > trial.until ? "finished" : today < trial.start ? "scheduled" : "running",
    day_number: trial?.start ? Math.min(daysElapsed, Math.round((Date.parse(trial.until) - Date.parse(trial.start)) / 864e5) + 1) : null,
    days_total: trial?.start ? Math.round((Date.parse(trial.until) - Date.parse(trial.start)) / 864e5) + 1 : 7,
    days_with_runs: daysRun, total_usd: total, avg_day_usd: r2(avg), month_estimate_usd: r2(avg * 30),
    by_day: Object.entries(byDay).sort().map(([date, usd]) => ({ date, usd: r2(usd) })), by_kind: Object.fromEntries(Object.entries(byKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r2(v)])),
    by_sector: Object.fromEntries(Object.entries(bySector).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r2(v)])),
    full_rewrites: rewrites.filter((r) => r.kind === "full").length, section_rewrites: rewrites.filter((r) => r.kind === "section").length, updates: rewrites.filter((r) => r.kind === "update").length,
    held_by_cooldown: rewrites.filter((r) => r.kind === "held").length,
    other_runs_usd: r2(other.reduce((a, e) => a + (Number(e.usd) || 0), 0)), other_runs: other.length, updated_at: now,
  };
  // What is running now: live files from runs still going, at most 20 minutes old.
  const liveRows = live.filter((x) => (!runningIds || !x.run_id || runningIds.has(String(x.run_id))) && Date.parse(now) - Date.parse(x.at) < 20 * 60000)
    .map((x) => ({ sector: x.sector, phase: x.phase, label: x.label, working: (x.working || []).join(", "), calls: x.calls, usd: r2(x.usd), at: x.at, started: x.started, run_id: x.run_id }));
  // Every job of the last 60 days, compact, so the page can total any window (today, 7 days, 30 days, the trial).
  const cut = addDays(today, -60);
  const ledger = entries.filter((e) => e.date >= cut).map((e) => ({ date: e.date, at: e.at, sector: e.sector, kind: e.kind, what: e.what || null, usd: r4(e.usd), requests: e.requests || 0, url: e.url || null,
    trial: !!e.trial, stopped: e.stopped || null, industry_job: !e.group,
    steps: Object.fromEntries(Object.entries(e.by_step || {}).map(([k, v]) => [k, r4(v?.usd ?? v)])),
    industries: Object.fromEntries(Object.entries(e.by_industry || {}).filter(([k]) => k !== "(shared)").map(([k, v]) => [k, { usd: r4(v.usd), steps: v.steps || {} }])),
    shared_usd: r4(e.by_industry?.["(shared)"]?.usd || 0),
    revised: e.day?.revised?.length ?? null, full_rewrites: e.day ? (e.day.sections || []).filter((x) => isFull(splitSec(x)[1])).length : null,
    sections: e.day ? (e.day.sections || []).filter((x) => !isFull(splitSec(x)[1])).length : null, cooled: e.day?.cooled?.length ?? null }));
  // Each industry's latest daily check: what it looked at, what the quick model made of it, what was decided and what happened.
  const checks = [], seen = new Set();
  for (const e of entries.filter((x) => x.kind === "daily" && x.day?.checks)) {   // newest first
    const day = e.day, revised = new Set(day.revised || []), failed = new Set((day.failed || []).map((f) => String(f).split(":")[0]));
    for (const [n, c] of Object.entries(day.checks)) {
      if (seen.has(n)) continue; seen.add(n);
      const secs = (day.sections || []).map(splitSec).filter(([m]) => m === n).map(([, l]) => l), cooled = (day.cooled || []).filter((x) => x.industry === n);
      checks.push({ industry: n, sector: e.sector, date: e.date, url: e.url || null, ...c,
        outcome: failed.has(n) ? "failed" : secs.some(isFull) ? "full rewrite" : revised.has(n) ? (secs.length ? "sections and update" : "updated") : "no change",
        done: secs, held: cooled.map((x) => ({ section: x.section, why: x.why, until: x.until })), note: day.notes?.[n]?.headline || null,
        cost: r4(e.by_industry?.[n]?.usd || 0) });
    }
  }
  checks.sort((a, b) => a.sector.localeCompare(b.sector) || a.industry.localeCompare(b.industry));
  return { trial: [trialRow], cost_days, cost_industries, rewrites: rewrites.slice(0, 600), live: liveRows, ledger, checks };
}
