# Industry Scorer: notes for Claude Code

Read this first. It covers how the project fits together, how to build and test it, and the decisions behind the
Compare tab. `Industry_Scorer.md` explains every tab and calculation in depth; `runner/README.md` explains the GitHub jobs.

## What it is

One HTML page, published as a Claude artifact (https://claude.ai/artifact/8jxLo9AkrJ1Y6GtEQ9LTEC). It analyzes US
industries, companies, funds, portfolios and comparisons on the viewer's FMP and EODHD connectors and Claude. Heavy
work runs headless on GitHub Actions on the owner's API keys (the "runner"), and the page reads the results back.

The owner (Ishan) reads results on his phone. He wants plain wording, full text (never cut off with "..."), cards over
long lists, interactive and easy-to-navigate layouts, and comparisons that are fast (3-5 minutes) and cheap without
losing analysis.

## The shell (AdvisorMindOS)

The page is branded AdvisorMindOS: petrol canvas, one brass accent (`--accent`), Bricolage Grotesque headings,
Instrument Sans text, IBM Plex Mono numbers. The last `<script>` in `page.src.html` is the shell: it folds every
`section.panel` from its `.panel-head` (state in localStorage, `data-fold-default="closed"` starts one folded), moves
the tab indicator, runs the jump palette (Ctrl/Cmd K or /, Alt+1-5 for tabs), and animates sections the first time
they appear. It also makes pages easy to digest: lists of long points become cards (`.cardlist`), tables in macro
sections become a card per row (`.cardtable`) and every table stacks into cards on a phone (`.stackable`; nothing scrolls
sideways), long text gets light typography (`emphasize`: its first sentence leads, figures with units in bold, turns
like "but" in italics; never a "Read all": the owner doesn't want text folded), key numbers count up, and only a tab's
first section and its verdict start open (the rest start folded; `window.AMS.foldAll(false)` opens everything, which the browser test does).
Every tab starts with the snapshot (the numbers, with no prediction card), then Performance, then "Where it's going,
and why" (the full calls and reasons) on the company and fund pages, then the rest. Performance holds one chart (`ppBox`/`ppHTML`: company, fund and industry) with an S&P 500 toggle (`S.ppSpy`, remembered)
and, right under it, Times like this by window (`twBlock`, `Regimes.windowEpisodes`): the window is whatever Performance's period
buttons show (1M/3M/6M/1Y/3Y/5Y; the industry page has its own 1M-5Y buttons). For an industry the historian's notes come only
from GitHub (`runWindowsPass` saves them on the run as `twin`; the page never calls Claude for them and reuses them while the
same stretches come back); companies and funds still have them written on the viewer's Claude. The 5 past stretches most like the last one are a short
list (start and end month and year, 3M and 1Y after); tapping one opens it and lays it over the Performance chart (`S.twOver`:
the stretch from the same start, then what came after it, dashed, from today's level). Each opened stretch has "Then / What
happened next / What's different now" (one historian call per window, `Regimes.windowHistorianPrompt`, kept in localStorage
for the day; code writes the last two until it answers), every measure then vs now, and a chart with axes of the 12 months
after (`twAfterChart`). The older monthly view sits underneath. Wall Street sections show the last 12 months of ratings
(`Street` in `web/street.js`, `streetSlot`/`streetHTML`): monthly rating mix, upgrades and downgrades, target moves, and
a code-written read of the trend. Model output is saved whole (the cleaners no longer cut text); prompts keep their caps.
The sidebar order: the sidebar groups (`industryGroups`, `fundGroups`, `companyGroups`, Compare's
`groups`) set the order, and `wireSpy` puts the sections in that order and highlights from where they actually are.
Points after a label render with `ptList` (a list, never "a; b; c"), and on-screen text is never cut (`showC`);
prompts keep `trimC`. It only decorates the DOM the app renders and is skipped in the GitHub job. Motion uses the
`--t1`..`--t4` tokens (100/150/200/300ms), transform and opacity only, and honors reduced motion.

## Portfolios

- **What to change → Your portfolio** (the old Dashboard tab, merged in Dec 2026; `pfDash`, maths in `web/pfx.js`, worked out once per load in `pfX`): one page with a sidebar, all code, no Claude, plus the analysis's read where there is one (`pfDash(..., add)`: the report card first, "You vs the target mix" after the industries, "What to do with each" holding after what it owns). It is the first tab and the first sub-tab; without an analysis it sits under the Grade this portfolio button. `runner/test/portfolio-browser.mjs [analysis.json.gz]` tests both.
  - At a glance: tiles, plus a written read (`PfX.read`).
  - Performance: value with the S&P 500 toggle, every holding in numbers (returns 1M-5Y, volatility, beta, risk share, yield, P/E,
    expense), drawdowns (today's mix over 5 years), rolling 6 months, where the return came from (bars and the full table).
  - Risk: ratios against the S&P 500 with VaR and CVaR in dollars, who carries the risk (covariance risk shares), how the holdings move together (correlations), and a stress test through past crises with "if the market fell".
  - What it owns: sectors against the S&P 500 (SPY's sector weights), regions (funds' country weights, else their holdings'
    countries, else their names), valuation and quality through the companies it owns (P/E, P/B, P/S, ROE, margins, debt, size;
    each fund read through its own holdings), the companies inside and how much the funds overlap, the industries as a circle (sectors inside, every industry outside, nothing lumped as "other"; tap a slice or name to go to it) with our calls (from the saved runs' digests, `pfIndLoad`).
  - Income and costs; Wall Street on its biggest companies.
  - Prices are read from mid-2007 for the stress test. `pfLoad` also reads the 60 biggest companies inside the funds and each
    fund's 25 biggest (`pfInfo`: FMP profile and ratios, kept a week) so industries, regions and valuation are placed company by company. The old Analysis tab (`pfFundTab`, the fund pipeline) is no longer shown.
- **What to change** has four sub-tabs (Dec 2026; Macro & foreign affairs and Deep dive were folded in):
  - **Your portfolio**: the dashboard above with, first, the report card, **Why it scores what it does** (`scoreWhyView`,
    `web/pfwhy.js` `PfWhy.parts`: each grade's points earned and lost, worst first, why, and what would raise it; the
    strategist's written `verdict.parts` replace code's reasons, `verdict.behaviour` says why it behaves as it does) and
    **Your portfolio, analyzed** (`curMemoView`: `PfDeep.curMemoPrompt`, a full memo of today's holdings, written with
    the first version as `write.improved.curMemo`); each switch (trim, replace or sell) has **Why X instead of Y** (`swapCaseView`; `PfWhy.pairs` follows the
    review's choice of ETF and names the others when the money is spread): ten counts side by side, never returns alone
    (`PfWhy.swapCase`: what each really owns, the runs' outlook and why, valuation, quality and growth, concentration and
    overlap, risk on its own and inside the portfolio, the record, income and cost), who has the edge, what you give up,
    and the switch's own analyst (`PfDeep.swapPrompt` on `PfWhy.swapFacts`, one call per switch after the review, saved
    as `write.improved.swaps`/`swapFacts`: verdict, a three-paragraph case, each count's meaning, when keeping it would
    be right, how to switch). **What the change does to your whole portfolio** (`impactView`, `PfWhy.impact`: grade,
    volatility, drops, crises, bonds, target and avoided industries, outlook, valuation, concentration, income, cost)
    leads Overview and New portfolio and closes Your portfolio; then its macro and foreign affairs
    (`intelParts(A, "current")`: big picture, macro, world, trade, regulation, disagreements, calendar).
  - **Overview**: as before, with each holding's action and why the replacement is better, each new ETF's "Replaces …"
    line, then how each ETF was chosen and how it was built (from the old Deep dive).
  - **New portfolio** (`recNewTab`): the same dashboard on the recommended mix's own prices (`recVirtual`, `pfVirtData`
    → `pfFetch`, the loader shared with the active portfolio), with the version and its case, why it scores what it does
    against today's (grade by grade), the memo, each ETF with what it replaces and why it's better (`recVsNow`: the
    analyst's `vs_current` and `PfWhy.compare`), the industry distribution, risks and macro (`intelParts(A, "new")`),
    the bonds, what changes, the record, the projection, the horizons and the plan.
  - **Opportunities**: the desk, then the runs' opportunities.
  Only the first version is written (on GitHub or here); the others are written when picked.
- **Editor**: weights (or amounts) only; no shares, average cost or "bought on" (saving drops shares and avg cost).
- **Ticker boxes** everywhere (portfolio editor, rebalance, Companies, Compare, Funds) share one search (`bindTickerBox`,
  `cmpLive`: FMP symbol and name search plus EODHD's, which knows the mutual funds FMP doesn't). Search calls get their
  own short lane in the FMP and EODHD queues, so suggestions show while a page is still loading its data.
- **Rebalance** adds and removes holdings; a dot on Rebalance and Edit holdings marks changes not saved; leaving the
  editor with unsaved edits asks first.

## Screener

The Screener tab (`renderScreener`, `web/screener.js`) works like Kwanti's screener:
- Pick asset types (ETFs, mutual funds, stocks, in any combination) and add criteria on the left; the results refresh as you go.
- Criteria include asset class, equity style, equity sector and region (with a minimum %), fund category, provider, return over any period, yield, volatility, Sharpe, max drawdown, beta, expense ratio, net assets, holdings, sector, industry, stock style, region, exchange, market cap and P/E, P/B, P/S, EPS, margin, quick ratio and debt.
- Every percentage criterion has a slider (`scrSlider`: 0-100%, returns and net margin −100% to +100%, drawdown −100% to 0, on a
  square-root scale so small numbers get room; an end means no limit) alongside its Min and Max boxes.
- You choose the columns, sort by several at once (shift-tap a header, or "Then by…"), tick 2-4 rows to compare (Compare tab), export to CSV, and save searches (page database `screens/<id>`).
- Searching for one asset ranks the others by how alike they are (`Screener.similar`).

Data:
- The "Screener data" workflow (`runner/screener.mjs`, monthly and when the sync task finds it 25+ days old) builds every US stock, ETF and mutual fund above a size floor from FMP. It writes exports `screener/universe.json.gz`, which `pack-page.mjs` copies in as `screener.b64.txt` (index.screener).
- Until the page has that, it builds the list live from FMP for the types picked and fills in risk, fund facts and valuation for the rows on screen (kept in IndexedDB for 30 days).
- Fund category and style are our own grouping (Kwanti uses Morningstar's). Turnover, tax drag and bond duration and quality aren't available from FMP.

## Industry updates: only when asked

Nothing updates industries on a schedule (the daily update, the market alarm and the weekly sector run have no cron;
they still run by hand). Each industry's page has an **Update** button (`indUpdate`): it writes `pfjobs/in-<industry>`
and fires the same task as Compare (`PF_TRIGGER`, prompt in `runner/portfolio-task.md`), which runs `daily-update.yml`
with `sector` and `industries` set (run name "Update <industry>"; `JOB_ASKED=1`, so the industry gets the lead model's
full update and fresh calls whatever the day brought, with no monthly cap; it then fills in anything still missing with
the repair pass (`runRepairPass`, e.g. rule books for a regulator the rewrite newly names), so an update never leaves an
industry "unfinished", and runs Times like this; a verdict rewrite after a repair (`refresh`) ends with the same repair, since
it can name a new regulator too. The repair finishes passages the old length limits cut short; what no source can finish
ends cleanly at its last whole sentence or item (`Patch.tidy`, no words added), so nothing trails off in "…"), then packs that industry's records
(`runner/pack-industry.mjs`) into `pfparts`. The page brings them in (`indWatch`, `indApply`, `importRecords`).

Each sector (the sector box in the picker) has **Update all N industries on GitHub** and **Pull from GitHub**
(`secGithubRow`). Update asks to confirm with the cost (about $2.75 an industry), writes `pfjobs/sc-<sector>`
(kind "sector", industries "*") and fires the same task, which runs `daily-update.yml` with `industries=*` (run name
"Update all of <sector>": every industry gets the asked, full update; the stop is $3 an industry plus $1; 1-5 hours, and a
run that reaches the time limit keeps what it finished). The task doesn't wait or copy anything: on FETCH it marks the
request done when the run succeeded, and the page (`secWatch`) then runs Update everything from GitHub once
(`secPullSoon`; remembered in localStorage so it isn't repeated). Pull is that copy and import alone.

## The daily fetch and "Today"

`daily-fetch.yml` runs every day after the close (and by hand): for each sector, `run.mjs` with `JOB_FETCH=1` calls the
page's `runFetch`, code only (spending stop $0.50; no Claude call is made). For every finished industry it rebuilds the top 50 (`refreshIndustry`),
gathers the news with `Research.gather` (kept in the digest, not in the run's research pack, so the analysis's citations
don't change), and adds 8-K filings, FMP's earnings calendar and rating changes for the 20 largest (`analyst`/`grades`).
`Daily.todayDigest` makes the day's digest (`d.today`: moves of every company, new headlines deduplicated, filings,
earnings, ratings, and `signals` = `Daily.deltas` triggers since the analysis). `d.base` keeps the analysis's as-of date and
prices, and `Daily.prevState` uses it, so the next analysis update still compares with what the analysis last saw (an
analysis update's refresh drops `base` and keeps `today`). The industry page shows it in the **Today** section
(`todaySection`, after the snapshot). Next: a gatekeeper reads `today.signals` and rewrites only what's worth it.

## What still holds: the free daily check

The daily fetch (`runFetch`, code only, every day for every finished industry) brings every number up to date and
keeps the calls honest without rewriting anything (`web/claims.js`, `claimsStep`):
- **Numbers:** the top 50 and every metric (`refreshIndustry`: returns, valuation, estimates, positioning, scores,
  history, Times like this, the anchor, credit, ranking), the industry's own macro indicators read again under the same
  IDs (the analysis's readings stay in `d.base.macro`), the news, filings, earnings and ratings (Today), and the sector
  overview's row (`overviewFor`, saved into the sector record).
- **Each call by today's numbers** (`Claims.check` → `liveCalls`, saved as `d.claims.status.calls`): the analyst's call
  moved by how far code's starting point (`Claims.indStart`: the statistical model, past setups like today, the base
  rate) has moved since the first check (at most one notch). Shown in the industry's **What still holds** section and
  as a "By today's numbers" line under each call. Companies and funds show the same line in Why this call (today's
  `coPrior` / `FundAn.prior` with the analyst's saved moves).
- **Claims (optional, costs one quick call per analysis):** with `JOB_CLAIMS=1` the fetch also pulls the 12-30 claims
  an analysis rests on out of it (`Claims.extractPrompt`), each with a test on a refreshed number, plus the figures its
  text quotes; every later day checks them by code (holding / weakening / broken, half a notch per broken claim on that
  window's call, at most one more) and the page puts a "now …" chip after each quoted figure that moved
  (`liveFigures`). Claims from an older analysis aren't checked. Basic Materials has them (a test run on Dec 21).
- **Run daily update** (Industries tab and Admin; `dailyRun`, one tap, free) writes `pfjobs/dly-all` and fires
  `PF_TRIGGER`, which starts `daily-fetch.yml` for every sector; the page pulls the sectors in when it's done
  (`dailyWatch`). The fetch also runs on its schedule every day.

## Check for updates (an industry's button)

**Check for updates** (`ckBtn`, `indCheck`) writes `pfjobs/ck-<industry>` (kind "check") and fires `PF_TRIGGER`; the
task runs `daily-fetch.yml` for that industry with `review=true` (run name "Check <industry>", direct API mode, usually
5-10 minutes), waits for it, and copies the industry's records back like an Update (`pack-industry.mjs`), so the page
shows the result straight away (`ckWatch` → `indApply`, also re-read every 15 seconds). In the job, after the usual
free fetch, `reviewStep` sets everything new since the analysis (`Daily.deltas` against `Daily.prevState`: news, world
wire, filings, macro moves, passed events, code's triggers) against what each part says now (`Daily.sectionBrief`) and
the quick model (`Daily.triagePrompt`, about $0.03) names each part that needs updating, how much and why, citing the
new items (D IDs). Saved as `d.review`; the page shows it in **What needs updating** (`reviewSection`, open by default
for two days) with "Update the analysis on GitHub" under it. Nothing is rewritten by the check.

## Update from the check (Lego updates)

Under What needs updating, **Update these N parts on GitHub** (`indPatch`, `pfjobs/pt-<industry>`, kind "patch") follows
the check instead of rewriting: the task runs `daily-update.yml` with industries `from check: <industry>` (the workflow
already has GitHub's maximum of 10 inputs, so the prefix says it; run name "Update from check: <industry>", direct mode),
`run.mjs` turns it into `daily(..., {patch: true})`, and `runDaily` takes the check's parts (`d.review.sections`) instead
of triage. Each part (KPIs, macro, world, trade, regulation, the regulatory verdict, customers and suppliers) goes to
`legoSections`: its analyst (default model) sees the part as it stands (`Lego.view`: long lists and maps folded to the
items the check's reason names), the reason and `Daily.deltaText`, and returns edits (set a field, add a list item,
remove one); `Lego.apply` keeps only edits that fit the part's shape. Today's [D#] become lasting DU IDs in the lead's
sources (`lego: true`, kept by the daily filter). Then the usual strategist update (`Daily.updatePrompt`, with each
part's note), the calls repair and the outlook; no repair pass, no Times like this pass, the rule books themselves aren't
edited. `d.review.applied` records what each part became; What needs updating shows it ("Updated", "Done: ...").
Real run (Hardware, Equipment & Parts, Dec 23 2026): 7 parts $0.39, strategist $0.55, outlook $0.10, $1.09 in all,
9 minutes in the job; 88-100% of each part's fields kept word for word. "Rewrite the whole analysis instead" is still
there. `runner/test/check-browser.mjs <parts.json>` tests both states with a real result.

## A whole sector: Check all, then Update the ticked

Each sector box (`secCheckBlock`, under the sector's GitHub row) has **Check all N industries** (`secCheck`,
`pfjobs/sk-<sector>`, kind "seccheck": `daily-fetch.yml` for the sector with `review=true`, run "Check all of <sector>")
and then, from each industry's check (summarized into the sector overview's row as `review`, `reviewBrief`: parts to
edit, high ones, whether a call may change, `need`, `lead`), a list with the industries worth updating ticked and
**Update the N ticked on GitHub** (`secPatch`, confirm tap with the cost, `pfjobs/sp-<sector>`, kind "secpatch",
`industries` the ticked names: one `daily-update.yml` run with industries `from check: a; b; c`, 8 at once). Both bring
the sector in when done (`secWatchId` → `secPullSoon`). The task marks them done on success and copies nothing.
Savings in every update from the check: minor parts are left as they are; the lead strategist only where a call may
change or a part needs updating (`lead`), the balanced model otherwise, nothing when the check found nothing worth
updating; the outlook only when a call moved. The nightly fetch keeps an industry's last check (`refreshIndustry`), and a
check older than the analysis's last update says so (`stale`).
Real run (Utilities, Dec 23 2026): Check all 6 industries, 8 minutes, $0.19; Update the 6 ticked (4 lead, 2 balanced,
31 parts), 13 minutes in the job, $5.16 ($0.86 an industry; a full sector rewrite would be about $16.50).
`runner/test/sector-check-browser.mjs` tests the block.

## The Admin tab and the daily-check trial

The **Admin** tab (`renderAdmin`, `adm*` functions in `page.src.html`, tab 7) shows what the GitHub jobs cost and what the
daily checks did. It reads the page database's collection `admin`: one document per table in the status branch's `dash/`
folder (written by `runner/queue.mjs`), copied in by the scheduled task `trig_01WqqKp8SiBj81r3ydjqwMG2` (the tab's buttons
fire it with REFRESH, TRIAL, DAILY_ON, DAILY_OFF, FINISH, CALLS or STOP; the tab asks for REFRESH by itself when its copy is
over an hour old), plus `control` (the task's state) and `balance` (the balance the owner typed in; Anthropic has no balance
API, so the tab counts down from that figure: with the `ANTHROPIC_ADMIN_KEY` secret, by Anthropic's cost report of the whole
account (`org_cost_days`, written by `queue.mjs`); otherwise by what the GitHub jobs spent). Totals that predate the itemized
ledger (Dec 6) come from `spend` (the runs' running total) and each sector's `spend_usd`, shown as "Not itemized" / "Not split by
sector". With no tables yet the tab says the copy is under way (or didn't finish) instead of showing empty sections. Its sections: Money; the trial, running now and
What it checked (each industry's last check: the move, code's triggers, the quick model's read, the decision, what was
rewritten or held); cost by sector, by industry, by kind of work, by day, and Compare and analyses (each with Today / 7 days /
30 days / the trial / everything); what was rewritten and why; every sector, recent runs and other jobs. The main sections
start open (`ADM_OPEN`). `runner/test/admin-browser.mjs <dash dir>` tests it at phone and desktop width. The old standalone
admin artifact (MU2LMdRA7Xh5RDWpybtcuu, source `admin/index.html`) is no longer updated.
- Costs: every daily-update run writes `out/ledger.json` (`run.mjs`: cost by step and by industry from the sampler's
  `byIndustry`, what was rewritten and why, what the cool-down held) and pushes it to `ledger/<date>/<sector>-<run>-<attempt>.json`
  in the status branch (`runner/tools/push-status.sh`); while running it pushes `live/<sector>.json` every 5 minutes.
  `portfolio.yml` (Compare, company, fund and portfolio jobs) and `sector-run.yml` push a ledger too, so every GitHub job's
  Claude cost is recorded. `run.mjs` also records `day.checks` (what each industry's daily check saw and decided).
  `runner/lib/ledger.mjs` turns them into the tables `trial`, `cost_days`, `cost_industries`, `rewrites`, `live`,
  `ledger` (every job of the last 60 days) and `checks` (each industry's latest check and its outcome).
  Step labels carry the industry ("Daily update: Railroads"); in a daily update the section, rule-book and lead calls are
  labelled `Analyst (...)`, `Rule book (...)` and `Lead strategist (...)` (labels never reach the prompts).
- The trial (queue action `trial`): `control.daily_trial = {start, until}`; `daily-update.yml` runs after every finished
  "Daily fetch" (`workflow_run`) while a trial is on or daily updates are on, with no monthly share during a trial (each
  sector's stop is $1.50 an industry plus $2, `daily-plan.mjs` with TRIAL=1). Past its last day the trial turns daily updates off.
- The cool-down (`Daily.coolDown`): a full rewrite asked for by the news alone (the quick model, or its request held
  from an earlier day) waits until the last full rewrite is 7 days old; code's reasons (a 2.5x move, an important event,
  the drift guard, the rolling rewrite) never wait. Held requests are listed in the day's `cooled`.

## Folded industries

A few FMP industry labels hold only a handful of companies that plainly belong in a bigger industry (FMP files
Lionsgate under Technology / "Media & Entertainment" while Netflix and Skydance are in Communication Services /
"Entertainment"). `Universe.FOLD` in `web/universe.js` moves them into their real industry, across sectors when needed
(`extraQueries` adds the other sector's pull); the folded label is hidden everywhere (picker, saved list, sector records
via `secGet`, company index) and FMP profiles and fund holdings read through `Universe.home`. Add a label there when
FMP's taxonomy leaves another stray; keep real small industries (Aluminum, Department Stores) as they are.

## Update everything from GitHub

It runs every 3 hours on its own (the task's schedule), and there is no button for it any more: opening a sector brings it in (`sectorAutoPull`: the copy the page already carries
comes in now, and when the last copy is over 30 minutes old the copy task runs and the changed sectors come in by
themselves); a sector's Pull button and a finished sector Update run it too. The copy fires the `SYNC_TRIGGER` task (prompt in `runner/update-task.md`; the live task needs the same prompt). It
only copies what GitHub already has (changed sectors, portfolio results, the screener file) into the page: it never
starts a GitHub run (the owner wants it that way). The task writes its phase (`copying`, `done`) to `sync/github`; the
page's bar (`syncProgress`) moves by time.

Times like this for every industry and every window (1M to 5Y, with the historian's notes) comes from `daily-update.yml`
(`runWindowsPass`; saved on the run as `twin`; notes reused when the same stretches
come back). Every daily update runs it for its sector after the update (the `daily` job hook in the page; skipped when the
job ran out of time or for the history pass); `windows=true` runs only that pass. The page uses `twin` for an industry's Times like this when it's under 3 days old.

## Layout

- `web/page.src.html`: the page (HTML, CSS, and most of the app code; about 10,000 lines). Edit this, never
  `web/industry-scorer.html`.
- `web/*.js`: modules the page inlines (each also loads in Node for tests): `compare.js` (Compare tab engine),
  `fundmore.js` (a fund's macro/world/trade/rules from its industries: `affairs`, `affairsText`), `portfolio.js` (fund
  look-through, industry digests: `lensOf`, `digest`), `company.js` (company page inputs: `lensInputs`), `bondan.js`
  (bond funds), `sensitivity.js` (factor betas), and the rest.
- `web/build.py`: inlines the modules into `web/industry-scorer.html` (the file that gets published). Run after every change.
- `runner/`: the headless jobs (Playwright opens the real page with `window.__INDUSTRY_SCORER_JOB__` set, so the
  page's own code runs). `portfolio.mjs` runs one company, fund, portfolio or comparison; `run.mjs` runs sector
  analyses. `lib/sampler.mjs` calls the Anthropic API (prompt caching via `CACHE_MARK`, per-call token log).
- `.github/workflows/portfolio.yml`: the job for one analysis or comparison. It always runs `--ref main`, so a change only
  reaches GitHub runs once it's merged.
- `runner/tools/exports.sh`: how the jobs read and write the exports branch (`get`, `get-dir`, `runs`, `put`). The branch is
  about 400 MB at its tip with a new copy of every sector on each save, so never `git fetch origin exports` in full (it took
  13 minutes a step by Dec 2026); the helper fetches the tip's names only and downloads just the files asked for.
- Branch `exports` (data, not code): `runs/<sector>.json.gz` (every industry run), `portfolios/<id>.json.gz` (each
  job's result: `cmp-*`, `co-*`, `fd-*`), `cache/indDigest.json.gz` and `cache/runs-lite.json.gz` (caches the jobs keep).

## Build and test

```
python3 web/build.py                     # always, after editing page.src.html or web/*.js
for f in web/*_test.js; do node $f; done # unit tests; apply_test, daily_test and parity_test already fail on main
cd runner && npm install                 # once (Playwright uses the preinstalled Chromium or Chrome)
node test/compare-browser.mjs "KO, PEP, VAW"   # Compare tab in a real browser, fake connectors, screenshots in test/.tmp-browser
node test/compare.mjs <exports dir> KO,PG,XLP  # the GitHub comparison job end to end, fake Claude and FMP, real industry runs
node test/sampler_test.mjs
```

Also syntax-check the built page's inline scripts (a template-literal slip breaks the whole page). Extract each
`<script>` body from `web/industry-scorer.html` and run `node --check` on it.

For `test/compare.mjs` and `test/make-seed.mjs` you need the exports branch locally; fetch only what's needed:
`git fetch --depth=1 --filter=blob:none origin exports && git worktree add --no-checkout /tmp/exp origin/exports && (cd /tmp/exp && git sparse-checkout set --no-cone /runs/ /portfolios/ && git checkout)`.
`EXPORTS_REF=origin/exports` makes the job read sector files from git like it does on GitHub.

**Proving a change doesn't alter the analysis.** Run `test/compare.mjs` with `FULL_PROMPTS=1 PROMPTS=/tmp/a.json` on main
and again on your branch, on the same exports commit, then compare the sorted prompt lists (strip ISO timestamps
first). Use this whenever a change is meant to be "same analysis, faster or cheaper".

## How a comparison runs

1. Compare tab: the page loads each ticker itself (`cmpLoad`: `cmpStock` / `cmpFund`) and shows the code sections
   immediately (scores, fits, head to head, performance, risk, macro explorer, foreign affairs).
2. **Compare** (`cmpRun`) writes a request to the page database (`pfjobs/cmp-...`) and fires the scheduled task
   `trig_018Fgswa53erCrVMecyG5kdp` ("Industry Scorer: analyze a portfolio on GitHub") with `ANALYZE <id>`. Its
   prompt is in `runner/portfolio-task.md`. If you change that file, the live task needs the same prompt (update it
   from a claude.ai session with the scheduled-task tools). It also starts the company or fund analysis for any name
   without one (`cmpWrite`).
3. The task starts `portfolio.yml`, waits with `gh run watch`, then copies `exports/portfolios/<id>.json.gz` into the
   page database (`pfparts/<id>.N`). The page picks it up (`cmpWatch`, `jobRead`). Progress bars are time-based
   (`CMP_STAGES` in the page) because GitHub doesn't report progress back.
4. In the job (`runner/portfolio.mjs`, compare kind): load every industry run lite (from `cache/runs-lite.json.gz`; a
   whole run is opened from git only when read, via `window.__job_run` / `runGet`), load the industry digest cache,
   then the page's `cmpVerdict` runs:
   - Four desks (`Compare.DESKS`): events, macro and foreign affairs, Wall Street and sentiment, fundamentals. The two
     slow ones run as two halves at once on the same dossier (`DESK_PARTS`, merged by `mergeParts`). The dossier goes
     first and is prompt-cached, and the sampler holds the second half until the first starts, so it reads the cache.
   - The macro desk reads one combined macro/world/trade/rules text across all tickers' industries
     (`cmpCombinedAffairs`), so each row appears once with every industry's read.
   - The head of research writes the verdict (`Compare.prompt`, checked by `Compare.clean` and `reconcile`: the
     overall pick must win at least one investor type).
5. The job log prints every Claude call (`[claude] Compare macro desk (core): in ..., out ..., $..., ...s`).

Typical numbers (4 tickers, Nov 2026): GitHub setup about 34s, the desks about 75-140s, the head of research about
70s, roughly $2 in Claude calls. About half of each desk's output is thinking. Desk output is real analysis, so trimming
it would cut analysis; don't.

## Compare tab: decisions to keep

- **Every macro indicator cell has a read** (`mergeAffairs` → `codeRead`): its industry report's read, else code's
  estimate (marked `est`) from the ticker's measured factor sensitivity and its revenue by region (`expo`, from FMP
  geographic segments; a fund's US/non-US mix), else "not exposed". Bond funds read through duration (`bondRead`).
  Never show a bare dash.
- **Full text everywhere.** Industry digests keep text whole (up to 1,200 characters). `affairsText` cuts fields back to
  their old lengths only for prompts, so prompts stay stable. Desk output allows twice the asked length. Don't add
  CSS line clamps or `trimC` on content text.
- **Layout:** one card per ticker at the top of What's ahead, Macro indicators and Foreign affairs; industry calls,
  moves and flips as cards, one per industry (shared industries merged); indicators, trade and rules as tap-to-expand
  rows with filters (`cmpMiApply`, `cmpWire`); every section folds from its title. No Industry backdrop section.
- **Line-up:** every name has a one-line thesis (the verdict's `names[sym].thesis` where there's no written analysis);
  missing analyses are written automatically on Compare.
- **Rerun with no change** (same day, same reports and analyses, no price moved 2%) keeps the saved verdict.
- **Industry digest version** (`v` in `Portfolio.digest`, checked in `fundDigests`): bump it when what a digest stores
  changes, so cached ones rebuild.

## Data sources

The page declares these connector tools (Artifact capabilities). Adding a tool means republishing with the full list:
- FMP: analyst, calendar, chart, commodity, company, directory, earningsTranscript, economics, etfAndMutualFunds, forex,
  form13F, indexes, insiderTrades, marketPerformance, news, quote, search, statements.
- EODHD: get_company_news, get_sentiment_data, get_credit_corporate_hqm_yields, get_credit_corporate_cmdi,
  get_rates_reference_rates, get_ust_real_yield_rates, get_earnings_trends, get_fundamentals_data,
  get_historical_stock_prices, get_economic_events, get_stocks_from_search.
- Claude Code Remote: fire_trigger.

## Publishing the page

The live page is the built `web/industry-scorer.html`, published to the artifact URL above with the Artifact tool. If
this Claude Code session has no Artifact tool, finish with a PR and tell the owner the page needs republishing from a
claude.ai session. GitHub runs only need the merge.

## Working conventions

- One branch and PR per change; the owner merges. Never merge or push to main yourself.
- PR descriptions: what changed, why, and the checks run (with numbers where they exist).
- Before saying a change is "the same analysis", prove it with the prompt comparison above.
- Plain language in everything the owner reads (UI text, PRs, replies); no jargon without an explanation.
