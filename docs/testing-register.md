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

## Internal evidence — recovery and query optimization, 3 December 2026 MYT
- REC-R01 PASS: tests/backup-restore-rehearsal.sql (d4fb94660fd7dde8bf7690631eefd03fbc21fda1), admin sandbox snapshot restored to temporary copies with actual column types, check/unique constraints and 32 reconstructed foreign keys; 15 tables, 35 rows; exact per-table row equality, active transaction sum equality and rejection of deliberately orphaned category FK. Transaction rolled back. Existing member/household references supplied separately; no test of complete environment recreation, encrypted-file ingestion, populated every module, triggers or RLS in a recovered target. Subsequent read counts sandbox 5 / real 0. Full backup recovery gate remains open.
- PERF-Q01/Q02 PASS pre/post migration 20261202175421: own_uat_context matches admin's parent/child/role; own_dashboard_summary counts and outstanding match prior SQL; outsider returns null and anon lacks EXECUTE. Test via rollback SQL against current synthetic sandbox/empty real parent. Member/revocation/ambiguous membership and browser roundtrip pending. No timing benchmark. Security advisors unchanged (invitation INFO; password protection WARN).

## Preview auth evidence — 3 December 2026 MYT
PREVIEW-A01–A10 PASS (unit config guards only, Node 22.16.0, exact source/test blob hashes, commit 200917b34ca8405d010893406f1e63766865d04e). Actual Google login, isolated project RLS and production regression E2E pending; see [Preview auth contract](preview-auth-contract.md). No module UAT.

## PREVIEW-DB internal tests — 3 December 2026 MYT
18/18 migrations applied to gzdabhybuelnbphrgumf; all 20 public tables RLS. PASS rollback: hook logic (operator context; supabase_auth_admin SET ROLE denied; explicit grants verified), admin/member Google identity claim fixtures, UAT child/context, atomic payment/audit, parent write denial, admin snapshot/member denial, unrelated household RLS isolation, uninvited claim denial, revoked membership denial, anon grants and direct ledger insert denial. Post-rollback: 1 synthetic parent, 0 child, 0 users, 0 transactions, 2 unclaimed approved invites. Actual hook invocation by Auth service and real Google browser flow NOT tested; E2E blocked on manual console configuration. Preview advisor only invitation RLS no-policy INFO. See [Preview Auth Contract](preview-auth-contract.md).

## PREVIEW activation verification — 3 December 2026 MYT
Owner confirms console configuration; exact redirect visible in screenshot, complete site URL/provider/hook service not independently verified. PASS: environment scope readback (preview branch-only ref/key, production-only production variables) and PR #1 merge verification. BLOCKED: deployment request HTTP 402 api-deployments-free-per-day; no new build, browser or auth E2E verification. Retest after quota reset; no paid upgrade.

## P0 batch internal evidence — 3 December 2026 MYT
- DASH-V1: Preview migration 20261202184055; rollback SQL passed partial payment 10000 sen, prior arrears 20000 sen, required funds nonduplication, separate estimates, joint funding, forecast 7/14/30/90 and parent/outsider/anon denial. Production migration 20261202184145, existing sandbox confirmed total matches underlying SQL. Full edge-case and UI tests pending.
- PERF-09 SQL benchmark: 20 calls after one warmup in same rollback transaction, Preview 242 instances (240 generated fixture + 2 sandbox default), 240 expense transactions and splits. Median 30.52ms, p95 38.66ms, max 41.25ms. No end-to-end claim, no comparable historical baseline. Index inventory reviewed; representative EXPLAIN still pending.
- DRIVE-T01–09 PASS mocked network, Node 22.16.0: authenticated encrypted upload/checksum, wrong account, wrong password/tamper, plaintext, identical artifact reuse, duplicate ambiguity, bad checksum, hostile upload URL, broad refresh scope denial. Exact blobs and command in [Backup recovery contract](backup-recovery-contract.md). No actual OAuth/Drive call or scheduled backup; full recovery pending.
- Preview alias verified READY merge SHA 9a75cdbde58f0148e5c44b0fb14738e6a93fda34, sin1; no error/fatal logs in query window; one confirmed Google user/active claimed invite observed in DB. No actual browser session held by backend; second member, outsider, logout, cookie boundaries and full E2E pending. Production counts unchanged, Preview zero transactions. No module UAT.

## DASH-COVERAGE-V2 — 3 December 2026 MYT
PASS post-migration tests/dashboard-coverage-v2.sql executed in both production and Preview DB, rollback-only synthetic fixtures. Checks active member access, partial allocation (100 sen), unissued scheduled (12345 sen), flexible unknown count, mileage-only due-now, payable vs receivable, v1 required-funds equality, parent/outsider/anon denial. Production SQL preflight first failed syntax because JS replacement collapsed dollar quote; corrected and passed before migration. Identical function definition hash 9a495b6ab5ee81c45399f3de51e10262. Fixture users 0 afterwards, production 5 synthetic/0 real transactions, Preview 0/0. Security advisors unchanged. Not E2E, no new latency or recovery evidence.

## UI4-READ integration — 3 December 2026 MYT
PASS tests/ui4-read-contracts.sql after migration in both projects. Exact evidence and limits in [UI4 contracts](ui4-backend-integration-contract.md). 105 matching bills 100+5 rows, 107 total, identical totals, no overlap; literal search and invalid limit; 4 calendar horizon summaries equal Dashboard V2, inclusive 7-day boundary, noncash warranty/unknown; funding mismatch conservation 2000 sen cash out / 1600 unallocated / 2 flagged; active member, parent/outsider/anon denial. First preflight test expression failed operator precedence, corrected and passed. Rollback zero leftover test users; production 5 sandbox/0 real, Preview 0/0. No browser, action implementation or recovery test this batch. Vercel Increment 4 exact SHA READY alias; no error/fatal logs in queried period; UI403 root cause not proven.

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

## B01 candidate integration evidence — 3 December 2026 MYT
- Branch: local `candidate/b01-integration` (merged frozen `main` `dd607214...` + `feature/ui-ux-v2` `efceeb89...`; frozen baselines untouched, no remote push/deploy).
- **Node 22.23.5 unit & contract suite (`node --experimental-strip-types --test tests/*.test.mjs`):** **84/84 PASS** (0 fail):
  - `tests/auth-environment.test.mjs`: 10/10 PASS
  - `tests/auth-role-contract.test.mjs`: 6/6 PASS (W0-A proxy, origin CSRF, callback PKCE/Google/claim, `uatContext`, admin-only restore/backup UI+action+SQL gates, onboarding hook/revocation trigger)
  - `tests/backup-crypto.test.mjs`: 10/10 PASS
  - `tests/drive-backup.test.mjs`: 9/9 PASS
  - `tests/dashboard-present.test.mjs`: 11/11 PASS
  - `tests/ui4-display.test.mjs`: 21/21 PASS (Dashboard V2 `version === 2`, coverage, payments basis separation, fail-closed rejections, billFilter)
  - `tests/bills-page.test.mjs`: 7/7 PASS (`uat_bills_page` parser, totals conservation, fail-closed rejections, query normalization, pagination URLs)
  - `tests/calendar-page.test.mjs`: 10/10 PASS (`uat_calendar_page` parser across 7/14/30/90 horizons, `noncash_reminder`/`unpaid_invoice`/`past_date`, fail-closed rejections, query normalization, pagination URLs)
- **Typecheck (`npm run typecheck` / `tsc --noEmit`):** PASS (0 errors).
- **Production build (`npm run build` / Next.js 16.5.0 Turbopack):** PASS (all 17 app routes + Proxy compiled cleanly; auto-generated `tsconfig.json` diff and `next-env.d.ts` reverted afterward so git diff stays strictly scoped to B01).
- **Explicit limitations:** Local unit, typecheck, and build verification only. Hosted Supabase SQL execution, live Google OAuth provider/hook verification, authenticated browser E2E, responsive viewport audit on live rendered routes, and PERF-T01–T07 measurements remain open pending authorized Preview/SIT environment testing.

## B02 & B03 internal QA and `zaimu-preview` post-migration evidence — 3 December 2026 MYT
- Branch: local `candidate/b02-work` (frozen `main` `dd607214...`, `feature/ui-ux-v2` `efceeb89...`, and `candidate/b01-integration` `b8761b3` preserved untouched).
- **Independent Internal QA Audits (fresh read-only `research` subagents):**
  - B01+B02 audit (`93904e0fac69ff8c46bd0810adc2d103`): 0 BLOCKER, 4 MEDIUM findings (PG int4 offset cap `2147483647`, fail-closed `debts/page.tsx` money/sum, `key={p.period}` on Reports month picker, immediate `requestId` rotation on conflict) — all 4 resolved in `144c6ac`.
  - B03 audit (`3c3a97d098d1f269e7c9f1e9210574ca`): 0 BLOCKER, 1 HIGH (fail-closed external funding read in `transactions/page.tsx`), 2 MEDIUM (fail-closed `backup_runs` read in `backup/page.tsx`, `key` on uncontrolled forms in `transactions/page.tsx` & `opening/page.tsx`), 3 LOW — resolved in `96eb97d` (tracked follow-ups: wiring `reconcile_uat_debt_statement` & `uat_record_backup_run` UI actions and adding `debt_statement_reconciliations`/`legacy_archives` to backup snapshot v2.1).
- **Node 22.23.5 full unit & contract suite (`node --experimental-strip-types --test tests/*.test.mjs`):** **142/142 PASS**, 0 fail across 16 test files (+58 tests over B01: `history-page` 5, `action-state` 7, `recurrence-digest` 6, `report-export` 12, `w3-ledger-contract` 8, `reminders-ui-contract` 8, `backup-retention` 7, `opening-legacy` 5).
- **Independent binary ZIP/XLSX XML verification:** Python `zipfile.ZipFile.testzip()` + `xml.etree.ElementTree.fromstring()` PASS on exported `.zip` and nested `.xlsx`.
- **Typecheck & Production Build:** `npm run typecheck` (`tsc --noEmit`) PASS (0 errors); `npm run build` (Next.js 16.5.0 Turbopack) PASS (all 19 routes including `/dashboard/reminders` and `/dashboard/opening` + Proxy).
- **Live PostgreSQL 17 `zaimu-preview` (`gzdabhybuelnbphrgumf`) post-migration verification:**
  - Applied all 5 new migrations (`20261203010000`..`20261203050000`): `26/26` migrations recorded, `25/25` public tables RLS-enabled (`missing_rls = {}`).
  - **7/7 rollback SQL regression suites PASS (HTTP 201):** `tests/dashboard-coverage-v2.sql`, `tests/ui4-read-contracts.sql`, `tests/history-pagination.sql`, `tests/recurrence-reminders-digest.sql`, `tests/w3-financial-rights-lifecycle.sql`, `tests/w5-backup-v2.sql`, `tests/w6-opening-legacy.sql`.
  - Post-test row counts confirmed: `real_tx = 0`, `sandbox_tx = 0`, `auth_users = 1`; Security Advisors unchanged (no new warnings).
  - Auth config verified & hardened on both `zaimu-preview` and `zaimu`: `external_email_enabled = false`, `external_google_enabled = true`, `hook_before_user_created_enabled = true`.
- **Remaining open gates:** Authenticated browser E2E on deployed Preview (Admin/Member/outsider/revocation), live Google Drive OAuth & scheduled backup/isolated full restore verification, PERF-T01–T07 measurements, and one consolidated Final UAT.


