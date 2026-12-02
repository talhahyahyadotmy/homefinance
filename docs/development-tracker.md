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
| Backup / recovery | Sandbox snapshot SQL tested; browser crypto code exists | Crypto test, full isolated restore, separate Drive, schedule/retention, recovery procedure |
| Migration / legacy | Fresh-start rules defined; no real data | Verified opening records, incomplete flags, legacy archive |
| Recycle / audit | Manual/bills/debt SQL tested | Linked shopping/service lifecycle, purge policy, full audit coverage |
| PWA / UI | Manifest/navigation deployed; V2 design approved | V2 implementation by UI/UX chat, responsive/accessibility/browser checks |
| Security | Private payment guard and outsider SQL tested; advisor warning noted | Auth settings, provider/billing verification, dependency lock, full SIT |
| Release | Not ready | Internal SIT, all gates, consolidated Final UAT, owner approval |

## Next backend sequence
1. Verify backup encryption/decryption and tamper rejection; implement isolated recovery verification, then dedicated encrypted Drive automation (manual OAuth/configuration only if required).
2. Complete linked transaction lifecycle and manual financial/debt gaps without corrupting balances; confirm purge/retention policy before irreversible deletion.
3. Complete recurrence/reminders, master data migration and notification requirements.
4. Verify exports, auth, security and integration with V2; execute full SIT and prepare single Final UAT.

UI/UX chat can proceed independently with existing interfaces; coordinate contract changes. Shared Notes and OCR deferred. Do not ask user to perform module UAT. Do not mark work complete based only on code, migration or deployment. Update this tracker after each material implementation/test with evidence.
