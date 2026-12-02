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
| Crypto / file restore | Not verified | Prior claim crypto tests passed was incorrect; only snapshot SQL verified |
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
| PERF-T06 | Verify sin1 runtime region, compare cold/warm latency and free-plan cost | Pending |
| PERF-T07 | Security regression: auth, revocation, RLS, no cross-user/household cache leaks, financial totals unchanged | Pending |

Targets are engineering benchmarks, not established measurements. Measure representative mobile and desktop conditions; for field Web Vitals use p75 when sufficient samples exist, otherwise clearly label lab results. Report deviations and corrective action before release; no additional module UAT.

## Final UAT gate
Not started. Only one consolidated owner UAT after all in-scope P0 functions and internal SIT pass. No request for module-by-module UAT. Owner sign-off, backup/recovery verified, real data migration explicitly approved before go-live. See security-gates.md.

For new tests append date, test ID, fixture, expected, actual, result and commit/migration/deployment reference; record failures and retests. Never record sensitive data.
