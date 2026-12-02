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

## V2 implementation increment 1 — 3 December 2026 MYT
- Branch feature/ui-ux-v2 only; no merge. Global light tokens, card/action primitives, focus and tabular money; Inter fallback stack (font asset not bundled). Responsive dashboard spacing/cards and navigation at 1024px, active route semantics. Existing routes, dashboard calculations and authorization retained. Desktop grouped navigation and full V2 KPI layout remain pending.
- PERF-05 partial: six dashboard module links converted to Next Link; explicit prefetch=false for private routes pending security/performance review. PERF-06 partial: route loading skeleton with reduced-motion support. PERF-07 partial: legacy demo dynamically imported after explicit opening, existing demo retained. PERF-08: no dependency added; bundle and hydration measurements pending.
- Static checks 7/7 passed; build and browser QA not verified. Preview deployment dpl_HgeuayhwGr67W2FiZygr5FYv3JEP for 514aca8b0a3e0d0cc73f974ede0c1a04f42f8ee4 observed QUEUED. Existing canonical host guard redirects Preview to official domain; authenticated Preview tests blocked pending coordinated sandbox auth design. Do not bypass. No module UAT. Hobby plan confirmed; actual billing not verified.

## V2 increment 2 — App Shell, 3 December 2026 MYT
- Increment 1 Preview 99bf82c95cd9f9a34dd77a2dec01c35abfedb8c4 READY (dpl_7HX69CZ428LDZqHAbPNfKuo1HqTe). Increment 2 grouped desktop Workspace/Household/Settings, page breadcrumb, accessible current route, mobile Home/Bills/Assets/Shop/More, 1024px desktop breakpoint, skip link and 44px navigation/action targets. More contains role-gated Backup, existing logout POST and notification link to existing Bills inbox anchor. No unread badge or unsupported switcher. Household label is generic in shell; actual name remains on Home and verified role on More to avoid duplicate auth/database reads. Backup remains reachable through More by admin only. Notification anchor exists when sandbox/inbox is available; otherwise Bills shows its existing initialization/error state.
- Inter configured using Next font pipeline (build-time Google font fetch, self-hosted at runtime, swap, system fallback); no new package or paid service. Font build not yet verified. No additional backend calls, business calculations, role guard or API changes. Existing private route prefetch disabled; PERF-05/06/07 partial, PERF-08/09 profiling pending.
- App Shell + More commit 8b25a1fdd73f5b7f84d2f01338df87e46c8ff4df READY (dpl_C4Ltsbb1Dp4VADPKqSdWBZdtG37Q); final frontend font commit a1cd527c417dbecedec71b30dcbb41a051295ca2 has no deployment record yet at check. Static assertions 10/10 pass; isolated Chromium fixture 25/25 checks across five viewports. Fixture uses copied shell CSS and representative HTML, not compiled/authenticated Next app; no end-to-end or full WCAG certification. Canonical auth guard unchanged; coordinate sandbox Preview with backend. No merge or module UAT.

- Final Preview attempt for a26f153e0905a6b4b1b10b73d5cd0169b1b42100 rejected by Vercel HTTP 402 `api-deployments-free-per-day` (more than 100; retry-after 86400 seconds). No CLI/local checkout available and no paid upgrade or quota bypass attempted. Last verified READY remains 8b25a1fd; Inter/final docs commit not deployed. Recheck after free quota resets; retain RM0. Consolidate subsequent source changes before push to minimize deployment usage.
