/**
 * PfSwap: what to do with each holding, what to replace it with, and the two side by side.
 *
 * 1. screenPool: the screener's whole US ETF list (GitHub's daily build) ranked for the investor's goals and every
 *    industry report's call, so the portfolio analysis looks past the funds that happen to hold its target companies.
 *    It keeps the best overall, the best for each sector the target holds, and the funds most like each fund held
 *    today. Those join the analysis's candidates and are measured like every other (holdings, prices, views).
 * 2. shortlist: for one holding, the measured candidates that could take its place: alike in what they own (its
 *    role), better on the runs' view, quality, cost and the goals, with the recommended mix's funds first among equals.
 * 3. sideOf / sideRows: the numbers for a holding and a replacement, row by row, with which side is better.
 * 4. swapText / swapPrompt / swapClean: the portfolio manager's review. Code gives each holding its candidates
 *    ([R1a], [R1b], ...); Claude picks the action, the replacement and says why in a few sentences.
 * Pure functions; the page fetches and asks. ETFs only.
 */
(function (root) {
  "use strict";
  const n = (x) => (x === null || x === undefined || x === "" ? NaN : Number(x));
  const isNum = (x) => typeof x === "number" && Number.isFinite(x);
  const pc = (x, d = 1) => (isNum(x) ? `${x >= 0 ? "+" : ""}${(x * 100).toFixed(d)}%` : "n/a");
  const pp = (x, d = 1) => (isNum(x) ? `${(x * 100).toFixed(d)}%` : "n/a");
  const P = (s, k) => s?.periods?.find((q) => q.k === k);

  /** Percentile ranks (0..1) of a list of values; blanks get the middle. hi: true when bigger is better. */
  function ranks(vals, hi = true) {
    const idx = vals.map((v, i) => [v, i]).filter(([v]) => isNum(v)).sort((a, b) => (hi ? a[0] - b[0] : b[0] - a[0]));
    const out = vals.map(() => 0.5), m = idx.length;
    // Ties share the middle of their places, so equal values score the same.
    for (let a = 0; a < m;) { let b = a; while (b + 1 < m && idx[b + 1][0] === idx[a][0]) b++; const r = m > 1 ? (a + b) / 2 / (m - 1) : 0.5; for (let k = a; k <= b; k++) out[idx[k][1]] = r; a = b + 1; }
    return out;
  }
  const cos = (a, b) => { let d = 0, x = 0, y = 0; for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) { const u = n(a?.[k]) || 0, v = n(b?.[k]) || 0; d += u * v; x += u * u; y += v * v; } return x > 0 && y > 0 ? d / Math.sqrt(x * y) : 0; };

  // ------------------------------------------------------------------ 1. the screener's ETFs, ranked for the goals
  /** Each sector's 12-month view from the industry rows (EtfStrat.conviction rows: name, sector, mkt, z, exp12), weighted by market weight. */
  function sectorViews(rows) {
    const s = {};
    for (const r of rows || []) { if (!r?.sector) continue; const w = n(r.mkt) > 0 ? n(r.mkt) : 0.001, x = (s[r.sector] ||= { e: 0, ew: 0, z: 0, zw: 0, n: 0 }); x.n++;
      if (isNum(n(r.exp12))) { x.e += w * n(r.exp12); x.ew += w; } if (isNum(n(r.z))) { x.z += w * n(r.z); x.zw += w; } }
    return Object.fromEntries(Object.entries(s).map(([k, x]) => [k, { exp: x.ew ? x.e / x.ew : NaN, z: x.zw ? x.z / x.zw : NaN, n: x.n }]));
  }
  /** A fund's view through its sector weights (sw: {sector: percent}). */
  function fundView(sw, views) {
    let e = 0, ew = 0, z = 0, zw = 0;
    for (const [k, v] of Object.entries(sw || {})) { const w = n(v) / 100, x = views[k]; if (!(w > 0) || !x) continue; if (isNum(x.exp)) { e += w * x.exp; ew += w; } if (isNum(x.z)) { z += w * x.z; zw += w; } }
    return { exp: ew > 0.3 ? e / ew : NaN, z: zw > 0.3 ? z / zw : NaN, cover: ew };
  }
  const SKIP_CAT = /^(Trading|Allocation|Bond|Commodities)/, INTL_CAT = /^(International stock|Emerging markets|Global stock)$/;
  const INCOME_NAME = /dividend|income|yield|aristocrat/i;
  /** Why a screener row can't be a candidate for this goal (null when it can). */
  function ineligible(o, goal, { isBroad = () => false, today = null } = {}) {
    if (o?.t !== "etf") return "not an ETF";
    if (SKIP_CAT.test(o.cat || "")) return o.cat;
    if (INTL_CAT.test(o.cat || "") && !goal?.intl) return "outside the US";
    if (o.rg && n(o.rg.us) < 70 && !goal?.intl) return "mostly outside the US";
    if (!(n(o.mc) >= 1e8)) return "under $100M in assets";
    if (isNum(n(o.av)) && n(o.av) < 10000) return "thinly traded";
    if (isNum(n(o.age)) && n(o.age) < 1) return "under a year old";
    if (isNum(n(goal?.maxCost)) && isNum(n(o.er)) && n(o.er) > n(goal.maxCost) + 1e-9) return "costs more than your limit";
    if ((goal?.excludeSyms || []).includes(o.s)) return "excluded";
    if (isBroad(o.s, { name: o.n })) return "a broad-market index fund";
    const top = Math.max(0, ...Object.values(o.sw || {}).map(n).filter(isNum));
    const income = !!goal?.divOk && INCOME_NAME.test(o.n || "");
    if (top < 45 && !/^Real estate/.test(o.cat || "") && !income && !(goal?.intl && INTL_CAT.test(o.cat || ""))) return "spread across the whole market";
    return null;
  }
  /**
   * The screener's ETFs ranked for this goal. rows: screener rows; views: sectorViews(rows); goal (EtfRec goal);
   * sectors: [sector names the target holds]; gaps: {sector: target - today (share)}; held: [screener rows of funds held];
   * similar(row, rows, n) -> [{o, sim}] (Screener.similar); skip: Set of symbols already candidates.
   * Returns [{symbol, via, score, row}], best first: the top k overall, then the best few per target sector, then the
   * funds most like each held fund, at most max in all.
   */
  function screenPool(rows, { views = {}, goal = {}, sectors = [], gaps = {}, held = [], similar = null, skip = new Set(), isBroad, k = 30, perSector = 3, perHeld = 5, max = 60 } = {}) {
    const el = (rows || []).filter((o) => !ineligible(o, goal, { isBroad }));
    if (!el.length) return [];
    const fv = el.map((o) => fundView(o.sw, views));
    const R = {
      view: ranks(fv.map((x) => x.exp)), conv: ranks(fv.map((x) => x.z)), sharpe: ranks(el.map((o) => n(o.sh3))), dd: ranks(el.map((o) => n(o.dd))),
      cost: ranks(el.map((o) => n(o.er)), false), size: ranks(el.map((o) => (n(o.mc) > 0 ? Math.log10(n(o.mc)) : NaN))), yld: ranks(el.map((o) => n(o.y))), vol: ranks(el.map((o) => n(o.v3)), false),
      r3: ranks(el.map((o) => n(o.r?.["3Y"]))),
      gap: ranks(el.map((o) => { let s = 0; for (const [k2, v] of Object.entries(o.sw || {})) s += (n(v) / 100) * Math.max(0, n(gaps[k2]) || 0); return s; })),
    };
    const yb = n(goal.yieldBonus) || 0, f = goal.focus, ceil = n(goal.vol);
    const scored = el.map((o, i) => {
      let s = 0.3 * R.view[i] + 0.15 * R.conv[i] + 0.18 * R.sharpe[i] + 0.1 * R.dd[i] + 0.1 * R.cost[i] + 0.07 * R.size[i] + 0.1 * R.r3[i];
      if (yb > 0 || f === "income") s += 0.25 * Math.max(yb, f === "income" ? 0.8 : 0) * R.yld[i];
      if (f === "risk") s += 0.15 * R.vol[i] + 0.05 * R.dd[i];
      if (f === "gaps") s += 0.2 * R.gap[i];
      if (f === "gems") s += 0.1 * R.view[i];
      if (isNum(ceil) && isNum(n(el[i].v3)) && n(el[i].v3) > ceil * 1.15) s -= 0.15;
      return { o, i, score: Math.round(s * 1000) / 10, view: fv[i] };
    }).sort((a, b) => b.score - a.score);
    const out = [], have = new Set(), add = (x, via) => { if (out.length >= max || have.has(x.o.s) || skip.has(x.o.s)) return; have.add(x.o.s); out.push({ symbol: x.o.s, via, score: x.score, row: x.o, view: x.view }); };
    for (const x of scored.slice(0, k)) add(x, `the screener: one of the best-ranked ETFs for your goals (score ${Math.round(x.score)})`);
    for (const sec of sectors) for (const x of scored.filter((y) => n(y.o.sw?.[sec]) >= 45).slice(0, perSector)) add(x, `the screener: one of the best ${sec} funds for your goals`);
    if (similar) { const by = new Map(scored.map((x) => [x.o.s, x]));
      for (const h of held) for (const m of similar(h, el, perHeld * 4).filter((m) => by.has(m.o.s)).sort((a, b) => b.sim + by.get(b.o.s).score / 4 - (a.sim + by.get(a.o.s).score / 4)).slice(0, perHeld)) add(by.get(m.o.s), `the screener: ${m.sim}% like ${h.s}, which you hold`); }
    return out;
  }

  // ------------------------------------------------------------------ 2. one holding's replacements
  /**
   * The measured candidates that could take one holding's place. h: a PfDeep.holdings row; vec: its {ind, cos};
   * cands: the analysis's candidates (vec, mu, quality, expense, yield, stats, isBond); inMix: Map(symbol -> weight in the
   * recommended mix); overlap(a, b): company overlap. Returns up to k [{symbol, role, overlap, score, inMix}].
   */
  function shortlist(h, cands, { vec = null, inMix = new Map(), goal = {}, isBroad = () => false, overlap = () => NaN, k = 8 } = {}) {
    const bond = h?.type === "bond";
    const pool = (cands || []).filter((c) => c && c.symbol !== h.ticker && !!c.isBond === bond && !isBroad(c.symbol, c.info) && (bond || c.vec?.ind));
    if (!pool.length) return [];
    // A broad index fund can go to any industry fund (alike in what it owns still ranks first); no vector, any fund.
    const none = !vec || !Object.keys(vec.ind || {}).length, any = !!h.broad || none;
    const role = pool.map((c) => (bond ? 1 - Math.min(1, Math.abs((n(c.e?.duration) || 0) - (n(h.duration) || 0)) / 8) : none ? 0.5 : cos(vec.ind, c.vec.ind)));
    const R = { mu: ranks(pool.map((c) => n(c.mu))), q: ranks(pool.map((c) => n(c.quality))), cost: ranks(pool.map((c) => n(c.expense)), false), yld: ranks(pool.map((c) => n(c.yield))),
      vol: ranks(pool.map((c) => n(c.stats?.risk?.vol)), false), dd: ranks(pool.map((c) => n(c.stats?.drawdown?.depth))) };
    const yb = n(goal.yieldBonus) || 0, f = goal.focus;
    const out = pool.map((c, i) => {
      let s = 40 * role[i] + 20 * R.q[i] + 18 * R.mu[i] + 7 * R.cost[i] + 5 * R.dd[i] + (inMix.get(c.symbol) > 0 ? 10 : 0);
      if (yb > 0 || f === "income") s += 8 * Math.max(yb, f === "income" ? 0.8 : 0) * R.yld[i];
      if (f === "risk") s += 6 * R.vol[i];
      return { symbol: c.symbol, role: Math.round(role[i] * 100) / 100, overlap: vec?.cos && c.vec?.cos ? Math.round(overlap(vec.cos, c.vec.cos) * 100) / 100 : null, score: Math.round(s * 10) / 10, inMix: inMix.get(c.symbol) || 0 };
    }).filter((x) => any || bond || x.role >= 0.15);
    return out.sort((a, b) => b.score - a.score).slice(0, k);
  }

  // ------------------------------------------------------------------ 3. side by side
  /**
   * The numbers one side of a comparison shows. x: a holding row (PfDeep.holdings) or a candidate (with info, vec, stats);
   * byRow: Map(industry -> row with call12, exp12, z). Small and JSON-safe, kept with the analysis.
   */
  function sideOf(x, byRow = new Map()) {
    if (!x) return null;
    const s = x.stats, ind = x.industries?.length ? x.industries.map((g) => [g.name, g.weight]) : Object.entries(x.vec?.ind || {}).filter(([k]) => !k.startsWith("(")).sort((a, b) => b[1] - a[1]).slice(0, 5);
    let zs = 0, zw = 0; for (const [nm, w] of Object.entries(x.vec?.ind || {})) { const r = byRow.get(nm); if (r && isNum(n(r.z))) { zs += w * n(r.z); zw += w; } }
    const conv = isNum(x.conviction) ? x.conviction : zw ? zs / zw : NaN;
    const r3 = (v) => (isNum(v) ? Math.round(v * 10000) / 10000 : null);
    return { symbol: x.ticker || x.symbol, name: x.name || x.info?.name || "", type: x.type || (x.isBond ? "bond" : "fund"),
      ret: Object.fromEntries(["1Y", "3Y", "5Y"].map((k) => [k, r3(P(s, k)?.ret)])), spy: Object.fromEntries(["1Y", "3Y", "5Y"].map((k) => [k, r3(P(s, k)?.spy)])),
      vol: r3(s?.risk?.vol), beta: r3(s?.risk?.beta), sharpe: r3(s?.risk?.sharpe), dd: r3(s?.drawdown?.depth), fromHigh: r3(s?.drawdown?.from_high),
      expense: r3(n(x.expense)), yield: r3(n(x.yield)), mu: r3(n(x.mu)), conviction: r3(conv), quality: isNum(n(x.quality)) ? Math.round(n(x.quality)) : null,
      aum: n(x.info?.assetsUnderManagement) > 0 ? n(x.info.assetsUnderManagement) : null,
      industries: ind.slice(0, 4).map(([nm, w]) => { const r = byRow.get(nm) || {}; return { name: nm, w: r3(w), call12: r.call12 || null, exp12: isNum(n(r.exp12)) ? Math.round(n(r.exp12) * 10) / 10 : null }; }) };
  }
  /** The rows of a side-by-side table: [{key, label, a, b, better: "a" | "b" | null, kind}]. kind: "ret" | "pct" | "num" | "usd". */
  function sideRows(a, b) {
    if (!a || !b) return [];
    const row = (key, label, x, y, kind, hi = true, tol = 0) => { let better = null; if (isNum(x) && isNum(y) && Math.abs(x - y) > tol) better = (x > y) === hi ? "a" : "b"; return { key, label, a: isNum(x) ? x : null, b: isNum(y) ? y : null, better, kind }; };
    return [
      row("r1", "1 year", a.ret?.["1Y"], b.ret?.["1Y"], "ret", true, 0.005), row("r3", "3 years, a year", a.ret?.["3Y"], b.ret?.["3Y"], "ret", true, 0.003), row("r5", "5 years, a year", a.ret?.["5Y"], b.ret?.["5Y"], "ret", true, 0.003),
      row("mu", "Expected next year (our view)", a.mu, b.mu, "ret", true, 0.003), row("cv", "Our industry calls (score; above 0 is favored)", a.conviction, b.conviction, "num", true, 0.05),
      row("vol", "Volatility", a.vol, b.vol, "pct", false, 0.005), row("dd", "Worst drop", a.dd, b.dd, "ret", true, 0.01), row("sh", "Return per unit of risk (Sharpe)", a.sharpe, b.sharpe, "num", true, 0.05),
      row("beta", "Beta to the S&P 500", a.beta, b.beta, "num", false, 0.05), row("er", "Yearly cost", a.expense, b.expense, "pct2", false, 0.0002), row("y", "Yield", a.yield, b.yield, "pct", true, 0.002),
      row("q", "Fund quality (0-100)", a.quality, b.quality, "num0", true, 2), row("aum", "Assets", a.aum, b.aum, "usd", true, 0),
    ].filter((r) => r.a !== null || r.b !== null);
  }

  // ------------------------------------------------------------------ 4. the portfolio manager's review
  const LET = "abcdefghij";
  /**
   * The facts for the review: the holdings' own lines (PfDeep.holdText, [H#]) are passed in; this adds each holding's
   * candidates as [R<i><letter>] lines. lists: [[shortlist rows] per holding]; side: {symbol: sideOf}; via: {symbol: how it was found}.
   * Returns {text, idSym: {id: symbol}}.
   */
  function swapText(holdings, lists, side, { via = {} } = {}) {
    const L = [], idSym = {};
    (holdings || []).forEach((h, i) => {
      const list = lists?.[i] || []; if (!list.length) return;
      L.push(`Candidates to replace or add to [H${i + 1}] ${h.ticker}:`);
      list.forEach((c, j) => { const id = `R${i + 1}${LET[j]}`, s = side?.[c.symbol]; idSym[id] = c.symbol; if (!s) return;
        L.push(`[${id}] ${c.symbol} ${String(s.name || "").slice(0, 60)} (${c.inMix > 0 ? `in the recommended mix at ${pp(c.inMix)}` : "not in the recommended mix"}; ${isNum(c.role) ? `${Math.round(c.role * 100)}% alike in industries` : ""}${isNum(c.overlap) ? `, ${Math.round(c.overlap * 100)}% of companies shared with ${h.ticker}` : ""}${via[c.symbol] ? `; found as ${via[c.symbol]}` : ""}): 1Y ${pc(s.ret["1Y"])} vs S&P 500 ${pc(s.spy["1Y"])}, 3Y ${pc(s.ret["3Y"])}/yr vs ${pc(s.spy["3Y"])}, 5Y ${pc(s.ret["5Y"])}/yr vs ${pc(s.spy["5Y"])}; vol ${pp(s.vol, 0)}, worst drawdown ${pc(s.dd)}, Sharpe ${isNum(s.sharpe) ? s.sharpe.toFixed(2) : "n/a"}; cost ${pp(s.expense, 2)}, yield ${pp(s.yield, 2)}; expected ${pp(s.mu)} a year; quality ${isNum(s.quality) ? s.quality + "/100" : "n/a"}; the runs' conviction on its industries ${isNum(s.conviction) ? (s.conviction > 0 ? "+" : "") + s.conviction.toFixed(2) : "n/a"} (${s.industries.slice(0, 3).map((g) => `${g.name} ${pp(g.w, 0)}, 12M ${g.call12 || "n/a"}${isNum(g.exp12) ? `, expected ${g.exp12}%` : ""}`).join("; ")}).`); });
    });
    return { text: L.join("\n"), idSym };
  }
  function goalLine(goal) {
    return [`objective ${goal.objectiveLabel || goal.label || goal.type}`, goal.tierLabel ? `risk ${goal.tierLabel}${isNum(n(goal.risk)) ? ` (${goal.risk}/100)` : ""}` : "", `horizon ${goal.horizonLabel || goal.horizon}`,
      goal.incomeLabel ? `income: ${goal.incomeLabel}` : "", goal.focusLabel ? `focus: ${goal.focusLabel}` : "", isNum(n(goal.vol)) ? `volatility ceiling ${pp(goal.vol, 0)}` : "",
      isNum(n(goal.maxCost)) ? `cost limit ${pp(goal.maxCost, 2)} a year` : "", goal.intl ? "international funds allowed" : "US funds only"].filter(Boolean).join("; ");
  }
  function swapPrompt(goal, facts) {
    return `You are the portfolio manager reviewing a client's current holdings one by one. The client's goals: ${goalLine(goal)}.

For each holding (H#), decide keep, add, trim, replace or sell, and say why with the numbers. Code has already flagged some; you may disagree only with evidence, except that broad-market index funds (SPY, VOO, IVV, VTI, IWM and the like) are always replaced by the recommended industry ETFs. Under each holding are the ETFs code found that could take its place or sit beside it (R# ids, e.g. [R1a], [R1b]); they were ranked from every US-listed ETF and every industry report's call for these goals. For trim, replace or sell, pick the best of that holding's own candidates for these goals and say what the money should buy; for keep or add, still name the strongest alternative in "also" if one is close. Judge the candidates on what matters for these goals, not on one number: what they own against the holding's role, the industry calls, the record, the risk, the cost and the yield.

Every claim cites ids like [H2], [R2b] or [X1]; use only ids below; never invent numbers. Plain English.

Facts:
${facts}

Return JSON only:
{"holdings": [{"id": "H#", "action": "keep | add | trim | replace | sell", "headline": "one sentence", "why": "2-3 sentences with numbers: its record, its industries' outlook, its role, its risk", "pick": "for trim, replace or sell: the R# of the best replacement among this holding's candidates, else ''", "also": ["up to 2 more R# of this holding's candidates worth a look"], "switch_why": "when there is a pick: 2-3 sentences comparing the holding and the pick directly, with numbers (what you gain, what you give up)", "target": "the holding's suggested share of the portfolio afterwards, as a number of percent (0 when sold)", "instead": "for trim, replace or sell: what to buy with the money, in one line, else ''"}]}
Cover every H#.`;
  }
  /** The review, checked: actions known, ids real, a pick only from that holding's own candidates (mapped to symbols). */
  function swapClean(x, ids, idSym = {}) {
    if (!x || typeof x !== "object") return null;
    const ok = new Set(ids), fix = (s) => String(s || "").replace(/\[([A-Z]{1,2}\d{1,3}[a-z]?)\]/g, (m, id) => (ok.has(id) ? m : "")).replace(/\s+([.,;])/g, "$1").trim(), A = ["keep", "add", "trim", "replace", "sell"];
    const idOf = (v) => String(v || "").replace(/[\[\]\s]/g, "");
    return (Array.isArray(x.holdings) ? x.holdings : []).map((h) => {
      const id = String(h?.id || ""), mine = (r) => { const t = idOf(r); return idSym[t] && t.startsWith("R" + id.slice(1)) && /^[a-j]$/.test(t.slice(id.length)) ? t : null; };
      const pick = mine(h?.pick), also = (Array.isArray(h?.also) ? h.also : []).map(mine).filter((r) => r && r !== pick).slice(0, 2), tg = n(String(h?.target ?? "").replace(/%/g, ""));
      const action = A.includes(String(h?.action).toLowerCase()) ? String(h.action).toLowerCase() : "keep";
      return { id, action, headline: fix(h?.headline), why: fix(h?.why), instead: fix(h?.instead), pick: pick ? idSym[pick] : "", pickId: pick || "", also: also.map((r) => idSym[r]),
        switch_why: pick ? fix(h?.switch_why) : "", target: isNum(tg) && tg >= 0 && tg <= 100 ? tg / 100 : null };
    }).filter((h) => ok.has(h.id));
  }

  const PfSwap = { ranks, sectorViews, fundView, ineligible, screenPool, shortlist, sideOf, sideRows, swapText, goalLine, swapPrompt, swapClean };
  if (typeof module !== "undefined" && module.exports) module.exports = PfSwap;
  else root.PfSwap = PfSwap;
})(typeof globalThis !== "undefined" ? globalThis : this);
