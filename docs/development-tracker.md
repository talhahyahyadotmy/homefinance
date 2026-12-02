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
| Backup / recovery | Sandbox snapshot SQL tested; exact backup-crypto.ts blob passed 10/10 Node Web Crypto regression tests | Browser backup/verify flow, full isolated restore, separate Drive, schedule/retention, recovery procedure |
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
| PERF-03 | Consolidate appropriate dashboard/database queries, bounded server-side aggregates and parallel reads | P0 | Backend | Open |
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

## UI/UX V2 increment 1 — 3 December 2026 MYT
Feature branch feature/ui-ux-v2, frontend commit 514aca8b0a3e0d0cc73f974ede0c1a04f42f8ee4. PERF-05/06/07 partial implementation (Next Link, conservative prefetch, loading skeleton, deferred legacy demo); PERF-08/09 measurements open. Static checks 7/7; build Preview queued at observation, authenticated browser blocked by existing canonical host guard. Coordinate isolated Preview authentication through SSOT before changing any contract. Vercel Hobby verified; no paid additions, billing unverified. No main merge, no module UAT. See design system and testing register.

## UI/UX V2 increment 2 — 3 December 2026 MYT
Grouped App Shell and More with active navigation, breadcrumb, existing inbox anchor, role-gated Backup via More, and skip/focus styles. Increment 1 99bf82c9 READY; shell/More 8b25a1fd READY (dpl_C4Ltsbb1Dp4VADPKqSdWBZdtG37Q). Inter configured through Next font pipeline at a1cd527c417dbecedec71b30dcbb41a051295ca2; final deployment not yet observed. Static checks 10/10, isolated Chromium layout fixture 25/25. Generic household shell label; actual name on Home, role on More; no extra auth/DB query. PERF-05–07 partial; PERF-08–09 pending measurement, no speed claim. Full authenticated Preview/SIT blocked by canonical guard; no bypass, backend contract change, production merge or per-module UAT. Next: secure Preview integration, verify final font build, then Increment 3 dashboard using verified read models.

- Final Preview attempt for a26f153e0905a6b4b1b10b73d5cd0169b1b42100 rejected by Vercel HTTP 402 `api-deployments-free-per-day` (more than 100; retry-after 86400 seconds). No CLI/local checkout available and no paid upgrade or quota bypass attempted. Last verified READY remains 8b25a1fd; Inter/final docs commit not deployed. Recheck after free quota resets; retain RM0. Consolidate subsequent source changes before push to minimize deployment usage.
