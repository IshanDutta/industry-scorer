/* Industry Scorer: Long history, base rates and sector peers.
 *
 * FMP keeps a daily average price change for every industry (2008 on) and a daily industry P/E (2010 on),
 * per exchange, across ALL listed companies in the industry, including ones that later failed or were
 * acquired. From those, code builds an equal-weighted long-run industry index and asks:
 *   - drawdowns: every fall of 20% or more, how deep, how long to the bottom, how long to recover;
 *   - analogs: the past days whose setup looked most like today (1M, 3M and 12M momentum, distance from the
 *     200-day average) and what the industry did over the next 1, 3, 6 and 12 months, next to all days;
 *   - valuation: today's P/E percentile in its own 15-year history, and 12-month returns from similar P/Es;
 *   - seasonality: average return by calendar month;
 *   - rates: 6-month returns when 7-10 year Treasuries (IEF) were falling (yields rising) vs rising;
 *   - how well this long-run index tracks the run's own top-50 index (daily correlation over the last year).
 * Peers: the other industries in the same sector, with their returns and P/E, and the sector ETF.
 * Pure functions, no I/O.
 */
(function (root) {
  "use strict";
  const isNum = (x) => typeof x === "number" && Number.isFinite(x);
  const H = { "1M": 21, "3M": 63, "6M": 126, "12M": 252 };
  const quant = (a, q) => { const s = a.filter(isNum).sort((x, y) => x - y); if (!s.length) return NaN; const p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); };
  const mean = (a) => { const b = a.filter(isNum); return b.length ? b.reduce((s, x) => s + x, 0) / b.length : NaN; };
  const sd = (a) => { const b = a.filter(isNum); if (b.length < 2) return NaN; const m = mean(b); return Math.sqrt(b.reduce((s, x) => s + (x - m) ** 2, 0) / (b.length - 1)); };

  /**
   * FMP historical-industry-performance rows (one or more exchanges) -> {dates, rets, levels}. Exchanges are mixed by
   * `weights` (e.g. the share of the top 50's market cap listed on each), renormalized over those reporting that day.
   */
  function levelSeries(rows, weights = null) {
    const by = new Map();
    for (const r of rows || []) {
      const d = String(r?.date || "").slice(0, 10), v = Number(r?.averageChange);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !isNum(v)) continue;
      (by.get(d) || by.set(d, []).get(d)).push([String(r.exchange || ""), Math.max(-25, Math.min(25, v)) / 100]);
    }
    const dates = [...by.keys()].sort();
    const rets = dates.map((d) => { const xs = by.get(d); const w = xs.map(([e]) => (weights && isNum(weights[e]) ? weights[e] : 1)); const W = w.reduce((a, x) => a + x, 0);
      return W > 0 ? xs.reduce((a, [, v], i) => a + w[i] * v, 0) / W : mean(xs.map(([, v]) => v)); });
    const levels = []; let L = 100; for (const r of rets) { L *= 1 + r; levels.push(L); }
    return { dates, rets, levels };
  }
  /**
   * The closest S&P 500 industry index (GICS code, on EODHD as SP500-<code>.INDX) for an FMP industry, used when FMP's
   * own industry history comes back short. Only close matches are listed; an industry left out goes straight to its
   * companies (companyLevel). The page checks the index is long enough and current before using it (the S&P 500
   * Aluminum index, for one, stops in 2016 when Alcoa left the index).
   */
  const SP_INDEX = {
    "Chemicals - Specialty": ["15101050", "Specialty Chemicals"], "Chemicals": ["151010", "Chemicals"], "Construction Materials": ["151020", "Construction Materials"],
    "Steel": ["15104050", "Steel"], "Agricultural Inputs": ["15101030", "Fertilizers & Agricultural Chemicals"], "Gold": ["15104030", "Gold"], "Copper": ["15104025", "Copper"],
    "Paper, Lumber & Forest Products": ["151050", "Paper & Forest Products"], "Aluminum": ["15104010", "Aluminum"], "Packaging & Containers": ["151030", "Containers & Packaging"],
    "Internet Content & Information": ["502030", "Interactive Media & Services"], "Telecommunications Services": ["501010", "Diversified Telecommunication Services"],
    "Entertainment": ["502020", "Entertainment"], "Advertising Agencies": ["50201010", "Advertising"], "Publishing": ["50201030", "Publishing"], "Broadcasting": ["50201020", "Broadcasting"],
    "Specialty Retail": ["255040", "Specialty Retail"], "Auto - Manufacturers": ["251020", "Automobiles"], "Auto - Parts": ["251010", "Automobile Components"], "Restaurants": ["25301040", "Restaurants"],
    "Travel Services": ["25301020", "Hotels, Resorts & Cruise Lines"], "Travel Lodging": ["25301020", "Hotels, Resorts & Cruise Lines"], "Home Improvement": ["25504030", "Home Improvement Retail"],
    "Apparel - Retail": ["25504010", "Apparel Retail"], "Residential Construction": ["25201030", "Homebuilding"], "Auto - Dealerships": ["25504050", "Automotive Retail"],
    "Gambling, Resorts & Casinos": ["25301010", "Casinos & Gaming"], "Apparel - Footwear & Accessories": ["25203030", "Footwear"], "Leisure": ["252020", "Leisure Products"],
    "Apparel - Manufacturers": ["25203010", "Apparel, Accessories & Luxury Goods"], "Luxury Goods": ["25203010", "Apparel, Accessories & Luxury Goods"], "Furnishings, Fixtures & Appliances": ["25201020", "Home Furnishings"],
    "Beverages - Non-Alcoholic": ["30201030", "Soft Drinks & Non-alcoholic Beverages"], "Household & Personal Products": ["303010", "Household Products"], "Packaged Foods": ["302020", "Food Products"],
    "Food Confectioners": ["302020", "Food Products"], "Agricultural Farm Products": ["30202010", "Agricultural Products & Services"], "Tobacco": ["302030", "Tobacco"],
    "Beverages - Alcoholic": ["30201010", "Brewers"], "Beverages - Wineries & Distilleries": ["30201020", "Distillers & Vintners"], "Food Distribution": ["30101020", "Food Distributors"],
    "Grocery Stores": ["30101030", "Food Retail"], "Discount Stores": ["301010", "Consumer Staples Distribution & Retail"],
    "Oil & Gas Integrated": ["10102010", "Integrated Oil & Gas"], "Oil & Gas Exploration & Production": ["10102020", "Oil & Gas Exploration & Production"], "Oil & Gas Refining & Marketing": ["10102030", "Oil & Gas Refining & Marketing"],
    "Oil & Gas Midstream": ["10102040", "Oil & Gas Storage & Transportation"], "Oil & Gas Equipment & Services": ["101010", "Energy Equipment & Services"], "Oil & Gas Drilling": ["10101010", "Oil & Gas Drilling"], "Coal": ["10102050", "Coal & Consumable Fuels"],
    "Banks - Diversified": ["40101010", "Diversified Banks"], "Banks - Regional": ["40101015", "Regional Banks"], "Asset Management": ["402030", "Capital Markets"], "Financial - Capital Markets": ["402030", "Capital Markets"],
    "Financial - Data & Stock Exchanges": ["40203040", "Financial Exchanges & Data"], "Investment - Banking & Investment Services": ["40203020", "Investment Banking & Brokerage"],
    "Insurance - Brokers": ["40301010", "Insurance Brokers"], "Insurance - Life": ["40301020", "Life & Health Insurance"], "Insurance - Diversified": ["40301030", "Multi-line Insurance"],
    "Insurance - Property & Casualty": ["40301040", "Property & Casualty Insurance"], "Insurance - Reinsurance": ["40301050", "Reinsurance"], "Insurance - Specialty": ["403010", "Insurance"],
    "Drug Manufacturers - General": ["352020", "Pharmaceuticals"], "Drug Manufacturers - Specialty & Generic": ["352020", "Pharmaceuticals"], "Medical - Pharmaceuticals": ["352020", "Pharmaceuticals"],
    "Biotechnology": ["352010", "Biotechnology"], "Medical - Diagnostics & Research": ["352030", "Life Sciences Tools & Services"], "Medical - Devices": ["351010", "Health Care Equipment & Supplies"],
    "Medical - Instruments & Supplies": ["351010", "Health Care Equipment & Supplies"], "Medical - Specialties": ["351010", "Health Care Equipment & Supplies"], "Medical - Care Facilities": ["35102020", "Health Care Facilities"],
    "Medical - Healthcare Information Services": ["351030", "Health Care Technology"], "Medical - Healthcare Plans": ["35102030", "Managed Health Care"], "Medical - Distribution": ["35102010", "Health Care Distributors"],
    "Aerospace & Defense": ["201010", "Aerospace & Defense"], "Industrial - Machinery": ["201060", "Machinery"], "Electrical Equipment & Parts": ["201040", "Electrical Equipment"],
    "Engineering & Construction": ["201030", "Construction & Engineering"], "Industrial - Distribution": ["201070", "Trading Companies & Distributors"], "Integrated Freight & Logistics": ["203010", "Air Freight & Logistics"],
    "Waste Management": ["20201050", "Environmental & Facilities Services"], "Airlines, Airports & Air Services": ["203020", "Passenger Airlines"], "Conglomerates": ["201050", "Industrial Conglomerates"],
    "Trucking": ["20304020", "Trucking"], "Marine Shipping": ["203030", "Marine Transportation"], "Staffing & Employment Services": ["20202010", "Human Resource & Employment Services"],
    "Consulting Services": ["20202020", "Research & Consulting Services"], "Railroads": ["20304010", "Rail Transportation"], "Agricultural - Machinery": ["20106020", "Agricultural & Farm Machinery"],
    "Specialty Business Services": ["202010", "Commercial Services & Supplies"],
    "REIT - Diversified": ["60101010", "Diversified REITs"], "REIT - Industrial": ["60101020", "Industrial REITs"], "REIT - Hotel & Motel": ["60101030", "Hotel & Resort REITs"],
    "REIT - Office": ["60101040", "Office REITs"], "REIT - Healthcare Facilities": ["60101050", "Health Care REITs"], "REIT - Residential": ["60101060", "Residential REITs"],
    "REIT - Retail": ["60101070", "Retail REITs"], "REIT - Specialty": ["60101080", "Specialized REITs"], "REIT - Mortgage": ["402040", "Mortgage REITs"],
    "Real Estate - Development": ["60102030", "Real Estate Development"], "Real Estate - Services": ["60102040", "Real Estate Services"],
    "Semiconductors": ["45301020", "Semiconductors"], "Software - Infrastructure": ["45103020", "Systems Software"], "Software - Application": ["45103010", "Application Software"],
    "Consumer Electronics": ["452020", "Technology Hardware, Storage & Peripherals"], "Computer Hardware": ["452020", "Technology Hardware, Storage & Peripherals"], "Communication Equipment": ["452010", "Communications Equipment"],
    "Hardware, Equipment & Parts": ["452030", "Electronic Equipment, Instruments & Components"], "Information Technology Services": ["451020", "IT Services"], "Technology Distributors": ["45203030", "Technology Distributors"],
    "Electronic Gaming & Multimedia": ["50202020", "Interactive Home Entertainment"],
    "Regulated Electric": ["551010", "Electric Utilities"], "Regulated Gas": ["551020", "Gas Utilities"], "Diversified Utilities": ["551030", "Multi-Utilities"], "Regulated Water": ["551040", "Water Utilities"],
    "Independent Power Producers": ["551050", "Independent Power and Renewable Electricity Producers"], "Renewable Utilities": ["55105020", "Renewable Electricity"],
  };
  /** {ticker, name} of the S&P 500 index nearest an FMP industry on EODHD, or null. */
  const spIndex = (industry) => { const x = SP_INDEX[industry]; return x ? { ticker: `SP500-${x[0]}.INDX`, name: `S&P 500 ${x[1]}` } : null; };
  /** An EODHD price history is enough to stand in for the industry: over 400 days, and its last day within 10 days of today. */
  const enoughHistory = (ser, today) => !!(ser?.dates?.length > 400 && today && (Date.parse(today) - Date.parse(ser.dates[ser.dates.length - 1])) / 864e5 <= 10);

  /**
   * The industry's level built from its own companies, for when FMP's industry series comes back short:
   * list = [{dates, values, w}] (each company's adjusted closes and its weight, e.g. market cap). Each day's return is
   * the weighted mean over the companies that have both that day and the day before (so a company listed later joins
   * when it starts); a day's single-company move is capped at ±50% as a guard against a bad price. -> {dates, rets, levels}
   */
  function companyLevel(list) {
    const cos = (list || []).filter((c) => c?.dates?.length > 1 && isNum(c.w) && c.w > 0).map((c) => { const m = new Map(); c.dates.forEach((d, i) => { const v = Number(c.values[i]); if (v > 0) m.set(String(d).slice(0, 10), v); }); return { m, w: c.w }; });
    const all = [...new Set(cos.flatMap((c) => [...c.m.keys()]))].sort();
    const dates = [], rets = [], levels = []; let L = 100;
    for (let i = 1; i < all.length; i++) {
      let num = 0, den = 0;
      for (const c of cos) { const a = c.m.get(all[i - 1]), b = c.m.get(all[i]); if (a && b) { num += c.w * Math.max(-0.5, Math.min(0.5, b / a - 1)); den += c.w; } }
      if (!den) continue;
      if (!dates.length) { dates.push(all[i - 1]); rets.push(0); levels.push(L); }
      const r = num / den; L *= 1 + r; dates.push(all[i]); rets.push(r); levels.push(L);
    }
    return { dates, rets, levels };
  }
  /** FMP historical-industry-pe rows -> {dates, pe} for one exchange (positive, sane values only). */
  function peSeries(rows, exchange) {
    const pts = (rows || []).filter((r) => (!exchange || r.exchange === exchange) && Number(r.pe) > 0 && Number(r.pe) < 500).map((r) => [String(r.date).slice(0, 10), Number(r.pe)]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const dates = [], pe = []; for (const [d, v] of pts) { if (dates[dates.length - 1] === d) continue; dates.push(d); pe.push(v); }
    return { dates, pe };
  }

  function drawdowns(s, thr = 0.2) {
    const out = []; let peak = 0, troughI = 0, inDD = false;
    for (let i = 0; i < s.levels.length; i++) {
      if (s.levels[i] >= s.levels[peak]) {
        if (inDD) { out[out.length - 1].recovered = s.dates[i]; out[out.length - 1].days_to_recover = i - troughI; inDD = false; }
        peak = i; continue;
      }
      const dd = s.levels[i] / s.levels[peak] - 1;
      if (!inDD && dd <= -thr) { inDD = true; troughI = i; out.push({ peak: s.dates[peak], trough: s.dates[i], depth: dd, days_to_trough: i - peak, recovered: null, days_to_recover: null }); }
      else if (inDD && s.levels[i] < s.levels[troughI]) { troughI = i; const e = out[out.length - 1]; e.trough = s.dates[i]; e.depth = dd; e.days_to_trough = i - peak; }
    }
    const last = s.levels.length - 1;
    const peakAll = s.levels.reduce((m, v, i) => (v > s.levels[m] ? i : m), 0);
    return { episodes: out, current: s.levels[last] / Math.max(...s.levels.slice(Math.max(0, last - 252))) - 1, from_all_time_high: s.levels[last] / s.levels[peakAll] - 1 };
  }

  function feat(lv, i) {
    if (i < 252) return null;
    const sma = lv.slice(i - 199, i + 1).reduce((a, x) => a + x, 0) / 200;
    return [lv[i] / lv[i - 21] - 1, lv[i] / lv[i - 63] - 1, lv[i] / lv[i - 252] - 1, lv[i] / sma - 1];
  }
  const fwd = (lv, i, n) => (i + n < lv.length ? lv[i + n] / lv[i] - 1 : NaN);
  const stats = (a) => ({ n: a.filter(isNum).length, median: quant(a, 0.5), p25: quant(a, 0.25), p75: quant(a, 0.75), pos: a.filter(isNum).length ? a.filter((x) => x > 0).length / a.filter(isNum).length : NaN, mean: mean(a) });

  /**
   * Nearest past setups to today in (1M, 3M, 12M momentum, distance from the 200-day), standardized; spaced at
   * least 15 trading days apart so one episode doesn't count many times. Forward returns per horizon vs all days.
   */
  function analogs(s, { k = 40, spacing = 15 } = {}) {
    const lv = s.levels, last = lv.length - 1;
    const now = feat(lv, last); if (!now) return null;
    const F = []; for (let i = 252; i < last - 21; i++) { const f = feat(lv, i); if (f) F.push([i, f]); }
    if (F.length < 200) return null;
    const sds = [0, 1, 2, 3].map((j) => sd(F.map(([, f]) => f[j])) || 1);
    const dist = F.map(([i, f]) => [i, Math.sqrt(f.reduce((a, x, j) => a + ((x - now[j]) / sds[j]) ** 2, 0))]).sort((a, b) => a[1] - b[1]);
    const picked = [];
    for (const [i] of dist) { if (picked.every((p) => Math.abs(p - i) >= spacing)) picked.push(i); if (picked.length >= k) break; }
    const out = { now: { r1m: now[0], r3m: now[1], r12m: now[2], vs200: now[3] }, n: picked.length, dates: picked.map((i) => s.dates[i]).sort(), horizons: {}, all: {} };
    for (const [h, n] of Object.entries(H)) {
      out.horizons[h] = stats(picked.map((i) => fwd(lv, i, n)));
      const allIdx = []; for (let i = 252; i + n < lv.length; i += 5) allIdx.push(i);
      out.all[h] = stats(allIdx.map((i) => fwd(lv, i, n)));
    }
    return out;
  }

  /** Today's P/E percentile in its own history, and 12-month returns from days with a similar percentile. */
  function valuation(s, pes) {
    if (!pes?.dates?.length || pes.dates.length < 500) return null;
    const cur = pes.pe[pes.pe.length - 1];
    const sorted = [...pes.pe].sort((a, b) => a - b);
    const pctOf = (v) => sorted.filter((x) => x <= v).length / sorted.length;
    const p = pctOf(cur);
    const idx = new Map(s.dates.map((d, i) => [d, i]));
    const near = [];
    for (let j = 0; j < pes.dates.length; j += 5) { const i = idx.get(pes.dates[j]); if (i === undefined) continue; if (Math.abs(pctOf(pes.pe[j]) - p) <= 0.1) near.push(fwd(s.levels, i, 252)); }
    const q = [0.2, 0.4, 0.6, 0.8].map((x) => quant(pes.pe, x));
    return { pe: cur, percentile: p, from: pes.dates[0], median: quant(pes.pe, 0.5), quintiles: q, low: sorted[0], high: sorted[sorted.length - 1], fwd12_similar: stats(near) };
  }
  /** Average and share-positive return by calendar month (month-end to month-end). */
  function seasonality(s) {
    const ends = []; for (let i = 0; i < s.dates.length; i++) if (i === s.dates.length - 1 || s.dates[i + 1].slice(0, 7) !== s.dates[i].slice(0, 7)) ends.push(i);
    const by = Array.from({ length: 12 }, () => []);
    for (let k = 1; k < ends.length; k++) { const m = Number(s.dates[ends[k]].slice(5, 7)) - 1; by[m].push(s.levels[ends[k]] / s.levels[ends[k - 1]] - 1); }
    return by.map((a, m) => ({ month: m + 1, mean: mean(a), median: quant(a, 0.5), pos: a.length ? a.filter((x) => x > 0).length / a.length : NaN, n: a.length }));
  }
  /** 6-month industry returns by rate regime (IEF 6-month return: <= -3% yields rising, >= +3% falling). */
  function rateRegime(s, ief) {
    if (!ief?.dates?.length) return null;
    const im = new Map(ief.dates.map((d, i) => [d, i]));
    const reg = (j) => { if (j < 126) return null; const r = ief.closes[j] / ief.closes[j - 126] - 1; return r <= -0.03 ? "yields rising" : r >= 0.03 ? "yields falling" : "stable"; };
    const B = { "yields rising": [], "yields falling": [], stable: [] };
    for (let i = 0; i < s.dates.length; i += 5) { const j = im.get(s.dates[i]); if (j === undefined) continue; const g = reg(j); if (g) B[g].push(fwd(s.levels, i, 126)); }
    const lastJ = ief.dates.length - 1;
    return { now: reg(lastJ), ief_6m: lastJ >= 126 ? ief.closes[lastJ] / ief.closes[lastJ - 126] - 1 : NaN, by: Object.fromEntries(Object.entries(B).map(([k, v]) => [k, stats(v)])) };
  }
  /** Daily-return correlation between the long-run index and the run's own index over their overlap. */
  function tracking(s, index) {
    if (!index?.dates?.length) return null;
    const m = new Map(s.dates.map((d, i) => [d, s.rets[i]]));
    const a = [], b = [];
    for (let i = 1; i < index.dates.length; i++) { const r = m.get(index.dates[i]); if (!isNum(r)) continue; a.push(r); b.push(index.levels[i] / index.levels[i - 1] - 1); }
    if (a.length < 60) return null;
    const ma = mean(a), mb = mean(b); let c = 0, va = 0, vb = 0;
    for (let i = 0; i < a.length; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; }
    return { corr: c / Math.sqrt(va * vb), n: a.length };
  }

  /** Everything at once. perfRows, peRows: FMP rows; primary: exchange holding most of the top-50's market cap. */
  function build({ perfRows, peRows, primary, weights, ief, index }) {
    const s = levelSeries(perfRows, weights);
    if (s.dates.length < 600) return null;
    const pes = peSeries(peRows, primary);
    const an = analogs(s);
    const base = Object.fromEntries(Object.keys(H).map((h) => [h, an?.horizons?.[h]?.n >= 10 ? an.horizons[h].pos : an?.all?.[h]?.pos]));
    return { from: s.dates[0], to: s.dates[s.dates.length - 1], days: s.dates.length, primary, drawdowns: drawdowns(s), analogs: an, valuation: valuation(s, pes),
      seasonality: seasonality(s), rates: rateRegime(s, ief), tracking: tracking(s, index), base_prob_up: base,
      returns: { "1Y": s.levels.length > 252 ? s.levels[s.levels.length - 1] / s.levels[s.levels.length - 253] - 1 : NaN } };
  }

  // ---------------------------------------------------------------- peers
  /** Compound an industry's daily average change over the last n trading days. */
  function trailing(rows, n, weights = null) { const s = levelSeries(rows, weights); const L = s.levels.length; return L > n ? s.levels[L - 1] / s.levels[L - 1 - n] - 1 : NaN; }
  /**
   * Return over the last `months` calendar months, from a {dates, closes|levels} series: the last value on or
   * before (end - months) to the last value. NaN only when the series doesn't reach back within 10 days of the start.
   */
  function trailingByDate(ser, end, months) {
    const d = ser?.dates || [], v = ser?.closes || ser?.levels || []; if (!d.length) return NaN;
    const last = d.length - 1, endD = end && end < d[last] ? end : d[last];
    const t = new Date(endD + "T00:00:00Z"); t.setUTCMonth(t.getUTCMonth() - months); const start = t.toISOString().slice(0, 10);
    let i = -1; for (let k = 0; k < d.length; k++) { if (d[k] <= start) i = k; else break; }
    if (i < 0) { if (!d[0] || (Date.parse(d[0]) - Date.parse(start)) / 864e5 > 10) return NaN; i = 0; }
    let j = last; while (j > 0 && d[j] > endD) j--;
    return v[i] > 0 && v[j] > 0 ? v[j] / v[i] - 1 : NaN;
  }
  /**
   * peers: [{industry, rows (1 year of FMP performance), pe: {NASDAQ, NYSE}, companies, total_market_cap}]; self: the industry name.
   * Returns rows sorted by total market cap, with this industry's rank on 3M and 1Y return and P/E.
   */
  function peerTable(peers, self) {
    const rows = peers.map((p) => { const pe = isNum(p.pe_value) ? [p.pe_value] : [p.pe?.NASDAQ, p.pe?.NYSE].filter((x) => x > 0 && x < 500);
      return { industry: p.industry, self: p.industry === self, companies: p.companies, total_market_cap: p.total_market_cap,
        ...(() => { const s = levelSeries(p.rows, p.weights); const r = (m) => trailingByDate(s, null, m); return { r1m: r(1), r3m: r(3), r6m: r(6), r1y: r(12) }; })(), pe: pe.length ? mean(pe) : NaN }; });
    const rank = (k, up) => { const v = rows.filter((r) => isNum(r[k])).sort((a, b) => (up ? b[k] - a[k] : a[k] - b[k])); const i = v.findIndex((r) => r.self); return i < 0 ? null : { rank: i + 1, of: v.length }; };
    return { rows: rows.sort((a, b) => (b.total_market_cap || 0) - (a.total_market_cap || 0)), rank_r3m: rank("r3m", true), rank_r1y: rank("r1y", true), rank_pe_cheapest: rank("pe", false),
      median_pe: quant(rows.map((r) => r.pe), 0.5), median_r1y: quant(rows.map((r) => r.r1y), 0.5) };
  }

  function digest(h, peers, etf) {
    const p = (x, d = 1) => (isNum(x) ? `${x >= 0 ? "+" : ""}${(x * 100).toFixed(d)}%` : "n/a");
    const L = [];
    if (h) {
      L.push(`LONG HISTORY AND BASE RATES (code; FMP equal-weighted industry index ${h.from} to ${h.to}, every listed company including ones that later failed or were bought${h.tracking ? `; tracks this run's top-50 index with daily correlation ${h.tracking.corr.toFixed(2)}` : ""})`);
      const dd = h.drawdowns;
      if (dd) L.push(`Drawdowns of 20%+: ${dd.episodes.length}. ${dd.episodes.slice(-5).map((e) => `${e.peak}→${e.trough} ${p(e.depth, 0)} (${e.days_to_trough} days down${e.recovered ? `, ${e.days_to_recover} days to recover` : ", not recovered"})`).join("; ")}. Now ${p(dd.current)} from the 1-year high, ${p(dd.from_all_time_high)} from the all-time high.`);
      const a = h.analogs;
      if (a) L.push(`Setups most like today (1M ${p(a.now.r1m)}, 3M ${p(a.now.r3m)}, 12M ${p(a.now.r12m)}, ${p(a.now.vs200)} vs 200-day; ${a.n} analogs, e.g. ${a.dates.slice(-4).join(", ")}): ` + Object.keys(H).map((k) => `${k} median ${p(a.horizons[k].median)} (middle half ${p(a.horizons[k].p25)} to ${p(a.horizons[k].p75)}), up ${isNum(a.horizons[k].pos) ? Math.round(a.horizons[k].pos * 100) : "n/a"}% of the time vs ${isNum(a.all[k].pos) ? Math.round(a.all[k].pos * 100) : "n/a"}% for all days`).join("; ") + ".");
      const v = h.valuation;
      if (v) L.push(`P/E ${v.pe.toFixed(1)} is at the ${Math.round(v.percentile * 100)}th percentile of its history since ${v.from} (median ${v.median.toFixed(1)}, range ${v.low.toFixed(1)}-${v.high.toFixed(1)}); 12 months after similar P/E percentiles the industry's median return was ${p(v.fwd12_similar.median)}, up ${isNum(v.fwd12_similar.pos) ? Math.round(v.fwd12_similar.pos * 100) : "n/a"}% of the time (${v.fwd12_similar.n} samples).`);
      if (h.rates?.now) { const r = h.rates; L.push(`Rate regime now: ${r.now} (IEF ${p(r.ief_6m)} over 6 months). Industry's next-6-month median return by regime: ${Object.entries(r.by).map(([k, x]) => `${k} ${p(x.median)} (up ${isNum(x.pos) ? Math.round(x.pos * 100) : "n/a"}%, n=${x.n})`).join("; ")}.`); }
      if (h.seasonality) { const m = new Date().getUTCMonth(); const nx = [h.seasonality[m], h.seasonality[(m + 1) % 12]]; L.push(`Seasonality: ${nx.map((x) => `month ${x.month} average ${p(x.mean)}, up ${isNum(x.pos) ? Math.round(x.pos * 100) : "n/a"}% of years`).join("; ")}.`); }
      L.push(`Base-rate chance the industry is higher: ${Object.entries(h.base_prob_up).map(([k, v]) => `${k} ${isNum(v) ? Math.round(v * 100) + "%" : "n/a"}`).join(", ")}. Start your probabilities from these and move them only for specific evidence.`);
    }
    if (peers?.rows?.length) {
      L.push(`SECTOR PEERS (FMP industry data): ${peers.rows.slice(0, 14).map((r) => `${r.self ? "**" : ""}${r.industry}${r.self ? "**" : ""} P/E ${isNum(r.pe) ? r.pe.toFixed(1) : "n/a"}, 1M ${p(r.r1m)}, 3M ${p(r.r3m)}, 6M ${p(r.r6m)}, 1Y ${p(r.r1y)}`).join("; ")}. This industry ranks ${peers.rank_r1y ? `#${peers.rank_r1y.rank} of ${peers.rank_r1y.of} on 1-year return` : "n/a"}, ${peers.rank_r3m ? `#${peers.rank_r3m.rank} of ${peers.rank_r3m.of} on 3-month` : ""}, ${peers.rank_pe_cheapest ? `#${peers.rank_pe_cheapest.rank} cheapest of ${peers.rank_pe_cheapest.of} on P/E` : ""} (sector median P/E ${isNum(peers.median_pe) ? peers.median_pe.toFixed(1) : "n/a"}).`);
    }
    if (etf) L.push(`Sector ETF ${etf.symbol}: 1M ${p(etf.r1m)}, 3M ${p(etf.r3m)}, 6M ${p(etf.r6m)}, 1Y ${p(etf.r1y)}; the industry vs the ETF: 3M ${p(etf.vs_r3m)}, 6M ${p(etf.vs_r6m)}, 1Y ${p(etf.vs_r1y)}.`);
    return L.join("\n");
  }

  const History = { H, levelSeries, companyLevel, spIndex, enoughHistory, SP_INDEX, peSeries, drawdowns, analogs, valuation, seasonality, rateRegime, tracking, build, trailing, trailingByDate, peerTable, digest, quant };
  if (typeof module !== "undefined" && module.exports) module.exports = History;
  else root.History = History;
})(typeof window !== "undefined" ? window : globalThis);
