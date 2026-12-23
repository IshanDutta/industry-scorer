/**
 * Why a portfolio scores what it does (What to change → Your portfolio, and each version on New portfolio).
 *
 * The overall grade is a weighted average of its parts (risk against the goal, the industry mix against the target,
 * conviction, diversification, quality, income, cost, what the runs expect, fit with the goal). parts(A, key) gives
 * each part's points earned and lost (weight × score), the reason in plain words, and what would raise it, all from the
 * analysis's own numbers (cardDetail, the holdings, the track record, the other versions' grades). The strategist's
 * written reason for a part (the grade verdict's parts) replaces the code's where there is one. Code only.
 */
(function (root) {
  "use strict";
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const pc = (v, d = 1) => (isNum(v) ? `${(v * 100).toFixed(d)}%` : "—");
  const sg = (v, d = 1) => (isNum(v) ? `${v >= 0 ? "+" : ""}${v.toFixed(d)}%` : "—");
  const names = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  const LBL = { improved: "the fixed mix", recommended: "the best mix from scratch", conviction: "the high-conviction mix", simpler: "the simplest mix" };

  /** The reason a part has its letter, and what would raise it (code). k: the part's key; x: the part; A: the analysis. */
  function reason(k, x, A, key) {
    const D = A.cardDetail || {}, H = A.holdings || [], G = A.goalFull || {}, T = A.pf?.current?.track, isCur = key === "current";
    const better = Object.entries(A.grades || {}).filter(([v]) => v !== "current" && v !== key).map(([v, g]) => ({ v, p: g.parts?.[k] })).filter((o) => o.p && isNum(o.p.score)).sort((a, b) => b.p.score - a.p.score)[0];
    const alt = better && better.p.score > x.score + 5 ? ` ${LBL[better.v] ? LBL[better.v][0].toUpperCase() + LBL[better.v].slice(1) : "The recommended mix"} gets ${better.p.letter} here (${better.p.note}).` : "";
    if (!isCur) return { why: x.note ? `${x.label}: ${x.note}.` : "", lift: "" };
    const top = (arr, n, f) => (arr || []).slice(0, n).map(f);
    switch (k) {
      case "risk": {
        const ceil = G.vol, beta = T?.risk?.beta, dd = T?.drawdown?.depth, bonds = A.current?.bonds;
        const loud = H.filter((h) => isNum(h.stats?.risk?.vol)).sort((a, b) => b.weight * b.stats.risk.vol - a.weight * a.stats.risk.vol).slice(0, 2);
        return { why: `${x.note ? x.note[0].toUpperCase() + x.note.slice(1) : "Its volatility"}${isNum(beta) ? `, with a beta of ${beta.toFixed(2)} to the S&P 500` : ""}${isNum(dd) ? ` and a worst drop of ${pc(dd)} in five years` : ""}. ${isNum(bonds) && G.bonds ? `It holds ${pc(bonds, 0)} in bonds against the goal's ${pc(G.bonds[0], 0)}–${pc(G.bonds[1], 0)}, so nothing cushions the stocks.` : ""}${loud.length ? ` Most of the swing comes from ${names(loud.map((h) => `${h.ticker} (${pc(h.weight, 0)} of it, ${pc(h.stats.risk.vol, 0)} volatility)`))}.` : ""}`,
          lift: `Bring volatility under ${isNum(ceil) ? pc(ceil, 0) : "the ceiling"}: ${isNum(bonds) && G.bonds && bonds < G.bonds[0] ? `add bonds up to the goal's band and ` : ""}cut the most volatile holdings.${alt}` };
      }
      case "alignment": {
        const over = (D.gaps || []).filter((g) => g.gap > 0.01).slice(0, 3), under = (D.gaps || []).filter((g) => g.gap < -0.01).sort((a, b) => a.gap - b.gap).slice(0, 3);
        return { why: `${x.note ? x.note[0].toUpperCase() + x.note.slice(1) + "." : ""}${over.length ? ` The biggest overweights: ${names(over.map((g) => `${g.name} ${pc(g.got, 0)} against a ${pc(g.target, 0)} target`))}.` : ""}${under.length ? ` Missing or light: ${names(under.map((g) => `${g.name} ${pc(g.got, 0)} against ${pc(g.target, 0)}`))}.` : ""}`,
          lift: `Trim ${over.length ? names(over.map((g) => g.name)) : "the overweight industries"} and add ${under.length ? names(under.map((g) => g.name)) : "the industries the runs favor"}.${alt}` };
      }
      case "conviction": {
        const drag = (D.conviction || []).filter((c) => c.contrib < 0).sort((a, b) => a.contrib - b.contrib).slice(0, 3), help = (D.conviction || []).filter((c) => c.contrib > 0).sort((a, b) => b.contrib - a.contrib).slice(0, 2);
        return { why: `${x.note ? x.note[0].toUpperCase() + x.note.slice(1) + "." : ""}${drag.length ? ` Its biggest industries are ones the runs lean against: ${names(drag.map((c) => `${c.name} (${pc(c.got, 0)} of it, ${c.call12 || "—"}, ${sg(c.exp12)} expected)`))}.` : ""}${help.length ? ` Helping: ${names(help.map((c) => `${c.name} (${c.call12 || "—"})`))}.` : ""}`,
          lift: `Move money from ${drag.length ? names(drag.map((c) => c.name)) : "the industries the runs dislike"} into industries with positive conviction for this goal.${alt}` };
      }
      case "diversification": {
        const big = (D.stocks || []).slice(0, 2), pair = (D.pairs || [])[0];
        return { why: `${x.note ? x.note[0].toUpperCase() + x.note.slice(1) + "." : ""}${big.length ? ` ${names(big.map((s) => `${s.symbol} is ${pc(s.weight)}`))} of the portfolio once the funds are looked through.` : ""}${pair && pair.overlap > 0.2 ? ` ${pair.a} and ${pair.b} share ${pc(pair.overlap, 0)} of their stocks, so they count almost as one.` : ""}`,
          lift: `Cut the single-stock weights${pair && pair.overlap > 0.2 ? ` and one of ${pair.a} or ${pair.b}` : ""}, and spread across more industries.${alt}` };
      }
      case "quality": {
        const weak = (D.quality || []).filter((q) => isNum(q.score) && q.score < 55 && q.weight > 0.005).slice(0, 3), picks = (D.quality || []).filter((q) => q.pick).length;
        return { why: `${x.note ? x.note[0].toUpperCase() + x.note.slice(1) + "." : ""}${weak.length ? ` The weaker names it holds: ${names(weak.map((q) => `${q.symbol} (${q.score})`))}.` : ""}${picks ? ` ${picks} of its biggest companies are among the runs' picks.` : ""}`, lift: `Lean on funds that hold the runs' picks in each industry.${alt}` };
      }
      case "income": {
        const pay = H.filter((h) => isNum(h.yield)).sort((a, b) => b.yield - a.yield), t = G.yield;
        return { why: `${x.note ? x.note[0].toUpperCase() + x.note.slice(1) : "Its yield"}${isNum(t) ? ` against a ${pc(t)} target` : ""}.${pay.length ? ` ${pay[0].ticker} pays the most (${pc(pay[0].yield, 2)}); ${names(pay.slice(-2).map((h) => `${h.ticker} ${pc(h.yield, 2)}`))} pay little.` : ""}`, lift: `Add income: bonds and dividend funds.${alt}` };
      }
      case "cost": {
        const dear = H.filter((h) => isNum(h.expense)).sort((a, b) => b.expense - a.expense)[0];
        return { why: `${x.note ? x.note[0].toUpperCase() + x.note.slice(1) + "." : ""}${dear ? ` The dearest holding is ${dear.ticker} at ${pc(dear.expense, 2)} a year.` : ""}`, lift: x.score >= 85 ? "Already cheap: keep costs this low when changing it." : `Swap the dearest funds for cheaper ones that hold the same things.${alt}` };
      }
      case "expected": {
        const ex = (D.expected || []).slice().sort((a, b) => a.contrib - b.contrib), lo = ex.filter((e) => e.contrib < 0.001).slice(0, 2), hi = ex.slice(-2).reverse();
        return { why: `${x.note ? x.note[0].toUpperCase() + x.note.slice(1) + "." : ""}${hi.length ? ` Most of it comes from ${names(hi.map((e) => `${e.name} (${sg(e.exp12)})`))}.` : ""}${lo.length ? ` ${names(lo.map((e) => `${e.name} (${sg(e.exp12)})`))} add little or take away.` : ""}`, lift: `Hold more of the industries the runs expect most from over 12 months.${alt}` };
      }
      case "fit":
        return { why: `${x.note ? x.note[0].toUpperCase() + x.note.slice(1) + "." : ""}`, lift: `Bring the bonds into the goal's band.${alt}` };
      default:
        return { why: x.note || "", lift: alt.trim() };
    }
  }

  /**
   * Each part of a version's grade (key: "current" or a version), worst first by points lost, with its reason. W: the
   * written verdict ({parts: [{label, why, lift}]}), which replaces the code's text where it has a part.
   */
  function parts(A, key = "current", W = null) {
    const g = A?.grades?.[key]; if (!g?.parts) return null;
    const by = new Map((W?.parts || []).map((p) => [String(p.label || "").toLowerCase(), p]));
    const rows = Object.entries(g.parts).filter(([, x]) => isNum(x.score) && x.weight > 0).map(([k, x]) => {
      const r = reason(k, x, A, key), w = by.get(String(x.label).toLowerCase()), cur = key !== "current" ? A.grades.current?.parts?.[k] : null;
      return { key: k, label: x.label, letter: x.letter, score: x.score, weight: x.weight, earn: x.weight * x.score, lose: x.weight * (100 - x.score), note: x.note || "",
        why: w?.why || r.why, lift: w?.lift || r.lift, written: !!w, vs: cur && isNum(cur.score) ? { letter: cur.letter, score: cur.score, gain: x.weight * (x.score - cur.score) } : null };
    });
    rows.sort((a, b) => b.lose - a.lose);
    const total = rows.reduce((s, r) => s + r.weight, 0) || 1;
    return { score: g.score, letter: g.letter, lost: rows.reduce((s, r) => s + r.lose, 0) / total, rows };
  }

  /**
   * A holding against what replaces it, measure by measure: returns over 1, 3 and 5 years, volatility, worst drop,
   * Sharpe, cost, yield and the runs' expected return. a: {label, stats, expense, yield, mu}; b: the same for the
   * replacement. Each row says which is better (null when they're level or a number is missing); wins and gives list
   * where the replacement is better and where it gives something up.
   */
  function compare(a, b) {
    const P = (s, k) => s?.periods?.find((q) => q.k === k)?.ret;
    const M = [["1 year", (x) => P(x.stats, "1Y"), "up", "ret"], ["3 years, a year", (x) => P(x.stats, "3Y"), "up", "ret"], ["5 years, a year", (x) => P(x.stats, "5Y"), "up", "ret"],
      ["Volatility", (x) => x.stats?.risk?.vol, "down", "pct"], ["Worst drop", (x) => x.stats?.drawdown?.depth, "up", "ret"], ["Sharpe", (x) => x.stats?.risk?.sharpe, "up", "num"],
      ["Cost a year", (x) => x.expense, "down", "pct2"], ["Yield", (x) => x.yield, "up", "pct2"], ["Expected a year (the runs)", (x) => x.mu, "up", "pct"]];
    const TOL = { ret: 0.005, pct: 0.005, pct2: 0.0002, num: 0.05 };
    const rows = M.map(([label, f, dir, kind]) => { const va = f(a), vb = f(b); let better = null;
      if (isNum(va) && isNum(vb) && Math.abs(va - vb) > TOL[kind]) better = (dir === "up" ? vb > va : vb < va) ? "b" : "a";
      return { label, a: va, b: vb, kind, better }; }).filter((r) => isNum(r.a) || isNum(r.b));
    const short = { "1 year": "1-year return", "3 years, a year": "3-year return", "5 years, a year": "5-year return", Volatility: "volatility", "Worst drop": "worst drop", Sharpe: "risk-adjusted return", "Cost a year": "cost", Yield: "yield", "Expected a year (the runs)": "the runs' expected return" };
    const wins = rows.filter((r) => r.better === "b").map((r) => short[r.label]), gives = rows.filter((r) => r.better === "a").map((r) => short[r.label]);
    return { a: a.label, b: b.label, rows, wins, gives,
      line: wins.length || gives.length ? `${b.label} ${wins.length ? `is better on ${names(wins)}` : "is level on most measures"}${gives.length ? `; ${a.label} is better on ${names(gives)}` : ""}.` : "" };
  }
  /**
   * What replaces each current holding in a version: the ETF the holdings review names (its "instead"), else the code's
   * alternative. Gives {byHolding: Map ticker → symbol, byEtf: Map symbol → [tickers]}; only ETFs the version holds.
   */
  function replacements(A, key, review = []) {
    const sel = A.sels?.[key], held = new Set((A.cands || []).filter((c, i) => (sel?.w?.[i] || 0) > 0).map((c) => c.symbol));
    const byHolding = new Map(), byEtf = new Map(), rv = new Map((review || []).map((r) => [r.id, r]));
    (A.holdings || []).forEach((h, i) => { const r = rv.get(`H${i + 1}`), act = h.broad ? "replace" : r?.action || h.action;
      if (!["trim", "replace", "sell"].includes(act)) return;
      const named = [...String(r?.instead || "").matchAll(/\b([A-Z]{2,5})\b/g)].map((m) => m[1]).find((x) => held.has(x) && x !== h.ticker);
      const sym = named || (held.has(h.alternative?.symbol) ? h.alternative.symbol : null); if (!sym) return;
      byHolding.set(h.ticker, sym); byEtf.set(sym, [...(byEtf.get(sym) || []), h.ticker]); });
    return { byHolding, byEtf };
  }

  // ------------------------------------------------------------------ the full case for each switch
  // Lookups kept beside the analysis, never on it: the page saves analyses as JSON, where a Map comes back as {}.
  const RB = new WeakMap(), HB = new WeakMap(), memo = (M, A, f) => { let v = M.get(A); if (!v) M.set(A, (v = f())); return v; };
  const rowsBy = (A) => memo(RB, A, () => new Map((A.rows || []).map((r) => [r.name, r])));
  const heldBy = (A) => memo(HB, A, () => new Map([...(A.tgt?.held || []), ...(A.tgt?.avoided || [])].map((h) => [h.name, h])));
  /** Industry exposure of a holding (its top industries) or a candidate ETF (its look-through vector), as [[name, weight]]. */
  function exposure(x) {
    if (x?.vec?.ind) return Object.entries(x.vec.ind).filter(([k, w]) => !k.startsWith("(") && w > 0).sort((a, b) => b[1] - a[1]);
    return (x?.industries || []).filter((g) => g.weight > 0).map((g) => [g.name, g.weight]);
  }
  /**
   * What an exposure adds up to through the industry runs: the 12-month expectation and conviction, the chance of a
   * rise, the bull and bear moves, valuation against each industry's own history, quality and growth, the share in the
   * runs' target industries and in industries they avoid. Weighted over the covered part.
   */
  function profile(A, ex) {
    const rb = rowsBy(A), hb = heldBy(A); let cov = 0; const acc = {};
    const add = (k, v, w) => { if (isNum(v)) { acc[k] = (acc[k] || 0) + v * w; acc[k + "_w"] = (acc[k + "_w"] || 0) + w; } };
    let inT = 0, inAvoid = 0;
    for (const [name, w] of ex) { const r = rb.get(name), h = hb.get(name); if (!r && !h) continue; cov += w;
      if (h && !h.avoided && h.target > 0) inT += w; if (h?.avoided) inAvoid += w;
      add("exp12", r?.exp12, w); add("z", h?.z ?? r?.z, w); add("p_up", r?.p_up, w); add("pe_pct", r?.pe_pct, w); add("fwd_pe", r?.fwd_pe > 0 && r.fwd_pe < 200 ? r.fwd_pe : NaN, w);
      add("roe", r?.roe, w); add("opm", r?.opm, w); add("eps_growth", isNum(r?.eps_growth) && Math.abs(r.eps_growth) < 5 ? r.eps_growth : NaN, w); add("bull", r?.bull?.move, w); add("bear", r?.bear?.move, w); add("vol", r?.vol, w); }
    const g = (k) => (acc[k + "_w"] > 0 ? acc[k] / acc[k + "_w"] : NaN), tot = ex.reduce((a, [, w]) => a + w, 0) || 1;
    return { cov: cov / tot, inT: inT / tot, inAvoid: inAvoid / tot, exp12: g("exp12"), z: g("z"), p_up: g("p_up"), pe_pct: g("pe_pct"), fwd_pe: g("fwd_pe"), roe: g("roe"), opm: g("opm"), eps_growth: g("eps_growth"), bull: g("bull"), bear: g("bear"), vol: g("vol") };
  }
  const cosine = (a, b) => { const m = new Map(a); let d = 0, na = 0, nb = 0; for (const [, w] of a) na += w * w; for (const [k, w] of b) { nb += w * w; d += w * (m.get(k) || 0); } return na && nb ? d / Math.sqrt(na * nb) : 0; };
  /**
   * The switches in a version: each current holding it trims, replaces or sells (code's action, or the review's), paired
   * with the ETF in the version that does the same job most closely (the most alike by industries; for a bond-free
   * holding never a bond fund), else the one the review names, else the code's alternative.
   */
  function pairs(A, key, review = []) {
    const sel = A.sels?.[key], held = (A.cands || []).map((c, i) => ({ c, w: sel?.w?.[i] || 0 })).filter((x) => x.w > 0), rv = new Map((review || []).map((r) => [r.id, r]));
    return (A.holdings || []).map((h, i) => { const r = rv.get(`H${i + 1}`), act = h.broad ? "replace" : r?.action || h.action; if (!["trim", "replace", "sell"].includes(act)) return null;
      const ex = exposure(h), best = held.filter((x) => !x.c.isBond && x.c.symbol !== h.ticker).map((x) => ({ x, sim: cosine(ex, exposure(x.c)) })).sort((a, b) => b.sim - a.sim)[0];
      const namedAll = [...new Set([...String(r?.instead || "").matchAll(/\b([A-Z]{2,5})\b/g)].map((m) => m[1]).filter((t) => held.some((x) => x.c.symbol === t) && t !== h.ticker))], named = namedAll[0];
      // The review's choice first (what the portfolio manager meant the money to buy), then the most alike ETF.
      const sym = named || (best && best.sim >= 0.3 ? best.x.c.symbol : held.some((x) => x.c.symbol === h.alternative?.symbol) ? h.alternative.symbol : best?.x.c.symbol);
      // A broad fund's money is spread over several ETFs: the others are named so the case says so (also).
      return sym ? { h, i, act, sym, sim: best?.sim || 0, w: held.find((x) => x.c.symbol === sym)?.w || 0, also: namedAll.filter((t) => t !== sym) } : null; }).filter(Boolean);
  }
  const P = (s, k) => s?.periods?.find((q) => q.k === k)?.ret, Y = (s, y) => s?.years?.find((q) => q.year === y)?.ret;
  const top3 = (ex, A) => ex.slice(0, 3).map(([n, w]) => `${n} ${pc(w, 0)}${rowsBy(A).get(n)?.call12 ? ` (${rowsBy(A).get(n).call12})` : ""}`).join(", ");
  const whyInd = (A, name) => { const h = heldBy(A).get(name); if (!h?.reasons?.length) return ""; const rs = h.reasons.slice().sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts)).slice(0, 3);
    return `${h.avoided ? "the runs avoid it" : `the runs ${h.target > h.market ? "overweight" : "hold"} it`}: ${rs.map((r) => `${r.label} ${r.pts >= 0 ? "for" : "against"}`).join(", ")}`; };
  const edge = (va, vb, dir, tol) => (isNum(va) && isNum(vb) && Math.abs(va - vb) > tol ? ((dir === "up" ? vb > va : vb < va) ? "b" : "a") : isNum(vb) && !isNum(va) ? null : null);
  /**
   * The case for one switch, count by count, from the analysis's numbers: what each really owns, the runs' outlook and
   * why they like or avoid those industries, valuation, quality and growth, concentration and overlap, risk on its own
   * and inside the portfolio, the record, and income and cost on the money moved. Each count: {name, a, b, edge}.
   */
  function swapCase(A, key, pr) {
    const h = pr.h, c = (A.cands || []).find((x) => x.symbol === pr.sym), d = A.deep?.[pr.sym] || {}; if (!c) return null;
    const exA = exposure(h), exB = exposure(c), pa = profile(A, exA), pb = profile(A, exB), sa = h.stats, sb = d.stats || c.stats;
    const total = A.current?.total || A.pf?.amount || 10000, amt = h.weight * total, V = A.pf?.versions?.[key], rk = V?.risk?.rows?.find((x) => x.symbol === pr.sym);
    const ovA = Math.max(0, ...(A.current?.ach?.pairs || []).filter((x) => x.a === h.ticker || x.b === h.ticker).map((x) => x.overlap), h.broad ? A.current?.maxOverlap || 0 : 0);
    const ovB = Math.max(0, ...(A.views?.[key]?.ach?.pairs || []).filter((x) => x.a === pr.sym || x.b === pr.sym).map((x) => x.overlap));
    const big = (A.current?.ach?.stocks || [])[0], bigB = (A.views?.[key]?.ach?.stocks || [])[0];
    const nA = h.type === "stock" ? 1 : NaN, nB = c.vec?.n, effB = c.vec?.effN;
    const L = [];
    L.push({ name: "What it really owns", a: h.type === "stock" ? `one company, in ${exA[0]?.[0] || "its industry"}${rowsBy(A).get(exA[0]?.[0])?.call12 ? ` (the runs: ${rowsBy(A).get(exA[0][0]).call12})` : ""}` : top3(exA, A),
      b: top3(exB, A), sub: `in the runs' target industries: ${pc(pa.inT, 0)} against ${pc(pb.inT, 0)}${pa.inAvoid > 0.02 || pb.inAvoid > 0.02 ? `; in industries they avoid: ${pc(pa.inAvoid, 0)} against ${pc(pb.inAvoid, 0)}` : ""}`, edge: edge(pa.inT - pa.inAvoid, pb.inT - pb.inAvoid, "up", 0.05) });
    L.push({ name: "The runs' outlook", a: `${sg(pa.exp12)} expected over 12 months, ${isNum(pa.p_up) ? Math.round(pa.p_up) + "% chance of a rise" : "—"}, conviction ${isNum(pa.z) ? (pa.z >= 0 ? "+" : "") + pa.z.toFixed(2) : "—"}`,
      b: `${sg(pb.exp12)} expected, ${isNum(pb.p_up) ? Math.round(pb.p_up) + "% chance of a rise" : "—"}, conviction ${isNum(pb.z) ? (pb.z >= 0 ? "+" : "") + pb.z.toFixed(2) : "—"}`, sub: isNum(pa.bull) && isNum(pb.bull) ? `bull / bear: ${sg(pa.bull, 0)} / ${sg(pa.bear, 0)} against ${sg(pb.bull, 0)} / ${sg(pb.bear, 0)}` : "", edge: edge(pa.exp12, pb.exp12, "up", 0.5) });
    // Why: the industry that weighs on the holding most (its least-liked big one) against the one the replacement leans on most.
    const zOf = (n) => heldBy(A).get(n)?.z ?? rowsBy(A).get(n)?.z ?? 0, big4 = (ex) => ex.slice(0, 4).filter(([, w]) => w >= 0.05);
    const drag = big4(exA).sort((x, y) => zOf(x[0]) - zOf(y[0]))[0] || exA[0], draw = big4(exB).sort((x, y) => zOf(y[0]) * y[1] - zOf(x[0]) * x[1])[0] || exB[0];
    const wa = drag ? whyInd(A, drag[0]) : "", wb = draw ? whyInd(A, draw[0]) : "";
    if (wa || wb) L.push({ name: "Why the runs feel that way", a: wa ? `${drag[0]} (${pc(drag[1], 0)} of it): ${wa}` : "—", b: wb ? `${draw[0]} (${pc(draw[1], 0)} of it): ${wb}` : "—", edge: edge(pa.z, pb.z, "up", 0.1) });
    L.push({ name: "Valuation", a: `${isNum(pa.fwd_pe) ? `forward P/E ${pa.fwd_pe.toFixed(1)}, ` : ""}${isNum(pa.pe_pct) ? `${ord(Math.round(pa.pe_pct * 100))} percentile of its own history` : "—"}`, b: `${isNum(pb.fwd_pe) ? `forward P/E ${pb.fwd_pe.toFixed(1)}, ` : ""}${isNum(pb.pe_pct) ? `${ord(Math.round(pb.pe_pct * 100))} percentile` : "—"}`, sub: "lower = cheaper than usual", edge: edge(pa.pe_pct, pb.pe_pct, "down", 0.1) });
    L.push({ name: "Quality and growth", a: `return on equity ${pc(pa.roe, 0)}, margin ${pc(pa.opm, 0)}, earnings growth ${pc(pa.eps_growth, 0)}`, b: `return on equity ${pc(pb.roe, 0)}, margin ${pc(pb.opm, 0)}, earnings growth ${pc(pb.eps_growth, 0)}${isNum(c.quality) ? `; its companies rank ${c.quality}/100 for this goal` : ""}`, edge: edge(pa.roe, pb.roe, "up", 0.03) });
    L.push({ name: "Concentration and overlap", a: `${h.type === "stock" ? "a single stock" : "a fund"}${ovA > 0.15 ? `; shares ${pc(ovA, 0)} of its stocks with another holding` : ""}${big && (h.ticker === big.symbol || h.broad) ? `; today's largest look-through stock is ${big.symbol} at ${pc(big.weight)}` : ""}`,
      b: `${isNum(nB) ? `${nB} holdings` : "a fund"}${isNum(effB) ? ` (about ${Math.round(effB)} effective)` : ""}${ovB > 0 ? `; overlaps ${pc(ovB, 0)} with the closest fund in the new mix` : ""}${bigB ? `; the new mix's largest stock is ${bigB.symbol} at ${pc(bigB.weight)}` : ""}`, edge: edge(h.type === "stock" ? 1 : ovA, h.type === "stock" ? (effB > 1 ? 0 : 1) : ovB, "down", 0.05) });
    L.push({ name: "Risk on its own", a: `volatility ${pc(sa?.risk?.vol, 0)}, beta ${isNum(sa?.risk?.beta) ? sa.risk.beta.toFixed(2) : "—"}, worst drop ${pc(sa?.drawdown?.depth, 0)}, ${isNum(Y(sa, 2022)) ? `2022 ${sg(Y(sa, 2022) * 100, 0)}` : ""}`,
      b: `volatility ${pc(sb?.risk?.vol, 0)}, beta ${isNum(sb?.risk?.beta) ? sb.risk.beta.toFixed(2) : "—"}, worst drop ${pc(sb?.drawdown?.depth, 0)}, ${isNum(Y(sb, 2022)) ? `2022 ${sg(Y(sb, 2022) * 100, 0)}` : ""}`, edge: edge(sa?.risk?.vol, sb?.risk?.vol, "down", 0.02) });
    L.push({ name: "Risk inside the portfolio", a: `${pc(h.weight, 0)} of today's money, in a portfolio with ${pc(A.current?.bonds || 0, 0)} in bonds and ${pc(A.current?.vol, 1)} volatility`,
      b: `${pc(pr.w, 1)} of the new mix${rk ? `, ${pc(rk.contrib, 0)} of its risk` : ""}, next to ${pc(A.views?.[key]?.bonds, 0)} in bonds: the mix runs ${pc(A.sels?.[key]?.vol, 1)} volatility`, edge: edge(A.current?.vol, A.sels?.[key]?.vol, "down", 0.005) });
    L.push({ name: "The record", a: `3 years ${sg(P(sa, "3Y") * 100)} a year, 5 years ${sg(P(sa, "5Y") * 100)}; ahead of the S&P 500 in ${pc(sa?.rolling?.beat, 0)} of rolling 12 months`,
      b: `3 years ${sg(P(sb, "3Y") * 100)} a year, 5 years ${sg(P(sb, "5Y") * 100)}; ahead in ${pc(sb?.rolling?.beat, 0)}`, sub: "the record only; the outlook above is what the runs expect next", edge: edge(P(sa, "3Y"), P(sb, "3Y"), "up", 0.01) });
    const netA = (h.yield || 0) - (h.expense || 0), netB = (c.yield || 0) - (c.expense || 0);
    L.push({ name: `Income and cost on the ${usd0(amt)} moved`, a: `pays ${usd0(amt * (h.yield || 0))} a year, costs ${usd0(amt * (h.expense || 0))}`, b: `pays ${usd0(amt * (c.yield || 0))}, costs ${usd0(amt * (c.expense || 0))}`, edge: edge(netA, netB, "up", 0.0005) });
    const wins = L.filter((x) => x.edge === "b").map((x) => x.name), gives = L.filter((x) => x.edge === "a").map((x) => x.name);
    return { a: h.ticker, b: pr.sym, act: pr.act, weight: h.weight, amount: amt, rows: L, wins, gives, pa, pb, also: pr.also || [],
      line: `${pr.sym} wins ${wins.length} of ${L.length} counts${wins.length ? ` (${wins.slice(0, 4).map((x) => x.toLowerCase()).join(", ")}${wins.length > 4 ? "…" : ""})` : ""}${gives.length ? `; ${h.ticker} keeps the edge on ${gives.map((x) => x.toLowerCase()).join(", ")}` : ""}.` };
  }
  /** What the whole change does to the portfolio, today against the version, measure by measure. */
  function impact(A, key) {
    const C = A.current, V = A.views?.[key], S = A.sels?.[key], g0 = A.grades?.current, g1 = A.grades?.[key]; if (!C || !V) return null;
    const total = C.total || A.pf?.amount || 10000, ex0 = Object.entries(C.vec?.ind || {}).filter(([k]) => !k.startsWith("(")), ex1 = Object.entries((A.pf?.versions?.[key]?.holdings || []).reduce((m, x) => { const c = (A.cands || []).find((y) => y.symbol === x.symbol); for (const [k, w] of Object.entries(c?.vec?.ind || {})) if (!k.startsWith("(")) m[k] = (m[k] || 0) + w * x.w; return m; }, {}));
    const p0 = profile(A, ex0), p1 = profile(A, ex1), st = (x, l) => x?.episodes?.find((e) => e.label === l)?.ret;
    const T0 = A.pf?.current?.track, T1 = A.pf?.versions?.[key]?.track;
    const M = [["Grade", g0 ? `${g0.letter} (${Math.round(g0.score)})` : "—", g1 ? `${g1.letter} (${Math.round(g1.score)})` : "—", edge(g0?.score, g1?.score, "up", 1)],
      ["Volatility (the goal's ceiling " + pc(A.goalFull?.vol, 0) + ")", pc(C.vol), pc(S?.vol), edge(C.vol, S?.vol, "down", 0.003)],
      ["Worst drop in 5 years", pc(T0?.drawdown?.depth), pc(T1?.drawdown?.depth), edge(T0?.drawdown?.depth, T1?.drawdown?.depth, "up", 0.01)],
      ["COVID crash (Feb–Mar 2020)", pc(st(C.stress, "COVID crash")), pc(st(V.stress, "COVID crash")), edge(st(C.stress, "COVID crash"), st(V.stress, "COVID crash"), "up", 0.01)],
      ["2022 rate shock", pc(st(C.stress, "2022 rate shock")), pc(st(V.stress, "2022 rate shock")), edge(st(C.stress, "2022 rate shock"), st(V.stress, "2022 rate shock"), "up", 0.01)],
      ["Bonds (the goal's band " + (A.goalFull?.bonds ? `${pc(A.goalFull.bonds[0], 0)}–${pc(A.goalFull.bonds[1], 0)}` : "—") + ")", pc(C.bonds || 0, 0), pc(V.bonds, 0), null],
      ["In the runs' target industries", pc(p0.inT, 0), pc(p1.inT, 0), edge(p0.inT, p1.inT, "up", 0.03)],
      ["In industries the runs avoid", pc(p0.inAvoid, 0), pc(p1.inAvoid, 0), edge(p0.inAvoid, p1.inAvoid, "down", 0.03)],
      ["The runs' 12-month expectation (stocks)", sg(p0.exp12), sg(p1.exp12), edge(p0.exp12, p1.exp12, "up", 0.3)],
      ["Valuation (P/E percentile of its own history)", isNum(p0.pe_pct) ? ord(Math.round(p0.pe_pct * 100)) : "—", isNum(p1.pe_pct) ? ord(Math.round(p1.pe_pct * 100)) : "—", edge(p0.pe_pct, p1.pe_pct, "down", 0.05)],
      ["Largest single stock", C.ach?.stocks?.[0] ? `${C.ach.stocks[0].symbol} ${pc(C.ach.stocks[0].weight)}` : "—", V.ach?.stocks?.[0] ? `${V.ach.stocks[0].symbol} ${pc(V.ach.stocks[0].weight)}` : "—", edge(C.ach?.stocks?.[0]?.weight, V.ach?.stocks?.[0]?.weight, "down", 0.01)],
      ["Most overlap between two funds", pc(C.maxOverlap, 0), pc(Math.max(0, ...(V.ach?.pairs || []).map((x) => x.overlap)), 0), edge(C.maxOverlap, Math.max(0, ...(V.ach?.pairs || []).map((x) => x.overlap)), "down", 0.03)],
      ["Income a year", usd0(total * (C.yield || 0)), usd0(total * (V.yield || 0)), edge(C.yield, V.yield, "up", 0.001)],
      ["Cost a year", usd0(total * (C.cost || 0)), usd0(total * (V.cost || 0)), edge(C.cost, V.cost, "down", 0.0003)]];
    const rows = M.map(([label, a, b, e]) => ({ label, a, b, edge: e }));
    return { rows, better: rows.filter((r) => r.edge === "b").length, worse: rows.filter((r) => r.edge === "a").map((r) => r.label) };
  }
  const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
  const usd0 = (v) => (isNum(v) ? `$${Math.round(v).toLocaleString("en-US")}` : "—");
  /** The facts one switch's analyst writes from (S#), built from swapCase and impact. */
  function swapFacts(A, key, cs) {
    const L = [`[S1] The switch: ${cs.act} ${cs.a} (${pc(cs.weight, 1)} of today's portfolio, ${usd0(cs.amount)}) for ${cs.b}, which the recommended mix holds${cs.also?.length ? `; the rest of the money is spread over ${cs.also.join(", ")}, so judge the switch against the whole new mix (the last S# lines), not ${cs.b} alone` : ""}.`];
    cs.rows.forEach((r) => L.push(`[S${L.length + 1}] ${r.name}: ${cs.a} — ${r.a}; ${cs.b} — ${r.b}${r.sub ? ` (${r.sub})` : ""}.`));
    const im = impact(A, key); if (im) L.push(`[S${L.length + 1}] The whole change, today → the recommended mix: ${im.rows.map((r) => `${r.label} ${r.a} → ${r.b}`).join("; ")}.`);
    const scen = (name) => { const r = rowsBy(A).get(name); return r?.bull?.text ? `${name}: bull ${r.bull.p}% (${sg(r.bull.move, 0)}): ${r.bull.text} Base ${r.base?.p}% (${sg(r.base?.move, 0)}). Bear ${r.bear?.p}% (${sg(r.bear?.move, 0)}): ${r.bear?.text}` : ""; };
    const sa = scen(exposure(A.holdings.find((x) => x.ticker === cs.a) || {})[0]?.[0]), sb = scen(exposure((A.cands || []).find((x) => x.symbol === cs.b) || {})[0]?.[0]);
    if (sa) L.push(`[S${L.length + 1}] The runs' scenarios for ${cs.a}'s main industry, ${sa}`); if (sb && sb !== sa) L.push(`[S${L.length + 1}] The runs' scenarios for ${cs.b}'s main industry, ${sb}`);
    return L.join("\n");
  }

  const PfWhy = { parts, reason, compare, replacements, pairs, profile, swapCase, impact, swapFacts };
  if (typeof module !== "undefined" && module.exports) module.exports = PfWhy;
  else root.PfWhy = PfWhy;
})(typeof window !== "undefined" ? window : globalThis);
