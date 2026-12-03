import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  LEGACY_ARCHIVE_FORMATS,
  OPENING_ENTITY_TYPES,
  TARGET_FRESH_START,
  isValidSha256,
  parseOpeningReadiness,
} from "../lib/opening-readiness.mjs";

const root = resolve(import.meta.dirname, "..");
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

function makeReadiness(overrides = {}) {
  const counts = {
    active_commitments: 4,
    incomplete_commitments: 0,
    assets: 2,
    incomplete_assets: 0,
    opening_debts: 1,
    incomplete_debts: 0,
    total_incomplete: 0,
    legacy_archives: 1,
    ...(overrides.counts ?? {}),
  };
  return {
    version: 1,
    target_fresh_start: TARGET_FRESH_START,
    counts,
    ready_for_opening_review: true,
    ...overrides,
    ...(overrides.counts ? { counts } : {}),
  };
}

test("constants and isValidSha256 strictly validate lowercase 64-char hex digests", () => {
  assert.equal(TARGET_FRESH_START, "2027-01-01");
  assert.deepEqual(OPENING_ENTITY_TYPES, ["commitment", "asset", "debt"]);
  assert.deepEqual(LEGACY_ARCHIVE_FORMATS, ["csv", "xlsx", "json", "zip", "pdf", "other"]);
  assert.equal(Object.isFrozen(OPENING_ENTITY_TYPES), true);
  assert.equal(Object.isFrozen(LEGACY_ARCHIVE_FORMATS), true);

  assert.equal(isValidSha256("0".repeat(64)), true);
  assert.equal(
    isValidSha256("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"),
    true,
  );
  assert.equal(isValidSha256("0123456789abcdef".repeat(4)), true);

  for (const bad of [
    null,
    undefined,
    12345,
    {},
    [],
    "",
    "a".repeat(63),
    "a".repeat(65),
    "A".repeat(64),
    "E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855",
    `0x${"a".repeat(64)}`,
    ` ${"a".repeat(64)}`,
    `${"a".repeat(64)} `,
    `${"a".repeat(63)}g`,
    `${"a".repeat(63)}-`,
  ]) {
    assert.equal(isValidSha256(bad), false, `Expected invalid SHA-256 for ${JSON.stringify(bad)}`);
  }
});

test("parseOpeningReadiness accepts valid ready, incomplete, and empty sandbox payloads", () => {
  const ready = parseOpeningReadiness(makeReadiness());
  assert.deepEqual(ready, {
    version: 1,
    target_fresh_start: "2027-01-01",
    counts: {
      active_commitments: 4,
      incomplete_commitments: 0,
      assets: 2,
      incomplete_assets: 0,
      opening_debts: 1,
      incomplete_debts: 0,
      total_incomplete: 0,
      legacy_archives: 1,
    },
    ready_for_opening_review: true,
  });

  const incomplete = parseOpeningReadiness(
    makeReadiness({
      counts: {
        active_commitments: 3,
        incomplete_commitments: 1,
        assets: 2,
        incomplete_assets: 1,
        opening_debts: 1,
        incomplete_debts: 1,
        total_incomplete: 3,
        legacy_archives: 0,
      },
      ready_for_opening_review: false,
    }),
  );
  assert.ok(incomplete);
  assert.equal(incomplete.counts.total_incomplete, 3);
  assert.equal(incomplete.ready_for_opening_review, false);

  const empty = parseOpeningReadiness(
    makeReadiness({
      counts: {
        active_commitments: 0,
        incomplete_commitments: 0,
        assets: 0,
        incomplete_assets: 0,
        opening_debts: 0,
        incomplete_debts: 0,
        total_incomplete: 0,
        legacy_archives: 2,
      },
      ready_for_opening_review: false,
    }),
  );
  assert.ok(empty);
  assert.equal(empty.ready_for_opening_review, false);
  assert.equal(empty.counts.legacy_archives, 2);
});

test("parseOpeningReadiness fails closed on mismatched totals, unsafe ints, invalid version, and malformed shapes", () => {
  const invalidPayloads = [
    null,
    undefined,
    [],
    "ok",
    123,
    // Invalid version
    makeReadiness({ version: 0 }),
    makeReadiness({ version: 2 }),
    makeReadiness({ version: "1" }),
    // Invalid target_fresh_start
    makeReadiness({ target_fresh_start: "" }),
    makeReadiness({ target_fresh_start: "2027-02-30" }),
    makeReadiness({ target_fresh_start: "01-01-2027" }),
    makeReadiness({ target_fresh_start: null }),
    // Unexpected or missing top-level keys
    { ...makeReadiness(), extra_field: true },
    { version: 1, target_fresh_start: "2027-01-01", counts: makeReadiness().counts },
    // Missing/non-object counts or extra count key
    makeReadiness({ counts: null }),
    { ...makeReadiness(), counts: { ...makeReadiness().counts, extra: 0 } },
    // Mismatched total_incomplete
    makeReadiness({
      counts: {
        incomplete_commitments: 1,
        incomplete_assets: 1,
        incomplete_debts: 0,
        total_incomplete: 1,
      },
      ready_for_opening_review: false,
    }),
    makeReadiness({
      counts: {
        incomplete_commitments: 0,
        incomplete_assets: 0,
        incomplete_debts: 0,
        total_incomplete: 1,
      },
      ready_for_opening_review: false,
    }),
    // Incomplete exceeds total in category
    makeReadiness({
      counts: {
        assets: 1,
        incomplete_assets: 2,
        total_incomplete: 2,
      },
      ready_for_opening_review: false,
    }),
    // Unsafe / negative / non-integer counts
    makeReadiness({ counts: { active_commitments: Number.MAX_SAFE_INTEGER + 1 } }),
    makeReadiness({ counts: { assets: -1 } }),
    makeReadiness({ counts: { opening_debts: 1.5 } }),
    makeReadiness({ counts: { legacy_archives: "1" } }),
    makeReadiness({ counts: { legacy_archives: Number.NaN } }),
    makeReadiness({ counts: { legacy_archives: Number.POSITIVE_INFINITY } }),
    // Sum overflow beyond MAX_SAFE_INTEGER
    makeReadiness({
      counts: {
        active_commitments: Number.MAX_SAFE_INTEGER,
        assets: 1,
        opening_debts: 0,
      },
    }),
    // Non-boolean or inconsistent ready_for_opening_review
    makeReadiness({ ready_for_opening_review: "true" }),
    makeReadiness({ ready_for_opening_review: 1 }),
    makeReadiness({ ready_for_opening_review: false }),
    makeReadiness({
      counts: {
        incomplete_debts: 1,
        total_incomplete: 1,
      },
      ready_for_opening_review: true,
    }),
    makeReadiness({
      counts: {
        active_commitments: 0,
        incomplete_commitments: 0,
        assets: 0,
        incomplete_assets: 0,
        opening_debts: 0,
        incomplete_debts: 0,
        total_incomplete: 0,
      },
      ready_for_opening_review: true,
    }),
  ];

  for (const payload of invalidPayloads) {
    assert.equal(
      parseOpeningReadiness(payload),
      null,
      `Expected null for ${JSON.stringify(payload)}`,
    );
  }
});

test("SQL migration enforces BR-039 flags, BR-043 append-only RLS, admin-only registration, and sandbox guard", () => {
  const sql = read("supabase/migrations/20261203050000_w6_opening_data_and_legacy_archive.sql");

  // BR-039 columns added to commitments, assets, and debt_accounts
  for (const table of ["public.commitments", "public.assets", "public.debt_accounts"]) {
    const escaped = table.replace(".", "\\.");
    assert.match(
      sql,
      new RegExp(
        `alter table ${escaped}[\\s\\S]*?add column incomplete_migration boolean not null default false,[\\s\\S]*?add column incomplete_note text check \\(incomplete_note is null or length\\(trim\\(incomplete_note\\)\\) between 1 and 240\\)`,
        "i",
      ),
    );
  }

  // BR-043 append-only legacy_archives schema & RLS
  assert.match(sql, /create table public\.legacy_archives/i);
  assert.match(sql, /source_format text not null check \(source_format in \('csv','xlsx','json','zip','pdf','other'\)\)/i);
  assert.match(sql, /checksum_sha256 text not null check \(checksum_sha256 ~ '\^\[0-9a-f\]\{64\}\$'\)/i);
  assert.match(sql, /unique \(household_id, checksum_sha256\)/i);
  assert.match(sql, /foreign key \(household_id, archived_by\) references public\.household_members\(household_id, user_id\)/i);

  assert.match(sql, /alter table public\.legacy_archives enable row level security/i);
  assert.match(sql, /revoke all on public\.legacy_archives from public, anon, authenticated/i);
  assert.match(sql, /grant select on public\.legacy_archives to authenticated/i);
  assert.match(sql, /create policy legacy_archives_read_member\s+on public\.legacy_archives\s+for select\s+to authenticated/i);
  assert.doesNotMatch(sql, /grant\s+(insert|update|delete|all)\s+on\s+public\.legacy_archives/i);
  assert.doesNotMatch(sql, /create policy\s+\S+\s+on public\.legacy_archives\s+for\s+(insert|update|delete|all)/i);

  // Sandbox guard, admin-only check, duplicate checksum 23505, atomic audit_logs, empty search_path
  assert.match(sql, /where h\.id = p_household and h\.is_uat/i);
  assert.match(sql, /v_role <> 'admin'/i);
  assert.match(sql, /errcode = '23505'/i);
  assert.match(sql, /insert into public\.audit_logs/i);
  assert.match(sql, /set search_path = ''/i);
  assert.match(sql, /'target_fresh_start', '2027-01-01'/i);

  // Public RPC revoke/grant and private function revoke
  for (const sig of [
    "public.uat_set_record_completeness(uuid, text, uuid, boolean, text)",
    "public.uat_register_legacy_archive(uuid, text, text, text, text, integer, text, text)",
    "public.uat_opening_readiness_summary(uuid)",
  ]) {
    const escaped = sig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(sql, new RegExp(`revoke all on function ${escaped}\\s+from public, anon, authenticated`, "i"));
    assert.match(sql, new RegExp(`grant execute on function ${escaped}\\s+to authenticated`, "i"));
  }

  for (const privSig of [
    "zaimu_private.uat_set_record_completeness(uuid, text, uuid, boolean, text)",
    "zaimu_private.uat_register_legacy_archive(uuid, text, text, text, text, integer, text, text)",
  ]) {
    const escaped = privSig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(sql, new RegExp(`revoke all on function ${escaped}\\s+from public, anon, authenticated`, "i"));
  }

  // Rollback SQL test invariants
  const testSql = read("tests/w6-opening-legacy.sql");
  assert.match(testSql, /^begin;/m);
  assert.match(testSql, /^rollback;/m);
  assert.match(testSql, /uat_set_record_completeness/);
  assert.match(testSql, /uat_register_legacy_archive/);
  assert.match(testSql, /uat_opening_readiness_summary/);
  assert.match(testSql, /unique_violation/);
  assert.match(testSql, /insufficient_privilege/);
  assert.match(testSql, /has_function_privilege\('anon'/);
});

test("opening server actions and page enforce dynamic rendering, admin pre-check, revalidation, and BR-062 policy", () => {
  const actions = read("app/dashboard/opening/actions.ts");
  assert.match(actions, /^"use server";/m);
  assert.match(actions, /export async function toggleCompleteness\(/);
  assert.match(actions, /export async function registerLegacyArchive\(/);
  assert.match(actions, /member\.role !== "admin"/);
  assert.match(actions, /isValidSha256\(/);
  assert.match(actions, /revalidatePath\(OPENING_PATH\)|revalidatePath\("\/dashboard\/opening"\)/);

  const page = read("app/dashboard/opening/page.tsx");
  assert.match(page, /export const dynamic = "force-dynamic"/);
  assert.match(page, /export const revalidate = 0/);
  assert.match(page, /uatContext\(/);
  assert.match(page, /uat_opening_readiness_summary/);
  assert.match(page, /parseOpeningReadiness\(/);
  assert.match(page, /1 Januari 2027|2027-01-01/);
  assert.match(page, /BR-062/);
});
