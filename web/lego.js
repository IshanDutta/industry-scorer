/**
 * Update from the check: a section brought up to date by edits, not rewritten.
 *
 * The check for updates names the parts of an industry's analysis that the news since it was written makes wrong,
 * stale or incomplete, and why. For each of those parts, the analyst who owns it sees the part as it stands (view),
 * the check's reason and the new items, and returns edits (prompt): set a field to new text, add an item to a list,
 * remove an item that no longer holds. Code applies only edits that fit the part's own shape (apply), so everything
 * the news doesn't touch stays word for word, and a part costs a few cents instead of a full rewrite.
 *
 *  - view(result, context, {cap}): the part as JSON the analyst can address by path. Long lists of objects (a trade
 *    map's countries, the macro indicators, the world dives) show in full only the items the check's reason or the new
 *    items name; the rest are folded to their title (`{"_folded": "China"}`) and can't be edited, so the prompt stays
 *    small. Returns {json, folded: Set of folded paths}.
 *  - prompt({...}): the analyst's instructions.
 *  - apply(result, edits, {cite, folded}): a new copy with the edits that fit; {result, applied, rejected}.
 * Code only here; the page makes the calls.
 */
(function (root) {
  "use strict";
  // Never shown or edited: sources and the bookkeeping the page keeps beside the analysis.
  const SKIP = new Set(["sources", "quotes", "raw", "stats", "coverage", "checks", "daily", "daily_refs", "daily_history", "daily_pending", "patched", "fact_check", "dropped", "failed", "missing",
    "wire_as_of", "wire_articles", "feeds", "topics", "shared", "moves_computed", "regulatory_ids", "legal_ids", "quotes_dropped", "excerpt", "aggregate"]);
  const LABELS = ["country", "title", "name", "label", "case", "symbol", "question", "id", "key", "headline", "metric", "segment", "event"];
  const size = (o) => JSON.stringify(o ?? null).length;
  const lc = (s) => String(s || "").toLowerCase();
  const isObj = (o) => o && typeof o === "object" && !Array.isArray(o);
  const labelOf = (o) => { if (!isObj(o)) return ""; for (const k of LABELS) if (typeof o[k] === "string" && o[k].trim()) return o[k].trim(); return ""; };
  // An item is named by the context when its label, or a word of it of 4+ letters (or a 2-5 letter ticker or acronym), appears there.
  const named = (label, ctx) => { const l = lc(label); if (!l) return false; if (ctx.includes(l)) return true;
    const words = String(label).split(/[^A-Za-z0-9&.-]+/).filter((w) => (w.length >= 4 && !/^(the|and|with|from|that|this|their|other|policy|rules|market|industry)$/i.test(w)) || /^[A-Z0-9&.]{2,5}$/.test(w));
    return words.some((w) => (/^[A-Z0-9&.]{2,5}$/.test(w) ? new RegExp(`(^|[^A-Za-z0-9])${w.replace(/[.&]/g, "\\$&")}([^A-Za-z0-9]|$)`).test(ctx.orig) : ctx.includes(lc(w)))); };

  function view(result, context = "", { cap = 26000, fold = 9000 } = {}) {
    const low = lc(context), c = { includes: (s) => low.includes(s), orig: String(context || "") };
    const folded = new Set();
    const walk = (o, path, depth) => {
      if (Array.isArray(o)) {
        const objs = o.length >= 4 && o.every(isObj), big = objs && size(o) > fold;
        return o.map((x, i) => { const p = `${path}[${i}]`;
          if (big && !named(labelOf(x) || JSON.stringify(x).slice(0, 80), c)) { folded.add(p); return { _folded: labelOf(x) || `item ${i + 1}` }; }
          return walk(x, p, depth + 1); });
      }
      if (isObj(o)) {
        // A map of objects (the macro indicators by ID): folded like a long list, by each entry's label or key.
        const vals = Object.values(o), map = vals.length >= 4 && vals.every(isObj) && size(o) > fold;
        const out = {}; for (const [k, v] of Object.entries(o)) { if (SKIP.has(k) || v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) continue;
          const p = path ? `${path}.${k}` : k;
          if (map && /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && !named(labelOf(v) || k, c) && !named(k, c)) { folded.add(p); out[k] = { _folded: labelOf(v) || k }; continue; }
          out[k] = walk(v, p, depth + 1); }
        return out; }
      return o;
    };
    let json = walk(result || {}, "", 0);
    // Still too long: fold the biggest unfolded items of the biggest lists until it fits.
    for (let guard = 0; size(json) > cap && guard < 200; guard++) {
      let best = null;
      const scan = (o, path, depth = 0) => { if (Array.isArray(o)) o.forEach((x, i) => { const p = `${path}[${i}]`; if (isObj(x) && !x._folded) { const s = size(x); if (!best || s > best.s) best = { p, s, arr: o, i, label: labelOf(x) || `item ${i + 1}` }; } scan(x, p, depth + 1); });
        else if (isObj(o)) for (const [k, v] of Object.entries(o)) { const p = path ? `${path}.${k}` : k;
          // Entries of a map of objects can be folded too (not the part's own top-level fields).
          if (depth > 0 && isObj(v) && !v._folded && /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && Object.values(o).length >= 4 && Object.values(o).every(isObj)) { const s = size(v); if (!best || s > best.s) best = { p, s, arr: o, i: k, label: labelOf(v) || k }; }
          scan(v, p, depth + 1); } };
      scan(json, "");
      if (!best || best.s < 400) break;
      best.arr[best.i] = { _folded: best.label }; folded.add(best.p);
    }
    return { json, folded };
  }

  /** Parse "a.b[2].c" into ["a", "b", 2, "c"]; null when it isn't a plain path. */
  function parse(path) {
    const s = String(path || "").trim(); if (!s || s.length > 200 || !/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/.test(s)) return null;
    return [...s.matchAll(/([A-Za-z_][A-Za-z0-9_]*)|\[(\d+)\]/g)].map((m) => (m[1] ? m[1] : Number(m[2])));
  }
  const at = (o, keys) => keys.reduce((x, k) => (x == null ? undefined : x[k]), o);
  const fmt = (keys) => keys.map((k, i) => (typeof k === "number" ? `[${k}]` : i ? `.${k}` : k)).join("");
  // Does `v` have the shape of `like`? Strings for strings, numbers for numbers, objects with known keys and the same kinds.
  function fits(v, like) {
    if (typeof like === "string") return typeof v === "string" && v.trim().length > 0;
    if (typeof like === "number") return typeof v === "number" && Number.isFinite(v);
    if (typeof like === "boolean") return typeof v === "boolean";
    if (Array.isArray(like)) return Array.isArray(v) && v.length <= 40 && (like.length === 0 || v.every((x) => fits(x, like[0])));
    if (isObj(like)) { if (!isObj(v)) return false; const ks = Object.keys(v); if (!ks.length) return false;
      return ks.every((k) => !(k in like) || like[k] === null || fits(v[k], like[k])) && ks.filter((k) => k in like).length >= Math.min(2, Object.keys(like).length); }
    return v === null || typeof v !== "object";
  }
  // The shape a new list item must have: the union of the list's items' keys (the first item that has each key).
  const itemShape = (arr) => { const out = {}; for (const x of arr) if (isObj(x)) for (const [k, v] of Object.entries(x)) if (!(k in out) && v !== null && v !== undefined) out[k] = v; return Object.keys(out).length ? out : arr[0]; };
  const cleanStr = (v, cite) => (typeof v === "string" ? cite(v) : Array.isArray(v) ? v.map((x) => cleanStr(x, cite)) : isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cleanStr(x, cite)])) : v);

  function apply(result, edits, { cite = (t) => t, folded = new Set(), max = 40 } = {}) {
    const out = JSON.parse(JSON.stringify(result || {})), applied = [], rejected = [];
    const blocked = (keys) => { for (let i = 1; i <= keys.length; i++) if (folded.has(fmt(keys.slice(0, i)))) return true; return keys.some((k) => SKIP.has(k)); };
    const removes = [];
    for (const e of (Array.isArray(edits) ? edits : []).slice(0, max)) {
      const op = lc(e?.op), keys = parse(e?.path), why = String(e?.why || "").slice(0, 300);
      const no = (r) => rejected.push({ op, path: String(e?.path || ""), why: r });
      if (!keys) { no("not a path"); continue; }
      if (blocked(keys)) { no("folded or not editable"); continue; }
      const parent = at(out, keys.slice(0, -1)), last = keys[keys.length - 1], cur = at(out, keys);
      if (op === "set") {
        if (cur === undefined || parent == null) { no("nothing there"); continue; }
        const v = cleanStr(e.value, cite); if (!fits(v, cur)) { no("doesn't fit the part's shape"); continue; }
        if (JSON.stringify(v) === JSON.stringify(cur)) { no("unchanged"); continue; }
        if (isObj(cur) && isObj(v)) Object.assign(parent[last], v); else parent[last] = v;
        applied.push({ op, path: fmt(keys), why });
      } else if (op === "add") {
        if (!Array.isArray(cur)) { no("not a list"); continue; }
        const v = cleanStr(e.value, cite), like = cur.length ? itemShape(cur) : typeof v === "string" ? "" : null;
        if (like === null ? !(isObj(v) || typeof v === "string") : !fits(v, like)) { no("doesn't fit the list's items"); continue; }
        if (cur.some((x) => JSON.stringify(x) === JSON.stringify(v))) { no("already there"); continue; }
        const pos = Number.isInteger(e.position) && e.position >= 0 && e.position <= cur.length ? e.position : cur.length;
        cur.splice(pos, 0, v); applied.push({ op, path: fmt(keys), why });
      } else if (op === "remove") {
        if (typeof last !== "number" || !Array.isArray(parent) || last >= parent.length) { no("not a list item"); continue; }
        removes.push({ parent, i: last, path: fmt(keys), why });
      } else no("unknown op");
    }
    // Removals last and from the back, so the other edits' paths still pointed where the analyst meant.
    removes.sort((a, b) => b.i - a.i);
    for (const r of removes) { if (r.parent.length <= 1) { rejected.push({ op: "remove", path: r.path, why: "the last item of a list" }); continue; } r.parent.splice(r.i, 1); applied.push({ op: "remove", path: r.path, why: r.why }); }
    return { result: out, applied, rejected };
  }

  function prompt({ name, label, view: v, why, items, today, extra = "" }) {
    return `You are the analyst who wrote the "${label}" part of the "${name}" industry analysis. Today is ${today}. A check of everything new since you wrote it says this part needs updating:
${why}

Bring it up to date the way a careful editor amends a report, NOT by rewriting it:
- Keep every sentence, number and list item that still holds exactly as it is. Most of the part should not change.
- Change only what the new items make wrong, stale or incomplete: rewrite that one field in full (the whole field, as it should now read, keeping the parts of it that still hold).
- Add a new list item for a genuinely new development (a new law, case, deal, risk, driver, trigger, company signal), in the same shape as the list's other items.
- Remove an item only when it is no longer true or no longer matters.
- Cite what you rely on: [D#] for the new items below, and keep the IDs already in the text. Never invent a fact, figure or ID.
- Items shown as {"_folded": "..."} are summarized away to save space: don't edit them.
${extra}
THE PART NOW (JSON; address fields by path, e.g. "summary", "policy[2].status", "countries[0].relationship.summary")
${JSON.stringify(v)}

NEW SINCE IT WAS WRITTEN (the check's items; [D#] IDs)
${items}

Reply with ONLY this JSON:
{"edits": [{"op": "set", "path": "a field's path", "value": "its new full value, same type as now", "why": "what changed, cited"},
  {"op": "add", "path": "a list's path", "value": {"same keys as the list's other items": "..."}, "why": "..."},
  {"op": "remove", "path": "a list item's path, e.g. risks[3]", "why": "..."}],
 "note": "1-2 sentences for the reader, in plain words: what changed in this part and why, cited (don't talk about IDs or sources missing)"}
If nothing here really changes this part, reply {"edits": [], "note": "why it still holds"}.`;
  }

  const Lego = { view, parse, apply, prompt, SKIP, fits };
  if (typeof module !== "undefined" && module.exports) module.exports = Lego;
  else root.Lego = Lego;
})(typeof window !== "undefined" ? window : globalThis);
