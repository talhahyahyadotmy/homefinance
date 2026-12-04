import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

test("proxy protects both dashboard and auth routes fail-closed with no-store", () => {
  const src = read("proxy.ts");
  assert.match(src, /matcher:\s*\["\/dashboard\/:path\*",\s*"\/auth\/:path\*"\]/);
  assert.match(src, /status:\s*403/);
  assert.match(src, /status:\s*503/);
  assert.match(src, /Cache-Control.*private, no-store/);
  assert.match(src, /sameSite:\s*"lax"/);
  assert.match(src, /secure:\s*true/);
  assert.match(src, /httpOnly:\s*true/);
});

test("login and logout enforce exact origin CSRF check and no-store", () => {
  const login = read("app/auth/login/route.ts");
  const logout = read("app/auth/logout/route.ts");
  assert.match(login, /request\.headers\.get\("origin"\)\s*!==\s*appOrigin/);
  assert.match(login, /provider:\s*"google"/);
  assert.match(login, /Cache-Control.*no-store/);
  assert.match(logout, /request\.headers\.get\("origin"\)\s*!==\s*appOrigin/);
  assert.match(logout, /signOut\(\{\s*scope:\s*"local"\s*\}\)/);
  assert.match(logout, /Cache-Control.*no-store/);
});

test("callback enforces PKCE, verified Google provider, claim_initial_membership, and signs out on denial", () => {
  const cb = read("app/auth/callback/route.ts");
  assert.match(cb, /exchangeCodeForSession\(code\)/);
  assert.match(cb, /auth\.getUser\(\)/);
  assert.match(cb, /app_metadata\.provider\s*!==\s*"google"/);
  assert.match(cb, /rpc\("claim_initial_membership"\)/);
  const signOutCount = (cb.match(/auth\.signOut\(\{\s*scope:\s*"local"\s*\}\)/g) ?? []).length;
  assert.equal(signOutCount, 2);
});

test("uatContext checks canonical host, Google provider, and actor-scoped own_uat_context", () => {
  const ctx = read("lib/uat-context.ts");
  assert.match(ctx, /isCanonicalHost/);
  assert.match(ctx, /auth\.getUser\(\)/);
  assert.match(ctx, /app_metadata\.provider\s*!==\s*"google"/);
  assert.match(ctx, /rpc\("own_uat_context"\)/);
  assert.match(ctx, /\["admin",\s*"member"\]\.includes\(ctx\.role\)/);
});

test("admin-only restore and backup snapshot enforce role in route/action and DB migrations", () => {
  const uatActions = read("app/dashboard/uat/actions.ts");
  const txActions = read("app/dashboard/transactions/actions.ts");
  const backupRoute = read("app/dashboard/backup/snapshot/route.ts");
  const backupPage = read("app/dashboard/backup/page.tsx");
  const morePage = read("app/dashboard/more/page.tsx");

  assert.match(uatActions, /action==="restore"&&member\.role!=="admin"/);
  assert.match(txActions, /operation==="restore"&&member\.role!=="admin"/);
  assert.match(backupRoute, /member\.role!=="admin"/);
  assert.match(backupRoute, /status:\s*403/);
  assert.match(backupPage, /member\.role\s*===\s*"admin"/);
  assert.match(morePage, /member\.role\s*===\s*"admin"/);

  const recycleSql = read("supabase/migrations/20261202151824_uat_commitment_and_payment_recycle.sql");
  const manualSql = read("supabase/migrations/20261202161743_uat_manual_transaction_management.sql");
  const backupSql = read("supabase/migrations/20261202160343_uat_financial_backup_snapshot.sql");
  assert.match(recycleSql, /p_action='restore' and r<>'admin'/);
  assert.match(manualSql, /p_action='restore' and r<>'admin'/);
  assert.match(backupSql, /m\.role='admin'/);
});

test("onboarding hook and revocation trigger preserve allowlist and UAT sync invariants", () => {
  const onboarding = read("supabase/migrations/20261202135911_private_initial_onboarding.sql");
  const uat = read("supabase/migrations/20261202144532_isolated_persistent_uat.sql");
  assert.match(onboarding, /revoke all on function public\.zaimu_before_user_created\(jsonb\) from public,anon,authenticated/);
  assert.match(onboarding, /grant execute on function public\.zaimu_before_user_created\(jsonb\) to supabase_auth_admin/);
  assert.match(onboarding, /email_verified'='true'/);
  assert.match(uat, /create trigger sync_uat_membership after update of active,role or delete on public\.household_members/);
});
