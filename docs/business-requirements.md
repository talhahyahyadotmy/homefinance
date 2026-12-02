# Zaimu — Business Requirements (SSOT)

Baseline: 3 December 2026 MYT. Product owner approved repository-based project control. This register consolidates the prior BR identifiers from project discussions; wording is a working reconstruction, not verbatim historical requirements. Preserve IDs and reconcile against original decisions when available. Proposed details are not approvals. Acceptance is through consolidated Final UAT, not implementation status.

| ID | Requirement / acceptance intent | Scope |
|---|---|---|
| BR-001 | Carry arrears separately, no duplicate rolling balances | P0 |
| BR-002 | Variable bill estimate from previous confirmed actual, distinguish estimate | P0 |
| BR-003 | Expected auto debit is not confirmed payment | P0 |
| BR-004 | Custom reminders per commitment | P0 |
| BR-005 | Receipt OCR with manual line-item review; private compressed receipts | Post-UAT (064) |
| BR-006 | Contributions by actual fund owner, category/month/year; recorded_by and paid_by distinct; partial payments, notification to other member, no double counting; privacy | P0 |
| BR-007 | Payables and receivables with balances | P0 |
| BR-008 | Hybrid debt tracking, automatic and manual statement reconciliation | P0 |
| BR-009 | Identify actual source of funds | P0 |
| BR-010 | Joint funds separate, not assumed 50:50; external/unallocated proposed | P0 |
| BR-011 | Monthly/year/all reports; borrowing not income, credit card expense plus liability, principal not expense twice, interest expense, internal transfers excluded | P0 |
| BR-012 | Forecast 7/14/30/90 days including arrears, commitments, maintenance, planned spend | P0 |
| BR-013 | Commitment priority | P0 |
| BR-014 | Read-only simulator | P0 |
| BR-015 | Calendar for payments, maintenance and planned shopping | P0 |
| BR-016 | Optional available funds | P0 |
| BR-017 | Shared shopping lists | P0 |
| BR-018 | Whole purchase confirmation makes one transaction; checklist does not; OCR matching deferred | P0 / Post-UAT OCR |
| BR-019 | Price history with merchant and normalized quantity/unit | P0 |
| BR-020 | Shared Notes | Post-UAT (063) |
| BR-021 | Tasks | Deferred |
| BR-022 | Configurable digest; 8 PM proposed, not fixed | P0 |
| BR-023–029 | Quiz/couple features; individual historical wording not recovered | Deferred |
| BR-030 | Google-only sign-in | P0 |
| BR-031 | Two members with equal financial rights; admin controls settings, invites and restore | P0 |
| BR-032 | Private invitation/allowlist, no public signup | P0 |
| BR-033 | Full audit trail | P0 |
| BR-034 | Soft delete, admin restore within 14 days; linked integrity; permanent purge retention/policy to confirm | P0 |
| BR-035 | Offline writes deferred | Deferred |
| BR-036 | Privacy, limited notification content | P0 |
| BR-037 | Fresh start target 1 January 2027, not a release guarantee | P0 |
| BR-038 | Migrate verified active commitments, assets, opening debt and future installments only; historical finance archived; historic maintenance on demand using actual dates | P0 |
| BR-039 | Mark incomplete migration/records | P0 |
| BR-040 | Automatic and manual backup | P0 |
| BR-041 | Proposed monthly retention 12 copies, manual before major changes | P0; confirm policy |
| BR-042 | Export Excel, CSV, JSON, ZIP | P0 |
| BR-043 | Legacy archive | P0 |
| BR-044 | Encrypted separate Google Drive backup | P0 |
| BR-045 | 19 categories (below) | P0 |
| BR-046 | Minimal, clear UI | P0 |
| BR-047 | BM + English terminology | P0 |
| BR-048 | Five mobile nav tabs, desktop sidebar | P0 |
| BR-049 | Light Mode only, V2 approved | P0 |
| BR-050 | MYR; Asia/Kuala_Lumpur | P0 |
| BR-051 | Phased development | P0 |
| BR-052 | Product name Zaimu | P0 |
| BR-053 | Manage life. Together. | P0 |
| BR-054 | Primary #2563EB | P0 |
| BR-055 | Separate dedicated Google Drive backup account registered; integration pending | P0 |
| BR-056 | Backup encryption required; implementation/key handling must be validated | P0 |
| BR-057 | 80% storage alert proposed | Proposed |
| BR-058 | RM0 target; no paid upgrade without permission | P0 |
| BR-059 | Separate backup isolation proposed | P0 |
| BR-060 | Single consolidated Final UAT after system complete | P0 |
| BR-061 | Internal tests and SIT mandatory before Final UAT | P0 |
| BR-062 | Real data only after backup/recovery tests and final owner approval | P0 |
| BR-063 | Shared Notes deferred until after Final UAT | Approved |
| BR-064 | Smart Receipt OCR deferred until after Final UAT; manual entry retained | Approved |
| BR-065 | Performance Engineering: retain the existing technology stack; optimize hosting region, authenticated data access, queries, rendering and navigation; benchmark before release without weakening security or increasing cost without approval | P0 (approved 3 Dec 2026 MYT) |

Categories: Hartanah & Aset; Utiliti; Telekomunikasi; Langganan Digital; Hutang & Pembiayaan; Simpanan & Pelaburan; Maintenance; Insurans & Takaful; Kesihatan; Keperluan Rumah; Makanan & Minuman; Pengangkutan; Keluarga; Haiwan Peliharaan; Keperluan Peribadi; Hiburan & Percutian; Pendidikan; Sumbangan; Lain-lain.

No real financial records, bank details, secrets or private exports in Git. See [Decision Log](decision-log.md), [Development Tracker](development-tracker.md), [UI/UX](ui-ux-design-system.md) and [Release Gates](security-gates.md).

## BR-065 performance targets
Initial authenticated dashboard load < 2 s; menu navigation < 500 ms; LCP <= 2.5 s, INP <= 200 ms, CLS <= 0.1. These are engineering targets, not measured results or guarantees on every network/device. Record test conditions, baseline and post-change results in [Testing Register](testing-register.md); resolve material regressions before Final UAT. See [Development Tracker](development-tracker.md) for optimization work items.
