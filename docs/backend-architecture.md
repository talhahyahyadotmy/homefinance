# Zaimu — Backend Architecture (SSOT)

Baseline 3 December 2026 MYT. Implementation reference: versioned SQL in ../supabase/migrations, application code in ../app and ../lib. This document describes implemented boundaries and gaps, not a claim of production readiness.

## Stack and boundaries
Next.js App Router + TypeScript + Tailwind on Vercel; Supabase PostgreSQL and Google Auth. Canonical app https://myzaimu.vercel.app. Private Git repository main. MYR, integer sen, dates interpreted in Asia/Kuala_Lumpur. No service-role key in browser. Keep secrets out of repository. RM0 target; no paid upgrade without owner consent.

Real household is isolated from persistent UAT child household via uat_parent_id/is_uat. Existing write APIs are sandbox-restricted. RLS enforces membership, composite household foreign keys prevent cross-household references. Public RPCs use invoker wrappers around restricted private definer routines with actor checks, household locks, input validation and atomic audit. No broad direct client writes. Google allowlist and membership checks are distinct. See google-auth-setup.md and security-gates.md.

## Financial model
- households, profiles, household_members, household_invitations, categories
- commitments, commitment_instances, commitment_balances: recurrence and due dates, estimated vs confirmed bills, allocations, outstanding; arrears not duplicated. Read-only projected commitment and financial forecast views. Recurrence cron not yet configured.
- funding_sources, transactions, contributions, payment_allocations, audit_logs: positive integer sen, explicit transaction kind, independent recorded_by/paid_by, request id deduplication, split conservation, soft delete.
- debt_accounts, debt_settlements, debt_balances: opening principal and settlements, interest separate; current opening/settlement functionality does not implement full borrowing/card/statement workflow.
- assets, maintenance_services, maintenance_items, maintenance_due: recorded service and separate invoice payment; date/mileage schedules.
- shopping_lists, shopping_items, shopping_price_history: whole-list checkout, revision guard, normalized unit price, actual price confirmation.
- notifications: current scope bill payment create/remove/restore, recipient-specific read state.
- financial_calendar, financial_forecast, finance_report_rows and uat_finance_report: read-only RLS-aware models. Exports CSV/JSON/XLSX/ZIP; 4 MB response cap. Export is not a recoverable backup.

## Mutation contracts
Serialize financial writes per household; check active actor and sandbox. Use explicit request UUID for create/retry, revision checks for editable manual records, no double allocations, integer totals and audit before/after. Restore admin only within 14 days; verify available outstanding/principal. Linked shopping/service invoices protected from generic edits/deletes pending dedicated atomic lifecycle. Manual expense/income edit currently limited to creator; reconcile with equal financial rights before release. Manual transfers/savings/borrowing and statement reconciliation incomplete. No permanent purge without approved retention policy and verified recovery.

## Backup design
Current sandbox-admin financial snapshot excludes auth, membership/profile, invitations, notifications, attachments, secrets and household metadata; client AES-256-GCM, PBKDF2 SHA-256 600k, passphrase kept client-side. Snapshot is partial; SQL snapshot tests and local Web Crypto regression tests (10/10, 3 Dec 2026) now verified. These do not establish browser file recovery or disaster recovery. Need browser verification, isolated restore with referential integrity and totals, dedicated Drive integration, automated retention, size limits and recovery key procedure. No real data until release gates pass. Do not commit backups or secrets.

## Integration contract
UI/UX chat owns visual design and frontend presentation, using approved ui-ux-design-system.md. Backend chat owns DB schema, RPC/read models, security, integration contracts, release and test gates. Changes touching both must be coordinated in decision-log.md and development-tracker.md; inspect current code first, avoid concurrent conflicting edits. Test in isolated fixtures, rollback database tests; deployment READY is not functional verification.

## Performance Engineering (BR-065)
Approved 3 December 2026 MYT: retain the existing stack. Observed canonical production deployment dpl_7CwNyG3hhZtpPZ5LaJum8H7UnzPL READY, function region iad1; database is in Singapore (ap-southeast-1). Region proximity is a plausible latency improvement, not a measured root cause. Target Vercel sin1 after verifying free-plan eligibility and compatibility; redeploy and verify effective region. Dashboard currently checks auth in proxy and page, loads membership then five parallel reads, renders dynamically, and includes a demo component. Profile these before optimization. Reduce redundant auth calls only if token validation/refresh, provider checks, revocation and membership authorization remain equivalent; RLS and private/no-store protection must remain. Prefer bounded RLS-safe aggregate queries and evidence-based indexes; measure execution plans and write overhead. Never cache private financial data across users or households. Coordinate navigation, prefetch, loading/streaming, lazy loading, bundle and demo cleanup with UI/UX chat. See tracker and testing register for work and acceptance evidence.

### Performance implementation update — 3 December 2026 MYT
Versioned vercel.json sets one region sin1; canonical deployment dpl_BxVcEGdRoD87AoNMN2wKBWB4gDYY verified READY in sin1 (commit bfc5aa731359bd76653498319d88d8af0f4877e4). No authentication or database logic changed. Official Hobby single-region support confirmed, account billing not independently verified. Before/after authenticated timings unavailable; continue instrumentation and profiling per tracker. Do not infer measured latency from region alone.

### Read model contract — PERF-03
Migration 20261202175421 creates two stable SECURITY INVOKER, authenticated-only, actor-scoped RPCs. own_uat_context() returns null for no/ambiguous active parent membership, otherwise {household_id,role,sandbox_id} (sandbox_id nullable, existing RLS). own_dashboard_summary() returns null on no/ambiguous membership or {household_id,role,display_name,household_name,category_count,commitment_count,outstanding_sen}; outstanding_sen is a decimal integer string and reflects all positive outstanding instances in the real parent, including estimates; do not treat as cash or sandbox data. Verify safe integer before formatting. Preserve getUser and Google/canonical-host checks. UAT helper now calls context RPC once instead of two sequential reads. Home UI integration is delegated to V2 branch; no client cache across users. No actual latency measured yet.

### Recovery rehearsal
Operator-only regression script tests/backup-restore-rehearsal.sql copies the synthetic sandbox financial snapshot into temporary PostgreSQL tables, reconstructs foreign keys, compares complete rows and active transaction totals, rejects orphan, rolls back. Existing household/member identifiers are required separately. This verifies partial snapshot relational import, not full disaster recovery or encrypted-file restoration. No destructive restore endpoint exposed.

### Parallel frontend integration
Use feature/ui-ux-v2 with Vercel Preview for visual changes and synthetic fixtures. Existing canonical host/auth restrictions remain; do not weaken them or copy production credentials to preview. Rebase/merge after integration review. Main SSOT remains authoritative.

### Authenticated Preview provisioning
Separate Supabase project zaimu-preview (gzdabhybuelnbphrgumf), Singapore, 18 schema migrations, synthetic-only data, separate Google OAuth client and branch-scoped environment. Production ref and credentials never shared. Preview ref set; publishable key withheld until provider/hook/redirect gates. See [Preview Auth Contract](preview-auth-contract.md) for exact integration and verification status.

### Dashboard Increment 3 and backup transport
Read-only sandbox-only uat_dashboard_overview(uuid) added to both DBs with canonical main migration 20261202184145; Preview migration assigned 20261202184055. [Dashboard API contract](dashboard-api-contract.md) is authoritative for UI calculation/scope; preserve legacy RPCs. No production parent financial reads. [Backup recovery contract](backup-recovery-contract.md) defines operator-only encrypted Drive transport, test scope and remaining automation/recovery gates. Authentication security unchanged.
