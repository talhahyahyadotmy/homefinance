import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

const migrationPath = "supabase/migrations/20261203030000_w3_financial_rights_and_lifecycle.sql";
const sqlTestPath = "tests/w3-financial-rights-lifecycle.sql";
const actionsPath = "app/dashboard/transactions/actions.ts";
const pagePath = "app/dashboard/transactions/page.tsx";

test("W3 migration enforces BR-031 equal financial rights and BR-010 external funding split on manual_uat_transaction", () => {
  const sql = read(migrationPath);

  assert.match(sql, /create or replace function zaimu_private\.manual_uat_transaction\(/);
  assert.match(sql, /security definer[\s\S]*set search_path = ''/);

  // BR-031: temporary oldrow.recorded_by <> a edit restriction must be removed, and edit must not overwrite recorded_by
  assert.doesNotMatch(sql, /oldrow\.recorded_by\s*<>\s*a/);
  const editBranch = sql.match(/elsif p_action = 'edit' then([\s\S]*?)elsif p_action in \('soft_delete', 'restore'\) then/);
  assert.ok(editBranch, "expected edit branch in manual_uat_transaction");
  assert.doesNotMatch(editBranch[1], /oldrow\.recorded_by\s*<>\s*a/);
  assert.doesNotMatch(editBranch[1], /\brecorded_by\s*=/);

  // Optimistic revision check, linked protection, is_uat lock, and Admin-only 14-day restore remain
  assert.match(sql, /perform 1 from public\.households where id = p_household and is_uat for update/);
  assert.match(sql, /p_action = 'restore' and r <> 'admin'/);
  assert.match(sql, /rev is distinct from oldrow\.revision/);
  assert.match(sql, /oldrow\.deleted_at <= now\(\) - interval '14 days'/);
  assert.match(sql, /Linked record must be managed through its module/);

  // BR-010: optional external_sen separate from personal and joint funding
  assert.match(sql, /p_payload \? 'external_sen'/);
  assert.match(sql, /personal \+ ext > amt/);
  assert.match(sql, /k = 'income' and \(personal <> 0 or ext <> 0\)/);
  assert.match(sql, /owner_kind = 'external'/);
  assert.match(sql, /External funds \(UAT\)/);
  assert.match(sql, /joint_amt := case when k = 'expense' then amt - personal - ext else 0 end/);
});

test("W3 migration defines atomic linked lifecycle RPC for shopping and service invoices", () => {
  const sql = read(migrationPath);

  assert.match(sql, /create function zaimu_private\.manage_uat_linked_transaction\(\s*p_household uuid,\s*p_transaction uuid,\s*p_action text\s*\)/);
  assert.match(sql, /create function public\.manage_uat_linked_transaction\(\s*p_household uuid,\s*p_transaction uuid,\s*p_action text\s*\)\s*returns uuid\s*language sql\s*security invoker\s*set search_path = ''/);
  assert.match(sql, /from public\.maintenance_services\s+where household_id = p_household and transaction_id = p_transaction\s+for update/);
  assert.match(sql, /from public\.shopping_lists\s+where household_id = p_household and transaction_id = p_transaction\s+for update/);
  assert.match(sql, /link_type := 'maintenance_service'/);
  assert.match(sql, /link_type := 'shopping_list'/);
  assert.match(sql, /Linked service invoice invalid for restore/);
  assert.match(sql, /Linked shopping list invalid for restore/);
});

test("W3 migration defines BR-011 internal transfers/savings RPC matching transactions.kind constraint", () => {
  const coreSql = read("supabase/migrations/20261202132838_core_finance_read_model.sql");
  const sql = read(migrationPath);

  // Verify core schema allows 'transfer' and 'savings' (not 'internal_transfer')
  assert.match(coreSql, /'transfer','savings'/);
  assert.match(sql, /create function zaimu_private\.record_uat_transfer\(\s*p_household uuid,\s*p_request uuid,\s*p_kind text,\s*p_date date,\s*p_amount_sen bigint,\s*p_description text\s*\)/);
  assert.match(sql, /create function public\.record_uat_transfer\([\s\S]*security invoker\s*set search_path = ''/);
  assert.match(sql, /p_kind not in \('transfer', 'savings'\)/);
  assert.match(sql, /where household_id = p_household and request_id = p_request/);
  assert.match(sql, /values \(\s*p_household, cat, a, null, p_kind, p_amount_sen, p_date, nm, p_request\s*\)/);
});

test("W3 migration defines BR-008 debt_statement_reconciliations table, RLS, and reconcile RPC", () => {
  const sql = read(migrationPath);

  assert.match(sql, /create table public\.debt_statement_reconciliations \(/);
  assert.match(sql, /statement_balance_sen bigint not null check \(statement_balance_sen >= 0/);
  assert.match(sql, /system_balance_sen bigint not null check \(system_balance_sen >= 0/);
  assert.match(sql, /difference_sen bigint generated always as \(statement_balance_sen - system_balance_sen\) stored/);
  assert.match(sql, /foreign key \(household_id, debt_id\) references public\.debt_accounts\(household_id, id\)/);
  assert.match(sql, /foreign key \(household_id, reconciled_by\) references public\.household_members\(household_id, user_id\)/);
  assert.match(sql, /alter table public\.debt_statement_reconciliations enable row level security/);
  assert.match(sql, /revoke all on public\.debt_statement_reconciliations from public, anon, authenticated/);
  assert.match(sql, /grant select on public\.debt_statement_reconciliations to authenticated/);

  assert.match(sql, /create function zaimu_private\.reconcile_uat_debt_statement\(/);
  assert.match(sql, /create function public\.reconcile_uat_debt_statement\([\s\S]*returns jsonb\s*language sql\s*security invoker\s*set search_path = ''/);
  assert.match(sql, /from public\.debt_balances/);
  assert.match(sql, /'debt_statement_reconciliation'/);
  assert.match(sql, /'difference_sen', rec\.difference_sen/);
});

test("W3 migration revokes public/anon execute and grants execute only to authenticated on all RPCs", () => {
  const sql = read(migrationPath);

  const fns = [
    "zaimu_private.manual_uat_transaction(uuid, uuid, text, jsonb)",
    "public.manual_uat_transaction(uuid, uuid, text, jsonb)",
    "zaimu_private.manage_uat_linked_transaction(uuid, uuid, text)",
    "public.manage_uat_linked_transaction(uuid, uuid, text)",
    "zaimu_private.record_uat_transfer(uuid, uuid, text, date, bigint, text)",
    "public.record_uat_transfer(uuid, uuid, text, date, bigint, text)",
    "zaimu_private.reconcile_uat_debt_statement(uuid, uuid, date, bigint, text)",
    "public.reconcile_uat_debt_statement(uuid, uuid, date, bigint, text)",
  ];

  for (const sig of fns) {
    const escaped = sig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(sql, new RegExp(`revoke all on function ${escaped} from public, anon, authenticated;`), `missing revoke for ${sig}`);
    assert.match(sql, new RegExp(`grant execute on function ${escaped} to authenticated;`), `missing grant for ${sig}`);
  }
});

test("W3 rollback SQL regression test covers all W3 invariants and access denials", () => {
  const testSql = read(sqlTestPath);

  assert.match(testSql, /^begin;/);
  assert.match(testSql, /\brollback;\s*select 'PASS/i);
  assert.match(testSql, /Edited by Member B/);
  assert.match(testSql, /external_sen/);
  assert.match(testSql, /manage_uat_linked_transaction/);
  assert.match(testSql, /record_uat_transfer/);
  assert.match(testSql, /reconcile_uat_debt_statement/);
  assert.match(testSql, /has_function_privilege\('anon'/);
  assert.match(testSql, /has_table_privilege\('anon', 'public\.debt_statement_reconciliations'/);
});

test("transactions server actions preserve Admin restore pre-check, add external funding, linked lifecycle, and transfers", () => {
  const actions = read(actionsPath);

  // Preserves exact auth-role-contract pattern on manageTransaction
  assert.match(actions, /export async function manageTransaction/);
  assert.match(actions, /operation==="restore"&&member\.role!=="admin"/);
  assert.match(actions, /external_sen:\s*external/);
  assert.match(actions, /personal \+ external > amount/);
  assert.match(actions, /kind === "income" && \(personal !== 0 \|\| external !== 0\)/);
  assert.match(actions, /db\.rpc\("manual_uat_transaction"/);

  // Linked lifecycle action
  assert.match(actions, /export async function manageLinkedTransaction/);
  assert.match(actions, /operation === "restore" && member\.role !== "admin"/);
  assert.match(actions, /db\.rpc\("manage_uat_linked_transaction"/);

  // Transfer / savings action
  assert.match(actions, /export async function recordTransfer/);
  assert.match(actions, /kind !== "transfer" && kind !== "savings"/);
  assert.match(actions, /db\.rpc\("record_uat_transfer"/);
});

test("transactions page removes creator-only edit gate (BR-031), keeps pagination, and exposes external funding, linked lifecycle, and transfers", () => {
  const page = read(pagePath);

  // BR-031: creator-only edit gate removed
  assert.doesNotMatch(page, /recorded_by\s*===\s*user\.id/);

  // Pagination via uat_transactions_page kept intact
  assert.match(page, /db\.rpc\("uat_transactions_page"/);
  assert.match(page, /normalizeHistoryQuery/);
  assert.match(page, /parseHistoryPage/);
  assert.match(page, /buildHistoryHref/);

  const txForms = read("app/dashboard/transactions/tx-forms.tsx");

  // External MYR field on manual entry/edit
  assert.match(txForms, /name="external"/);

  // Linked invoice soft-delete & Admin-only 14-day restore disclosure
  assert.match(page, /action=\{manageLinkedTransaction\}/);
  assert.match(page, /r\.protected_link && \(!r\.deleted_at \|\| \(!expired && member\.role === "admin"\)\)/);
  assert.match(page, /Restore linked invoice/);
  assert.match(page, /Remove linked invoice/);

  // Collapsible internal transfer / savings form
  assert.match(page, /\+ Internal transfer \/ savings/);
  assert.match(txForms, /recordTransferState/);
  assert.match(txForms, /value:\s*"transfer"/);
  assert.match(txForms, /value:\s*"savings"/);
});
