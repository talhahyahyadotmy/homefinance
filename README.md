# Zaimu (formerly HomeFinance)

Manage life. Together.

Private household finance application. Target: 1 January 2027.

## Status
Production is **LIVE with real family data** at `https://myzaimu.vercel.app` (**V2.10**, 6 December 2026 MYT, per **D-020 → D-028**). Admin dummy-data reset has been executed and **permanently locked (`dummy_reset_locked = true`)** — never run dummy seeds, resets, or destructive SQL on Production (`ebtnnltsufoddiovtnya`). Google-only private authentication, strict RLS across all public tables, Web Push partner notifications (including Shopping List creation alerts), Smart Commitments + PDF/Gmail e-Bill webhook (`/api/webhooks/ebill`), Auto-Detect Expense Drafts Inbox (`/api/webhooks/expense`), isolated public `/demo`, and `39/39` Production migrations (`34/39` on Preview) are active at **RM0** hosting cost. See [Decision Log](docs/decision-log.md) and [Development Tracker](docs/development-tracker.md) for full handoff context.

## Stack
Next.js, TypeScript, Tailwind CSS, Supabase, Vercel. MYR, Asia/Kuala_Lumpur, light mode only. No paid services without owner approval.

## Development
Run `npm install`, then `npm run dev`. Run `npm run build` and `npm run typecheck` before deployment. Never commit credentials, financial exports or receipts. Google authentication and household authorization are separate requirements. Offline writes are deferred.

## Single Source of Truth

Approved 3 December 2026 MYT. This repository is the shared source of truth for Backend Development & Project Control and UI/UX & Design Studio.

- [Business Requirements](docs/business-requirements.md)
- [Backend Architecture](docs/backend-architecture.md)
- [Development Tracker](docs/development-tracker.md)
- [Decision Log](docs/decision-log.md)
- [Testing Register](docs/testing-register.md)
- [UI/UX Design System](docs/ui-ux-design-system.md)
- [Security & Release Gates](docs/security-gates.md)
- [Google Authentication](docs/google-auth-setup.md)

Update approved decisions, implementation progress and test evidence here. Preserve sandbox isolation. One consolidated Final UAT only; no real data before recovery verification and owner approval.

- [Preview Authentication Contract](docs/preview-auth-contract.md) — secure UI/UX V2 integration and activation gates.

- [Dashboard API Contract (Increment 3)](docs/dashboard-api-contract.md)
- [Backup & Recovery Contract](docs/backup-recovery-contract.md)

- [Development Handover Protocol](docs/development-handover-protocol.md) — Project Control, UI/UX responsibilities and batch handover.

- [Increment 4 Backend Integration Contract](docs/ui4-backend-integration-contract.md)
