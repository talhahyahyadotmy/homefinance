# Zaimu — Testing Register (SSOT)

Baseline 3 December 2026 MYT. This register distinguishes previous user tests, internal SQL checks, build results and future integrated tests. Prior test results reconstructed from conversation context, not from a complete independent test log.

## Evidence so far
| Test | Result | Evidence / limitation |
|---|---|---|
| UAT-001 | 8/8 passed previously | Admin initial authentication; second member/outside browser verification outstanding |
| UAT-002 | 11/11 passed previously | Commitment demo; not consolidated Final UAT |
| UAT-003 | 11/11 passed previously | Persistent sandbox; not consolidated Final UAT |
| Recurring bills / atomic payment | DB rollback checks passed | Estimate confirmation, partial payment, idempotency, isolation |
| Recycle / notifications | DB rollback checks passed | Bill delete/restore, recipient inbox |
| Debt | DB rollback checks passed | Opening/settlement and principal/interest, overpay |
| Assets / maintenance | DB rollback checks passed | Service and atomic invoice payment |
| Shopping | DB rollback checks passed | Whole checkout, revision protection |
| Forecast | DB rollback checks passed | Recurrence, dedup, estimate, unknown amounts, isolation |
| Report | DB rollback checks passed | Cash/expense/principal separation, contribution, date filter, deleted excluded |
| Snapshot | DB rollback checks passed | Sandbox/admin and private exclusions; partial only |
| Manual transactions | DB rollback checks passed | Create, exact retry, edit revision, funding total, delete/restore, debt overrestore, audit and outsider isolation; commit 15de615625a3e3ed58de9e97570fcc3e8f84903f |
| Build | READY | Latest checked ebabb51a2ac69c8299317ea62082c6f764edd73e; build does not prove UI flows |
| Crypto / file restore | Crypto unit tests 10/10 passed; restore pending | Node 22.16.0 Web Crypto, exact library blob 21e13002c82d46469270a2df66a117f4ff3e0697. Synthetic fixture; browser and database restore not tested |
| XLSX/ZIP file validity | Not verified | Build READY, actual file test pending |
| V2 browser and accessibility | Not verified | Approved prototype only |

Last confirmed real transaction count 0; sandbox 5. Test fixtures rolled back; no live writes authorized.

## SIT release checklist (pending unless evidence added)
- Auth: approved admin/member, unauthorized Google user, revoked membership/session, other auth providers disabled, CSRF and canonical redirects.
- RLS and RPC: cross-household denial, anonymous denied, no direct writes, admin-only restore/backup, private function sandbox guard.
- Finance: recurring and arrears dedup, variable estimates, partial and concurrent payment, splits, borrowing/card/principal/interest, reconciliation, internal movements, deletion and restoration across linked modules.
- Assets/shopping/calendar/report: complete cross-module flow, no double-counting, actual vs estimated, price unit normalization, forecast read-only; exports open correctly, no formula injection.
- Recovery: encryption roundtrip, wrong passphrase and tamper rejection, snapshot completeness, dedicated Drive automated backup, isolated recovery and comparison of relationships/balances, documented key recovery and retention.
- UI/PWA: 360/390/768/1024/1440 viewport, navigation, keyboard/focus, contrast, forms/errors, install and no private offline cache.
- Operations: build/typecheck, runtime logs, dependency/security review, quota/cost, migration and legacy archive.

## Performance Engineering (BR-065) — pending
Baseline not yet measured. Record production-build sandbox commit, deployment, function region, device/browser, network, dataset size, cold/warm state, repeated sample count and median/tail latency. Measure authenticated dashboard end-to-end and menu transitions; profile TTFB, auth, DB requests, query plans, JS/hydration and Core Web Vitals. Do not use a login redirect as a dashboard measurement. Compare before/after under equivalent conditions. Do not log tokens or private financial data.

| Test ID | Acceptance target | Status |
|---|---|---|
| PERF-T01 | Initial authenticated dashboard load < 2 seconds | Pending |
| PERF-T02 | Menu navigation < 500 ms | Pending |
| PERF-T03 | LCP <= 2.5 seconds | Pending |
| PERF-T04 | INP <= 200 ms | Pending |
| PERF-T05 | CLS <= 0.1 | Pending |
| PERF-T06 | Verify sin1 runtime region, compare cold/warm latency and free-plan cost | Deployment region confirmed; authenticated timing and account billing pending |
| PERF-T07 | Security regression: auth, revocation, RLS, no cross-user/household cache leaks, financial totals unchanged | Pending |

Targets are engineering benchmarks, not established measurements. Measure representative mobile and desktop conditions; for field Web Vitals use p75 when sufficient samples exist, otherwise clearly label lab results. Report deviations and corrective action before release; no additional module UAT.

## Final UAT gate
Not started. Only one consolidated owner UAT after all in-scope P0 functions and internal SIT pass. No request for module-by-module UAT. Owner sign-off, backup/recovery verified, real data migration explicitly approved before go-live. See security-gates.md.

For new tests append date, test ID, fixture, expected, actual, result and commit/migration/deployment reference; record failures and retests. Never record sensitive data.

## Internal evidence — 3 December 2026 MYT
- BACKUP-C01 through C10: PASS. Exact plaintext byte roundtrip independently recovered, counts and created_at match; random salt/IV; wrong passphrase; modified ciphertext, salt, IV; modified KDF iterations; incomplete snapshot; short passphrase; oversize input/envelope. Node 22.16.0, synthetic data. Executed `node --experimental-strip-types --test tests/backup-crypto.test.mjs`, 10 pass, 0 fail. Library git blob 21e13002c82d46469270a2df66a117f4ff3e0697; executed test file git blob 7e6cdcc0b8a129771815d09539c22d0a4afa5e7c matches committed regression test 6426b8754cf4848bb51dc563d1ffdde2150d29ee. Historical correction remains: earlier crypto claim was unverified at that time; now locally verified. This is not DB restore or browser end-to-end testing.
- PERF-T06 partial: prior canonical deployment dpl_6Wd9RDas3Feop84AAnY8YQbQb9mP READY iad1; dpl_BxVcEGdRoD87AoNMN2wKBWB4gDYY READY sin1 after bfc5aa731359bd76653498319d88d8af0f4877e4; alias verified. Runtime error/fatal query returned no logs in specified 15-minute window; traffic unknown. Observability query HTTP 400; no valid pre-change latency measurements. Account plan not returned; billing endpoint 404 costs_not_found. No claim of performance improvement or cost verification. No release gate waived.

## UI/UX V2 internal static evidence — 3 December 2026 MYT
UI-STATIC-01–07: PASS (7/7) on feature/ui-ux-v2 frontend commit 514aca8b0a3e0d0cc73f974ede0c1a04f42f8ee4. Compared fetched source with main: dashboard auth/query block exactly unchanged; all six module link destinations retained; light-only CSS; active route semantics; deferred demo source; loading status/reduced motion; explicit conservative prefetch. These are source assertions only, not typecheck, build, browser, security SIT or timings. Preview dpl_HgeuayhwGr67W2FiZygr5FYv3JEP observed QUEUED. Existing canonical host guard blocks authenticated Preview testing; all PERF-T01–07 and viewport checks remain pending except previous evidence. No financial writes, no module UAT.

## UI/UX V2 increment 2 internal evidence — 3 December 2026 MYT
- UI2-STATIC-01–10 PASS on a1cd527c417dbecedec71b30dcbb41a051295ca2: grouped navigation, five mobile routes, existing admin guard, unchanged dashboard/auth helper, Bills source unchanged except inbox anchor, notification target, Inter config, Light Mode, explicit prefetch=false, logout POST. Source assertions only.
- UI2-LAYOUT-01–05 PASS at 360/390/768/1024/1440 x 800 CSS px (headless Chromium, isolated representative HTML fixture with copied App Shell CSS, system font fallback, no private data). Each of five widths passed breakpoint visibility, no document horizontal overflow, visible navigation/header action targets >=44x44px, correct shell offset (0/240px), and first Tab skip-link visibility/focus: 25/25 assertions. Not actual Next.js rendering, not module layout, actual fonts, device safe area, authenticated flows or full accessibility audit.
- Increment 1 99bf82c9 READY; shell/More commit 8b25a1fd READY at dpl_C4Ltsbb1Dp4VADPKqSdWBZdtG37Q, logs Build Completed / Deployment completed. Font commit a1cd527c not observed in deployment list at check; final build and separate typecheck not verified. Authentication/financial regression, PERF-T01–07 measurements and full viewport browser SIT remain pending; canonical guard blocks authenticated Preview, do not bypass. No module UAT, no real data writes.

- Final Preview attempt for a26f153e0905a6b4b1b10b73d5cd0169b1b42100 rejected by Vercel HTTP 402 `api-deployments-free-per-day` (more than 100; retry-after 86400 seconds). No CLI/local checkout available and no paid upgrade or quota bypass attempted. Last verified READY remains 8b25a1fd; Inter/final docs commit not deployed. Recheck after free quota resets; retain RM0. Consolidate subsequent source changes before push to minimize deployment usage.

## Increment 3 internal checks — 3 December 2026 MYT
UI3-PRESENT-01–11 PASS in isolated V8, using same function objects serialized into lib/dashboard-present.mjs: disjoint current/arrears; empty bills; duplicate bill; null bill; horizon/unknown/estimate/overdue; duplicate forecast; owner/joint and sum conservation; funding mismatch; inconsistent report; safe integer overflow; simulator decimal/deficit/invalid. tests/dashboard-present.test.mjs committed for Node rerun (node --test tests/dashboard-present.test.mjs); Node runner not separately executed. Synthetic in-memory fixtures only, no database writes. Source review: PR #1 auth files unchanged, existing logout and private context, no new dependency. Browser viewport, auth E2E, build/typecheck, actual contract reconciliation, WCAG and PERF-T01–07 pending. Prior PR #1 deployment 9a75cdbde58f0148e5c44b0fb14738e6a93fda34 READY (dpl_7PRb6FkNmVi6gY1u9GpcE2fG4tGu); increment 3 not yet deployed/verified. No module UAT.

## Increment 4 — module standardisation and dashboard contract integration (3 December 2026 MYT)
- Standardised nine routes (Bills/Notifications, Transactions/Recycle, Debt, Assets, Shopping, Calendar, Reports, Backup, More) plus three existing client subcomponents with shared ModuleHeader, card/button/input, status, empty/error, native disclosure and responsive layout primitives. Bills has functional GET search/status/sort on already loaded rows; totals unchanged, explicitly scoped to loaded records. Reports/Calendar period controls use Next Link with prefetch=false and aria-current; file export and logout remain existing native actions. Existing action handlers, role gates, form names/values and query contracts preserved; no new pretend controls or paid dependencies. Native confirmation disclosures retained; comprehensive dialog, table adoption, unsaved-input preservation and module-level loading/empty/error audit remain outstanding. Shared table CSS provided, not a claim all modules use tables. Global PREVIEW / SYNTHETIC DATA banner and PR #1 unchanged.
- Main backend contract docs/dashboard-api-contract.md reviewed: uat_dashboard_overview(uuid) v1 deployed both DBs and rollback SQL tested per backend SSOT. Home now calls own_dashboard_summary (parent separately) + uat_dashboard_overview(sandbox.id) in parallel after existing uatContext, no raw bill/forecast/full report fetch on Home. Validates version/scope/household and safe integer sen, rejects inconsistent values, no fallback to old formulas. Confirmed progress uses confirmed total only, period_start month, prior period overdue arrears; forecast selected inclusive horizon and separate warranty reminders/unknown, fixed 7-day attention with backend date_status, contributions grouped by owner with mismatch notice. No backend changes. No change to Calendar existing calculation (older detailed contract); label discrepancy requires backend alignment.
- Dependencies BD-UI3-01/02/03 partially resolved by v1; remaining recurring generation/unissued flexible bills, priority, debt/planned spend, mileage semantics and detailed report reconciliation open. BD-UI3-04 migration sync and actual authenticated E2E remain open. New BD-UI4-01 reconcile Calendar detail/horizon and warranty/unknown semantics with v1 (Calendar currently uses today+days and legacy view); BD-UI4-02 Bills read completeness/pagination/exact counts and search across complete dataset; BD-UI4-03 uniform server action validation state/input retention, linked lifecycle and approved filter contracts; BD-UI4-04 backup operator Drive/OAuth/scheduler/full restore unavailable in browser, retain explicit pending labels. Backend handles changes through SSOT.
- Internal: 12/12 module source control/API preservation assertions (two assertions per file), 11/11 isolated V8 presentation assertions executed; test file tests/ui4-display.test.mjs for repeatable Node run. No authenticated browser, actual responsive/functional E2E, build/typecheck or WCAG audit verified. Vercel list request HTTP 403 forbidden; previous READY PR #1 recorded, Increment 3/4 current deployment not verified. No manual deployment, single development batch; do not retry deployment until coordinated, quota status unknown. No main merge, no real data, no module UAT. PERF-05/06/07 partial, PERF-08/09 measurements pending; backend SQL-only 30.52ms median/38.66ms p95 is not browser benchmark.

- UI4-LAYOUT fixture: headless Chromium with representative module header, three KPI cards, Bills filter form, long synthetic text, status label and native details confirmation, using copied module CSS subset plus fixture reset/width/sidebar equivalents. At 360/390/768/1024/1440 x 800 CSS px, 6 assertions per viewport passed (30/30): no document overflow, correct KPI columns, filter grid columns, visible controls >=44px height, first Tab visible outline, native disclosure opens and reveals confirm button. This is not full application rendering or functional payment testing, Inter verification or WCAG certification. Actual Next.js dependencies/local checkout unavailable; build/typecheck pending. Explicit TypeScript declaration files added for new MJS helpers; date guard verified separately for invalid and valid dates; added Node regression case (runner not executed). More uses shared header with role label. Existing Calendar/Reports period links and exports have 44px minimum height. Scope: server-side style/markup plus presentation adapter, not comprehensive redesign of every workflow. Source checks: 12 files x two preservation checks = 24 assertions, before final minor header/CSS/date refinements. Main SSOT remains authoritative; this batch updates feature-branch copies only. No Vercel CLI installed, no repeat of failed read/deploy request.
