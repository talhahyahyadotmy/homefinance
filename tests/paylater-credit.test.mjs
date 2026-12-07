import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(relPath) {
  return fs.readFileSync(path.join(root, relPath), "utf8");
}

test("V2.13 migration defines PayLater/Kredit schema, balance view, and hardened RPCs", () => {
  const sql = read("supabase/migrations/20261207020000_v213_paylater_credit_expenses.sql");

  assert.match(sql, /'paylater'/, "debt_category check must allow paylater");
  assert.match(
    sql,
    /opening_principal_sen\s+between\s+0\s+and\s+1000000000000/i,
    "opening_principal_sen must allow RM 0.00 opening balance",
  );
  assert.match(
    sql,
    /add column if not exists credit_debt_id uuid references public\.debt_accounts\(id\)/i,
    "transactions.credit_debt_id column must be added",
  );
  assert.match(
    sql,
    /create or replace view public\.debt_balances/i,
    "debt_balances view must be updated",
  );
  assert.match(
    sql,
    /used_credit_sen/i,
    "debt_balances must track used_credit_sen from linked non-deleted transactions",
  );
  assert.match(
    sql,
    /create or replace function public\.uat_link_transaction_credit_debt/i,
    "public.uat_link_transaction_credit_debt RPC must exist",
  );
  assert.match(
    sql,
    /owner_kind\s*=\s*'external'/i,
    "credit-funded transactions must switch funding to external to prevent double-counting",
  );

  // Every security definer function in the migration must lock search_path
  const definerCount = (sql.match(/security definer/gi) ?? []).length;
  const searchPathCount = (sql.match(/set search_path = ''/gi) ?? []).length;
  assert.ok(definerCount >= 3, "expected at least 3 security definer functions in V2.13 migration");
  assert.equal(
    searchPathCount,
    definerCount,
    "every security definer function must set search_path = ''",
  );
});

test("V2.13 Debts, Transactions, and Shopping wire PayLater / Kredit end-to-end", () => {
  const debtActions = read("app/dashboard/debts/actions.ts");
  const debtForms = read("app/dashboard/debts/debt-forms.tsx");
  const txActions = read("app/dashboard/transactions/actions.ts");
  const txForms = read("app/dashboard/transactions/tx-forms.tsx");
  const txPage = read("app/dashboard/transactions/page.tsx");
  const txWorkspace = read("app/dashboard/transactions/tx-workspace.tsx");
  const shopActions = read("app/dashboard/shopping/actions.ts");
  const shopForms = read("app/dashboard/shopping/shopping-forms.tsx");
  const shopPage = read("app/dashboard/shopping/page.tsx");
  const shopWorkspace = read("app/dashboard/shopping/shopping-workspace.tsx");

  assert.match(debtActions, /"paylater"/);
  assert.match(debtForms, /PayLater \/ Kredit/);

  assert.match(txActions, /uat_link_transaction_credit_debt/);
  assert.match(txForms, /Kredit \/ PayLater/);
  assert.match(txForms, /name="credit_debt_id"/);
  assert.match(txPage, /creditCards/);
  assert.match(txWorkspace, /creditCards=\{creditCards\}/);

  assert.match(shopActions, /uat_link_transaction_credit_debt/);
  assert.match(shopForms, /Kredit \/ PayLater/);
  assert.match(shopForms, /name="credit_debt_id"/);
  assert.match(shopPage, /creditCards/);
  assert.match(shopWorkspace, /creditCards=\{creditCards\}/);
});

test("V2.13 Asset Timeline excludes historical unpaid count, scrolls cleanly, and renders date/mileage badges", () => {
  const deck = read("app/dashboard/assets/asset-deck.tsx");

  assert.match(deck, /!s\.is_historical/, "left asset unpaidCount must exclude historical records");
  assert.match(
    deck,
    /max-h-\[460px\][\s\S]*overflow-y-auto/,
    "service timeline must be independently scrollable",
  );
  assert.match(deck, /Kemas kini mileage/, "missing vehicle odometer must display Kemas kini mileage badge");
  assert.match(deck, /\(\+\$\{serviceItems\.length - 1\} item lain\)/, "multi-item timeline headline should be concise");
});
