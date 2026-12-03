# Zaimu — Authentication & Role Contract Review (W0-A)

Baseline: B01 candidate integration (`main` `dd607214...` + `feature/ui-ux-v2` `efceeb89...`), 3 December 2026 MYT. Scope: source, RPC, RLS and unit-test contract verification for BR-030, BR-031, BR-032, BR-034, BR-036 and `docs/security-gates.md`. This document records verified code/SQL contracts and explicit open runtime gates; it does not claim hosted provider verification or authenticated browser E2E.

## 1. Environment, Host, Cookie & CSRF Contract

| Layer | File | Verified contract |
|---|---|---|
| Environment resolver | `lib/auth-environment.ts` | Fail-closed (`config: null`) unless `VERCEL_ENV === "production"` with exact `productionRef` (`ebtnnltsufoddiovtnya`) OR `VERCEL_ENV === "preview"` on exact branch `feature/ui-ux-v2` with 20-char non-production `ZAIMU_PREVIEW_SUPABASE_REF` and `sb_publishable_*` key. Unknown env, wrong branch, legacy/secret preview keys, and production ref in preview all fail closed. |
| Edge proxy | `proxy.ts` | Matches `/dashboard/:path*` and `/auth/:path*`. Rejects non-canonical `Host` with `403`, unconfigured env with `503`, refreshes Supabase session via `getUser()` on `/dashboard*`, enforces `HttpOnly; Secure; SameSite=Lax` cookies and `Cache-Control: private, no-store`. |
| Server client | `lib/supabase/server.ts` | Re-checks `isCanonicalHost(host)` and `authEnvironment().config` before creating SSR client. Never exposes service-role key. |
| OAuth login | `app/auth/login/route.ts` | `POST` only, `force-dynamic`, `Cache-Control: no-store`, exact `Origin === appOrigin` CSRF check, `provider: "google"`, exact `redirectTo: appOrigin + "/auth/callback"`, `prompt: "select_account"`. |
| OAuth callback | `app/auth/callback/route.ts` | `GET`, `force-dynamic`, `Cache-Control: no-store`, PKCE `exchangeCodeForSession(code)`, verifies `getUser()` and `user.app_metadata.provider === "google"`, executes `claim_initial_membership()` RPC; signs out locally (`scope: "local"`) and redirects to `/?error=access` on any denial. |
| Logout | `app/auth/logout/route.ts` | `POST` only, exact `Origin === appOrigin` check, `signOut({ scope: "local" })`, `Cache-Control: no-store`. |
| Workspace context | `lib/uat-context.ts` | Re-verifies canonical host, `getUser()`, `provider === "google"`, and actor-scoped `own_uat_context()` RPC. Rejects null/ambiguous membership or unknown role (`redirect("/?error=access")`). Never accepts client-supplied household ID or role. |

## 2. Database Allowlist, Revocation & RLS Contract

- **Before User Created Hook (`public.zaimu_before_user_created`):** Executable only by `supabase_auth_admin` (revoked from `public`, `anon`, `authenticated`). Permits signup only when `provider = 'google'` and an enabled, unclaimed row exists in `zaimu_private.initial_access`.
- **Initial Membership Claim (`public.claim_initial_membership` -> `zaimu_private.claim_initial_membership`):** `SECURITY DEFINER`, `set search_path = ''`, authenticated only. Verifies `auth.users.email_confirmed_at is not null`, non-anonymous, `raw_app_meta_data->>'provider' = 'google'`, and `auth.identities` `provider = 'google'` with `email_verified = 'true'`. Locks `initial_access` row `FOR UPDATE`; verifies `household_members.active = true` on repeat sign-ins.
- **Revocation Propagation (`zaimu_private.sync_uat_membership`):** Trigger on `public.household_members` propagates `active` and `role` updates (and `DELETE` -> `active = false`) from parent household to UAT child household immediately.
- **Sandbox Write Isolation:** All financial write RPCs (`record_payment`, `confirm_uat_bill`, `create_uat_commitment`, `manage_uat_payment`, `manual_uat_transaction`, `create_uat_debt`, `settle_uat_debt`, `create_uat_asset`, `record_uat_service`, `pay_uat_service`, `shopping_uat`) and sandbox read RPCs (`uat_dashboard_overview`, `uat_dashboard_overview_v2`, `uat_bills_page`, `uat_calendar_page`, `uat_finance_report`, `uat_backup_snapshot`) enforce `households.is_uat = true` and active membership for `auth.uid()`.
- **Direct Client Writes:** Revoked across financial tables; only `notifications` allows recipient-scoped `read_at` update via RLS (`recipient_id = auth.uid()`).

## 3. Role Enforcement Matrix (Admin vs Member)

| Capability | Admin | Member | UI Gate | Server Action / Route Gate | DB / RPC Enforcement | Status / Notes |
|---|---|---|---|---|---|---|
| View dashboard, bills, calendar, reports, transactions, debts, assets, shopping | Yes | Yes | `uatContext()` | `uatContext()` | Active sandbox membership + RLS | Aligned (BR-031) |
| Create/confirm bills, record payments, debts, assets, services, shopping, manual create, soft-delete standalone | Yes | Yes | `uatContext()` | `uatContext()` | Active sandbox membership + `is_uat` | Aligned (BR-031) |
| Export reports (`csv`/`json`/`xlsx`/`zip`) | Yes | Yes | Link on `/dashboard/reports` | `GET /dashboard/reports/export` (`uatContext()`) | `uat_finance_report` active sandbox member | Aligned (BR-031, BR-042) |
| Edit manual expense/income | Creator only | Creator only | `r.recorded_by === user.id` | `manageTransaction` | `manual_uat_transaction` (`oldrow.recorded_by <> a`) | **Known temporary gap (D-013 / BR-031)** — scheduled for **W3** |
| Restore soft-deleted bill payment or manual/debt transaction (within 14 days) | Yes | No | `member.role === "admin"` | `managePayment` & `manageTransaction` explicit admin pre-check (added B01) | `manage_uat_payment` & `manual_uat_transaction` (`r <> 'admin'` -> `42501`) + 14-day window + overpay/principal guard | Aligned (BR-031, BR-034) |
| Backup page & financial snapshot download | Yes | No | Hidden in `More` + gated on `/dashboard/backup` | `GET /dashboard/backup/snapshot` (`403` if `member.role !== "admin"`) | `uat_backup_snapshot` (`m.role = 'admin'` -> `42501`) | Aligned (BR-031, BR-040) |
| Household settings & member invitation management | Pending | No | Not yet exposed | Not yet implemented | `household_invitations` RLS enabled with no policies (intentional) | **Open for W0 follow-up** |

## 4. Verified Review Notes & Open Gates (Not Closed by Code Review Alone)

1. **Production key format check (`lib/auth-environment.ts`):** Preview enforces `/^sb_publishable_[A-Za-z0-9_-]+$/`, while Production currently checks `!key`. Do not tighten Production regex until live Vercel `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` format is verified (to avoid breaking a legacy anon key if still configured).
2. **Logout scope (`app/auth/logout/route.ts`):** Uses `signOut({ scope: "local" })` (current browser session only). Documented; global session revocation on membership deactivation relies on `household_members.active = false` checked via `own_uat_context()` and DB RPCs on every request.
3. **Hosted Provider & Browser E2E Gates (Open — require authorized runtime testing):**
   - Independently verify Google-only provider configuration, disabled email/phone/anonymous providers, leaked-password advisor WARN resolution, and active `zaimu_before_user_created` hook execution in both Supabase projects.
   - Execute full authenticated browser E2E on `zaimu-preview` for: approved Admin, approved second Member, unapproved outsider Google account, revoked membership, invalid OAuth code/host/origin, logout, and zero cross-environment session reuse.
