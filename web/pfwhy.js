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

  const PfWhy = { parts, reason, compare, replacements };
  if (typeof module !== "undefined" && module.exports) module.exports = PfWhy;
  else root.PfWhy = PfWhy;
})(typeof window !== "undefined" ? window : globalThis);
