/**
 * Keeping an industry's analysis accurate without rewriting it.
 *
 * The analysis is written once. After that, code keeps it honest every day:
 *   - metrics(rec): every number the daily fetch refreshes (the industry's returns and setup, valuation, estimates,
 *     quality, positioning, sentiment, credit, every macro indicator the report reads, the biggest companies), under
 *     stable keys, in the units a reader sees (fractions as percent).
 *   - The claims, pulled out of the analysis once (extractPrompt -> clean, one quick call per analysis): each
 *     judgment the analysis rests on, with the measurable condition that would break it ({key, op, value}), and the
 *     current-state figures its text quotes, each tied to a key.
 *   - check(): each day, every claim is holding, weakening (the number has moved most of the way to its line) or
 *     broken; each quoted figure gets today's value.
 *   - liveCalls(): each 1M-12M call by today's numbers: the call, moved by how far code's starting point (the tested
 *     statistical model, past setups like today and the base rate) has moved since the claims were first checked, and
 *     by the claims behind that window that have broken (each at most one notch). Nothing is rewritten; the analyst's
 *     call stays on the page.
 * Code only, apart from the one extraction prompt. Loads in Node for tests.
 */
(function (root) {
  "use strict";
  const isNum = (x) => typeof x === "number" && Number.isFinite(x);
  const num = (x) => (x === null || x === undefined || x === "" ? NaN : Number(x));
  const trim = (s, k) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > k ? s.slice(0, k).replace(/\s+\S*$/, "") + "…" : s; };
  const r2 = (x, d = 2) => (isNum(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
  const V = 1; // the claims' shape; bump when it changes so old ones are pulled out again

  const LEVELS = ["strongly bearish", "bearish", "slightly bearish", "slightly bullish", "bullish", "strongly bullish"];
  const SIGN = { "strongly bearish": -3, bearish: -2, "slightly bearish": -1, "slightly bullish": 1, bullish: 2, "strongly bullish": 3 };
  const HZ = ["1M", "3M", "6M", "12M"];
  const SECTIONS = ["calls", "verdict", "drivers", "scenarios", "debates", "macro", "world", "trade", "regulation", "cycle", "valuation", "estimates", "positioning", "risks"];

  // ------------------------------------------------------------------ the numbers code refreshes every day
  /** Every number the daily fetch refreshes, as {key: {label, value, unit}}; fractions are given in percent. */
  function metrics(rec) {
    const d = rec?.industry || {}, s = d.summary || {}, f = d.fund || {}, fw = d.forward || {}, pos = d.positioning || {}, pr = pos.price || {};
    const out = {};
    const put = (key, label, v, unit = "", pct = false) => { v = num(v); if (isNum(v)) out[key] = { label, value: r2(pct ? v * 100 : v, pct ? 2 : 3), unit: pct ? "%" : unit }; };
    const lv = d.index?.levels || []; put("ind.level", "The industry index (level)", lv[lv.length - 1]);
    for (const w of ["1M", "3M", "6M", "1Y"]) {
      put(`ind.ret_${w}`, `The industry's ${w} return`, s[`ret_cw_${w}`], "", true);
      put(`ind.vs_spy_${w}`, `The industry's ${w} return minus the S&P 500's`, s[`excess_cw_${w}`], "", true);
      put(`ind.breadth_${w}`, `Share of its companies up over ${w}`, s[`breadth_${w}`], "", true);
    }
    put("ind.vol_1y", "Volatility, 1 year", s.vol_1y, "", true); put("ind.max_dd_1y", "Biggest fall, 1 year", s.max_dd_1y, "", true);
    put("ind.rsi14", "RSI (14 days)", pr.rsi14); put("ind.vs200", "Distance from the 200-day average", pr.vs200, "", true); put("ind.from_high", "Distance from the 52-week high", pr.from_high, "", true);
    put("val.pe", "P/E (trailing)", f.pe, "x"); put("val.fwd_pe", "Forward P/E", fw.fwd_pe, "x"); put("val.ev_ebitda", "EV/EBITDA", f.ev_ebitda, "x");
    put("val.ps", "Price/sales", f.ps, "x"); put("val.pb", "Price/book", f.pb, "x"); put("val.div_yield", "Dividend yield", f.div_yield, "", true);
    put("val.pe_vs_hist", "P/E against its own 5-year median", f.pe_vs_hist, "", true);
    put("est.rev30", "EPS estimate revisions, 30 days", fw.rev30, "", true); put("est.rev90", "EPS estimate revisions, 90 days", fw.rev90, "", true);
    put("est.breadth", "Revision breadth (up minus down, share)", fw.breadth, "", true); put("est.ntm_eps_growth", "Expected EPS growth, next 12 months", fw.ntm_eps_growth, "", true);
    put("est.fy1_eps_growth", "Expected EPS growth, this fiscal year", fw.fy1_eps_growth, "", true);
    put("q.op_margin", "Operating margin", f.op_margin, "", true); put("q.net_margin", "Net margin", f.net_margin, "", true); put("q.fcf_margin", "Free-cash margin", f.fcf_margin, "", true);
    put("q.nd_ebitda", "Net debt / EBITDA", f.nd_ebitda, "x"); put("q.roic", "Return on invested capital", f.roic, "", true); put("q.int_cover", "Interest cover", f.int_cover, "x");
    put("pos.short", "Short interest (cap-weighted share of float)", pos.short?.capw, "", true); put("pos.insider_sales_vs_norm", "Insider selling against normal", pos.insiders?.sales_vs_norm, "x");
    put("sent.7d", "News sentiment, 7 days (-1 to 1)", rec?.research?.sentiment?.last_7d); put("sent.30d", "News sentiment, 30 days (-1 to 1)", rec?.research?.sentiment?.last_30d);
    put("credit.hy_3m", "High-yield bonds against Treasuries, 3 months", d.credit?.hy_vs_treasuries_3m, "", true);
    for (const r of rec?.macro?.rows || []) if (r?.id) put(`macro.${r.id}`, r.label || r.key || r.id, r.value, r.unit || "");
    const top = (d.constituents || []).filter((c) => c?.symbol).sort((a, b) => num(b.weight) - num(a.weight)).slice(0, 15);
    for (const c of top) {
      const k = `co.${c.symbol}`, nm = trim(c.name || c.symbol, 40);
      put(`${k}.px`, `${c.symbol} (${nm}) share price`, c.px, "$"); put(`${k}.ret_3M`, `${c.symbol} 3M return`, c.ret_3M, "", true);
      put(`${k}.fwd_pe`, `${c.symbol} forward P/E`, c.fwd_pe, "x"); put(`${k}.rev30`, `${c.symbol} EPS revisions, 30 days`, c.rev30, "", true);
    }
    return out;
  }
  const fmtV = (m) => (m ? `${m.unit === "$" ? "$" : ""}${m.value}${m.unit && m.unit !== "$" ? (m.unit === "%" ? "%" : ` ${m.unit}`) : ""}` : "n/a");
  const menuText = (M) => Object.entries(M).map(([k, m]) => `${k} | ${m.label}: ${fmtV(m)}`).join("\n");

  // ------------------------------------------------------------------ pulling the claims out, once per analysis
  /** The analysis as the reader sees it, cut to what its claims live in (the lead's work and the reports' headlines). */
  function analysisText(rec, outlook) {
    const res = rec?.agent?.result || {}, R = (k) => Object.entries(rec?.reports || {}).find(([key]) => key.endsWith("--" + k))?.[1]?.result || null;
    const L = [];
    const add = (h, t, k = 1200) => { t = trim(t, k); if (t) L.push(`[${h}] ${t}`); };
    add("verdict", res.headline, 600); add("verdict", res.summary, 1500); add("verdict", res.thesis, 2500);
    if (res.opportunity) add("verdict", `Opportunity: ${res.opportunity.verdict || ""}. ${res.opportunity.headline || ""} ${res.opportunity.why || ""}`, 1500);
    for (const x of (res.drivers || []).slice(0, 8)) add("drivers", `${x.title}: ${x.direction || ""}, ${x.horizon || ""}. ${x.text}`, 700);
    for (const x of (res.debates || []).slice(0, 6)) add("debates", `${x.question} Bull: ${x.bull} Bear: ${x.bear} ${x.lean ? `Leans ${x.lean}.` : ""}`, 900);
    for (const k of ["bull", "base", "bear"]) { const x = res.scenarios?.[k]; if (x) add("scenarios", `${k} (${x.probability ?? "?"}%): ${x.narrative} Triggers: ${(x.triggers || []).join("; ")}`, 1000); }
    const oc = outlook?.calls || {};
    for (const h of HZ) { const x = oc[h]; if (x) add(`calls ${h}`, `${x.call}. ${x.why || ""} For: ${(x.for || []).join("; ")} Against: ${(x.against || []).join("; ")} Flips if: ${x.flips_it || ""}`, 2000);
      else if (res.horizons?.[h]) { const y = res.horizons[h]; add(`calls ${h}`, `${y.call}. ${y.drivers || y.why || ""} ${y.wrong_if || y.what_would_make_it_wrong || ""}`, 1200); } }
    for (const x of res.change_mind || []) add("change of view", x, 400);
    for (const x of (res.watch || []).slice(0, 10)) add("watch", x, 300);
    for (const x of (res.risks || []).slice(0, 8)) add("risks", x?.text || x, 300);
    for (const x of (res.catalysts || []).slice(0, 8)) add("catalysts", x?.text || x, 300);
    const m = R("macro"); if (m) add("macro", `${m.regime || ""}: ${m.headline || ""} ${m.summary || ""} Flips if: ${typeof m.flip === "string" ? m.flip : JSON.stringify(m.flip || "")}`, 1500);
    const k = R("kpi"); if (k) add("cycle", `${k.cycle_position || ""}: ${k.cycle_text || ""} ${k.summary || ""}`, 1200);
    const t = R("trade"); if (t?.verdict) add("trade", typeof t.verdict === "string" ? t.verdict : `${t.verdict.rating || t.verdict.stance || ""}: ${t.verdict.summary || t.verdict.headline || ""}`, 800);
    const g = R("regverdict"); if (g) add("regulation", `${g.stance || ""} (${g.intensity || ""}): ${g.headline || ""} ${g.summary || ""}`, 1000);
    const w = R("world"); for (const x of (w?.dives || []).slice(0, 5)) add("world", `${x.title || x.situation || ""}: ${x.stance || x.impact || ""} ${x.summary || x.now || ""}`, 500);
    return L.join("\n");
  }
  function extractPrompt(name, rec, M, today, outlook) {
    return `You keep an investment analysis of the US "${name}" industry accurate without rewriting it. Today is ${today}. Below are the analysis (each line tagged with where it comes from) and every number code refreshes each day, by key.

Pull out:
1. "claims": the 12-30 judgments the analysis rests on: each window's call and what it hinges on, the drivers, the scenarios' triggers, where the debates lean, the macro, trade and regulatory reads, the cycle, valuation and estimates, and every "change of view" condition. For each, the condition that would BREAK it, written as a test on ONE key from the list, in the list's units ("breaks": {"key", "op": "above" | "below", "value"}). Use the analysis's own lines where it gives them (e.g. "gold below $3,500" -> {"key": "macro.I17", "op": "below", "value": 3500}); otherwise set the line where the claim would plainly stop holding. The test must NOT already be true today (check the list). When no listed number can test a claim (an event, a ruling, a company's guidance), set "breaks": null and say in "breaks_text" what would break it.
2. "figures": up to 30 current-state numbers the text quotes that a listed key measures (a level, a yield, a multiple, a return): the exact characters as written ("quote", 4-60 characters, copied exactly, e.g. "gold is $3,804" or "P/E is 11.5"), the key, and the number as written in the list's units ("value"). Skip numbers that describe the past or a forecast.

Rules: use only keys from the list; copy quotes exactly; one sentence per claim, in plain words, as the analysis makes it; "side" is which way the claim leans for the industry; "window" is 1M, 3M, 6M or 12M when the claim is about one window, else "".

## THE ANALYSIS
${analysisText(rec, outlook)}

## THE NUMBERS CODE REFRESHES EVERY DAY (key | what it is: today's value)
${menuText(M)}

Reply with ONLY this JSON:
{"claims": [{"section": "${SECTIONS.join(" | ")}", "window": "1M | 3M | 6M | 12M | ", "side": "bull | bear", "claim": "one sentence", "breaks": {"key": "a key from the list", "op": "above | below", "value": 0} , "breaks_text": "one short sentence: what would prove it wrong", "dated": "YYYY-MM-DD when it hinges on a dated event, else empty"}],
 "figures": [{"quote": "exact text", "key": "a key from the list", "value": 0}]}`;
  }
  /** The extraction's answer, checked: only listed keys, tests not already broken, quotes kept as written. */
  function clean(raw, M, { today, made_for = null } = {}) {
    if (!raw || typeof raw !== "object") return null;
    const claims = [], figures = [], seen = new Set();
    for (const c of (Array.isArray(raw.claims) ? raw.claims : []).slice(0, 40)) {
      const text = trim(c?.claim, 400); if (!text || seen.has(text.toLowerCase())) continue; seen.add(text.toLowerCase());
      let t = c.breaks && typeof c.breaks === "object" ? { key: String(c.breaks.key || ""), op: c.breaks.op === "above" ? "above" : c.breaks.op === "below" ? "below" : "", value: num(c.breaks.value) } : null;
      if (t && (!M[t.key] || !t.op || !isNum(t.value))) t = null;
      // A test that is already true today isn't a test of what comes next.
      if (t && (t.op === "above" ? M[t.key].value > t.value : M[t.key].value < t.value)) t = null;
      claims.push({ id: "C" + (claims.length + 1), section: SECTIONS.includes(c.section) ? c.section : "verdict", window: HZ.includes(c.window) ? c.window : "",
        side: c.side === "bear" ? "bear" : "bull", claim: text, test: t ? { ...t, then: M[t.key].value, label: M[t.key].label, unit: M[t.key].unit } : null,
        breaks_text: trim(c.breaks_text, 300), dated: /^\d{4}-\d{2}-\d{2}$/.test(String(c.dated || "")) ? c.dated : "" });
    }
    const fq = new Set();
    for (const f of (Array.isArray(raw.figures) ? raw.figures : []).slice(0, 40)) {
      const quote = String(f?.quote || "").replace(/\s+/g, " ").trim(); if (quote.length < 4 || quote.length > 80 || fq.has(quote) || !M[f?.key] || !/\d/.test(quote)) continue;
      fq.add(quote); figures.push({ quote, key: f.key, then: isNum(num(f.value)) ? num(f.value) : M[f.key].value, label: M[f.key].label, unit: M[f.key].unit });
    }
    if (!claims.length) return null;
    return { v: V, made_on: today || null, made_for, claims, figures };
  }

  // ------------------------------------------------------------------ every day: what still holds
  /** One claim against today: broken (its line is crossed), weakening (most of the way there), holding, or untested. */
  function checkOne(c, M) {
    const t = c.test; if (!t) return { status: "untested" };
    const m = M[t.key]; if (!m) return { status: "untested", why: "the number isn't available today" };
    const now = m.value, crossed = t.op === "above" ? now > t.value : now < t.value;
    if (crossed) return { status: "broken", now };
    const gap0 = Math.abs(t.then - t.value), gap = Math.abs(now - t.value), toward = t.op === "above" ? now > t.then : now < t.then;
    const used = gap0 > 0 ? 1 - gap / gap0 : 0;
    return { status: toward && used >= 0.6 ? "weakening" : "holding", now, used: r2(Math.max(0, used), 2) };
  }
  /** The industry's code starting point for each window, on the calls' -3..+3 scale, from the chance it ends higher. */
  function indStart(facts) {
    const out = {};
    for (const f of facts || []) {
      const ps = [num(f?.anchor?.abs?.prob_up), num(f?.like?.pos), num(f?.base_up)].filter(isNum);
      if (ps.length) out[f.h] = r2(Math.max(-3, Math.min(3, (ps.reduce((a, x) => a + x, 0) / ps.length / 100 - 0.5) * 10)), 2);
    }
    return out;
  }
  const levelOf = (s, fallbackSign) => { const sg = s > 0 ? 1 : s < 0 ? -1 : fallbackSign || 1, a = Math.abs(s); const k = a < 1.5 ? 1 : a < 2.5 ? 2 : 3; return LEVELS.find((l) => SIGN[l] === sg * k); };
  /**
   * Each window's call by today's numbers. outlook: the calls on the page; base: {start, date, call_date} from the day
   * the claims were first checked; startNow: indStart(today's facts); rows: today's claim checks.
   */
  function liveCalls(outlook, base, startNow, claims, rows) {
    const out = {};
    for (const h of HZ) {
      const x = outlook?.calls?.[h]; if (!x || !SIGN[x.call]) continue;
      // Code's part moves the call at most one notch, and broken claims at most one more.
      const s0 = num(base?.start?.[h]), s1 = num(startNow?.[h]), code = isNum(s0) && isNum(s1) ? r2(Math.max(-1, Math.min(1, s1 - s0)), 2) : 0;
      const broke = (claims || []).filter((c) => c.window === h && rows?.[c.id]?.status === "broken");
      const claim = r2(Math.max(-1, Math.min(1, broke.reduce((a, c) => a + (c.side === "bull" ? -0.5 : 0.5), 0))), 2);
      const score = SIGN[x.call] + code + claim, now = levelOf(score, Math.sign(SIGN[x.call]));
      out[h] = { then: x.call, now, changed: now !== x.call, score: r2(score, 2), code, claim, broken: broke.map((c) => c.id), start_then: isNum(s0) ? s0 : null, start_now: isNum(s1) ? s1 : null };
    }
    return out;
  }
  /**
   * Today's check of the whole analysis. cl: the saved claims ({claims, figures, base?}); M: metrics(rec) today;
   * outlook: the calls on the page; facts: Brain.horizonFacts(doc, today). Returns cl with base set the first time and
   * a fresh status: {date, rows, figures, calls, counts}; the last 30 days' counts are kept in status.trail.
   */
  function check(cl, M, { today, outlook = null, facts = [] } = {}) {
    // With no claims pulled out (the free daily check), it still keeps each call by today's numbers.
    cl = cl || { v: V, made_on: null, made_for: null, claims: [], figures: [] };
    const startNow = indStart(facts);
    const base = cl.base && cl.base.call_date === (outlook?.date || null) ? cl.base : { start: startNow, date: today, call_date: outlook?.date || null };
    const rows = Object.fromEntries(cl.claims.map((c) => [c.id, checkOne(c, M)]));
    const prev = cl.status?.rows || {};
    for (const [id, r] of Object.entries(rows)) { const p = prev[id]; r.since = p && p.status === r.status ? p.since || cl.status?.date || today : today; }
    const figures = (cl.figures || []).map((f) => { const m = M[f.key]; const now = m ? m.value : null;
      const moved = isNum(now) && isNum(f.then) ? (f.unit === "%" ? Math.abs(now - f.then) >= 0.1 : f.then !== 0 && Math.abs(now / f.then - 1) >= 0.01) : false;
      return { quote: f.quote, key: f.key, then: f.then, now, unit: f.unit, moved }; });
    const counts = { holding: 0, weakening: 0, broken: 0, untested: 0 }; for (const r of Object.values(rows)) counts[r.status]++;
    const calls = outlook ? liveCalls(outlook, base, startNow, cl.claims, rows) : {};
    const trail = [...(cl.status?.trail || []).filter((t) => t.date !== today), { date: today, ...counts, moved: Object.values(calls).filter((c) => c.changed).length }].slice(-30);
    return { ...cl, base, status: { date: today, rows, figures, calls, counts, trail } };
  }
  /** Whether the saved claims belong to this analysis (they're pulled out again when the analysis or its calls change). */
  const fingerprint = (rec, outlook) => { const res = rec?.agent?.result || {}; return `${res.daily?.date || rec?.agent?.as_of || ""}|${outlook?.date || ""}|${String(res.headline || "").slice(0, 40)}`; };
  const current = (cl, rec, outlook) => !!(cl?.v === V && cl.claims?.length && cl.made_for === fingerprint(rec, outlook));

  /** A short plain read of the day's check, for the page and the job's log. */
  function summary(st) {
    if (!st) return "";
    const c = st.counts || {}, moved = Object.entries(st.calls || {}).filter(([, x]) => x.changed).map(([h, x]) => `${h} ${x.then} → ${x.now}`);
    return `${c.holding || 0} holding, ${c.weakening || 0} weakening, ${c.broken || 0} broken${c.untested ? `, ${c.untested} not testable by numbers` : ""}${moved.length ? `; by today's numbers ${moved.join(", ")}` : "; every call stands"}.`;
  }

  const Claims = { V, LEVELS, SIGN, SECTIONS, metrics, menuText, fmtV, analysisText, extractPrompt, clean, checkOne, indStart, levelOf, liveCalls, check, fingerprint, current, summary };
  if (typeof module !== "undefined" && module.exports) module.exports = Claims;
  else root.Claims = Claims;
})(typeof window !== "undefined" ? window : globalThis);
