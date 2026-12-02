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
