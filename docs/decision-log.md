# Zaimu — Decision Log (SSOT)

Recorded 3 December 2026 MYT. Earlier decisions consolidated from project context; original individual dates not reconstructed. Only explicit approvals are recorded as approved; proposals remain pending. Append dated entries rather than silently rewriting decisions.

| ID | Decision | Status |
|---|---|---|
| D-001 | Zaimu, private two-member household, MYR, Malaysian time zone; no commercial use | Approved |
| D-002 | RM0 target; no paid upgrade without explicit owner approval | Approved |
| D-003 | Google-only private sign-in; household membership and roles | Approved |
| D-004 | Fresh start 1 Jan 2027 target, confirmed opening data only, archive historical financial records | Approved; date is target |
| D-005 | Actual source contribution; joint separate, no assumed equal split | Approved |
| D-006 | No module UAT; internal testing and consolidated Final UAT; no real data until backup/recovery and owner approval | Approved (BR-060–062) |
| D-007 | Shared Notes and Smart Receipt OCR after Final UAT; manual entry remains | Approved (BR-063–064) |
| D-008 | Separate dedicated Google Drive backup, encryption; no paid storage | Approved direction; OAuth/key procedure pending |
| D-009 | Monthly retention 12 copies and pre-change manual backup; 80% alert | Proposed details; confirm before irreversible retention/purge changes |
| D-010 | Light-only Zaimu V2 Premium SaaS Finance visual benchmark; shared design tokens, mobile five-tab navigation, desktop sidebar | Approved 3 Dec 2026; see UI/UX SSOT |
| D-011 | Repository is master SSOT; Backend Development & Project Control chat owns requirements, backend, security, integration, costs, release/SIT/Final UAT. Separate UI/UX & Design Studio chat owns frontend/design. Owner is Product Owner; assistant supports technical lead/project coordination. | Approved 3 Dec 2026 |
| D-012 | Concise progress reports based on actual implementation/test evidence; record blockers; request owner input only when needed | Approved working approach |
| D-013 | Generic lifecycle currently blocks linked service/shopping invoices to prevent inconsistency; standalone edits restricted to creator | Temporary implementation limitation, not a change to equal-rights requirement |
| D-014 | Permanent purge and retention policy not finalized; preserve recoverability until approved | Pending |
| D-015 | Retain Next.js, React, TypeScript, Tailwind CSS, Supabase and Vercel. Performance Engineering is a formal P0 requirement (BR-065). Add the proposed optimization backlog and performance benchmarks; preserve security, private-data isolation and RM0 target. | Approved 3 Dec 2026 MYT; implementation and measurements pending |

For new decisions record date (MYT), scope, rationale, impact, affected BR and owner approval status. Both chats must refer to the same repository. No secrets or financial exports in this log.

## D-016 — 3 December 2026 MYT
Product owner approved secure authenticated V2 Preview, Google-only, sandbox isolation, exact redirects, unchanged production security, RM0. Technical decision: separate Supabase project; fail closed until activation gates pass. Draft patch isolated from concurrent UI commits. Requirement approved; implementation partial and provisioning/configuration pending. See [Preview auth contract](preview-auth-contract.md).

## D-017 — 3 December 2026 MYT
Owner approved separate zaimu-preview project in existing Zaimu Org, Singapore, additional cost RM0 only. Provider quote 0/month; provisioned independent project. Decision: reuse existing free Google Cloud project but create independent Preview Web OAuth client; do not alter production client. Keep Preview fail-closed by withholding branch publishable key pending manual provider/hook/redirect verification. No paid add-on. [Preview Auth Contract](preview-auth-contract.md).

## D-018 — 3 December 2026 MYT
Product owner approved two-chat model with Backend Development & Project Control as single control point. Formal [Development Handover Protocol](development-handover-protocol.md): each completed batch includes actual evidence, dependencies, SSOT and copy-ready cross-chat instruction only when needed; UI proposes next increment for coordination. No third chat required. RM0, one Final UAT and separation unchanged.

## D-019 — 3 December 2026 MYT
Product owner transferred consolidated end-to-end development, internal QA, integration and SSOT maintenance responsibility for Zaimu (through Final UAT readiness) to Antigravity, preserving RM0, existing stack, Google-only authentication + RLS (email provider explicitly disabled on both `zaimu-preview` and `zaimu` per BR-030/D-003; no login bypass permitted), no production merge/deploy without explicit approval, and zero real financial data until backup/recovery verification and consolidated Final UAT. Temporary creator-only manual edit limitation (D-013) is superseded in `20261203030000_w3_financial_rights_and_lifecycle.sql` in favor of BR-031 equal financial rights with optimistic revision checks and full audit trail.

## D-020 — 3 December 2026 MYT
Product owner confirmed two-account phone-to-phone Web Push notifications succeeded on Preview and explicitly authorized Production Go-Live (`myzaimu.vercel.app`) immediately following completion of 4 final polish items (B08): (1) retain realistic Malaysian family dummy data initially for onboarding + Admin-only 1-click `admin_reset_sandbox_data` (`20261203090000_b08_admin_reset_dummy_data.sql`) to wipe dummy records cleanly before real usage, (2) crisp pure white-to-cool-blue canvas gradient + mobile layout polish, (3) global CRUD Action Toast feedback (`ActionToastWatcher` + `emitActionToast`) across all modules, and (4) complete replacement of all remaining native `<select>` and `<input type="date">` controls with `<ModernSelect />` and `<ModernDatePicker />`. All 30 migrations (`20261202132434`..`20261203090000`) verified on both `zaimu-preview` and Production `zaimu` (`ebtnnltsufoddiovtnya`) with `26/26` public tables RLS-enabled, Google-only auth enforced, RM0 hosting & daily 8 PM MYT Vercel Cron (`sin1`), and `147/147` automated tests passing.

## D-021 — 4 December 2026 MYT
Product owner approved V2.1 post-Go-Live polish (holding Shared Notes, Smart Receipt OCR, and automated Google Drive backup for V3) and explicitly approved keeping RM amounts + descriptions in Partner A → B Web Push notifications (with unique per-payment tags so consecutive payments do not overwrite each other). V2.1 incorporates the approved external peer-review improvements: (1) new official Zaimu logo & PNG PWA icons (`192/512/maskable/apple-touch-icon-180`) + `viewportFit: "cover"` + `sw.js` `//` URL guard & notification icons, (2) migration `20261204010000_v21_reset_audit_lock_and_notif_index.sql` preserving `audit_logs`/`backup_runs`/`legacy_archives` on dummy reset, logging resets in `audit_logs`, adding Admin permanent Go-Live lock (`admin_lock_dummy_reset`), and indexing `notifications(household_id, recipient_id, created_at desc)`, (3) mobile-first UX overhaul (center `+ Rekod` bottom nav with prefetch, Attention-first mobile dashboard, 2×2 mobile KPIs, `lg` 2-column tablet layout, SVG arrows, "Hari ini" label, overdue filter link, live recalculated Bills counter, `/dashboard/bills` clean route, 100% Bahasa Malaysia cleanup, MYT timestamps & manual Admin label on Backup, and `React.cache()` on `uatContext()`).

## D-022 — 4 December 2026 MYT
Product owner approved V2.2 interactive UX upgrades at RM0: (1) friendlier menu terminology (`Transaksi` → `Perbelanjaan`, `Belian & Harga` → `Rancangan Perbelanjaan`), (2) curated built-in Malaysian baseline product & reference price catalog (`lib/malaysia-catalog.ts`: Lotus's/Mydin/Watsons baseline + family history, zero live scraping) powering live-as-you-type autocomplete and modern SVG trend price-delta comparisons (% & RM saved/higher vs market reference and past merchant price), (3) migration `20261204020000_v22_categories_and_custom_cat.sql` expanding canonical categories (incl. `Penjagaan Diri & Skincare`, `Gajet & Elektronik`, `Makan Luar`, `Percutian & Hiburan`) + custom category creation (`uat_create_category`) & transaction category assignment (`uat_set_transaction_category`), (4) 3 quick-pick funding source buttons (`Duit Sendiri (100%)` · `Akaun Bersama (100%)` · `Kongsi / Pecah Dana`) auto-hidden on Income, (5) zero-jump client filter (`scroll: false`) and right-edge mobile overflow fix on Perbelanjaan, and (6) smart Asset registration form hiding vehicle fields when registering electronics/appliances & warranty.




