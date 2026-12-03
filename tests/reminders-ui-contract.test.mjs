import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

test("reminders server actions enforce uatContext, unstable_rethrow, safe error mapping, and post-success revalidation", () => {
  const src = read("app/dashboard/reminders/actions.ts");

  assert.match(src, /^"use server";/);
  assert.match(src, /import\s*\{\s*unstable_rethrow\s*\}\s*from\s*"next\/navigation"/);
  assert.match(src, /import\s*\{\s*revalidatePath\s*\}\s*from\s*"next\/cache"/);
  assert.match(src, /import\s*\{\s*uatContext\s*\}\s*from\s*"\.\.\/\.\.\/\.\.\/lib\/uat-context"/);
  assert.match(src, /from\s*"\.\.\/\.\.\/\.\.\/lib\/action-state"/);
  assert.match(src, /from\s*"\.\.\/\.\.\/\.\.\/lib\/digest-policy\.mjs"/);

  // All 3 exported actions
  assert.match(src, /export async function saveDigestSettingsState\(/);
  assert.match(src, /export async function saveCommitmentRemindersState\(/);
  assert.match(src, /export async function generateCommitmentMonthState\(/);

  // uatContext called in every action (3 times)
  const uatCtxCalls = (src.match(/await uatContext\(\)/g) ?? []).length;
  assert.equal(uatCtxCalls, 3);

  // unstable_rethrow guards both uatContext and RPC try/catch blocks
  const rethrowCalls = (src.match(/unstable_rethrow\(err\)/g) ?? []).length;
  assert.ok(rethrowCalls >= 6, `Expected >= 6 unstable_rethrow calls, found ${rethrowCalls}`);

  // All 4 required paths revalidated via helper called only after confirmed DB success
  assert.match(src, /revalidatePath\(REMINDERS_PATH\)/);
  assert.match(src, /const REMINDERS_PATH = "\/dashboard\/reminders"/);
  assert.match(src, /revalidatePath\("\/dashboard"\)/);
  assert.match(src, /revalidatePath\("\/dashboard\/uat"\)/);
  assert.match(src, /revalidatePath\("\/dashboard\/calendar"\)/);
  assert.equal((src.match(/revalidateReminderViews\(\);/g) ?? []).length, 3);
});

test("saveDigestSettingsState enforces admin-only role pre-check and validateDigestSchedule", () => {
  const src = read("app/dashboard/reminders/actions.ts");
  const start = src.indexOf("export async function saveDigestSettingsState");
  const end = src.indexOf("export async function saveCommitmentRemindersState");
  const fn = src.slice(start, end);

  assert.match(fn, /member\.role !== "admin"/);
  assert.match(fn, /code:\s*"denied"/);
  assert.match(fn, /validateDigestSchedule\(/);
  assert.match(fn, /db\.rpc\("set_uat_digest_settings"/);
  assert.match(fn, /mapRpcError\(/);
  assert.match(fn, /formatDigestTime\(/);
  assert.match(fn, /okSaved\(/);
  assert.ok(
    fn.indexOf('db.rpc("set_uat_digest_settings"') < fn.indexOf("revalidateReminderViews()"),
    "revalidateReminderViews must run only after confirmed DB success",
  );
});

test("saveCommitmentRemindersState validates UUID and offsets via validateReminderOffsets for either active member", () => {
  const src = read("app/dashboard/reminders/actions.ts");
  const start = src.indexOf("export async function saveCommitmentRemindersState");
  const end = src.indexOf("export async function generateCommitmentMonthState");
  const fn = src.slice(start, end);

  assert.doesNotMatch(fn, /member\.role !== "admin"/, "Custom reminders are allowed for both active members (BR-004/BR-031)");
  assert.match(fn, /isUuid\(rawCommitment\)/);
  assert.match(fn, /form\.getAll\("days"\)/);
  assert.match(fn, /validateReminderOffsets\(/);
  assert.match(fn, /db\.rpc\("set_uat_commitment_reminders"/);
  assert.match(fn, /mapRpcError\(/);
  assert.match(fn, /okSaved\(/);
  assert.ok(
    fn.indexOf('db.rpc("set_uat_commitment_reminders"') < fn.indexOf("revalidateReminderViews()"),
    "revalidateReminderViews must run only after confirmed DB success",
  );
});

test("generateCommitmentMonthState validates YYYY-MM to ISO date and reports exact generated bill count", () => {
  const src = read("app/dashboard/reminders/actions.ts");
  const start = src.indexOf("export async function generateCommitmentMonthState");
  const fn = src.slice(start);

  assert.doesNotMatch(fn, /member\.role !== "admin"/, "Recurring generation is allowed for either active member");
  assert.match(fn, /`\$\{trimmedMonth\}-01`/);
  assert.match(fn, /isIsoDate\(monthDate\)/);
  assert.match(fn, /db\.rpc\("uat_generate_commitment_month"/);
  assert.match(fn, /0 bil baharu \(semua sudah dijana\)/);
  assert.match(fn, /\$\{createdCount\} bil baharu dijana/);
  assert.match(fn, /okSaved\(/);
  assert.ok(
    fn.indexOf('db.rpc("uat_generate_commitment_month"') < fn.indexOf("revalidateReminderViews()"),
    "revalidateReminderViews must run only after confirmed DB success",
  );
});

test("reminder-forms.tsx uses React 19 useActionState, preserves inputs on error, formats MYT time, and notes admin-only digest schedule", () => {
  const src = read("app/dashboard/reminders/reminder-forms.tsx");

  assert.match(src, /^"use client";/);
  assert.match(src, /useActionState/);
  assert.match(src, /export function DigestSettingsForm\(/);
  assert.match(src, /export function CommitmentReminderForm\(/);
  assert.match(src, /export function GenerateMonthForm\(/);

  // Bound to the 3 server actions
  assert.match(src, /useActionState<ActionState \| null, FormData>\(\s*saveDigestSettingsState/);
  assert.match(src, /useActionState<ActionState \| null, FormData>\(\s*saveCommitmentRemindersState/);
  assert.match(src, /useActionState<ActionState \| null, FormData>\(\s*generateCommitmentMonthState/);

  // Defaults and formatting
  assert.match(src, /DEFAULT_DIGEST_HOUR/);
  assert.match(src, /DEFAULT_DIGEST_MINUTE/);
  assert.match(src, /formatDigestTime\(/);
  assert.match(src, /BR-031/);
  assert.match(src, /if \(!isAdmin\)/);

  // Accessible inline errors and status banners
  assert.match(src, /aria-invalid=/);
  assert.match(src, /aria-describedby=/);
  assert.match(src, /role="alert"/);
  assert.match(src, /role="status"/);
});

test("reminders/page.tsx loads in parallel, parses digest fail-closed, never sums overlapping counts, and keeps digest privacy-safe", () => {
  const src = read("app/dashboard/reminders/page.tsx");

  assert.match(src, /export const dynamic = "force-dynamic";/);
  assert.match(src, /export const revalidate = 0;/);
  assert.match(src, /await uatContext\(\)/);
  assert.match(src, /Promise\.all\(\[/);
  assert.match(src, /db\.rpc\("uat_daily_digest_preview"/);
  assert.match(src, /db\s*\.from\("commitments"\)\s*\.select\("id,name,frequency,due_day,auto_debit,archived_at"\)/);
  assert.match(src, /db\s*\.from\("commitment_reminders"\)\s*\.select\("commitment_id,days_before,enabled"\)/);

  // Fail-closed parsing and formatting
  assert.match(src, /parseDigestPreview\(digestRes\.data\)/);
  assert.match(src, /formatDigestTime\(digest\.schedule\.hour, digest\.schedule\.minute\)/);

  // Separate counts displayed explicitly and never summed together
  assert.match(src, /digest\.due_today_count/);
  assert.match(src, /digest\.reminder_match_count/);
  assert.match(src, /digest\.arrears_count/);
  assert.doesNotMatch(src, /due_today_count\s*\+\s*reminder_match_count/);
  assert.doesNotMatch(src, /reminder_match_count\s*\+\s*due_today_count/);
  assert.doesNotMatch(src, /due_today_count\s*\+\s*arrears_count/);
  assert.doesNotMatch(src, /arrears_count\s*\+\s*due_today_count/);

  // Privacy-safe digest fields only (BR-036)
  assert.match(src, /item\.title/);
  assert.match(src, /item\.category/);
  assert.match(src, /item\.due_on/);
  assert.match(src, /item\.days_until/);
  assert.match(src, /item\.kind/);
  assert.doesNotMatch(src, /amount_sen|outstanding_sen|funding_source/);

  // Admin-gated schedule form vs read-only member summary
  assert.match(src, /const isAdmin = member\.role === "admin"/);
  assert.match(src, /isAdmin \?\s*\(\s*<DigestSettingsForm/);
  assert.match(src, /<GenerateMonthForm/);
  assert.match(src, /<CommitmentReminderForm/);
});

test("more/page.tsx exposes Reminders and Opening to both members while keeping Backup & Recovery admin-only", () => {
  const src = read("app/dashboard/more/page.tsx");

  assert.match(
    src,
    /title:"Household",links:\[[^\n]*\["\/dashboard\/reminders","Reminders & Daily Digest · 8 PM MYT"\]/,
  );
  assert.match(
    src,
    /title:"Settings",links:\[\["\/dashboard\/opening","Opening Data & Legacy Archive"\],\.\.\.\(member\.role==="admin"\?\[\["\/dashboard\/backup","Backup & Recovery"\]\]:\[\]\)\]/,
  );
  // Preserves exact regex expected by tests/auth-role-contract.test.mjs
  assert.match(src, /member\.role==="admin"/);
});

test("app-shell.tsx adds Reminders & Digest and Opening & Archive breadcrumbs while preserving 5 mobile tabs and desktop sidebar groups", () => {
  const src = read("app/dashboard/app-shell.tsx");

  assert.match(src, /\["\/dashboard\/backup","Backup & Recovery"\]/);
  assert.match(src, /\["\/dashboard\/reminders","Reminders & Digest"\]/);
  assert.match(src, /\["\/dashboard\/opening","Opening & Archive"\]/);

  // 5 mobile tabs intact
  assert.match(
    src,
    /const mobile=\s*\["\/dashboard","\/dashboard\/uat","\/dashboard\/assets","\/dashboard\/shopping","\/dashboard\/more"\]/,
  );

  // Desktop sidebar groups intact
  assert.match(src, /label:"Workspace"/);
  assert.match(src, /label:"Household"/);
  assert.match(src, /label:"Settings"/);
});
