# Zaimu — Development Tracker (SSOT)

Snapshot: 3 December 2026 MYT. Status is evidence-based: DB tested = rollback SQL checks; deployed = build READY; neither implies browser/SIT/Final UAT. No percentage completion estimate.

Last checked Vercel production build READY: dpl_Djbmv8wzpj3yasiknxFEokdM5BEk, commit ebabb51a2ac69c8299317ea62082c6f764edd73e (UI/UX documentation). Transaction manager deployment dpl_42M3ZJqUPb52LDYdDi4ckvjbYXu6 READY. Last database check: 17 migrations, 5 sandbox transactions, 0 real transactions. No new paid subscription initiated; all provider billing not independently verified.

| Workstream | Current evidence | Remaining |
|---|---|---|
| Google auth / household | Admin initial UAT passed; allowlist and RLS implemented | Verify other providers disabled, second member, outsider end-to-end |
| Commitments / payments | DB tested; fixed/variable, partial, split, restore; earlier UAT passed | Full master CRUD, recurring generation schedule, reminders, linked edits |
| Manual transactions | Expense/income, creator edit, delete/restore DB tested and deployed | Browser test; equal financial rights, other kinds, full source selection |
| Debt | Opening, settlement, restore/overpay guard DB tested | Borrowing/card liability, manual statement reconciliation |
| Assets / maintenance | Register, service items, invoice payment DB tested | Edit/delete/restore linkage, odometer, alerts |
| Shopping | Checklist, whole checkout, revision guard, price history DB tested | Linked lifecycle, edits, checkout browser test |
| Calendar / forecast | Read models and projections DB tested | Planned spend, due semantics, reminders, browser test |
| Reports / contributions | DB tested; CSV/JSON/XLSX/ZIP deployed | File-format roundtrip, year selector, CSV hardening, browser test |
| Notifications | Bill payment inbox DB tested | Configurable reminders/digest and privacy; no push configured |
| Backup / recovery | Snapshot SQL and crypto tests previously recorded; temporary-table recovery rehearsal passed 15 tables, 35 rows, 32 foreign keys | End-to-end encrypted-file restore, complete recovery of excluded identity/metadata, browser verification, Drive, schedule/retention |
| Migration / legacy | Fresh-start rules defined; no real data | Verified opening records, incomplete flags, legacy archive |
| Recycle / audit | Manual/bills/debt SQL tested | Linked shopping/service lifecycle, purge policy, full audit coverage |
| PWA / UI | Manifest/navigation deployed; V2 design approved | V2 implementation by UI/UX chat, responsive/accessibility/browser checks |
| Security | Private payment guard and outsider SQL tested; advisor warning noted | Auth settings, provider/billing verification, dependency lock, full SIT |
| Performance Engineering (BR-065) | Vercel single region sin1 deployed READY; Supabase Singapore; baseline measurement unavailable | Measure authenticated latency, verify cost/account plan, remaining PERF-02–09 |
| Release | Not ready | Internal SIT, all gates, consolidated Final UAT, owner approval |

## Next backend sequence
0. Single-region Singapore config deployed. Authenticated pre-change baseline unavailable; attempt available historical metrics and capture post-change baseline. Continue BR-065 alongside backup/recovery.
1. Crypto regression tests passed. Implement isolated recovery verification, browser backup flow and dedicated encrypted Drive automation (manual OAuth/configuration only if required).
2. Complete linked transaction lifecycle and manual financial/debt gaps without corrupting balances; confirm purge/retention policy before irreversible deletion.
3. Complete recurrence/reminders, master data migration and notification requirements.
4. Verify exports, auth, security and integration with V2; execute full SIT and prepare single Final UAT.

UI/UX chat can proceed independently with existing interfaces; coordinate contract changes. Shared Notes and OCR deferred. Do not ask user to perform module UAT. Do not mark work complete based only on code, migration or deployment. Update this tracker after each material implementation/test with evidence.

## Performance optimization backlog (BR-065)
Initial P0/P1 labels are implementation sequencing within mandatory P0 performance scope, not a deferral beyond Final UAT.

| ID | Task | Sequence | Owner | Status |
|---|---|---|---|---|
| PERF-01 | Verify free-plan eligibility; relocate Vercel Functions from iad1 to sin1; verify redeployment and runtime region | P0 | Backend | Region deployed; account plan and runtime latency pending |
| PERF-02 | Profile and eliminate redundant auth requests safely; retain verified identity, session refresh and RLS | P0 | Backend | Open |
| PERF-03 | Consolidate appropriate dashboard/database queries, bounded server-side aggregates and parallel reads | P0 | Backend | Two RPCs applied and SQL tested; UAT helper integration committed; dashboard V2 consumption and timing pending |
| PERF-04 | Review EXPLAIN plans and indexes; add only evidence-backed indexes | P0 | Backend | Open |
| PERF-05 | Client-side navigation and safe prefetch; replace internal full-page links where appropriate | P1 | UI/UX + Backend | Open |
| PERF-06 | Loading skeletons, streaming and meaningful pending states | P1 | UI/UX + Backend | Open |
| PERF-07 | Lazy-load noncritical components; isolate/remove obsolete demo from normal dashboard while preserving test functionality | P1 | UI/UX | Open |
| PERF-08 | Measure and optimize JS bundle, dependencies and hydration | P1 | UI/UX + Backend | Open |
| PERF-09 | Baseline before changes, benchmark after each change and run release performance regression checks | P1 (baseline starts first) | Backend + UI/UX | Open |

Performance targets: initial authenticated dashboard < 2 s; menu navigation < 500 ms; LCP <= 2.5 s; INP <= 200 ms; CLS <= 0.1. Measure under documented test conditions, not guaranteed timings. Security, financial correctness and RM0 constraints take precedence over unsafe shortcuts. No performance task marked complete without measured evidence.

## Development update — 3 December 2026 MYT
- PERF-01: added vercel.json with regions:["sin1"], commit bfc5aa731359bd76653498319d88d8af0f4877e4. Previous canonical deployment dpl_6Wd9RDas3Feop84AAnY8YQbQb9mP READY iad1; new dpl_BxVcEGdRoD87AoNMN2wKBWB4gDYY READY sin1, canonical alias verified. No error/fatal runtime logs returned for the specified 15-minute window; not evidence of authenticated traffic. Official Vercel docs permit one region on Hobby; account plan not exposed by connector and billing charges endpoint returned costs_not_found (not proof of RM0). No paid plan or add-on enabled. Observability baseline query returned HTTP 400; no authenticated browser access or before/after timing. No speed claim.
- Backup crypto: exact library blob 21e13002c82d46469270a2df66a117f4ff3e0697 tested on Node 22.16.0 Web Crypto with synthetic fixture, 10/10 pass. Regression tests committed in tests/backup-crypto.test.mjs at 6426b8754cf4848bb51dc563d1ffdde2150d29ee, blob 7e6cdcc0b8a129771815d09539c22d0a4afa5e7c (matches executed file). Run `node --experimental-strip-types --test tests/backup-crypto.test.mjs`. No browser test, full database restoration or Drive backup established. No financial data written.

## Development update — 3 December 2026 MYT (recovery and read models)
- Temporary-table recovery rehearsal PASS: 15 financial tables, 35 rows, 32 foreign keys, exact JSON row match, active transaction total match, orphan FK rejected. Script tests/backup-restore-rehearsal.sql, commit d4fb94660fd7dde8bf7690631eefd03fbc21fda1. Uses existing synthetic sandbox snapshot and existing household/member key references, transaction rolled back. Not encrypted-file restore or full disaster recovery; empty module tables not proven with populated fixtures. Real transaction count remains 0; sandbox count 5.
- PERF-03: migration 20261202175421_own_dashboard_context_read_model.sql, commit 1e9dd2a9dfc7e418a4a907d2a873e17dd47a0693. New stable SECURITY INVOKER RPCs own_uat_context() and own_dashboard_summary(); actor-scoped, authenticated only, existing RLS, no parameter to select arbitrary household. Pre- and post-migration rollback checks passed context, summary totals, outsider null, anonymous execute denied. UAT context helper replaces two serial data reads with one RPC, retains getUser, provider and host checks; commit 3f778de4bf5dc16feabcfeac650870236981f629. Home UI not modified; V2 chat should consume summary RPC (parent-only data, not sandbox financial forecast). Auth duplication and actual performance measurements pending. Security advisors unchanged: invitation RLS intentionally no policy, password protection warning pending provider verification.
- Parallel UI development: feature/ui-ux-v2 + Vercel Preview, synthetic/mock data only until secure preview authentication is separately configured. Current host checks deliberately reject noncanonical hosts; no bypass or production credentials in preview. Coordinate merge with backend and keep SSOT main authoritative.

## Preview authentication integration — 3 December 2026 MYT
P0: fail-closed branch/host/project config patch prepared in draft PR #1 (fix/preview-auth-v2 -> feature/ui-ux-v2). 10/10 config tests pass. Activation blocked by separate zero-cost Supabase project, Google console/provider/hook and exact redirects, branch-specific Vercel variables and internal E2E. No production authentication changes. See [Preview auth contract](preview-auth-contract.md). Mock-only Preview remains until activation gates pass.

## Preview provisioning update — 3 December 2026 MYT
Separate zaimu-preview project ACTIVE_HEALTHY Singapore; provider cost quote 0/month. 18/18 schema migrations applied, 20/20 public tables RLS. Synthetic parent and two initial invitations; rollback isolation/payment/authorization tests passed. Branch-only Preview project ref configured, key intentionally withheld pending owner OAuth/provider/hook/exact redirect setup. Draft PR #1 and authenticated browser E2E pending. See [Preview Auth Contract](preview-auth-contract.md). Production 5 sandbox/0 real transactions unchanged.

## Preview activation — 3 December 2026 MYT
Owner manual OAuth configuration confirmed (provider/hook not independently readable). Vercel Preview-only ref/key readback verified. PR #1 merged to feature/ui-ux-v2 at 9a75cdbde58f0148e5c44b0fb14738e6a93fda34. Deployment attempt blocked HTTP 402 api-deployments-free-per-day (100/day; retryAfter 86400). Remain RM0, batch changes; no new build confirmed. No main auth merge, no E2E or UAT. See [Preview Auth Contract](preview-auth-contract.md).

## Accelerated P0 batch — 3 December 2026 MYT
- PERF-03 / Increment 3: uat_dashboard_overview(uuid) deployed to both DBs, Preview version 20261202184055, production version 20261202184145 (canonical migration filename). SQL fixture passed partial payment, arrears, estimates, joint contribution and scope denial; production sandbox confirmed balance match. Contract [Dashboard API](dashboard-api-contract.md). UI owns display only; no page edits by backend. Generation completeness, forecast debt/planned spend, priority and detailed report funding mismatch reconciliation remain pending.
- PERF-04/09: inspected existing indexes; no speculative indexes added. Preview SQL-only benchmark 20 warm calls, 242 instances and 240 expense/contribution rows: median 30.52ms, p95 38.66ms, max 41.25ms; rollback. No authenticated end-to-end before/after benchmark. PERF-02 remains open: preserve getUser and refresh security until E2E.
- Backup: new operator-only encrypted Drive transport and tests, 9/9 mock API tests; actual Drive OAuth/upload, monthly scheduler and full encrypted restore still open. [Backup recovery contract](backup-recovery-contract.md). No paid upgrade or actual Drive writes.
- Preview canonical alias now READY dpl_7PRb6FkNmVi6gY1u9GpcE2fG4tGu, merge SHA 9a75cdbde58f0148e5c44b0fb14738e6a93fda34, sin1. No new deployment requested; daily quota remaining not exposed and previous 402 remains historical blocker. No error/fatal logs in 30-minute queried window. Later SQL confirms one verified Google user and one claimed active invite, no UAT child/transactions yet. Not full browser E2E. Production 5 sandbox/0 real; Preview 0 transactions. Both advisors invitation INFO and password protection WARN, provider verification pending.

## P0 dependency handover batch — 3 December 2026 MYT
- UI3 dependency register read from feature/ui-ux-v2. BD-UI3-01/02/03/04 partially addressed; see [versioned dashboard API coverage](dashboard-api-contract.md). V2 RPC available in both DBs (20 migrations each); additive, v1 unchanged. Post-apply rollback regression passed on both. No forecast completeness or full debt schedule claim. Production 5 synthetic transactions/0 real, Preview 0/0; no fixture users remain.
- Project Control handover protocol formally recorded: [Development Handover Protocol](development-handover-protocol.md). UI owns Increment 4; coordinate API consumption and missing migration files, no UI branch changes by backend. Preview alias still READY at dpl_7PRb6FkNmVi6gY1u9GpcE2fG4tGu, pre-Increment-3 merge SHA 9a75cdbde58f0148e5c44b0fb14738e6a93fda34, sin1. No manual deployment; quota remaining unknown. Main push may auto-build. No E2E/UAT. Backup/recovery and PERF-02/04/09 still open; no additional tests on these in this batch.

## Increment 4 backend integration batch — 3 December 2026 MYT
- UI handover efceeb89cfefe9876a2eb4e27a91b67b202d02be reviewed exact Bills/Calendar/Reports/actions source. [UI4 backend contracts](ui4-backend-integration-contract.md): new sandbox Bills/Calendar paginated RPCs and report contribution reconciliation installed on both DBs (21 migrations each); rollback tests passed. BD-UI4-01/02 backend available, frontend adoption/history paging pending. BD-UI3-03 mismatch reconciliation tested; exact report exports/display labels pending. BD-UI4-03 response contract defined only, implementation/linked lifecycle pending. BD-UI4-04 full recovery and Drive automation unchanged/open. BD-UI3-01/02/04 remain partial, V2 coverage available. No UI branch merge.
- Vercel exact Increment 4 SHA verified READY dpl_6XR5tpEkHQkA7Mas3nr22eArX7Xb on canonical Preview alias; UI reported HTTP403 but cause unverified. No error/fatal logs in queried 30m; not proof of request success. Preview one verified Google user/active claim, zero transactions; production five sandbox/zero real. No manual deployment, quota remaining unknown. Browser E2E not performed; no per-module UAT. No paid resource enabled.
