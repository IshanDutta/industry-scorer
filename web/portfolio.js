/* Industry Scorer: an ETF or mutual fund, seen through the industries it holds.
 *
 * Code only (no I/O). Step 1 of the fund analysis: read a fund from both sources (FMP: every holding with its
 * ticker and weight, refreshed daily; EODHD: the fund's facts, its asset mix, and for ETFs each holding's own
 * sector and industry), sort every holding into what it is (a US stock, a foreign listing, a private company,
 * cash, a derivative), match each US stock to an industry (the saved industry runs first, then EODHD's label,
 * then an FMP profile), and report how much of the fund the saved industry analysis covers.
 */
(function (root) {
  "use strict";
  const isNum = (x) => typeof x === "number" && Number.isFinite(x);
  const n = (x) => { if (x === null || x === undefined || x === "") return NaN; const v = Number(String(x).replace(/[%,\s]/g, "")); return v; };
  const lc = (s) => String(s || "").toLowerCase();
  // FMP's industries (its directory's list), and the names EODHD (and other GICS-like sources) use for the closest one.
  const FMP_INDUSTRIES = ["Steel", "Silver", "Other Precious Metals", "Gold", "Copper", "Aluminum", "Paper, Lumber & Forest Products", "Industrial Materials", "Construction Materials", "Chemicals - Specialty", "Chemicals", "Agricultural Inputs", "Telecommunications Services", "Internet Content & Information", "Publishing", "Broadcasting", "Advertising Agencies", "Entertainment", "Travel Lodging", "Travel Services", "Specialty Retail", "Luxury Goods", "Home Improvement", "Residential Construction", "Department Stores", "Personal Products & Services", "Leisure", "Gambling, Resorts & Casinos", "Furnishings, Fixtures & Appliances", "Restaurants", "Auto - Parts", "Auto - Manufacturers", "Auto - Recreational Vehicles", "Auto - Dealerships", "Apparel - Retail", "Apparel - Manufacturers", "Apparel - Footwear & Accessories", "Packaging & Containers", "Tobacco", "Grocery Stores", "Discount Stores", "Household & Personal Products", "Packaged Foods", "Food Distribution", "Food Confectioners", "Agricultural Farm Products", "Education & Training Services", "Beverages - Wineries & Distilleries", "Beverages - Non-Alcoholic", "Beverages - Alcoholic", "Uranium", "Solar", "Oil & Gas Refining & Marketing", "Oil & Gas Midstream", "Oil & Gas Integrated", "Oil & Gas Exploration & Production", "Oil & Gas Equipment & Services", "Oil & Gas Energy", "Oil & Gas Drilling", "Coal", "Shell Companies", "Investment - Banking & Investment Services", "Insurance - Specialty", "Insurance - Reinsurance", "Insurance - Property & Casualty", "Insurance - Life", "Insurance - Diversified", "Insurance - Brokers", "Financial - Mortgages", "Financial - Diversified", "Financial - Data & Stock Exchanges", "Financial - Credit Services", "Financial - Conglomerates", "Financial - Capital Markets", "Banks - Regional", "Banks - Diversified", "Banks", "Asset Management", "Asset Management - Bonds", "Asset Management - Income", "Asset Management - Leveraged", "Asset Management - Cryptocurrency", "Asset Management - Global", "Medical - Specialties", "Medical - Pharmaceuticals", "Medical - Instruments & Supplies", "Medical - Healthcare Plans", "Medical - Healthcare Information Services", "Medical - Equipment & Services", "Medical - Distribution", "Medical - Diagnostics & Research", "Medical - Devices", "Medical - Care Facilities", "Drug Manufacturers - Specialty & Generic", "Drug Manufacturers - General", "Biotechnology", "Waste Management", "Trucking", "Railroads", "Aerospace & Defense", "Marine Shipping", "Integrated Freight & Logistics", "Airlines, Airports & Air Services", "General Transportation", "Manufacturing - Tools & Accessories", "Manufacturing - Textiles", "Manufacturing - Miscellaneous", "Manufacturing - Metal Fabrication", "Industrial - Distribution", "Industrial - Specialties", "Industrial - Pollution & Treatment Controls", "Environmental Services", "Industrial - Machinery", "Industrial - Infrastructure Operations", "Industrial - Capital Goods", "Consulting Services", "Business Equipment & Supplies", "Staffing & Employment Services", "Rental & Leasing Services", "Engineering & Construction", "Security & Protection Services", "Specialty Business Services", "Construction", "Conglomerates", "Electrical Equipment & Parts", "Agricultural - Machinery", "Agricultural - Commodities/Milling", "REIT - Specialty", "REIT - Retail", "REIT - Residential", "REIT - Office", "REIT - Mortgage", "REIT - Industrial", "REIT - Hotel & Motel", "REIT - Healthcare Facilities", "REIT - Diversified", "Real Estate - Services", "Real Estate - Diversified", "Real Estate - Development", "Real Estate - General", "Information Technology Services", "Hardware, Equipment & Parts", "Computer Hardware", "Electronic Gaming & Multimedia", "Software - Services", "Software - Infrastructure", "Software - Application", "Semiconductors", "Media & Entertainment", "Communication Equipment", "Technology Distributors", "Consumer Electronics", "Renewable Utilities", "Regulated Water", "Regulated Gas", "Regulated Electric", "Independent Power Producers", "Diversified Utilities", "General Utilities"];
  const IND_ALIAS = {"semiconductor equipment & materials": "Semiconductors", "semiconductor equipment": "Semiconductors", "internet retail": "Specialty Retail", "medical devices": "Medical - Devices", "medical instruments & supplies": "Medical - Instruments & Supplies", "diagnostics & research": "Medical - Diagnostics & Research", "healthcare plans": "Medical - Healthcare Plans", "medical distribution": "Medical - Distribution", "medical care facilities": "Medical - Care Facilities", "health information services": "Medical - Healthcare Information Services", "pharmaceutical retailers": "Medical - Pharmaceuticals", "capital markets": "Financial - Capital Markets", "financial data & stock exchanges": "Financial - Data & Stock Exchanges", "credit services": "Financial - Credit Services", "mortgage finance": "Financial - Mortgages", "financial conglomerates": "Financial - Conglomerates", "insurance brokers": "Insurance - Brokers", "oil & gas e&p": "Oil & Gas Exploration & Production", "thermal coal": "Coal", "coking coal": "Coal", "utilities - regulated electric": "Regulated Electric", "utilities - regulated gas": "Regulated Gas", "utilities - regulated water": "Regulated Water", "utilities - diversified": "Diversified Utilities", "utilities - independent power producers": "Independent Power Producers", "utilities - renewable": "Renewable Utilities", "real estate services": "Real Estate - Services", "specialty industrial machinery": "Industrial - Machinery", "farm & heavy construction machinery": "Agricultural - Machinery", "industrial distribution": "Industrial - Distribution", "building products & equipment": "Construction", "airlines": "Airlines, Airports & Air Services", "airports & air services": "Airlines, Airports & Air Services", "pollution & treatment controls": "Industrial - Pollution & Treatment Controls", "tools & accessories": "Manufacturing - Tools & Accessories", "metal fabrication": "Manufacturing - Metal Fabrication", "textile manufacturing": "Manufacturing - Textiles", "electronic components": "Hardware, Equipment & Parts", "scientific & technical instruments": "Hardware, Equipment & Parts", "electronics & computer distribution": "Technology Distributors", "telecom services": "Telecommunications Services", "auto manufacturers": "Auto - Manufacturers", "auto parts": "Auto - Parts", "auto & truck dealerships": "Auto - Dealerships", "recreational vehicles": "Auto - Recreational Vehicles", "apparel retail": "Apparel - Retail", "apparel manufacturing": "Apparel - Manufacturers", "footwear & accessories": "Apparel - Footwear & Accessories", "home improvement retail": "Home Improvement", "lodging": "Travel Lodging", "resorts & casinos": "Gambling, Resorts & Casinos", "gambling": "Gambling, Resorts & Casinos", "personal services": "Personal Products & Services", "beverages - brewers": "Beverages - Alcoholic", "confectioners": "Food Confectioners", "farm products": "Agricultural Farm Products", "specialty chemicals": "Chemicals - Specialty", "other precious metals & mining": "Other Precious Metals", "other industrial metals & mining": "Industrial Materials", "building materials": "Construction Materials", "lumber & wood production": "Paper, Lumber & Forest Products", "paper & paper products": "Paper, Lumber & Forest Products", "trucking": "Trucking", "specialty business services": "Specialty Business Services", "infrastructure operations": "Industrial - Infrastructure Operations", "semiconductors & semiconductor equipment": "Semiconductors", "software": "Software - Application", "interactive media & services": "Internet Content & Information", "broadline retail": "Specialty Retail", "health care equipment & supplies": "Medical - Devices", "pharmaceuticals": "Drug Manufacturers - General"};
  const FMP_LC = new Map(FMP_INDUSTRIES.map((x) => [lc(x), x]));
  const STOPW = new Set(["&", "and", "the", "of", "-", "services", "products"]);
  /**
   * The closest FMP industry to a label from another source (EODHD's "Semiconductor Equipment & Materials" is FMP's
   * "Semiconductors"): exact (dashes normalized), then a known alias, then the FMP name sharing the most words (at least
   * half). null when nothing is close; the holding then gets an FMP profile instead.
   */
  function toFmpIndustry(label) {
    const t = lc(label).replace(/\s*[—–-]\s*/g, " - ").replace(/\s+/g, " ").trim(); if (!t) return null;
    if (FMP_LC.has(t)) return FMP_LC.get(t);
    if (IND_ALIAS[t]) return IND_ALIAS[t];
    const words = (x) => new Set(lc(x).replace(/[^a-z& ]+/g, " ").split(/\s+/).filter((w) => w && !STOPW.has(w)).map((w) => w.replace(/s$/, "")));
    const a = words(t); if (!a.size) return null;
    let best = null, bs = 0; for (const f of FMP_INDUSTRIES) { if (/^asset management - /i.test(f)) continue; const b = words(f), inter = [...a].filter((w) => b.has(w)).length, sc = inter / Math.max(a.size, b.size); if (sc > bs) { bs = sc; best = f; } }
    return bs >= 0.5 ? best : null;
  }
  const CO = () => (typeof module !== "undefined" && module.exports ? require("./company.js") : root.Company);
  const UNI = () => (typeof module !== "undefined" && module.exports ? require("./universe.js") : root.Universe);
  const SECTORS = ["Technology", "Financial Services", "Consumer Cyclical", "Consumer Defensive", "Basic Materials", "Communication Services", "Healthcare", "Industrials", "Energy", "Utilities", "Real Estate"];
  const SECTOR_ALIAS = { "consumer cyclicals": "Consumer Cyclical", "consumer staples": "Consumer Defensive", "health care": "Healthcare", "materials": "Basic Materials", "information technology": "Technology", "financials": "Financial Services", "consumer discretionary": "Consumer Cyclical", "telecommunication services": "Communication Services" };
  const sectorName = (s) => { const k = lc(s).trim(); return SECTOR_ALIAS[k] || SECTORS.find((x) => lc(x) === k) || null; };
  const SPDR = { Technology: "XLK", "Financial Services": "XLF", "Consumer Cyclical": "XLY", "Consumer Defensive": "XLP", "Basic Materials": "XLB",
    "Communication Services": "XLC", Healthcare: "XLV", Industrials: "XLI", Energy: "XLE", Utilities: "XLU", "Real Estate": "XLRE" };

  /** "Alphabet Inc. Class A", "ALPHABET INC CL A" -> "alphabet": what's left of a name once legal forms and share classes go. */
  function nameKey(s) {
    return lc(s).replace(/[&+]/g, " ").replace(/\band\b/g, " ").replace(/\((?:the)\)|\(.*?\)/g, " ").replace(/[.,/'’]/g, " ")
      .replace(/\b(class|cl|series|ser)\s+[a-z0-9-]{1,3}\b/g, " ").replace(/\b(non\s*vtg|non\s*voting|vtg|shs|shares|ordinary|common|stock|ads|adr|sponsored|new|old)\b/g, " ")
      .replace(/\b(the|inc|incorporated|corp|corporation|co|company|companies|plc|ltd|limited|sa|nv|ag|se|holdings?|group|llc|lp)\b/g, " ")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }
  /** "BRK-B", "BRK.B", "BRK/B" -> "BRK-B"; the root ("BRK") for matching another share class. */
  const tick = (t) => String(t || "").trim().toUpperCase().replace(/[/ ]/g, "-");
  const tickRoot = (t) => tick(t).replace(/-[A-Z]{1,2}$/, "");
  // An exchange suffix (SHOP.TO, 000660.KS, BATS.L): a listing outside the US. A US share class is "-" plus a letter (FMP) or
  // "." plus a letter (BRK.B), so a one-letter suffix only counts as foreign when it's an exchange's (London, Tokyo, ...).
  const EXCH = new Set(["L", "T", "F", "V", "TO", "CN", "NE", "KS", "KQ", "HE", "AS", "BR", "PA", "DE", "SW", "MI", "MC", "ST", "CO", "OL", "IR", "LS", "VI", "WA", "HK", "SS", "SZ", "TW", "TWO",
    "AX", "NZ", "SA", "MX", "JO", "BO", "NS", "SI", "TA", "KL", "BK", "JK", "IS", "AT", "PR", "BD", "XC", "SN", "LIM", "BA", "SG", "DU", "MU", "BE", "HM", "XETRA", "TSE", "LSE"]);
  const isForeign = (t) => { const s = String(t || "").trim().toUpperCase(), m = s.match(/\.([A-Z]{1,5})$/); return /^\d/.test(s) || (!!m && EXCH.has(m[1])); };
  const CASH_RE = /\b(us dollars?|u\.?s\.? dollar|cash|money market|cash central fund|treasury bills?|t-bills?|repo|repurchase|sweep|government (?:money|portfolio)|liquidity fund)\b/i;
  const DERIV_RE = /\b(futures?|e-?mini|index contracts?|swaps?|options?|forwards?|cvr|contra)\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\d{2}\b/i;
  const FUT_TICK_RE = /^[A-Z]{1,4}[FGHJKMNQUVXZ]\d$/; // IXRZ6: an exchange futures code
  const BOND_RE = /\d(?:\.\d+)?\s?%\s+\d{1,2}\/\d{1,2}\/\d{2,4}|\bnotes? due\b|\bbonds?\b|\bdebentures?\b/i;
  const PRIVATE_RE = /\bseries [a-z0-9-]+\b|\bunits?\b|\bpbc\b|\block ?up\b|\bllc\b/i;

  /** What one holding is: stock (US listing), foreign (listed abroad), private (no listing), cash, derivative, bond, other. */
  function kindOf(h) {
    const t = tick(h.ticker), name = h.name || "";
    if (CASH_RE.test(name) && !t) return "cash";
    // Company names can contain these words (Option Care Health), so they only count for a line with no ticker.
    if ((!t && DERIV_RE.test(name)) || (t && FUT_TICK_RE.test(t))) return "derivative";
    if (!t && BOND_RE.test(name)) return "bond";
    if (t && isForeign(t)) return "foreign";
    if (t) return CASH_RE.test(name) && /\bfund\b/i.test(name) ? "cash" : "stock";
    if (CASH_RE.test(name)) return "cash";
    return PRIVATE_RE.test(name) || h.name ? "private" : "other";
  }

  /** FMP etfAndMutualFunds "holdings" rows -> [{ticker, name, isin, weight (0-1), value, shares, date}]. */
  function fromFmp(rows) {
    return (rows || []).filter((r) => r && (r.asset || r.name)).map((r) => ({ ticker: tick(r.asset), name: String(r.name || "").trim(), isin: r.isin || "", cusip: r.securityCusip || "",
      weight: isNum(n(r.weightPercentage)) ? n(r.weightPercentage) / 100 : NaN, value: n(r.marketValue), shares: n(r.sharesNumber), date: String(r.updatedAt || "").slice(0, 10) }));
  }
  /** EODHD ETF_Data.Holdings (all of an ETF's holdings, each with its sector and industry) -> the same shape plus sector/industry. */
  function fromEodEtf(f) {
    const H = f?.ETF_Data?.Holdings || {};
    return Object.values(H).filter(Boolean).map((r) => ({ ticker: tick(r.Code), name: String(r.Name || "").trim(), weight: isNum(n(r["Assets_%"])) ? n(r["Assets_%"]) / 100 : NaN,
      sector: sectorName(r.Sector), industry: r.Industry || "", country: r.Country || "", exchange: r.Exchange || "" }));
  }
  /** EODHD's top holdings for a mutual fund (names and weights only, from the last filing). */
  function eodTop(f) {
    if (f?.ETF_Data) return Object.values(f.ETF_Data.Top_10_Holdings || {}).map((r) => ({ name: r.Name, ticker: tick(r.Code), weight: n(r["Assets_%"]) / 100 }));
    return Object.values(f?.Top_Holdings || {}).map((r) => ({ name: r.Name, ticker: "", weight: n(r.Weight) / 100 })).filter((r) => isNum(r.weight));
  }

  const pct01 = (v) => (isNum(n(v)) ? n(v) / 100 : null);
  /** The fund's facts from both sources, EODHD first where it has them, FMP filling the rest. */
  function facts(sym, fmpInfo, eod) {
    const I = Array.isArray(fmpInfo) ? fmpInfo[0] || {} : fmpInfo || {}, G = eod?.General || {}, E = eod?.ETF_Data || null, M = eod && !E ? eod : null;
    const type = G.Type === "ETF" || E ? "ETF" : G.Type === "FUND" || M ? "Mutual fund" : I.avgVolume === 0 ? "Mutual fund" : "ETF";
    // Asset mix: ETFs file it as an object keyed by type, mutual funds as a numbered list.
    const mix = {}; const add = (k, v) => { if (!isNum(n(v))) return; const key = /non.?us/i.test(k) ? "stock_nonus" : /stock/i.test(k) ? "stock_us" : /cash/i.test(k) ? "cash" : /bond/i.test(k) ? "bond" : "other"; mix[key] = (mix[key] || 0) + n(v) / 100; };
    if (E?.Asset_Allocation) for (const [k, v] of Object.entries(E.Asset_Allocation)) add(k, v?.["Net_Assets_%"]);
    if (M?.Asset_Allocation) for (const v of Object.values(M.Asset_Allocation)) add(v?.Type || "", v?.["Net_%"]);
    const sectors = {};
    if (E?.Sector_Weights) for (const [k, v] of Object.entries(E.Sector_Weights)) { const s = sectorName(k); if (s && isNum(n(v?.["Equity_%"]))) sectors[s] = n(v["Equity_%"]) / 100; }
    if (M?.Sector_Weights) for (const grp of ["Cyclical", "Defensive", "Sensitive"]) for (const v of Object.values(M.Sector_Weights[grp] || {})) { const s = sectorName(v?.Name); if (s && isNum(n(v["Amount_%"]))) sectors[s] = n(v["Amount_%"]) / 100; }
    if (!Object.keys(sectors).length) for (const x of I.sectorsList || []) { const s = sectorName(x.industry); if (s && isNum(n(x.exposure))) sectors[s] = n(x.exposure) / 100; }
    const P = E ? eod?.ETF_Data?.Performance || {} : {};
    return {
      symbol: sym, type, name: G.Name || I.name || sym, family: E?.Company_Name || G.Fund_Family || I.etfCompany || "", category: (G.Category || G.Fund_Category || "").replace(/^Unclassified$/i, "") || I.assetClass || "",
      description: G.Description || G.Fund_Summary || I.description || "", inception: E?.Inception_Date || M?.Inception_Date || I.inceptionDate || "",
      expense: isNum(n(E?.NetExpenseRatio)) && n(E.NetExpenseRatio) > 0 ? n(E.NetExpenseRatio) : pct01(M?.Expense_Ratio) ?? pct01(I.expenseRatio),
      aum: n(E?.TotalAssets) > 0 ? n(E.TotalAssets) : n(M?.Portfolio_Net_Assets) > 0 ? n(M.Portfolio_Net_Assets) : n(I.assetsUnderManagement) || null,
      turnover: isNum(n(E?.AnnualHoldingsTurnover)) ? n(E.AnnualHoldingsTurnover) : null, yield: pct01(E?.Yield ?? M?.Yield),
      holdings_count: n(E?.Holdings_Count) || n(I.holdingsCount) || null, nav: n(M?.Nav ?? I.nav) || null,
      mix: Object.keys(mix).length ? mix : null, sectors, eod_date: G.UpdatedAt || M?.Update_Date || "", fmp_date: String(I.updatedAt || "").slice(0, 10),
      perf: E ? { vol_1y: pct01(P["1y_Volatility"]), vol_3y: pct01(P["3y_Volatility"]), sharpe_3y: n(P["3y_SharpRatio"]), ret_ytd: pct01(P.Returns_YTD), ret_1y: pct01(P.Returns_1Y), ret_3y: pct01(P.Returns_3Y), ret_5y: pct01(P.Returns_5Y), ret_10y: pct01(P.Returns_10Y), beta: n(eod?.Technicals?.Beta) }
        : M ? { ret_ytd: pct01(M.Yield_YTD), ret_1y: pct01(M.Yield_1Year_YTD), ret_3y: pct01(M.Yield_3Year_YTD), ret_5y: pct01(M.Yield_5Year_YTD) } : {},
    };
  }

  /**
   * The ticker -> industry lookup: every company in the saved runs (coIndex.cos: {symbol: {industry, slug, sector, name, rank}}),
   * by ticker, by the root of another share class (GOOGL -> GOOG kept by the run, BRK-B -> BRK-A), and by name.
   */
  function lookup(cos) {
    const byT = new Map(), byRoot = new Map(), byName = new Map();
    for (const [sym, c] of Object.entries(cos || {})) { const t = tick(sym); byT.set(t, c); if (!byRoot.has(tickRoot(t))) byRoot.set(tickRoot(t), c); const k = nameKey(c.name); if (k && !byName.has(k)) byName.set(k, c); }
    return (h) => {
      const t = tick(h.ticker);
      if (t && byT.has(t)) return { c: byT.get(t), via: "saved runs" };
      const k = nameKey(h.name);
      if (k && byName.has(k)) return { c: byName.get(k), via: "saved runs (another share class)" };
      if (t && byRoot.has(tickRoot(t)) && tickRoot(t) !== t && k && nameKey(byRoot.get(tickRoot(t)).name).split(" ")[0] === k.split(" ")[0]) return { c: byRoot.get(tickRoot(t)), via: "saved runs (another share class)" };
      return null;
    };
  }

  /**
   * Every holding with what it is and its industry. fmpH/eodH: holdings from each source (FMP is the main list;
   * EODHD's own list fills in for an ETF FMP has nothing for). cos: the saved runs' companies. profiles: {TICKER:
   * {industry, sector}} already looked up from FMP. Returns [{ticker, name, weight, kind, industry, sector, slug, via, top50}].
   */
  function mapHoldings(fmpH, eodH, cos, profiles = {}) {
    const base = fmpH?.length ? fmpH : eodH || [];
    const eodBy = new Map((eodH || []).map((h) => [tick(h.ticker), h]));
    const find = lookup(cos);
    return base.filter((h) => isNum(h.weight) && h.weight > 0).map((h) => {
      const kind = kindOf(h), out = { ticker: h.ticker, name: h.name, weight: h.weight, px: isNum(h.value) && h.shares > 0 ? h.value / h.shares : NaN, kind, industry: null, sector: null, slug: null, via: null, top50: false, rank: null };
      if (kind !== "stock") return out;
      const r = find(h);
      if (r) return { ...out, industry: r.c.industry, sector: r.c.sector || null, slug: r.c.slug, via: r.via, top50: true, rank: r.c.rank ?? null, run_symbol: r.c.symbol };
      const e = eodBy.get(tick(h.ticker)) || (h.industry ? h : null);
      const ei0 = e?.industry ? toFmpIndustry(e.industry) : null, eh = ei0 ? UNI()?.home(ei0, h.ticker) : null, ei = eh?.from ? eh.industry : ei0;
      if (ei) return { ...out, industry: ei, sector: (eh?.from && eh.sector) || e.sector || null, via: ei === e.industry ? "EODHD" : `EODHD (${e.industry})` };
      const p = profiles[tick(h.ticker)];
      // A folded FMP label (Universe.FOLD) reads as the industry the company was moved to.
      const ph = p?.industry ? UNI()?.home(p.industry, h.ticker) : null;
      if (p?.industry) return { ...out, industry: ph?.from ? ph.industry : p.industry, sector: (ph?.from && ph.sector) || sectorName(p.sector) || p.sector || null, via: ph?.from ? `FMP profile (${p.industry})` : "FMP profile" };
      return out;
    });
  }
  /** The US stocks still without an industry, biggest first: the FMP profile lookups worth making (at most `max`). */
  function needProfiles(mapped, max = 25, minWeight = 0.0005) {
    return mapped.filter((h) => h.kind === "stock" && !h.industry && h.ticker && h.weight >= minWeight).sort((a, b) => b.weight - a.weight).slice(0, max).map((h) => h.ticker);
  }

  /**
   * How much of the fund the saved analysis covers. runs: {slug: {name, saved_at}} (coIndex.runs); runBySlugName
   * maps an industry name to its saved run. staleDays: a run older than this counts as stale. Every share is of
   * the fund's total weight in the holdings list.
   */
  function coverage(mapped, runs, { now = new Date().toISOString().slice(0, 10), staleDays = 14, quant = {} } = {}) {
    const runByName = new Map(Object.entries(runs || {}).map(([sl, r]) => [lc(r.name), { slug: sl, ...r }]));
    // Industries with only the code-only fill (data and scores, no analyst team): {slug: {name, sector, saved_at}}.
    const quantByName = new Map(Object.entries(quant || {}).map(([sl, r]) => [lc(r.name), { slug: sl, ...r }]));
    const ageOf = (iso) => (iso ? Math.round((Date.parse(now) - Date.parse(String(iso).slice(0, 10))) / 864e5) : null);
    const total = mapped.reduce((a, h) => a + h.weight, 0) || 1;
    const B = { analyzed: 0, stale: 0, quant: 0, not_analyzed: 0, unmapped: 0, foreign: 0, private: 0, cash: 0, derivative: 0, bond: 0, other: 0 };
    const inds = new Map();
    for (const h of mapped) {
      if (h.kind !== "stock") { B[h.kind] = (B[h.kind] || 0) + h.weight; continue; }
      if (!h.industry) { B.unmapped += h.weight; continue; }
      const full = runByName.get(lc(h.industry)), q = full ? null : quantByName.get(lc(h.industry)), run = full || q, age = run ? ageOf(run.saved_at) : null;
      const status = full ? (age !== null && age > staleDays ? "stale" : "analyzed") : q && (age === null || age <= staleDays) ? "quant" : "not_analyzed";
      B[status] += h.weight;
      const key = lc(h.industry);
      if (!inds.has(key)) inds.set(key, { industry: run?.name || h.industry, sector: h.sector || run?.sector || null, slug: run?.slug || null, status, saved_at: run?.saved_at || null, age, weight: 0, holdings: 0, in_top50: 0, top: [] });
      const g = inds.get(key); g.weight += h.weight; g.holdings++; if (h.top50) g.in_top50 += h.weight; g.top.push(h);
    }
    for (const k of Object.keys(B)) B[k] /= total;
    const industries = [...inds.values()].map((g) => ({ ...g, weight: g.weight / total, in_top50: g.in_top50 / total, top: g.top.sort((a, b) => b.weight - a.weight).slice(0, 5).map((h) => ({ ticker: h.ticker, name: h.name, weight: h.weight / total, top50: h.top50 })) }))
      .sort((a, b) => b.weight - a.weight);
    const sectors = {}; for (const g of industries) if (g.sector) sectors[g.sector] = (sectors[g.sector] || 0) + g.weight;
    const outside = mapped.filter((h) => h.kind !== "stock" || !h.industry).sort((a, b) => b.weight - a.weight).slice(0, 25).map((h) => ({ ticker: h.ticker, name: h.name, weight: h.weight / total, kind: h.kind === "stock" ? "unmapped" : h.kind }));
    const viaW = {}; for (const h of mapped) if (h.via) viaW[h.via] = (viaW[h.via] || 0) + h.weight / total;
    return { buckets: B, covered: B.analyzed + B.stale + B.quant, covered_full: B.analyzed + B.stale, us_stock: B.analyzed + B.stale + B.quant + B.not_analyzed + B.unmapped, industries, sectors, outside, via: viaW, holdings: mapped.length, total_weight: total };
  }

  /**
   * Where the two sources disagree enough to matter: a position in EODHD's top holdings that FMP lists without a
   * ticker or at a much smaller weight (e.g. a private company under lock-up), or one FMP doesn't have at all.
   */
  function crossCheck(mapped, top) {
    const flags = [];
    for (const t of top || []) {
      if (!isNum(t.weight) || t.weight < 0.01) continue;
      const k = nameKey(t.name), hit = mapped.find((h) => (t.ticker && tick(h.ticker) === tick(t.ticker)) || (k && nameKey(h.name) === k) || (k && nameKey(h.name).startsWith(k.split(" ").slice(0, 2).join(" "))));
      if (!hit) flags.push({ name: t.name, eod: t.weight, fmp: null, note: "in EODHD's top holdings, not in FMP's list" });
      else if (hit.weight < t.weight * 0.6 || hit.weight > t.weight * 1.6) flags.push({ name: t.name, eod: t.weight, fmp: hit.weight, kind: hit.kind, note: "weights differ (the sources' dates differ)" });
      else if (hit.kind !== "stock") flags.push({ name: t.name, eod: t.weight, fmp: hit.weight, kind: hit.kind, note: `a top holding the analysis can't cover (${hit.kind})` });
    }
    return flags;
  }

  /**
   * The benchmark, by category: a fund with 60%+ in one sector -> that sector's SPDR; a Nasdaq or Nasdaq-100 fund -> QQQ;
   * anything else -> SPY. sectors: {sector: 0-1}, from the fund's facts or the holdings.
   */
  function benchmark(f, sectors) {
    const s = Object.entries(sectors || {}).sort((a, b) => b[1] - a[1])[0];
    const txt = `${f?.name || ""} ${f?.category || ""} ${f?.description || ""}`;
    if (s && s[1] >= 0.6 && SPDR[s[0]] && SPDR[s[0]] !== f?.symbol) return { symbol: SPDR[s[0]], why: `${Math.round(s[1] * 100)}% in ${s[0]}: that sector's SPDR` };
    if (/nasdaq/i.test(txt) && f?.symbol !== "QQQ") return { symbol: "QQQ", why: "A Nasdaq fund: the Nasdaq-100 (QQQ)" };
    return { symbol: f?.symbol === "SPY" ? "VOO" : "SPY", why: "A broad US stock fund: the S&P 500" };
  }


  // ============================================================= Step 2: the look-through
  const HZ = ["1M", "3M", "6M", "12M"];
  /** "slightly bullish" -> 1, "bearish" -> -2, "neutral"/"mixed" -> 0; unknown -> NaN. */
  function callNum(c) {
    const t = lc(c); if (!t) return NaN;
    const sgn = /bull|positive|up|overweight|buy/.test(t) ? 1 : /bear|negative|down|underweight|sell/.test(t) ? -1 : /neutral|mixed|flat|balanced|hold/.test(t) ? 0 : NaN;
    if (!isNum(sgn) || sgn === 0) return sgn;
    return /slight|mild|modest|lean/.test(t) ? sgn : /strong|very/.test(t) ? 2 * sgn : 2 * sgn;
  }
  function callLabel(x) { if (!isNum(x)) return ""; return x >= 1.5 ? "bullish" : x >= 0.5 ? "slightly bullish" : x > -0.5 ? "neutral" : x > -1.5 ? "slightly bearish" : "bearish"; }
  const titleKey = (t) => lc(t).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 7).join(" ");
  const mid = (r) => (Array.isArray(r) && r.length === 2 && isNum(n(r[0])) && isNum(n(r[1])) ? (n(r[0]) + n(r[1])) / 2 : NaN);
  const SEV = { critical: 0, high: 1, medium: 2, low: 3 };

  /**
   * One industry's digest for the look-through: everything a fund needs from a saved run, small enough to keep for every
   * industry. rec: the saved run ({name, saved_at, industry, agent, reports: {"<slug>--kpi": {result}}, regbooks}) or a
   * code-only fill ({name, saved_at, industry}); row: the sector overview row (scores with every section) when there is one;
   * scores: the page's own scores when there isn't.
   */
  const noCite = (x) => String(x || "").replace(/\s*\[[A-Z]{1,3}\d{1,5}(?:,\s*[A-Z]{1,3}\d{1,5})*\]/g, "").replace(/\s*\(\s*[,;][^)]*\)/g, "").replace(/\(\s*\)/g, "").replace(/\s+([.,;:])/g, "$1").replace(/\s+/g, " ").trim();
  /** Text without citations, cut at a word end. */
  const cutW = (x, k) => { const t = noCite(x); return t.length <= k ? t : t.slice(0, t.slice(0, k).lastIndexOf(" ")).replace(/[,;:]$/, ""); };
  /** The inputs Sections.pillars scores a saved run's report sections from (the industry page's own, read off the saved record). */
  function sectionCtx(rec) {
    const rep = (k) => { for (const [key, v] of Object.entries(rec?.reports || {})) if (key.endsWith("--" + k)) return v?.result || null; return null; };
    return { doc: rec?.industry || {}, pack: rec?.research || null, kpi: rep("kpi"), macro: rep("macro"), world: rep("world"), trade: rep("trade"), reg: rep("reg"), regVerdict: rep("regverdict"),
      books: Object.values(rec?.regbooks || {}).map((b) => b?.book).filter(Boolean), lead: rec?.agent?.result || null, chain: rep("chain"), calls: rep("calls") };
  }
  /** The saved run as the company page reads it, then its macro, world, trade and regulation tables, trimmed for the fund. */
  function lensOf(rec) {
    if (!rec?.agent && !rec?.reports) return null;
    const sl = Object.keys(rec.reports || {})[0]?.split("--")[0] || "";
    const reports = Object.fromEntries(Object.entries(rec.reports || {}).map(([k, v]) => [k.replace(sl + "--", ""), v?.result]).filter(([, v]) => v));
    const books = Object.values(rec.regbooks || {}).filter((b) => b?.book).map((b) => ({ body: b.body, book: b.book }));
    const L = CO().lensInputs({ name: rec.name, saved_at: rec.saved_at, industry: rec.industry, agent: rec.agent, macro: rec.macro, reports, books, lead: rec.agent?.result || null }, [], [], rec.industry?.as_of || null);
    // Text is kept whole (up to 1,200 characters, or 4x the old cut) so the pages show it in full; FundMore.affairsText
    // cuts each field back to its old length for the prompts (LENS_CUT), so what Claude reads doesn't change.
    const m = reports.macro || {}, t = (x, k) => cutW(x, Math.max(1200, k * 4));
    return {
      // The industry's whole macro table (every indicator the macro planner chose, its numbers and the strategist's read
      // of each), what's moving and why, how the macro reaches it, what would flip it, and the releases ahead.
      macro: (() => { const mi = m.indicators || {}, rows = rec.macro?.rows || [], byId = Object.fromEntries(rows.map((r) => [r.id, r]));
        return { regime: m.regime ? lc(m.regime) : null, confidence: m.confidence || null, headline: t(m.headline, 260), summary: t(m.summary, 400), state: t(m.state_of_world, 300), as_of: rec.macro?.as_of || null, groups: rec.macro?.groups || [],
          horizons: Object.fromEntries(HZ.filter((h) => m.horizons?.[h]).map((h) => [h, { call: lc(m.horizons[h].call || ""), text: t(m.horizons[h].text, 200) }])),
          channels: Object.fromEntries(["demand", "cost", "capital", "regulatory"].filter((k) => m.channels?.[k]?.text).map((k) => [k, t(m.channels[k].text, 300)])),
          flip: (m.flip || []).slice(0, 4).map((f) => ({ trigger: t(f.trigger, 150), mechanism: t(f.mechanism, 180), watch: t(f.watch, 120) })),
          supports: (m.supports || []).slice(0, 3).map((x) => t(x.text || x, 200)), risks: (m.risks || []).slice(0, 3).map((x) => t(x.text || x, 200)),
          moves: (m.moves || []).slice(0, 8).map((x) => ({ key: byId[x.id]?.key || "", label: byId[x.id]?.label || "", move: t(x.move, 180), driver: t(x.driver, 240), so_what: t(x.so_what, 200), situation: x.situation || "" })).filter((x) => x.label),
          watch_next: (m.watch_next || []).slice(0, 8).map((x) => ({ date: String(x.date || "").slice(0, 10), event: t(x.event, 140), why: t(x.why, 180) })),
          rows: rows.map((r) => { const x = mi[r.id]; return { key: r.key || "", label: r.label, group: r.group || "", value: r.value, unit: r.unit || "", prior: r.prior ?? null, prior_label: r.prior_label || "", estimate: r.estimate ?? null,
            chg_1m: r.chg_1m ?? null, chg_3m: r.chg_3m ?? null, chg_1y: r.chg_1y ?? null, period: r.period || "", date: r.date || "", source: r.source || "", reason: t(r.reason, 140),
            ind: x ? { relevance: x.relevance || "", effect: x.effect || "", relevance_why: t(x.relevance_why, 160), why: t(x.why_it_matters || x.why, 220), driver: t(x.driver, 220), next: t(x.next, 140) } : null }; }) }; })(),
      world: (L.situations || []).map((x) => ({ title: x.title, stance: x.stance || "", status: x.status || "", region: x.region || "", category: x.category || "", since: x.since || "", deep: !!x.deep, relevance: x.relevance || "",
        summary: t(x.summary, 280), now: t(x.now, 220), why_now: t(x.why_now, 160), trigger: t(x.trigger, 160), first_order: t(x.first_order, 180), near_term: t(x.near_term, 180), structural: t(x.structural, 160),
        developments: (x.developments || []).slice(-2).map((d) => ({ date: d.date, text: t(d.text, 150) })), channels: (x.channels || []).slice(0, 5), offsets: (x.offsets || []).slice(0, 2), watch: (x.watch || []).slice(0, 3), exposure: t(x.exposure, 300),
        winners: x.winners || [], losers: x.losers || [], scenarios: (x.scenarios || []).slice(0, 3) })),
      trade: { verdict: L.tradev, countries: (L.countries || []).map((c) => ({ country: c.country, importance: c.importance || "", stance: c.stance || "", trajectory: c.trajectory || "", threat: c.threat || "", roles: c.roles || "",
        why: t(c.why, 180), headline: t(c.headline, 200), alliance: c.alliance || "", relationship: t(c.relationship, 160), outlook: t(c.outlook, 170), freeze: t(c.freeze, 200),
        risks: (c.risks || []).slice(0, 2).map((r) => ({ risk: t(r.risk, 110), type: r.type || "", likelihood: r.likelihood || "", impact: r.impact || "", timing: r.timing || "", mechanism: t(r.mechanism, 140) })),
        security: c.security?.threat ? { level: c.security.level || "", threat: t(c.security.threat, 120) } : null, deps: (c.deps || []).slice(0, 2).map((d) => ({ input: t(d.input, 70), criticality: d.criticality || "", share: t(d.share, 80) })),
        developments: (c.developments || []).slice(0, 1).map((d) => ({ date: d.date, text: t(d.text, 150) })), watch: (c.watch || []).slice(0, 2).map((w) => t(w, 110)), exposed: (c.exposed || []).slice(0, 6).map((x) => ({ symbol: x.symbol, channel: x.channel, severity: x.severity })),
        share: isNum(n(c.ind_share)) && n(c.ind_share) > 0 ? n(c.ind_share) : isNum(n(c.ind_est)) ? n(c.ind_est) : null, est: !(isNum(n(c.ind_share)) && n(c.ind_share) > 0) })) },
      reg: { verdict: L.regv ? { ...L.regv, timeline: (L.regv.timeline || []).slice(0, 6), regulators: (L.regv.regulators || []).slice(0, 5) } : null,
        rules: (L.rules || []).map((r) => ({ body: r.body, name: r.name, status: r.status || "", effective: r.effective || "", severity: r.severity || "", category: r.category || "", bottom_line: t(r.bottom_line, 260), citation: r.citation || "",
          numeric: t(r.numeric, 130), what: t(r.what, 180), impact: t(r.impact, 200), last12: t(r.last12, 140), today: t(r.today, 140), next12: t(r.next12, 160) })),
        items: (L.regItems || []).map((x) => ({ kind: x.kind, title: x.title, status: x.status || "", date: x.date || "", direction: x.direction || "", text: t(x.text, 280), parties: t(x.parties, 140), next: t(x.next, 140), value: x.value || "", names: x.names || [] })) },
    };
  }
  function digest(rec, { row = null, scores = null, slug = "", pillars = null } = {}) {
    const d = rec?.industry || {}, a = rec?.agent?.result || {}, S0 = d.summary || {}, F = d.fund || {}, W = d.forward || {};
    const rep = (k) => { for (const [key, v] of Object.entries(rec?.reports || {})) if (key.endsWith("--" + k)) return v?.result || null; return null; };
    const world = rep("world"), trade = rep("trade"), tmap = rep("trademap"), rv = rep("regverdict"), macro = rep("macro");
    const H = a.horizons || {}, lean = a.outlook?.calls || row?.outlook?.calls || {};
    const calls = {}; for (const h of HZ) { const x = H[h]; if (x?.call) calls[h] = { call: x.call, mid: mid(x.expected_move), lo: n(x.expected_move?.[0]), hi: n(x.expected_move?.[1]), p_up: n(x.probability_up) }; else if (row?.horizons?.[h]) calls[h] = { call: row.horizons[h] }; }
    const leanC = {}; for (const h of HZ) { const c = lean[h]; const v = typeof c === "string" ? c : c?.call; if (v) leanC[h] = v; }
    const implied = Object.fromEntries((a.math?.checks || []).map((c) => [c.scenario, n(c.stated ?? c.implied)]));
    const scen = {}; for (const k of ["bull", "base", "bear"]) { const s = a.scenarios?.[k]; if (s) scen[k] = { p: n(s.probability), move: isNum(implied[k]) ? implied[k] : n(s.price_move), text: cutW(s.narrative, 220) }; }
    const rules = Object.values(rec?.regbooks || {}).flatMap((b) => (b?.book?.rules || []).map((r) => ({ name: String(r.name || "").slice(0, 140), body: String(b.body || "").slice(0, 80), severity: r.severity || "", status: r.status || "", bottom_line: String(r.bottom_line || "").slice(0, 220) })))
      .filter((r) => r.name && (r.severity === "critical" || r.severity === "high")).sort((x, y) => (SEV[x.severity] ?? 4) - (SEV[y.severity] ?? 4)).slice(0, 3);
    return {
      v: 10, name: rec?.name || d.name, slug, sector: d.sector || null, saved_at: rec?.saved_at || d.updated_at || null, as_of: d.as_of || null, kind: rec?.agent?.result ? "full" : "quant",
      scores: row?.scores || scores || null, best: row?.best || null, opportunity: a.opportunity?.verdict || a.opportunity?.call || row?.opportunity || null, headline: String(a.headline || row?.headline || "").slice(0, 300),
      expected12: isNum(n(a.math?.expected_return)) ? n(a.math.expected_return) : isNum(n(row?.expected)) ? n(row.expected) : null,
      calls, lean: leanC, lean_date: a.outlook?.date || row?.outlook?.date || null, scen,
      val: { pe: n(F.pe), fwd_pe: n(W.fwd_pe ?? row?.fwd_pe), ps: n(F.ps), ev_ebitda: n(F.ev_ebitda), div_yield: n(F.div_yield), eps_growth: n(W.ntm_eps_growth), rev_growth: n(W.fy1_rev_growth ?? F.rev_growth),
        rev30: n(W.rev30 ?? row?.rev30), pe_hist_pct: n(F.pe_hist_pct), cap: n(S0.total_market_cap ?? d.universe?.total_market_cap) },
      risk: { beta: n(S0.beta), vol: n(S0.vol_1y), max_dd: n(S0.max_dd_1y), sharpe: n(S0.sharpe_1y), r1y: n(S0.ret_cw_1Y) },
      // For the full fund analysis: fundamentals, what's priced in, base rates, and the companies themselves.
      fund: { gross_margin: n(F.gross_margin), op_margin: n(F.op_margin), net_margin: n(F.net_margin), roe: n(F.roe), roic: n(F.roic), de: n(F.de), fcf_margin: n(F.fcf_margin), nd_ebitda: n(F.nd_ebitda),
        beat_rate: n(F.beat_rate), eps_surprise: n(F.eps_surprise_median), pe_vs_hist: n(F.pe_vs_hist), buyback_yield: n(F.buyback_yield), fcf_div_cover: n(F.fcf_div_cover), ni_growth: n(F.ni_growth) },
      priced: d.priced_in ? { implied_eps_growth: n(d.priced_in.implied_eps_growth), consensus_growth: n(d.priced_in.consensus_ntm_growth), verdict: d.priced_in.verdict || null } : null,
      base_up: d.history?.base_prob_up ? Object.fromEntries(HZ.map((h) => [h, n(d.history.base_prob_up[h])])) : null,
      cos: (d.constituents || []).map((c) => ({ symbol: c.symbol, name: String(c.name || "").slice(0, 60), rank: c.rank ?? null, w: n(c.weight), pe: n(c.pe), r1y: n(c.ret_1Y), r3m: n(c.ret_3M), div: n(c.div_yield),
        opm: n(c.op_margin), g: n(c.rev_growth), beta: n(c.beta), next: c.next || null, beats: c.beats || null,
        // money and owners (v10): share count change, stock pay / revenue, FCF margin, net debt / EBITDA, interest cover,
        // insiders' buys and sales against normal, the change in institutional ownership, short interest, 90-day EPS revisions
        sh: n(c.share_change), sbc: n(c.sbc_rev), fcf: n(c.fcf_margin), nd: n(c.nd_ebitda), ic: n(c.int_cover), ib: n(c.insider_buys), isn: n(c.insider_sales_vs_norm), oc: n(c.own_change_pp), sp: n(c.short_pct), rv: n(c.rev90) })),
      events: (rec?.agent?.calendar?.events || []).filter((e) => e?.title && e.dates?.[0]).sort((x, y) => (SEV[x.importance] ?? 3) - (SEV[y.importance] ?? 3)).slice(0, 8)
        .map((e) => ({ date: e.dates[0], title: String(e.title).slice(0, 120), importance: e.importance || "", section: e.section || "", detail: String(e.detail || "").slice(0, 200) })),
      // Each panel's read in the industry's own report, short: what a fund page shows under its own read of the same panel.
      reads: (() => { const sx = a.sections || {}, H = d.history || {}, Pz = d.positioning || {}, pxi = Pz.price || {}, kp = rep("kpi"), cl = rep("calls"), an = rec?.research?.analyst || [], se = rec?.research?.sentiment;
        const cut0 = (x) => String(x || "").replace(/\s*\[[A-Z]{1,3}\d{1,5}(?:,\s*[A-Z]{1,3}\d{1,5})*\]/g, "").replace(/\s+([.,;:])/g, "$1").replace(/\s+/g, " ").trim();
        // Cut at a sentence end where one is near, else at a word, so a read never stops mid-word.
        const cutAt = (t, k) => { if (t.length <= k) return t; const h = t.slice(0, k), e = Math.max(h.lastIndexOf(". "), h.lastIndexOf("; ")); return e > k * 0.55 ? h.slice(0, e + 1) : h.slice(0, h.lastIndexOf(" ")).replace(/[,;:]$/, ""); };
        const cut = (x, k = 300) => cutAt(cut0(x), k);
        const pcx = (x, k = 0) => (isNum(n(x)) ? (n(x) * 100).toFixed(k) + "%" : "n/a"), up = an.map((x) => n(x.upside)).filter(isNum).sort((x, y) => x - y);
        const o = { perf: cut(sx.performance), risk: cut(sx.risk), fund: cut(sx.fundamentals), health: cut(sx.health), val: cut(sx.valuation), earn: cut(sx.earnings),
          cycle: kp ? cut(`${kp.cycle_position ? `Cycle: ${kp.cycle_position}${kp.pricing_power?.level ? `, pricing power ${kp.pricing_power.level}` : ""}. ` : ""}${kp.summary || ""}`) : "",
          macro: macro ? cut(`${macro.regime ? macro.regime + ": " : ""}${macro.headline || ""}`) : "",
          world: (world?.dives || []).length ? cut(world.dives.slice(0, 3).map((x) => `${x.title} (${x.stance || "?"})`).join("; ")) : "",
          trade: trade?.verdict ? cut(`${trade.verdict.rating || ""}: ${trade.verdict.headline || ""}`) : "",
          reg: rv ? cut(`${[rv.stance, rv.intensity].filter(Boolean).join(", ")}: ${rv.headline || ""}`) : "",
          street: an.length ? `Median target upside ${pcx(up[Math.floor(up.length / 2)])}; ${an.filter((x) => /buy/i.test(x.consensus || "")).length} of ${an.length} covered names rated Buy.` : "",
          news: se ? `News sentiment (-1 to +1): 7 days ${isNum(n(se.last_7d)) ? n(se.last_7d).toFixed(2) : "n/a"}, 90 days ${isNum(n(se.last_90d)) ? n(se.last_90d).toFixed(2) : "n/a"}; ${se.articles_30d || "n/a"} articles in 30 days.${a.dimensions?.news?.why ? " " + cut(a.dimensions.news.why, 160) : ""}` : "",
          stress: (H.drawdowns?.episodes || []).length ? cut(`Drawdowns since ${H.from || "?"}: ${H.drawdowns.episodes.slice(0, 3).map((e) => `${e.peak} to ${e.trough} ${pcx(e.depth)}`).join("; ")}.${H.base_prob_up ? ` Base rate of a gain: ${Object.entries(H.base_prob_up).map(([h, v]) => `${h} ${pcx(v)}`).join(", ")}.` : ""}`) : "",
          tech: pxi.last ? `Index ${pcx(pxi.vs50, 1)} vs its 50-day, ${pcx(pxi.vs200, 1)} vs 200-day, RSI ${isNum(n(pxi.rsi14)) ? n(pxi.rsi14).toFixed(0) : "n/a"}; positioning "${Pz.label || "n/a"}".` : "",
          div: cut(a.profiles?.income?.verdict, 260), fit: cut(["growth", "income", "conservative", "aggressive"].map((k) => a.profiles?.[k]?.fit ? `${k}: ${a.profiles[k].fit}` : "").filter(Boolean).join(", ")),
          calls: cl?.summary?.text ? cut(`${cl.summary.direction || ""}: ${cl.summary.text}`) : "" };
        return Object.fromEntries(Object.entries(o).filter(([, v]) => v)); })(),
      drivers: (a.drivers || []).slice(0, 4).map((x) => String(x?.driver || x?.name || x?.title || (typeof x === "string" ? x : "")).slice(0, 160)).filter(Boolean),
      risks: (a.risks || []).slice(0, 3).map((x) => String(x?.risk || x?.text || (typeof x === "string" ? x : "")).slice(0, 160)).filter(Boolean),
      sens: (d.sensitivity?.factors || []).map((f) => ({ key: f.key, label: f.label, shock: f.shock_label || "", effect: n(f.total?.effect), t: n(f.total?.t) })).filter((f) => f.key && isNum(f.effect)),
      // Every scorecard pillar the industry page shows (0-100), so a fund's scorecard can be built through its industries.
      pillars: pillars ? Object.fromEntries(Object.entries(pillars).filter(([, v]) => isNum(n(v))).map(([k, v]) => [k, Math.round(n(v) * 10) / 10])) : null,
      // The KPI analyst's cycle: where the industry is, pricing power, operating leverage, its key KPIs, what managements signal, what's next.
      cycle: (() => { const k = rep("kpi"); if (!k) return null; const tone = {}; for (const x of k.management_signals || []) if (x?.tone) tone[lc(x.tone)] = (tone[lc(x.tone)] || 0) + 1;
        return { position: k.cycle_position || null, pricing: k.pricing_power?.level || null, oplev: k.unit_economics?.operating_leverage || null, text: cutW(k.cycle_text || k.summary, 260),
          kpis: [...(k.demand_metrics || []).slice(0, 2), ...(k.profitability_metrics || []).slice(0, 1)].filter((x) => x?.name).map((x) => ({ name: cutW(x.name, 70), value: cutW(x.value, 90), vs_cycle: cutW(x.vs_cycle, 110) })),
          tone, next: (k.next_triggers || []).filter((x) => x?.date && x?.event).slice(0, 4).map((x) => ({ date: String(x.date).slice(0, 10), event: cutW(x.event, 110), names: (x.names || []).slice(0, 4) })) }; })(),
      // Times like this (the industry's own: the past months most like today, on the macro backdrop and its setup, what
      // followed, the base rates) and the market historian's notes on each month.
      times: (() => { const T = d.history?.times; if (!T?.episodes?.length) return null; const h = rep("history");
        const b = Object.fromEntries(Object.entries(T.base || {}).map(([k, x]) => [k, { pos: n(x.pos), all_pos: n(x.all_pos), median: n(x.median), p25: n(x.p25), p75: n(x.p75), top_up: n(x.top_up), top_n: n(x.top_n), top_median: n(x.top_median), beat_spy: n(x.beat_spy), n: n(x.n) }]));
        return { as_of: T.as_of || null, months: T.months || null, features: T.features || [], now: T.now || {}, base: b,
          episodes: T.episodes.map((e) => ({ month: e.month, date: e.date, similarity: n(e.similarity), then: e.then || {}, alike: e.alike || [], unlike: e.unlike || [], industry: e.industry || {}, spy: e.spy || {}, excess: e.excess || {}, maxdd6: n(e.maxdd6), path: e.path || [], spy_path: e.spy_path || [] })),
          hist: h ? { read: cutW(h.read, 700), closest: h.closest || "", episodes: (h.episodes || []).map((x) => ({ month: x.month, then: cutW(x.then, 360), after: cutW(x.after, 400), different: cutW(x.different, 300), lesson: cutW(x.lesson, 90) })) } : null }; })(),
      // The industry report's macro, world-events, trade and regulation tables, as the company page reads them
      // (Company.lensInputs on the saved run): every indicator, situation, country, rule and policy/legal item.
      lens: (() => { try { return lensOf(rec); } catch (e) { return null; } })(),
      // News and sentiment from the industry run: measured sentiment (daily, and by company), the lead strategist's
      // news-flow and perception scores, and the run's latest company news and press releases.
      news: (() => { const se = rec?.research?.sentiment, dm = a.dimensions || {}, it = rec?.research?.items || [];
        if (!se && !dm.news && !it.length) return null;
        const r2 = (x) => (isNum(n(x)) ? Math.round(n(x) * 1000) / 1000 : null);
        return { s7: r2(se?.last_7d), s30: r2(se?.prior_30d), s90: r2(se?.last_90d), n30: n(se?.articles_30d) || null,
          series: (se?.series || []).slice(-90).map((x) => [x.date, r2(x.score), x.count || 0]),
          by: (se?.by_company || []).map((x) => ({ symbol: x.symbol, s30: r2(x.score_30d), s90: r2(x.score_90d), n30: x.articles_30d ?? null, n90: x.articles_90d ?? null })),
          news_dim: dm.news ? { score: n(dm.news.score), summary: cutW(dm.news.summary, 360) } : null, perception: dm.perception ? { score: n(dm.perception.score), summary: cutW(dm.perception.summary, 300) } : null,
          items: it.filter((x) => ["N", "P", "E"].includes(x.kind) && x.title).sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 14)
            .map((x) => ({ kind: x.kind, date: String(x.date || "").slice(0, 10), symbol: x.symbol || "", source: x.source || "", title: String(x.title).slice(0, 180), summary: cutW(x.summary, 170), url: x.url || "" })) }; })(),
      // The lead strategist's debates (the biggest questions about the industry, each side and which way it leans).
      debates: (a.debates || []).filter((x) => x?.question).slice(0, 3).map((x) => ({ q: cutW(x.question, 180), bull: cutW(x.bull, 240), bear: cutW(x.bear, 240), lean: lc(x.lean || ""), resolves: cutW(x.resolves_with, 160) })),
      positioning: d.positioning?.label || row?.positioning || null,
      macro: macro ? { regime: macro.regime || null } : null,
      world: (world?.dives || []).filter((x) => x?.title).slice(0, 10).map((x) => ({ title: String(x.title).slice(0, 160), stance: x.stance || "", status: x.status || "", category: x.category || "" })),
      trade: trade || tmap ? { rating: trade?.verdict?.rating || null, health: n(trade?.verdict?.health?.score),
        countries: (tmap?.countries || []).slice(0, 14).map((c) => ({ country: c.country, stance: c.stance || "", threat: c.threat || "", importance: c.importance || "", est: isNum(n(c.revenue_share_estimate)) ? n(c.revenue_share_estimate) : null })) } : null,
      reg: rv ? { stance: rv.stance || null, intensity: rv.intensity || null, headline: String(rv.headline || "").slice(0, 240), rules } : rules.length ? { rules } : null,
    };
  }

  const THREAT = { none: 0, low: 1, moderate: 2, medium: 2, elevated: 3, high: 3, severe: 4, critical: 4 };
  const STANCE = { adverse: -1, negative: -1, headwind: -1, favorable: 1, favourable: 1, positive: 1, tailwind: 1, mixed: 0, neutral: 0 };
  /**
   * The fund through its industries. cov: Portfolio.coverage(); digests: {industry name (lower case): digest}.
   * Every figure is weighted by the fund's weight in each covered industry, renormalized over the industries it
   * applies to, and says how much of the fund it rests on ("on": 0-1 of the fund).
   */
  function lookThrough(cov, digests) {
    const D = (g) => digests[lc(g.industry)] || null;
    const inds = cov.industries.map((g) => ({ g, d: D(g) })).filter((x) => x.d);
    const wsum = (f) => { let w = 0, s = 0; for (const { g, d } of inds) { const v = f(d, g); if (isNum(v)) { w += g.weight; s += g.weight * v; } } return w > 0 ? { v: s / w, on: w } : { v: NaN, on: 0 }; };
    const on = inds.reduce((a, x) => a + x.g.weight, 0);
    // Scores per investor type, with only the code-only fill where that's all an industry has.
    const scores = {}; for (const t of ["income", "conservative", "growth", "aggressive"]) scores[t] = wsum((d) => n(d.scores?.[t]));
    const best = Object.entries(scores).filter(([, x]) => isNum(x.v)).sort((a, b) => b[1].v - a[1].v)[0]?.[0] || null;
    // The 1M-12M calls: the lead strategist's (with its expected range), and the newer outlook where there is one.
    const calls = {}; for (const h of HZ) {
      const c = wsum((d) => callNum(d.calls?.[h]?.call)), m = wsum((d) => d.calls?.[h]?.mid), p = wsum((d) => d.calls?.[h]?.p_up), l = wsum((d) => callNum(d.lean?.[h]));
      const dist = { up: 0, flat: 0, down: 0 }; for (const { g, d } of inds) { const v = callNum(d.lean?.[h] || d.calls?.[h]?.call); if (isNum(v)) dist[v > 0 ? "up" : v < 0 ? "down" : "flat"] += g.weight; }
      calls[h] = { score: c.v, call: callLabel(c.v), on: c.on, expected: m.v, p_up: p.v, lean_score: l.v, lean: callLabel(l.v), lean_on: l.on, dist };
    }
    const exp12 = wsum((d) => d.expected12);
    const scen = {}; for (const k of ["bull", "base", "bear"]) { const p = wsum((d) => d.scen?.[k]?.p), mv = wsum((d) => d.scen?.[k]?.move); scen[k] = { p: p.v, move: mv.v, on: mv.on }; }
    // Valuation: P/E as the fund's share of earnings (harmonic), the rest as weighted averages.
    const harm = (f) => { let w = 0, s = 0; for (const { g, d } of inds) { const v = f(d); if (isNum(v) && v > 0) { w += g.weight; s += g.weight / v; } } return w > 0 ? { v: w / s, on: w } : { v: NaN, on: 0 }; };
    const val = { pe: harm((d) => d.val.pe), fwd_pe: harm((d) => d.val.fwd_pe), ev_ebitda: harm((d) => d.val.ev_ebitda), ps: harm((d) => d.val.ps), div_yield: wsum((d) => d.val.div_yield),
      eps_growth: wsum((d) => d.val.eps_growth), rev_growth: wsum((d) => d.val.rev_growth), rev30: wsum((d) => d.val.rev30), pe_hist_pct: wsum((d) => d.val.pe_hist_pct) };
    const risk = { beta: wsum((d) => d.risk.beta), vol: wsum((d) => d.risk.vol), max_dd: wsum((d) => d.risk.max_dd), r1y: wsum((d) => d.risk.r1y) };
    // Macro: each measured sensitivity (the effect of the factor's shock on the industry), weighted.
    const sensK = new Map(); for (const { g, d } of inds) for (const f of d.sens || []) { const x = sensK.get(f.key) || { key: f.key, label: f.label, shock: f.shock, w: 0, s: 0 }; x.w += g.weight; x.s += g.weight * f.effect; sensK.set(f.key, x); }
    const sens = [...sensK.values()].map((x) => ({ key: x.key, label: x.label, shock: x.shock, effect: x.s / x.w, on: x.w })).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
    const regimes = {}; for (const { g, d } of inds) if (d.macro?.regime) regimes[d.macro.regime] = (regimes[d.macro.regime] || 0) + g.weight;
    // World events: the same situation across industries (by its title), with the weight it reaches and which way.
    const wk = new Map();
    for (const { g, d } of inds) for (const x of d.world || []) {
      const k = titleKey(x.title); const e = wk.get(k) || { title: x.title, category: x.category, w: 0, adverse: 0, favorable: 0, industries: [] };
      e.w += g.weight; const s = STANCE[lc(x.stance)] ?? 0; if (s < 0) e.adverse += g.weight; if (s > 0) e.favorable += g.weight; e.industries.push(g.industry); wk.set(k, e);
    }
    const world = [...wk.values()].map((e) => ({ ...e, net: e.favorable - e.adverse, industries: [...new Set(e.industries)] })).sort((a, b) => b.w - a.w).slice(0, 12);
    // Trade: each country the industries' trade maps name, with the fund weight behind it and the revenue at stake.
    const ck = new Map();
    for (const { g, d } of inds) for (const c of d.trade?.countries || []) {
      const e = ck.get(lc(c.country)) || { country: c.country, w: 0, rev: 0, threat: 0, threatW: 0, stances: {}, industries: [] };
      e.w += g.weight; if (isNum(c.est)) e.rev += g.weight * c.est; const t = THREAT[lc(c.threat)] ?? 0; e.threat = Math.max(e.threat, t); if (t >= 3) e.threatW += g.weight;
      e.stances[c.stance || "?"] = (e.stances[c.stance || "?"] || 0) + g.weight; e.industries.push(g.industry); ck.set(lc(c.country), e);
    }
    const THR = ["none", "low", "moderate", "high", "severe"];
    const trade = [...ck.values()].map((e) => ({ country: e.country, w: e.w, rev: e.rev, threat: THR[e.threat], threat_w: e.threatW, stance: Object.entries(e.stances).sort((a, b) => b[1] - a[1])[0]?.[0] || "", industries: e.industries.length }))
      .sort((a, b) => b.rev - a.rev || b.w - a.w).slice(0, 14);
    const tradeRating = {}; for (const { g, d } of inds) if (d.trade?.rating) tradeRating[d.trade.rating] = (tradeRating[d.trade.rating] || 0) + g.weight;
    // Regulation: the verdicts by stance, and the binding rules that reach the most of the fund.
    const regStance = {}; for (const { g, d } of inds) if (d.reg?.stance) regStance[`${d.reg.stance}${d.reg.intensity ? ", " + d.reg.intensity : ""}`] = (regStance[`${d.reg.stance}${d.reg.intensity ? ", " + d.reg.intensity : ""}`] || 0) + g.weight;
    const rk = new Map(); for (const { g, d } of inds) for (const r of d.reg?.rules || []) { const k = titleKey(r.name); const e = rk.get(k) || { ...r, w: 0, industries: [] }; e.w += g.weight; e.industries.push(g.industry); rk.set(k, e); }
    const rules = [...rk.values()].sort((a, b) => (SEV[a.severity] ?? 4) - (SEV[b.severity] ?? 4) || b.w - a.w).slice(0, 8);
    // Which industries move the fund's expected 12-month return most, each way.
    const contrib = inds.filter(({ d }) => isNum(d.expected12)).map(({ g, d }) => ({ industry: g.industry, weight: g.weight, expected: d.expected12, pts: g.weight * d.expected12, call12: d.lean?.["12M"] || d.calls?.["12M"]?.call || "", kind: d.kind }))
      .sort((a, b) => b.pts - a.pts);
    return { on, n: inds.length, full_on: inds.filter((x) => x.d.kind === "full").reduce((a, x) => a + x.g.weight, 0), scores, best, calls, exp12, scen, val, risk, sens, regimes, world, trade, tradeRating, regStance, rules, contrib };
  }

  /**
   * The fund against its benchmark, industry by industry: the active weight (fund minus benchmark, each as a share of
   * its own total) next to the analysis' 12-month view. tilt: the expected-return points the active weights add (or
   * cost) where both sides are analyzed; aligned: the share of active weight leaning the way the analysis does.
   */
  function active(cov, bcov, digests) {
    const by = new Map(); const put = (g, side) => { const k = lc(g.industry); const e = by.get(k) || { industry: g.industry, sector: g.sector, fund: 0, bench: 0 }; e[side] += g.weight; by.set(k, e); };
    for (const g of cov.industries) put(g, "fund"); for (const g of bcov?.industries || []) put(g, "bench");
    const rows = [...by.values()].map((e) => { const d = digests[lc(e.industry)]; const c = d ? callNum(d.lean?.["12M"] || d.calls?.["12M"]?.call) : NaN;
      return { ...e, active: e.fund - e.bench, expected: d?.expected12 ?? null, call12: d ? d.lean?.["12M"] || d.calls?.["12M"]?.call || "" : "", callNum: c, analyzed: !!d }; })
      .sort((a, b) => Math.abs(b.active) - Math.abs(a.active));
    let tilt = 0, tiltOn = 0, al = 0, alOn = 0;
    for (const r of rows) { if (isNum(n(r.expected))) { tilt += r.active * r.expected; tiltOn += Math.abs(r.active); } if (isNum(r.callNum) && r.callNum !== 0) { alOn += Math.abs(r.active); if (Math.sign(r.callNum) === Math.sign(r.active)) al += Math.abs(r.active); } }
    const share = rows.reduce((a, r) => a + Math.min(r.fund, r.bench), 0);
    return { rows, tilt, tilt_on: tiltOn, aligned: alOn > 0 ? al / alOn : NaN, overlap: share, active_share: 1 - share };
  }

  // ============================================================= Step 3: the fund strategist's read
  const f1 = (v, d = 1) => (isNum(v) ? Number(v).toFixed(d) : "n/a");
  const pc = (v, d = 1) => (isNum(v) ? (v * 100).toFixed(d) + "%" : "n/a");
  const sp = (v, d = 1) => (isNum(v) ? (v > 0 ? "+" : "") + Number(v).toFixed(d) + "%" : "n/a");
  /**
   * Everything the write-up rests on, as ID'd lines: F (fund facts), I (industries), A (benchmark), W (world events),
   * C (countries), M (macro factors), R (rules), O (holdings outside the analysis). Returns {text, idx: {ID: label}}.
   * fd: {facts, cov, look, act, bench, digests, flags}.
   */
  function dossier(fd) {
    const F = fd.facts || {}, c = fd.cov, L = fd.look, A = fd.act, D = fd.digests || {}, idx = {}, out = [];
    const put = (id, label, line) => { idx[id] = label; out.push(`[${id}] ${line}`); };
    const B = c.buckets;
    out.push(`## THE FUND`);
    put("F1", "Fund facts", `${F.name} (${F.symbol}), ${F.type}${F.family ? ", " + F.family : ""}${F.category ? ", category " + F.category : ""}. Expense ratio ${pc(F.expense, 2)}${isNum(F.turnover) ? `, turnover ${pc(F.turnover, 0)}` : ""}, assets ${isNum(F.aum) ? "$" + (F.aum / 1e9).toFixed(1) + "B" : "n/a"}, ${F.holdings_count || c.holdings} holdings, yield ${pc(F.yield, 2)}. Returns: 1Y ${pc(F.perf?.ret_1y)}, 3Y ${pc(F.perf?.ret_3y)} a year, 5Y ${pc(F.perf?.ret_5y)} a year${isNum(F.perf?.vol_1y) ? `, 1Y volatility ${pc(F.perf.vol_1y)}` : ""}.`);
    put("F2", "Coverage", `Of the fund's weight: ${pc(B.analyzed)} in industries with the full analysis (fresh), ${pc(B.stale)} stale, ${pc(B.quant)} code-only (data and scores, no analyst team), ${pc(B.not_analyzed)} in industries not covered, ${pc(B.unmapped)} US stocks with no industry, ${pc(B.foreign)} listed abroad, ${pc(B.private)} private companies, ${pc(B.cash)} cash, ${pc(B.derivative)} derivatives, ${pc(B.bond)} bonds.${F.mix ? ` EODHD's asset mix: US stock ${pc(F.mix.stock_us)}, non-US stock ${pc(F.mix.stock_nonus)}, cash ${pc(F.mix.cash)}.` : ""}`);
    if (L?.n) {
      put("F3", "Look-through", `Weighted over the ${L.n} covered industries (${pc(L.on, 0)} of the fund; ${pc(L.full_on, 0)} with the full analysis): scores income ${f1(L.scores.income.v, 0)}, conservative ${f1(L.scores.conservative.v, 0)}, growth ${f1(L.scores.growth.v, 0)}, aggressive ${f1(L.scores.aggressive.v, 0)} (best fit ${L.best}). Scenario-weighted 12-month return ${sp(L.exp12.v)} (bull ${sp(L.scen.bull.move, 0)} at ${f1(L.scen.bull.p, 0)}%, bear ${sp(L.scen.bear.move, 0)} at ${f1(L.scen.bear.p, 0)}%). Forward P/E ${f1(L.val.fwd_pe.v)}, trailing ${f1(L.val.pe.v)}, EV/EBITDA ${f1(L.val.ev_ebitda.v)}, NTM EPS growth ${pc(L.val.eps_growth.v)}, 30-day estimate revisions ${pc(L.val.rev30.v)}, dividend yield ${pc(L.val.div_yield.v, 2)}, beta ${f1(L.risk.beta.v, 2)}.`);
      put("F4", "Calls by horizon", HZ.map((h) => { const x = L.calls[h], t = x.dist.up + x.dist.flat + x.dist.down || 1; return `${h}: outlook ${x.lean || "n/a"}, strategists ${x.call || "n/a"}, middle of ranges ${sp(x.expected)}, ${f1(x.p_up, 0)}% chance up, ${pc(x.dist.up / t, 0)} of covered weight up / ${pc(x.dist.down / t, 0)} down`; }).join("; ") + ".");
    }
    out.push(`\n## INDUSTRIES (biggest first; weight is of the whole fund)`);
    const actBy = new Map((A?.rows || []).map((r) => [lc(r.industry), r]));
    c.industries.slice(0, 28).forEach((g, i) => {
      const d = D[lc(g.industry)], a = actBy.get(lc(g.industry)), id = "I" + (i + 1);
      const calls = d ? HZ.map((h) => `${h} ${d.lean?.[h] || d.calls?.[h]?.call || "n/a"}`).join(", ") : "";
      put(id, g.industry, `${g.industry} (${g.sector || "?"}): ${pc(g.weight)} of the fund${a ? `, ${A ? `benchmark ${pc(a.bench)}, active ${sp(a.active * 100)}` : ""}` : ""}; top holdings ${g.top.slice(0, 4).map((h) => `${h.ticker || h.name} ${pc(h.weight)}`).join(", ")}. ${d ? `${d.kind === "quant" ? "CODE-ONLY (no analyst team). " : ""}Scores ${Object.entries(d.scores || {}).map(([k, v]) => `${k} ${v ?? "n/a"}`).join(", ")}. Calls ${calls}. 12-month expected ${sp(d.expected12)}${d.opportunity ? `, opportunity ${d.opportunity}` : ""}. Fwd P/E ${f1(d.val.fwd_pe)}, EPS growth ${pc(d.val.eps_growth)}, revisions ${pc(d.val.rev30)}, positioning ${d.positioning || "n/a"}.${d.headline ? ` Strategist: ${d.headline}` : ""}` : "NOT COVERED by any analysis."}`);
    });
    if (A) {
      out.push(`\n## AGAINST THE BENCHMARK (${fd.bench?.symbol})`);
      put("A1", `Against ${fd.bench?.symbol}`, `Overlap by industry ${pc(A.overlap, 0)}, active share ${pc(A.active_share, 0)}. The active weights add ${sp(A.tilt, 2)} of expected 12-month return; ${pc(A.aligned, 0)} of active weight leans the way the 12-month calls point. Biggest active weights: ${A.rows.slice(0, 8).map((r) => `${r.industry} ${sp(r.active * 100)} (${r.call12 || "no call"}, expected ${sp(r.expected)})`).join("; ")}.`);
    }
    if (L?.world?.length) { out.push(`\n## WORLD EVENTS reaching the fund's industries`); L.world.slice(0, 8).forEach((x, i) => put("W" + (i + 1), x.title, `${x.title}: reaches ${pc(x.w, 0)} of the fund; adverse for ${pc(x.adverse, 0)}, favorable for ${pc(x.favorable, 0)}; industries: ${x.industries.slice(0, 6).join(", ")}.`)); }
    if (L?.trade?.length) { out.push(`\n## COUNTRIES the industries depend on`); L.trade.slice(0, 8).forEach((x, i) => put("C" + (i + 1), x.country, `${x.country}: industries' revenue there about ${pc(x.rev / (L.on || 1))} (estimate), named by industries worth ${pc(x.w, 0)} of the fund; usual stance ${x.stance || "n/a"}; worst threat ${x.threat || "n/a"}.`)); }
    if (L?.sens?.length) { out.push(`\n## MACRO SENSITIVITIES (measured, weighted)`); L.sens.slice(0, 6).forEach((x, i) => put("M" + (i + 1), x.label, `${x.shock || x.label}: the fund's industries move ${pc(x.effect, 2)} (rests on ${pc(x.on, 0)} of the fund).`)); }
    if (L?.rules?.length) { out.push(`\n## REGULATION`); if (Object.keys(L.regStance).length) out.push(`Verdicts by fund weight: ${Object.entries(L.regStance).map(([k, w]) => `${k} ${pc(w, 0)}`).join(", ")}.`); L.rules.slice(0, 6).forEach((r, i) => put("R" + (i + 1), r.name, `${r.name} (${r.body}; ${r.severity}${r.status ? ", " + r.status : ""}): ${pc(r.w, 0)} of the fund, in ${r.industries.join(", ")}.${r.bottom_line ? " " + r.bottom_line : ""}`)); }
    if (c.outside?.length) { out.push(`\n## OUTSIDE THE ANALYSIS`); c.outside.slice(0, 8).forEach((h, i) => put("O" + (i + 1), h.name, `${h.ticker ? h.ticker + " " : ""}${h.name}: ${pc(h.weight, 2)}, ${h.kind}.`)); }
    if (fd.flags?.length) out.push(`Source disagreements: ${fd.flags.map((x) => `${x.name}: EODHD ${pc(x.eod, 2)} vs FMP ${isNum(x.fmp) ? pc(x.fmp, 2) : "not listed"} (${x.note})`).join("; ")}.`);
    return { text: out.join("\n"), idx };
  }
  const FITS = ["strong", "moderate", "weak", "poor"], VERDICTS = ["attractive", "neutral", "unattractive"];
  function writePrompt(fd, today) {
    const { text } = dossier(fd);
    return `You are the fund strategist on an investment research team. Today is ${today}. Your team has analyzed US industries one at a time (each with a lead strategist's 1M-12M calls, scenarios, macro, world-events, trade and regulation reports). Code has already mapped this fund's holdings onto those industries and weighted every figure by the fund's weights. Your job: read the fund THROUGH its industries and write the read an investor needs before owning it.

Rules:
- Use only the numbers and facts below. Don't invent figures, holdings, events or dates. When you use a number, it must appear below.
- Cite the lines you rely on with their IDs in square brackets, e.g. [I1][W2]. Every claim needs at least one ID.
- Be plain and direct. Short sentences. Say what the fund is betting on, not what it "offers".
- Weigh coverage honestly: what the analysis doesn't cover (private companies, foreign listings, code-only industries) limits how sure you can be. Say so where it matters.
- The calls by horizon are the industries' calls, weighted. You may disagree with how they add up for this fund, but say why.
- Fit per investor type: start from the weighted score and adjust by at most 5 points either way for judgment (concentration, fees, coverage, the benchmark tilts). Give the reason.

${text}

Reply with JSON only, in this shape:
{"headline": "one sentence: what owning this fund means now",
 "verdict": {"call": "attractive|neutral|unattractive", "why": "2-3 sentences with IDs"},
 "summary": "4-6 sentences: what the fund really holds, what its industries' analysis says, and what that means over 12 months, with IDs",
 "bets": [{"text": "a main bet the fund is making (an industry, a theme, a tilt vs the benchmark), and whether the analysis supports it", "ids": ["I1"]}],
 "drivers": [{"text": "what moves the fund over the next 12 months", "ids": ["W1"]}],
 "risks": [{"text": "a risk to the fund, with how much of it is exposed", "ids": ["C1"]}],
 "vs_benchmark": "2-3 sentences: is the fund's tilt against its benchmark worth paying for, with IDs",
 "blind_spots": "1-3 sentences: what the analysis can't see in this fund and how much that matters, with IDs",
 "fit": {"income": {"fit": "strong|moderate|weak|poor", "adjust": 0, "why": "one sentence"}, "conservative": {...}, "growth": {...}, "aggressive": {...}},
 "watch": ["what to watch, with IDs"]}
3-5 bets, 3-5 drivers, 3-5 risks, 3-5 watch items.`;
  }
  /** The write-up with only IDs the dossier has, adjustments within ±5, and known enums. Returns {w, dropped}. */
  function cleanWriteup(o, idx) {
    let dropped = 0;
    const known = (id) => Object.prototype.hasOwnProperty.call(idx, id);
    const txt = (s, k = 1200) => String(s ?? "").replace(/\[([A-Z]\d{1,3})\]/g, (m, id) => (known(id) ? m : (dropped++, ""))).replace(/\s+([.,;:])/g, "$1").trim(); // kept whole
    const list = (a, k = 5) => (Array.isArray(a) ? a : []).slice(0, k).map((x) => (typeof x === "string" ? { text: txt(x, 500), ids: [] } : { text: txt(x?.text, 500), ids: (Array.isArray(x?.ids) ? x.ids : []).filter((id) => known(id) || (dropped++, false)) })).filter((x) => x.text);
    const fit = {}; for (const t of ["income", "conservative", "growth", "aggressive"]) { const x = o?.fit?.[t] || {}; const adj = Math.max(-5, Math.min(5, Math.round(n(x.adjust) || 0)));
      fit[t] = { fit: FITS.includes(lc(x.fit)) ? lc(x.fit) : null, adjust: adj, why: txt(x.why, 300) }; }
    const v = lc(o?.verdict?.call);
    const w = { headline: txt(o?.headline, 300), verdict: { call: VERDICTS.includes(v) ? v : null, why: txt(o?.verdict?.why, 600) }, summary: txt(o?.summary, 1500),
      bets: list(o?.bets), drivers: list(o?.drivers), risks: list(o?.risks), vs_benchmark: txt(o?.vs_benchmark, 700), blind_spots: txt(o?.blind_spots, 500), fit,
      watch: (Array.isArray(o?.watch) ? o.watch : []).slice(0, 6).map((x) => txt(typeof x === "string" ? x : x?.text, 300)).filter(Boolean) };
    return { w, dropped };
  }
  /** What the write-up was written on: enough to tell when the fund's look-through has moved. */
  function fingerprint(fd) {
    const L = fd.look || {}, c = fd.cov || {};
    return { covered: c.covered ?? null, exp12: L.exp12?.v ?? null, best: L.best || null, calls: Object.fromEntries(HZ.map((h) => [h, L.calls?.[h]?.lean || L.calls?.[h]?.call || null])),
      weights: Object.fromEntries((c.industries || []).slice(0, 15).map((g) => [lc(g.industry), Math.round(g.weight * 1000) / 1000])),
      runs: Object.fromEntries((c.industries || []).filter((g) => g.weight >= 0.05).map((g) => [lc(g.industry), g.saved_at || null])), bench: fd.bench?.symbol || null };
  }
  /** Why a saved write-up is out of date (empty when it isn't): a call changed, the expected return moved 1.5 points, coverage 5 points, holdings turned over 10%, a big industry was re-analyzed. */
  function changes(a, b) {
    if (!a) return ["no write-up yet"];
    const out = [];
    for (const h of HZ) if ((a.calls?.[h] || null) !== (b.calls?.[h] || null)) out.push(`the ${h} call moved from ${a.calls?.[h] || "none"} to ${b.calls?.[h] || "none"}`);
    if (isNum(a.exp12) && isNum(b.exp12) && Math.abs(a.exp12 - b.exp12) >= 1.5) out.push(`the expected 12-month return moved ${sp(b.exp12 - a.exp12)}`);
    if (isNum(a.covered) && isNum(b.covered) && Math.abs(a.covered - b.covered) >= 0.05) out.push(`coverage moved from ${pc(a.covered, 0)} to ${pc(b.covered, 0)}`);
    const keys = new Set([...Object.keys(a.weights || {}), ...Object.keys(b.weights || {})]); let turn = 0; for (const k of keys) turn += Math.abs((a.weights?.[k] || 0) - (b.weights?.[k] || 0));
    if (turn / 2 >= 0.1) out.push(`the fund's biggest industry weights shifted ${pc(turn / 2, 0)}`);
    for (const [k, t] of Object.entries(b.runs || {})) if (a.runs?.[k] && t && t > a.runs[k]) { out.push(`${k} was re-analyzed`); break; }
    if (a.bench !== b.bench) out.push("the benchmark changed");
    if (a.best !== b.best && a.best && b.best) out.push(`the best fit moved to ${b.best}`);
    return out;
  }

  // ============================================================= search suggestions
  /** A fund-like line from FMP's search: a US listing (no exchange suffix, not an index), and a fund by its symbol or name. */
  const FUND_NAME_RE = /\b(etf|fund|funds|trust|index|portfolio|shares|spdr|ishares|vanguard|fidelity|invesco|schwab|admiral|investor|institutional|class [a-z])\b/i;
  function fundLike(r) {
    const s = String(r?.symbol || ""), ex = String(r?.exchange || "");
    if (!s || s.startsWith("^") || /\./.test(s) || (r.currency && r.currency !== "USD") || (ex && !/NASDAQ|NYSE|AMEX|ARCA|BATS|CBOE|OTC|MUTUAL/i.test(ex))) return false;
    return /^[A-Z]{4}X$/.test(s) || FUND_NAME_RE.test(r.name || "");
  }
  /**
   * Suggestions for the fund search box, best first: an exact ticker, then tickers that start with what's typed, then
   * names with a word that starts with it, then names that contain it; recent funds first within each. Each source is
   * [{symbol, name}]: recent (opened here), etfs (FMP's ETF directory, US listings), live (FMP's search as you type).
   */
  // The biggest and best-known US stock funds: ranked ahead of look-alikes with the same match (FMP's directory has no size).
  const POPULAR = new Set(("SPY VOO IVV VTI QQQ QQQM DIA IWM IWB IWF IWD IJH IJR MDY RSP VTV VUG VIG VYM SCHD SCHX SCHB SCHG SCHV ITOT SPLG SPYG SPYV MGK VGT VHT VFH VDC VDE VIS VAW VNQ VPU VCR VOX " +
    "XLK XLF XLV XLP XLE XLI XLB XLU XLRE XLY XLC SMH SOXX IBB XBI KRE KBE ITA XHB XRT IYW IYR IGV ARKK MTUM QUAL USMV DGRO NOBL COWZ JEPI JEPQ " +
    "VFIAX VTSAX VTIAX VIGAX VIMAX VSMAX FXAIX FSKAX FZROX FCNTX FBGRX FMAGX AGTHX AIVSX ANCFX TRBCX PRGFX SWPPX SWTSX DODGX VWELX VWUSX VPMCX").split(" "));
  function suggest(q, { recent = [], etfs = [], live = [] } = {}, k = 8) {
    const t = String(q || "").trim(), T = t.toUpperCase(), words = lc(t).split(/\s+/).filter(Boolean);
    const seen = new Map();
    const add = (r, src) => { const s = tick(r?.symbol); if (!s || seen.has(s)) return; seen.set(s, { symbol: s, name: String(r.name || "").trim(), src, type: src === "etf" ? "ETF" : r.type || (/^[A-Z]{4}X$/.test(s) ? "Mutual fund" : r.src === "etf" ? "ETF" : "") }); };
    recent.forEach((r) => add({ ...r, type: r.type }, "recent")); etfs.forEach((r) => add(r, "etf")); live.filter(fundLike).forEach((r) => add(r, "live"));
    if (!t) return [...seen.values()].filter((x) => x.src === "recent").slice(0, k);
    const score = (x) => {
      const nm = lc(x.name), bonus = (x.src === "recent" ? 0.5 : 0) + (POPULAR.has(x.symbol) ? 8 : 0);
      if (x.symbol === T) return 100 + bonus;
      if (x.symbol.startsWith(T) && POPULAR.has(x.symbol)) return 90 + bonus - (x.symbol.length - T.length);
      if (x.symbol.startsWith(T)) return 80 - (x.symbol.length - T.length) + bonus;
      if (words.length && words.every((w) => nm.split(/[^a-z0-9&]+/).some((nw) => nw.startsWith(w)))) return 50 + bonus - nm.length / 200;
      if (nm.includes(lc(t))) return 30 + bonus;
      return -1;
    };
    return [...seen.values()].map((x) => ({ ...x, score: score(x) })).filter((x) => x.score >= 0).sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol)).slice(0, k);
  }

  const Portfolio = { toFmpIndustry, FMP_INDUSTRIES, lensOf, sectionCtx, suggest, fundLike, dossier, writePrompt, cleanWriteup, fingerprint, changes, digest, lookThrough, active, callNum, callLabel, titleKey, HZ, nameKey, tick, tickRoot, isForeign, kindOf, fromFmp, fromEodEtf, eodTop, facts, lookup, mapHoldings, needProfiles, coverage, crossCheck, benchmark, sectorName, SPDR };
  if (typeof module !== "undefined" && module.exports) module.exports = Portfolio;
  else root.Portfolio = Portfolio;
})(typeof window !== "undefined" ? window : globalThis);
