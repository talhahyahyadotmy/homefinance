# Zaimu UI/UX — single source of truth

**Decision date:** 3 December 2026 (MYT)
**Status:** Approved visual benchmark; implementation and QA pending.
**Baseline:** Zaimu V2 — Premium SaaS Finance interactive prototype, approved in the project development chat. V1 is superseded as the visual benchmark.

## Approved direction
- Premium SaaS aesthetics with enterprise-grade usability, adapted to a private two-member household, not a generic business dashboard.
- Light Mode only for Zaimu. This explicitly overrides the generic master design standard's dual-theme requirement. Tokens should be reusable; no dark-mode feature or toggle is in current scope.
- Brand: `zaimu.`; tagline: Manage life. Together.
- Primary #2563EB, text #172033, muted #64748B, canvas #F8FAFC, surface #FFFFFF, border #E2E8F0. Semantic success, warning and danger colors must meet contrast requirements; never communicate status using color alone.
- Inter typography with readable fallback, tabular monetary figures, restrained shadows, consistent radii and spacing, Lucide-style consistent stroke icons. No excessive gradients, decoration or animation.
- Reusable CSS design tokens for colors, typography, spacing, radii, shadows, component sizes, borders, focus, transitions and stacking.
- MYR and BM/English terminology. Preserve existing business rules, security, data isolation and working features.

## Responsive information architecture
- Desktop: grouped sidebar (Workspace, Household, Settings), active navigation, header/breadcrumb, notification and household controls; adaptive multi-column dashboard.
- Mobile: Home, Bills, Assets, Shop, More bottom navigation; More exposes transactions, debts, calendar, reports, backup (admin only). Responsive cards and stacked forms, touch-friendly controls, no unintended horizontal overflow.
- Tablet: adaptive layout. Review 360, 390, 768, 1024 and 1440 px.
- Home: outstanding current-month commitments plus separately identified arrears as primary required-funds KPI, confirmed payments and progress, attention list, 7/14/30/90-day forecast, optional available-funds simulator, actual family contribution (joint remains separate), quick actions. Avoid double-counting and distinguish estimates, unknown amounts and confirmed payments.
- Bills: searchable/filterable/sortable commitment list; payment workflow; auto-debit expectation is not proof of payment.
- Transactions: manual entry, history, permitted edit, recycle bin and role-gated restore; preserve accounting links.
- Assets: service history, mileage/time schedules and renewals; Shop: shared lists, explicit checkout and price history; Calendar: due and planned events; Reports: actual cash flow, category and funding contributions; Backup: admin-only, clearly distinguish verified and pending functions.

## Component and QA standard
Reusable buttons, inputs, selects, search, date controls, tabs, cards, tables, pagination where necessary, status labels, dialogs/drawers, tooltips, toasts, loading skeletons, empty/error states and destructive confirmations. All real controls must perform their advertised function; preserve inputs on validation errors. Use semantic markup, keyboard access, visible focus, accessible names and target WCAG 2.2 AA. Test responsive, visual and functional behavior before completion; avoid unnecessary dependencies and retain current Next.js/TypeScript/Tailwind architecture.

## Implementation boundaries
- V2 is a design reference with sample data, not a tested production interface. Its mock figures, chart shapes and incomplete preview workflows are not authoritative financial calculations.
- Implement incrementally against actual isolated sandbox data; no regression to authorization, calculations, or linked-record integrity.
- Shared Notes and Smart Receipt OCR remain Post-UAT; no paid services without explicit approval.
- No per-module user UAT. Internal tests/SIT first; one consolidated Final UAT. No real financial data before backup/recovery testing and final approval.
- Detailed UI/UX discussion may continue in a separate project chat. Record approved changes here so development uses one consistent visual baseline.
