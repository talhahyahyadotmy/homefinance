import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseIncomingExpense, parseExpenseAmountSen } from "../lib/expense-parser.mjs";

const FIXED_NOW = new Date("2026-12-06T08:00:00+08:00");

test("parseIncomingExpense parses iPhone Apple Pay / PayWave shortcut payload", () => {
  const res = parseIncomingExpense(
    {
      source: "apple_pay",
      merchant: "ZUS COFFEE KLUANG",
      amount_rm: "14.90",
      card: "Maybank Visa Debit",
      channel: "PayWave",
    },
    { now: FIXED_NOW },
  );
  assert.equal(res.ignored, false);
  assert.equal(res.draft.source, "apple_pay");
  assert.equal(res.draft.provider, "Maybank");
  assert.equal(res.draft.merchant, "ZUS COFFEE KLUANG");
  assert.equal(res.draft.amountSen, 1490);
  assert.equal(res.draft.paymentChannel, "PayWave");
  assert.equal(res.draft.suggestedCategory, "Makan & Minum");
  assert.equal(res.draft.occurredOn, "2026-12-06");
});

test("parseIncomingExpense parses Maybank MAE Android notification", () => {
  const res = parseIncomingExpense(
    {
      source: "android_notification",
      app: "MAE",
      title: "Maybank2u",
      text: "You have spent MYR 65.40 at PETRONAS KLUANG using your Maybank Debit Card ****1234 on 06/12/2026.",
    },
    { now: FIXED_NOW },
  );
  assert.equal(res.ignored, false);
  assert.equal(res.draft.provider, "Maybank");
  assert.equal(res.draft.merchant, "PETRONAS KLUANG");
  assert.equal(res.draft.amountSen, 6540);
  assert.equal(res.draft.paymentChannel, "Kad Debit");
  assert.equal(res.draft.suggestedCategory, "Pengangkutan");
  assert.equal(res.draft.occurredOn, "2026-12-06");
});

test("parseIncomingExpense parses CIMB OCTO debit / online alert", () => {
  const res = parseIncomingExpense(
    {
      source: "android_notification",
      app: "CIMB OCTO",
      title: "CIMB Transaction Alert",
      text: "RM128.50 was charged to your CIMB Debit Card at LOTUS'S KLUANG on 05/12/2026.",
    },
    { now: FIXED_NOW },
  );
  assert.equal(res.ignored, false);
  assert.equal(res.draft.provider, "CIMB");
  assert.equal(res.draft.merchant, "LOTUS'S KLUANG");
  assert.equal(res.draft.amountSen, 12850);
  assert.equal(res.draft.suggestedCategory, "Barangan Dapur");
  assert.equal(res.draft.occurredOn, "2026-12-05");
});

test("parseIncomingExpense parses AffinAlways transaction alert", () => {
  const res = parseIncomingExpense(
    {
      source: "gmail_alert",
      from: "alerts@affinalways.com",
      subject: "Affin Bank Transaction Alert",
      body: "Online Purchase of MYR 49.90 at CANVA PTY LTD via FPX on 2026-12-06.",
    },
    { now: FIXED_NOW },
  );
  assert.equal(res.ignored, false);
  assert.equal(res.draft.provider, "Affin");
  assert.equal(res.draft.merchant, "CANVA PTY LTD");
  assert.equal(res.draft.amountSen, 4990);
  assert.equal(res.draft.paymentChannel, "Online / FPX");
  assert.equal(res.draft.suggestedCategory, "Langganan Digital");
});

test("parseIncomingExpense parses AEON Bank Visa Debit-i notification", () => {
  const res = parseIncomingExpense(
    {
      source: "android_notification",
      app: "AEON Bank",
      title: "AEON Bank Visa Debit-i",
      text: "You spent RM24.80 at 99 SPEEDMART via DuitNow QR.",
    },
    { now: FIXED_NOW },
  );
  assert.equal(res.ignored, false);
  assert.equal(res.draft.provider, "AEON Bank");
  assert.equal(res.draft.merchant, "99 SPEEDMART");
  assert.equal(res.draft.amountSen, 2480);
  assert.equal(res.draft.paymentChannel, "DuitNow QR");
  assert.equal(res.draft.suggestedCategory, "Barangan Dapur");
});

test("parseIncomingExpense parses Touch 'n Go eWallet payment and RFID toll", () => {
  const pay = parseIncomingExpense(
    {
      source: "android_notification",
      app: "Touch 'n Go eWallet",
      title: "Payment Successful",
      text: "You paid RM12.50 to TEALIVE KLUANG MALL.",
    },
    { now: FIXED_NOW },
  );
  assert.equal(pay.ignored, false);
  assert.equal(pay.draft.provider, "TnG eWallet");
  assert.equal(pay.draft.merchant, "TEALIVE KLUANG MALL");
  assert.equal(pay.draft.amountSen, 1250);
  assert.equal(pay.draft.suggestedCategory, "Makan & Minum");

  const rfid = parseIncomingExpense(
    {
      source: "android_notification",
      app: "Touch 'n Go eWallet",
      title: "RFID Toll",
      text: "RFID RM4.80 deducted for PLUS Expressway.",
    },
    { now: FIXED_NOW },
  );
  assert.equal(rfid.ignored, false);
  assert.equal(rfid.draft.amountSen, 480);
  assert.equal(rfid.draft.paymentChannel, "Tol / RFID");
  assert.equal(rfid.draft.suggestedCategory, "Pengangkutan");
});

test("parseIncomingExpense rejects OTP/TAC, login alerts, and incoming credit transfers", () => {
  const otp = parseIncomingExpense({
    source: "android_notification",
    app: "MAE",
    text: "Your Secure2u TAC is 849201 for RM250.00 transaction.",
  });
  assert.equal(otp.ignored, true);

  const credit = parseIncomingExpense({
    source: "android_notification",
    app: "CIMB OCTO",
    text: "You have received RM500.00 via DuitNow Transfer from Ahmad.",
  });
  assert.equal(credit.ignored, true);

  const login = parseIncomingExpense({
    source: "gmail_alert",
    subject: "New device login detected",
    body: "Successful login to your AffinAlways account.",
  });
  assert.equal(login.ignored, true);
});

test("parseExpenseAmountSen handles thousands commas and integer RM values", () => {
  assert.equal(parseExpenseAmountSen("MYR 1,250.50"), 125050);
  assert.equal(parseExpenseAmountSen("RM18"), 1800);
  assert.equal(parseExpenseAmountSen(19.9), 1990);
  assert.equal(parseExpenseAmountSen("tiada angka"), null);
});

test("V2.10 migration enforces RLS, revokes direct writes, and shopping create_list notifies partner", () => {
  const migPath = path.resolve(
    process.cwd(),
    "supabase/migrations/20261206090000_v210_expense_drafts_inbox.sql",
  );
  const sql = fs.readFileSync(migPath, "utf8");
  assert.match(sql, /alter table public\.expense_drafts enable row level security/i);
  assert.match(sql, /revoke insert, update, delete on table public\.expense_drafts from public, anon, authenticated/i);
  assert.match(sql, /create or replace function public\.expense_ingest_draft_by_token/i);
  assert.match(sql, /create or replace function public\.uat_resolve_expense_draft/i);
  assert.match(sql, /set search_path = ''/i);

  const shoppingActions = fs.readFileSync(
    path.resolve(process.cwd(), "app/dashboard/shopping/actions.ts"),
    "utf8",
  );
  assert.match(shoppingActions, /notifyPartnerActivityPush/);
  assert.match(shoppingActions, /Senarai Pembelian Baharu/);
});
