import test from "node:test";
import assert from "node:assert/strict";
import {
  errInvalid,
  isIsoDate,
  isUuid,
  mapRpcError,
  okSaved,
  parseMyrToSen,
  validateTextLength,
} from "../lib/action-state.ts";

const SAMPLE_UUID = "550e8400-e29b-41d4-a716-446655440000";

test("parseMyrToSen exact integer conversion without floating-point drift", () => {
  assert.equal(parseMyrToSen("0"), 0);
  assert.equal(parseMyrToSen("0.0"), 0);
  assert.equal(parseMyrToSen("0.00"), 0);
  assert.equal(parseMyrToSen("0.01"), 1);
  assert.equal(parseMyrToSen("0.1"), 10);
  assert.equal(parseMyrToSen("0.29"), 29);
  assert.equal(parseMyrToSen("12.3"), 1230);
  assert.equal(parseMyrToSen("12.34"), 1234);
  assert.equal(parseMyrToSen("19.99"), 1999);
  assert.equal(parseMyrToSen("99999999.99"), 9999999999);
  assert.equal(parseMyrToSen("9999999999.99"), 999999999999);
  assert.equal(parseMyrToSen(" 45.60 "), 4560);
  assert.equal(parseMyrToSen("999.99", 3), 99999);
});

test("parseMyrToSen rejects negative, >2 decimals, non-numeric, empty, scientific notation, and oversize values", () => {
  const invalidValues = [
    "",
    "   ",
    "-1",
    "-0.01",
    "+10.00",
    "1.234",
    "0.001",
    "12.",
    ".50",
    "1e2",
    "1E5",
    "1.2e3",
    "abc",
    "RM 10.00",
    "1,000.00",
    "NaN",
    "Infinity",
    "10000000000", // 11 whole digits > default maxWholeDigits=10
    "10000000000.00",
    null,
    undefined,
    12.34,
    0,
  ];
  for (const val of invalidValues) {
    assert.equal(parseMyrToSen(val), null, `expected null for ${String(val)}`);
  }
  assert.equal(parseMyrToSen("1000", 3), null);
  assert.equal(parseMyrToSen("10", 0), null);
});

test("isIsoDate enforces strict Gregorian calendar dates", () => {
  assert.equal(isIsoDate("2024-02-29"), true); // leap year
  assert.equal(isIsoDate("2000-02-29"), true); // century leap year
  assert.equal(isIsoDate("2026-12-03"), true);
  assert.equal(isIsoDate("2026-01-31"), true);

  const invalidDates = [
    "2026-02-29", // non-leap year
    "1900-02-29", // century non-leap year
    "2026-02-30",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "0000-01-01",
    "2026-2-3",
    "2026/02/03",
    "2026-02-03T00:00:00Z",
    " 2026-02-03",
    "",
    null,
    undefined,
    20260203,
  ];
  for (const d of invalidDates) {
    assert.equal(isIsoDate(d), false, `expected false for ${String(d)}`);
  }
});

test("isUuid performs strict UUID validation", () => {
  assert.equal(isUuid(SAMPLE_UUID), true);
  assert.equal(isUuid("00000000-0000-0000-0000-000000000000"), true);
  assert.equal(isUuid("550E8400-E29B-41D4-A716-446655440000"), true);

  const invalidUuids = [
    "",
    "not-a-uuid",
    "550e8400e29b41d4a716446655440000", // missing hyphens
    "550e8400-e29b-41d4-a716-44665544000", // too short
    "550e8400-e29b-41d4-a716-4466554400000", // too long
    "550e8400-e29b-41d4-a716-44665544000g", // non-hex
    ` ${SAMPLE_UUID}`,
    `${SAMPLE_UUID} `,
    `{${SAMPLE_UUID}}`,
    null,
    undefined,
    12345,
  ];
  for (const id of invalidUuids) {
    assert.equal(isUuid(id), false, `expected false for ${String(id)}`);
  }
});

test("validateTextLength trims and enforces min/max bounds", () => {
  assert.equal(validateTextLength("  Pinjaman Kereta  ", 1, 120), "Pinjaman Kereta");
  assert.equal(validateTextLength("a", 1, 1), "a");
  assert.equal(validateTextLength("   ", 1, 120), null);
  assert.equal(validateTextLength("", 1, 120), null);
  assert.equal(validateTextLength("x".repeat(121), 1, 120), null);
  assert.equal(validateTextLength("x".repeat(120), 1, 120), "x".repeat(120));
  assert.equal(validateTextLength(null, 1, 120), null);
});

test("mapRpcError maps allowlisted PostgreSQL/transport codes safely without leaking raw SQL text", () => {
  const secretSql =
    "ERROR: secret_table_password_hash=sk_live_999 violates constraint on public.private_ledger";

  const invalid = mapRpcError({ code: "22023", message: secretSql }, SAMPLE_UUID);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, "invalid");
  assert.equal(invalid.retryable, false);
  assert.equal(invalid.requestId, SAMPLE_UUID);
  assert.ok(!invalid.message.includes("secret_table"));
  assert.ok(!invalid.message.includes("sk_live_999"));
  assert.ok(!invalid.message.includes("private_ledger"));

  const denied = mapRpcError({ code: "42501", message: secretSql }, SAMPLE_UUID);
  assert.equal(denied.ok, false);
  assert.equal(denied.code, "denied");
  assert.equal(denied.retryable, false);
  assert.equal(denied.requestId, SAMPLE_UUID);
  assert.ok(!denied.message.includes("secret_table"));

  const conflict = mapRpcError({ code: "23505", message: secretSql }, SAMPLE_UUID);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, "conflict");
  assert.equal(conflict.retryable, false);
  assert.equal(conflict.requestId, SAMPLE_UUID);
  assert.ok(!conflict.message.includes("secret_table"));

  const explicitConflict = mapRpcError({ code: "P0001", message: secretSql }, SAMPLE_UUID, {
    conflict: true,
  });
  assert.equal(explicitConflict.code, "conflict");
  assert.equal(explicitConflict.retryable, false);
  assert.ok(!explicitConflict.message.includes("secret_table"));

  const conflictDisabled = mapRpcError({ code: "23505", message: secretSql }, SAMPLE_UUID, {
    allowConflict: false,
  });
  assert.equal(conflictDisabled.code, "unknown");
  assert.equal(conflictDisabled.retryable, true);

  const unavailable503 = mapRpcError(
    { status: 503, message: `upstream down: ${secretSql}` },
    SAMPLE_UUID,
  );
  assert.equal(unavailable503.ok, false);
  assert.equal(unavailable503.code, "unavailable");
  assert.equal(unavailable503.retryable, true);
  assert.equal(unavailable503.requestId, SAMPLE_UUID);
  assert.ok(!unavailable503.message.includes("secret_table"));

  const unavailableNetwork = mapRpcError(
    new TypeError(`fetch failed: ${secretSql}`),
    SAMPLE_UUID,
  );
  assert.equal(unavailableNetwork.code, "unavailable");
  assert.equal(unavailableNetwork.retryable, true);
  assert.ok(!unavailableNetwork.message.includes("secret_table"));

  const unavailablePg = mapRpcError({ code: "08006", message: secretSql }, SAMPLE_UUID);
  assert.equal(unavailablePg.code, "unavailable");
  assert.equal(unavailablePg.retryable, true);
  assert.ok(!unavailablePg.message.includes("secret_table"));

  const unknown = mapRpcError({ code: "42P01", message: secretSql }, SAMPLE_UUID);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.code, "unknown");
  assert.equal(unknown.retryable, true);
  assert.equal(unknown.requestId, SAMPLE_UUID);
  assert.ok(!unknown.message.includes("secret_table"));
  assert.ok(!unknown.message.includes("42P01"));

  const unknownWithoutReqId = mapRpcError(new Error(secretSql));
  assert.equal(unknownWithoutReqId.ok, false);
  assert.equal(unknownWithoutReqId.code, "unknown");
  assert.equal(unknownWithoutReqId.retryable, true);
  assert.equal("requestId" in unknownWithoutReqId, false);
  assert.ok(!unknownWithoutReqId.message.includes("secret_table"));
});

test("okSaved and errInvalid produce BD-UI4-03 serializable discriminated ActionState shapes", () => {
  const saved = okSaved(SAMPLE_UUID, "Disimpan.");
  assert.deepEqual(saved, {
    ok: true,
    code: "saved",
    requestId: SAMPLE_UUID,
    message: "Disimpan.",
  });
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), saved);

  const invalidWithFields = errInvalid(
    { principal: "Amaun tidak sah." },
    "Semak input.",
    SAMPLE_UUID,
  );
  assert.deepEqual(invalidWithFields, {
    ok: false,
    code: "invalid",
    requestId: SAMPLE_UUID,
    message: "Semak input.",
    fieldErrors: { principal: "Amaun tidak sah." },
    retryable: false,
  });
  assert.deepEqual(JSON.parse(JSON.stringify(invalidWithFields)), invalidWithFields);

  const invalidWithoutReq = errInvalid({}, "Semak input.");
  assert.deepEqual(invalidWithoutReq, {
    ok: false,
    code: "invalid",
    message: "Semak input.",
    retryable: false,
  });
  assert.equal("requestId" in invalidWithoutReq, false);
  assert.equal("fieldErrors" in invalidWithoutReq, false);
});
