/**
 * The cheap repair: finish the passages that were cut short when they were saved, and bring back the reasoning the
 * old fact-check removed, without rewriting whole reports.
 *
 *  - cuts(obj): every string in a report that ends in "…" (the old length limits), with its path. Source titles and
 *    quotes and the daily updates' own history are left out (they can end in "…" on their own).
 *  - fillPrompt(items, ...): one call finishes many passages. Each passage is shown with the object it sits in (its
 *    neighbours) and the sources it cites, and must be continued from where it was cut, in the same voice, with facts
 *    only from that text and those sources.
 *  - acceptFill(cut, fill): a fill counts only if it keeps the saved start word for word and adds to it.
 *  - recheck(doc, spec, RegBook): for a rule book or a regulatory verdict fact-checked before reasoning could be kept,
 *    the claims the old check removed (from the saved original, doc.raw), to be checked again under the new rule; then
 *    rebuild(doc, spec, newResults, RegBook) applies the old results for every other claim and the new ones for these,
 *    to a fresh copy of the original, so nothing else changes.
 * Code only here; the page makes the calls.
 */
(function (root) {
  "use strict";
  const SKIP = new Set(["sources", "quotes", "daily_refs", "daily_history", "daily", "daily_pending", "outlook_history", "coverage", "excerpt", "checks", "raw", "stats"]);
  const CUT = /…\s*$/;
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
  // The old check log kept a claim's text cut at 300 characters: match on its start.
  const ckey = (s) => norm(s).replace(/…$/, "").slice(0, 290).toLowerCase();

  function cuts(obj, path = [], out = []) {
    if (typeof obj === "string") { if (CUT.test(obj)) out.push({ path, text: obj }); return out; }
    if (Array.isArray(obj)) { obj.forEach((x, i) => cuts(x, [...path, i], out)); return out; }
    if (obj && typeof obj === "object") for (const [k, x] of Object.entries(obj)) if (!SKIP.has(k)) cuts(x, [...path, k], out);
    return out;
  }
  const getAt = (o, p) => p.reduce((a, k) => (a == null ? a : a[k]), o);
  function setAt(o, p, v) { const parent = getAt(o, p.slice(0, -1)); if (parent && typeof parent === "object") parent[p[p.length - 1]] = v; }

  /** The object a passage sits in, as short JSON, so the fill matches its neighbours (long siblings shortened, for the prompt only). */
  function context(obj, path) {
    const parent = path.length > 1 ? getAt(obj, path.slice(0, -1)) : obj;
    const shrink = (x, d = 0) => typeof x === "string" ? (x.length > 400 ? x.slice(0, 400) + " [...]" : x)
      : Array.isArray(x) ? (d > 2 ? `[${x.length} items]` : x.slice(0, 6).map((y) => shrink(y, d + 1)))
      : x && typeof x === "object" ? (d > 2 ? "{...}" : Object.fromEntries(Object.entries(x).filter(([k]) => !SKIP.has(k)).slice(0, 14).map(([k, y]) => [k, shrink(y, d + 1)]))) : x;
    return JSON.stringify(shrink(parent));
  }
  const idsIn = (s) => [...new Set([...String(s).matchAll(/\b([A-Z]{1,2}\d{1,5})\b/g)].map((m) => m[1]))];
  const snippet = (it) => it ? norm(`${it.title || ""}. ${it.summary || it.text || it.excerpt || it.content || ""}`).slice(0, 700) : "";

  /**
   * items: [{ id, where, text, context }]; sources: { ID: item }. The reply: {"fills": [{"id": "F1", "text": "..."}]}.
   */
  function fillPrompt(items, { subject, gist = "", sources = {} } = {}) {
    const used = [...new Set(items.flatMap((x) => idsIn(x.text + " " + x.context)))].filter((id) => sources[id]).slice(0, 80);
    return `You are the analyst who wrote this research on ${subject}. When it was saved, a length limit cut some passages off mid-way; each one below ends in "…". Finish each passage.

Rules:
- Start with the saved text exactly as it is, word for word (without the "…"), then continue it to a natural, complete end in the same voice and style, and about as long as the passage needed to be.
- The continuation may use only facts in the passage's neighbours (shown with it) and the sources below. No new figures, dates, names, quotes or company actions that aren't there. Keep its [ID] citations and cite the sources you use the same way.
- If the cut came mid-number or mid-name and you can't tell what it was from the text or the sources, end the sentence cleanly before it instead of guessing.
- Short fields (a name, a citation, a date, a value) only need the missing words.
${gist ? `\nWHAT THE ANALYSIS SAYS OVERALL\n${gist}\n` : ""}
SOURCES
${used.map((id) => `[${id}] ${sources[id].date || ""} · ${sources[id].source || ""}: ${snippet(sources[id])}`).join("\n") || "(none cited)"}

PASSAGES TO FINISH
${items.map((x) => `${x.id} (${x.where})
  neighbours: ${x.context}
  saved text: ${x.text}`).join("\n\n")}

Reply with ONLY JSON: {"fills": [{"id": "F1", "text": "the whole passage, finished"}]}`;
  }

  /**
   * A fill stands only if it keeps the saved start (all but its last, possibly broken, word) and adds to it, or, as the
   * prompt allows when the cut came mid-number or mid-name, ends the saved text cleanly a little before the cut.
   */
  function acceptFill(cut, fill) {
    const base = norm(String(cut).replace(CUT, "")), f = norm(fill);
    if (!f || CUT.test(f)) return null;
    if (f.length <= base.length) { const lcb = base.toLowerCase(), lcf = f.replace(/[\s.,;:·–-]+$/, "").toLowerCase(); return lcf.length < base.length && lcf.length >= Math.max(8, base.length * 0.4) && lcb.startsWith(lcf) && /[\s.,;:·()–-]/.test(base[lcf.length]) ? f.replace(/[\s,;:·–-]+$/, "") : null; } // the possibly broken last word must go
    const keep = base.replace(/\s*\S*$/, "");
    const lc = (s) => s.toLowerCase().replace(/[“”"']/g, "");
    if (keep.length >= 8 ? !lc(f).startsWith(lc(keep)) : !lc(f).startsWith(lc(base).slice(0, 4))) return null;
    return f;
  }

  /**
   * Fills, one call's worth at a time: [{ items, apply(results) }]. reports: [{ key, label, obj }]. Each chunk holds up
   * to `per` passages; apply writes the accepted fills into the objects and returns how many stood.
   */
  function plan(reports, { per = 40 } = {}) {
    const all = [];
    for (const r of reports) for (const c of cuts(r.obj)) all.push({ r, c });
    const chunks = [];
    for (let i = 0; i < all.length; i += per) {
      const part = all.slice(i, i + per).map((x, j) => ({ ...x, id: "F" + (j + 1) }));
      chunks.push({
        items: part.map((x) => ({ id: x.id, where: `${x.r.label}: ${x.c.path.join(".")}`, text: x.c.text, context: context(x.r.obj, x.c.path) })),
        apply(raw) {
          const byId = Object.fromEntries((Array.isArray(raw?.fills) ? raw.fills : []).map((f) => [String(f?.id || "").toUpperCase(), f?.text]));
          let ok = 0; const done = [];
          for (const x of part) { const v = acceptFill(x.c.text, byId[x.id]); if (v) { setAt(x.r.obj, x.c.path, v); ok++; done.push({ key: x.r.key, obj: x.r.obj, path: x.c.path, before: x.c.text, after: v }); } }
          return { ok, of: part.length, done };
        } });
    }
    return chunks;
  }

  /**
   * A rule book or verdict fact-checked under the old rule: the claims of its original (doc.raw) that the check removed.
   * Returns { claims (to check again, with fresh ids), prev (the old results by claim text) } or null.
   */
  function recheck(doc, specOf, RegBook) {
    const raw = doc?.raw; if (!raw || !Array.isArray(doc.checks)) return null;
    const work = JSON.parse(JSON.stringify(raw)), cs = RegBook.claimsFor(work, specOf(work));
    const prev = {}; for (const c of doc.checks) prev[ckey(c.text)] = c;
    // Only the analyst's reasoning can come back (events and figures still need a source they didn't have).
    const again = cs.claims.filter((c) => { const p = prev[ckey(c.text)]; return c.kind === "analysis" && (!p || p.label === "unsupported"); });
    return { claims: again.map((c, i) => ({ ...c, id: "C" + (i + 1), orig: c.id })), prev };
  }
  /** Old results for every claim the check kept, new ones for the claims checked again; applied to a fresh copy of the original. */
  function rebuild(doc, specOf, newRaw, again, idx, RegBook, { keep = [], saved = null } = {}) {
    const work = JSON.parse(JSON.stringify(doc.raw)), cs = RegBook.claimsFor(work, specOf(work));
    const byNew = Object.fromEntries((Array.isArray(newRaw?.results) ? newRaw.results : []).map((r) => [String(r?.id || "").toUpperCase(), r]));
    const origOf = Object.fromEntries(again.claims.map((c) => [c.orig, c.id]));
    const results = cs.claims.map((c) => {
      if (origOf[c.id]) { const r = byNew[origOf[c.id]] || {}; return { ...r, id: c.id }; }
      const p = again.prev[ckey(c.text)] || {};
      return { id: c.id, label: p.label || "unsupported", quote: p.quote || "", source: p.source || "", fix: p.fix || "" };
    });
    const fc = RegBook.applyFactcheck(work, cs, { results }, idx);
    // Parts whose sources may have moved on since (a verdict's dated timeline) stay exactly as saved.
    for (const k of keep) if (saved && saved[k] !== undefined) work[k] = JSON.parse(JSON.stringify(saved[k]));
    return { work, checks: fc.checks, summary: fc.summary };
  }

  /**
   * Finished passages in a rule book, as fact-check claims: the whole finished passage, citing what it cites; a passage
   * the check can't stand behind goes back to its saved start, cut at its last full sentence (or as it was).
   */
  function fillClaims(done) {
    return done.map((d, i) => {
      const f = d.path[d.path.length - 1], kind = f === "what_this_is" || f === "citation" || f === "effective" || f === "numeric_value" || f === "name" ? "law" : f === "event" || f === "what" ? "event" : "analysis";
      return { id: "C" + (i + 1), text: d.after, ids: idsIn(d.after).filter((x) => /^[A-Z]{1,2}\d/.test(x)), kind,
        apply: (st, fix) => { if (st === "corrected" && fix) setAt(d.obj, d.path, fix); else if (st === "unsupported") setAt(d.obj, d.path, fallback(d.before)); } };
    });
  }
  /**
   * A passage nothing could finish (no source has the rest): ended cleanly where the complete part ends, so nothing on
   * screen trails off in "…". Short fields (a citation, a value list) end at their last whole item; prose at its last
   * whole sentence; otherwise the broken last word goes. No words are added.
   */
  const SHORT = new Set(["citation", "numeric_value", "effective", "name", "date", "value", "metric", "label", "title"]);
  function tidy(cut, field = "") {
    // A value list whose items were each cut ("a… · b…"): every item ends cleanly on its own.
    if (/…\s+·\s/.test(String(cut))) return String(cut).split(/\s+·\s+/).map((x) => (CUT.test(x) ? tidy(x, field) : norm(x))).filter(Boolean).join(" · ");
    const raw = String(cut), base = norm(raw.replace(CUT, "")), end = (s) => { let t = s, was; do { was = t; t = t.replace(/[\s,;:·(–—-]+$/, "").replace(/\s+(?:of|any|the|a|an|and|or|to|for|in|on|at|by|with|under|per|from|than|as|is|are|be|at least|up to|more than|less than)$/i, ""); } while (t !== was); return t.trim(); };
    if (!base) return base;
    const short = SHORT.has(field), whole = /(?:\s|[)\]"”])…\s*$/.test(raw); // cut after a whole word or a closed bracket
    const open = base.lastIndexOf("(");
    const at = (seps) => { const i = Math.max(...seps.map((x) => base.lastIndexOf(x))); return i >= 6 ? end(base.slice(0, i)) : null; };
    // The last whole sentence: a stop followed by a new sentence, not an abbreviation ("Jan.", "U.S.", "No.").
    const sentence = () => { const ends = [...base.matchAll(/[.!?]["”')\]]?(?=\s+["“(\[]?[A-Z0-9])/g)].map((m) => base.slice(0, m.index + m[0].length)).reverse();
      return ends.find((t) => t.length >= 20 && !/\b(?:[A-Za-z]|[A-Z][a-z]{1,3}|No|Inc|Co|Corp|Ltd|U\.S|v|vs|e\.g|i\.e|al|Art|Arts|Sec|Reg|Stat|ch|c)\.$/.test(t)) || null; };
    const word = () => end(base.replace(/\s*\S*$/, ""));
    if (!short) { const t = sentence(); if (t) return t; }
    if (!whole && open >= 8 && open > base.lastIndexOf(")")) { const t = end(base.slice(0, open)); if (t) return field === "numeric_value" && !/\d/.test(t) ? "" : t; } // what's before an unclosed bracket is whole
    const keepNum = (t) => (field === "numeric_value" && t && !/\d/.test(t) ? "" : t); // a value with no number left says nothing
    if (!short) return sentence() || (whole ? end(base) : null) || at(["; ", " · "]) || word() || base;
    if (whole && /[)\]"”]$/.test(base)) return end(base);
    return keepNum(at(["; ", " · "]) || sentence() || (whole ? end(base) : null) || at([", "]) || word());
  }
  function fallback(cut) {
    const base = norm(String(cut).replace(CUT, "")), m = base.match(/^(.*[.!?])\s/);
    return m && m[1].length >= 20 ? m[1] : cut;
  }

  /**
   * Claims in a rule book or verdict that its fact-check log has never seen: text added after the check (passages
   * finished by the repair). Returns the claim set (whose finalize rewrites the text) and just those claims, or null.
   */
  function unchecked(doc, specOf, RegBook, field = "book") {
    const obj = doc?.[field]; if (!obj || !Array.isArray(doc.checks)) return null;
    const seen = new Set(doc.checks.map((c) => ckey(c.text)));
    const cs = RegBook.claimsFor(obj, specOf(obj)), fresh = cs.claims.filter((c) => !seen.has(ckey(c.text)));
    return fresh.length ? { cs, claims: fresh } : null;
  }

  const Patch = { cuts, getAt, setAt, context, idsIn, snippet, fillPrompt, acceptFill, plan, recheck, rebuild, fillClaims, fallback, tidy, unchecked, SKIP };
  if (typeof module !== "undefined" && module.exports) module.exports = Patch;
  else root.Patch = Patch;
})(typeof window !== "undefined" ? window : globalThis);
