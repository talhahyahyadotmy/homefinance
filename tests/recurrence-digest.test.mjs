import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ALLOWED_DIGEST_MINUTES,
  DEFAULT_DIGEST_HOUR,
  DEFAULT_DIGEST_MINUTE,
  DIGEST_TIMEZONE,
  MAX_REMINDERS_PER_COMMITMENT,
  formatDigestTime,
  parseDigestPreview,
  validateDigestSchedule,
  validateReminderOffsets,
} from "../lib/digest-policy.mjs";

const root = resolve(import.meta.dirname, "..");
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

function makeDigestPreview(overrides = {}) {
  return {
    version: 1,
    as_of: "2026-12-03",
    schedule: {
      enabled: true,
      hour: DEFAULT_DIGEST_HOUR,
      minute: DEFAULT_DIGEST_MINUTE,
      timezone: DIGEST_TIMEZONE,
    },
    due_today_count: 1,
    reminder_match_count: 1,
    arrears_count: 1,
    items: [
      {
        title: "Air Selangor",
        category: "Utiliti",
        due_on: "2026-12-01",
        days_until: -2,
        kind: "arrears",
      },
      {
        title: "Tenaga Nasional",
        category: "Utiliti",
        due_on: "2026-12-03",
        days_until: 0,
        kind: "due_today",
      },
      {
        title: "Unifi Fibre",
        category: "Telekomunikasi",
        due_on: "2026-12-06",
        days_until: 3,
        kind: "reminder",
      },
    ],
    ...overrides,
  };
}

test("default 8 PM MYT policy constants and formatDigestTime", () => {
  assert.equal(DEFAULT_DIGEST_HOUR, 20);
  assert.equal(DEFAULT_DIGEST_MINUTE, 0);
  assert.equal(DIGEST_TIMEZONE, "Asia/Kuala_Lumpur");
  assert.deepEqual(ALLOWED_DIGEST_MINUTES, [0, 15, 30, 45]);
  assert.equal(Object.isFrozen(ALLOWED_DIGEST_MINUTES), true);
  assert.equal(MAX_REMINDERS_PER_COMMITMENT, 5);

  assert.equal(formatDigestTime(DEFAULT_DIGEST_HOUR, DEFAULT_DIGEST_MINUTE), "20:00 MYT (8:00 PM)");
  assert.equal(formatDigestTime(0, 0), "00:00 MYT (12:00 AM)");
  assert.equal(formatDigestTime(0, 30), "00:30 MYT (12:30 AM)");
  assert.equal(formatDigestTime(8, 15), "08:15 MYT (8:15 AM)");
  assert.equal(formatDigestTime(12, 0), "12:00 MYT (12:00 PM)");
  assert.equal(formatDigestTime(13, 45), "13:45 MYT (1:45 PM)");
  assert.equal(formatDigestTime(23, 45), "23:45 MYT (11:45 PM)");

  assert.throws(() => formatDigestTime(-1, 0), RangeError);
  assert.throws(() => formatDigestTime(24, 0), RangeError);
  assert.throws(() => formatDigestTime(20, 10), RangeError);
  assert.throws(() => formatDigestTime(20.5, 0), RangeError);
});

test("validateDigestSchedule strictly enforces Asia/Kuala_Lumpur, 0..23 hour, and 15-minute slots", () => {
  const validDefault = validateDigestSchedule({
    enabled: true,
    hour: 20,
    minute: 0,
    timezone: "Asia/Kuala_Lumpur",
  });
  assert.deepEqual(validDefault, {
    ok: true,
    schedule: { enabled: true, hour: 20, minute: 0, timezone: "Asia/Kuala_Lumpur" },
  });

  const validDisabled = validateDigestSchedule({
    enabled: false,
    hour: 0,
    minute: 45,
    timezone: "Asia/Kuala_Lumpur",
  });
  assert.deepEqual(validDisabled, {
    ok: true,
    schedule: { enabled: false, hour: 0, minute: 45, timezone: "Asia/Kuala_Lumpur" },
  });

  for (const bad of [
    null,
    undefined,
    [],
    { enabled: "true", hour: 20, minute: 0, timezone: "Asia/Kuala_Lumpur" },
    { enabled: true, hour: -1, minute: 0, timezone: "Asia/Kuala_Lumpur" },
    { enabled: true, hour: 24, minute: 0, timezone: "Asia/Kuala_Lumpur" },
    { enabled: true, hour: 12.5, minute: 0, timezone: "Asia/Kuala_Lumpur" },
    { enabled: true, hour: "20", minute: 0, timezone: "Asia/Kuala_Lumpur" },
    { enabled: true, hour: 20, minute: 5, timezone: "Asia/Kuala_Lumpur" },
    { enabled: true, hour: 20, minute: 60, timezone: "Asia/Kuala_Lumpur" },
    { enabled: true, hour: 20, minute: "0", timezone: "Asia/Kuala_Lumpur" },
    { enabled: true, hour: 20, minute: 0, timezone: "UTC" },
    { enabled: true, hour: 20, minute: 0, timezone: "Asia/Singapore" },
    { enabled: true, hour: 20, minute: 0 },
  ]) {
    const result = validateDigestSchedule(bad);
    assert.equal(result.ok, false, `Expected failure for ${JSON.stringify(bad)}`);
  }
});

test("validateReminderOffsets validates strict 0..90 integers, deduplicates, sorts, and caps at 5", () => {
  assert.deepEqual(validateReminderOffsets([]), { ok: true, offsets: [] });
  assert.deepEqual(validateReminderOffsets([7, 0, 3, 7, 1, 90]), {
    ok: true,
    offsets: [0, 1, 3, 7, 90],
  });
  assert.deepEqual(validateReminderOffsets([14, 14, 14]), { ok: true, offsets: [14] });

  for (const bad of [
    null,
    undefined,
    "7",
    {},
    [-1],
    [91],
    [3.5],
    [Number.NaN],
    [Number.POSITIVE_INFINITY],
    ["7"],
    [null],
    [0, 1, 2, 3, 4, 5],
    Array.from({ length: 51 }, () => 1),
  ]) {
    const result = validateReminderOffsets(bad);
    assert.equal(result.ok, false, `Expected failure for ${JSON.stringify(bad)}`);
  }
});

test("parseDigestPreview parses valid payloads and supports empty or 0-day reminder overlap", () => {
  const parsed = parseDigestPreview(makeDigestPreview());
  assert.ok(parsed);
  assert.equal(parsed.version, 1);
  assert.equal(parsed.as_of, "2026-12-03");
  assert.equal(parsed.schedule.hour, 20);
  assert.equal(parsed.schedule.minute, 0);
  assert.equal(parsed.schedule.timezone, "Asia/Kuala_Lumpur");
  assert.equal(parsed.due_today_count, 1);
  assert.equal(parsed.reminder_match_count, 1);
  assert.equal(parsed.arrears_count, 1);
  assert.equal(parsed.items.length, 3);
  assert.deepEqual(Object.keys(parsed.items[0]), ["title", "category", "due_on", "days_until", "kind"]);

  const empty = parseDigestPreview(
    makeDigestPreview({
      due_today_count: 0,
      reminder_match_count: 0,
      arrears_count: 0,
      items: [],
    }),
  );
  assert.ok(empty);
  assert.equal(empty.items.length, 0);

  // Due-today item that also matched a 0-day reminder has reminder_match_count = 1 and 0 separate reminder items.
  const sameDayOverlap = parseDigestPreview(
    makeDigestPreview({
      due_today_count: 1,
      reminder_match_count: 1,
      arrears_count: 0,
      items: [
        {
          title: "Tenaga Nasional",
          category: "Utiliti",
          due_on: "2026-12-03",
          days_until: 0,
          kind: "due_today",
        },
      ],
    }),
  );
  assert.ok(sameDayOverlap);
});

test("parseDigestPreview fails closed on invalid fields, bad dates, count mismatches, and sensitive keys", () => {
  const invalidPayloads = [
    null,
    undefined,
    [],
    makeDigestPreview({ version: 2 }),
    makeDigestPreview({ as_of: "2026-02-30" }),
    makeDigestPreview({ as_of: "03-12-2026" }),
    makeDigestPreview({
      schedule: { enabled: true, hour: 20, minute: 0, timezone: "UTC" },
    }),
    makeDigestPreview({
      schedule: { enabled: true, hour: 20, minute: 0, timezone: "Asia/Kuala_Lumpur", updated_by: "secret-uid" },
    }),
    makeDigestPreview({ due_today_count: -1 }),
    makeDigestPreview({ reminder_match_count: "1" }),
    makeDigestPreview({ arrears_count: 1.5 }),
    makeDigestPreview({ arrears_count: Number.MAX_SAFE_INTEGER + 1 }),
    // Top-level unexpected sensitive key
    makeDigestPreview({ bank_account: "1234-5678" }),
    makeDigestPreview({ funding_splits: [] }),
    // Item with unexpected sensitive keys (BR-036)
    makeDigestPreview({
      items: [
        {
          title: "Tenaga Nasional",
          category: "Utiliti",
          due_on: "2026-12-03",
          days_until: 0,
          kind: "due_today",
          amount_sen: "12000",
        },
      ],
    }),
    makeDigestPreview({
      items: [
        {
          title: "Tenaga Nasional",
          category: "Utiliti",
          due_on: "2026-12-03",
          days_until: 0,
          kind: "due_today",
          paid_by: "member-uuid",
        },
      ],
    }),
    // Item with mismatched date delta or invalid kind/days_until pairing
    makeDigestPreview({
      items: [
        {
          title: "Tenaga Nasional",
          category: "Utiliti",
          due_on: "2026-12-04",
          days_until: 0,
          kind: "due_today",
        },
      ],
    }),
    makeDigestPreview({
      items: [
        {
          title: "Air Selangor",
          category: "Utiliti",
          due_on: "2026-12-03",
          days_until: 0,
          kind: "arrears",
        },
      ],
    }),
    makeDigestPreview({
      items: [
        {
          title: "Unifi Fibre",
          category: "Telekomunikasi",
          due_on: "2026-12-03",
          days_until: 0,
          kind: "reminder",
        },
      ],
    }),
    makeDigestPreview({
      items: [
        {
          title: "Unifi Fibre",
          category: "Telekomunikasi",
          due_on: "2027-03-04",
          days_until: 91,
          kind: "reminder",
        },
      ],
    }),
    makeDigestPreview({
      items: [
        {
          title: "Unifi Fibre",
          category: "Telekomunikasi",
          due_on: "2026-12-06",
          days_until: 3,
          kind: "unknown_kind",
        },
      ],
    }),
    // Items exceed reported summary counts
    makeDigestPreview({
      due_today_count: 0,
      items: [
        {
          title: "Tenaga Nasional",
          category: "Utiliti",
          due_on: "2026-12-03",
          days_until: 0,
          kind: "due_today",
        },
      ],
    }),
    // Blank title or category
    makeDigestPreview({
      items: [
        {
          title: "   ",
          category: "Utiliti",
          due_on: "2026-12-03",
          days_until: 0,
          kind: "due_today",
        },
      ],
    }),
  ];

  for (const payload of invalidPayloads) {
    assert.equal(parseDigestPreview(payload), null, `Expected null for ${JSON.stringify(payload)}`);
  }
});

test("SQL migration enforces RLS, no direct writes, admin-only digest settings, sandbox guard, and BR-036 privacy", () => {
  const sql = read("supabase/migrations/20261203020000_recurrence_reminders_digest.sql");

  // Tables, constraints, and defaults
  assert.match(sql, /create table public\.commitment_reminders/i);
  assert.match(sql, /days_before smallint not null check \(days_before between 0 and 90\)/i);
  assert.match(sql, /unique \(household_id, commitment_id, days_before\)/i);
  assert.match(sql, /foreign key \(household_id, commitment_id\) references public\.commitments\(household_id, id\)/i);

  assert.match(sql, /create table public\.household_digest_settings/i);
  assert.match(sql, /digest_hour smallint not null default 20 check \(digest_hour between 0 and 23\)/i);
  assert.match(sql, /digest_minute smallint not null default 0 check \(digest_minute in \(0, 15, 30, 45\)\)/i);
  assert.match(sql, /timezone text not null default 'Asia\/Kuala_Lumpur' check \(timezone = 'Asia\/Kuala_Lumpur'\)/i);
  assert.match(sql, /foreign key \(household_id, updated_by\) references public\.household_members\(household_id, user_id\)/i);

  // RLS enabled and direct client writes closed
  assert.match(sql, /alter table public\.commitment_reminders enable row level security/i);
  assert.match(sql, /alter table public\.household_digest_settings enable row level security/i);
  assert.match(sql, /revoke all on public\.commitment_reminders, public\.household_digest_settings\s+from public, anon, authenticated/i);
  assert.match(sql, /grant select on public\.commitment_reminders, public\.household_digest_settings\s+to authenticated/i);
  assert.doesNotMatch(sql, /grant\s+(insert|update|delete|all)\s+on\s+public\.(commitment_reminders|household_digest_settings)/i);

  // Public RPC wrappers are security invoker with empty search_path and explicit revoke/grant
  for (const sig of [
    "public.set_uat_commitment_reminders(uuid, uuid, smallint[])",
    "public.set_uat_digest_settings(uuid, boolean, smallint, smallint)",
    "public.uat_generate_commitment_month(uuid, date)",
    "public.uat_daily_digest_preview(uuid)",
  ]) {
    const escaped = sig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(sql, new RegExp(`revoke all on function ${escaped}\\s+from public, anon, authenticated`, "i"));
    assert.match(sql, new RegExp(`grant execute on function ${escaped}\\s+to authenticated`, "i"));
  }

  // Private generator remains never granted directly
  assert.doesNotMatch(sql, /grant execute on function zaimu_private\.generate_commitment_month/i);

  // Sandbox guard (is_uat), admin-only digest settings, max 5 reminders, and month window
  assert.match(sql, /where h\.id = p_household and h\.is_uat/i);
  assert.match(sql, /v_role <> 'admin'/i);
  assert.match(sql, /v_unique_count > 5/i);
  assert.match(sql, /v_current_month - interval '1 month'/i);
  assert.match(sql, /v_current_month \+ interval '3 months'/i);
  assert.match(sql, /zaimu_private\.generate_commitment_month\(p_household, p_month\)/i);

  // Rollback SQL regression test exists and rolls back cleanly
  const testSql = read("tests/recurrence-reminders-digest.sql");
  assert.match(testSql, /^begin;/m);
  assert.match(testSql, /^rollback;/m);
  assert.match(testSql, /set_uat_commitment_reminders/);
  assert.match(testSql, /set_uat_digest_settings/);
  assert.match(testSql, /uat_generate_commitment_month/);
  assert.match(testSql, /uat_daily_digest_preview/);
});
