import test from "node:test";
import assert from "node:assert/strict";
import { encryptSnapshot, decryptSnapshot } from "../lib/backup-crypto.ts";
import {
  MONTHLY_RETENTION_COPIES,
  STORAGE_ALERT_PERCENT,
  TARGET_RPO_HOURS,
  TARGET_RTO_HOURS,
  BACKUP_SNAPSHOT_V1_FORMAT,
  BACKUP_SNAPSHOT_V2_FORMAT,
  V1_SNAPSHOT_TABLES,
  V2_SNAPSHOT_TABLES,
  evaluateStorageAlert,
  planMonthlyRetention,
  verifyBackupSnapshotIntegrity,
  decryptBackupEnvelope,
} from "../lib/backup-retention.mjs";

const PASSPHRASE = "synthetic-w5-backup-passphrase-2026";
const HOUSEHOLD_ID = "00000000-0000-4000-8000-000000000901";

function buildValidV2Snapshot() {
  const catId = "00000000-0000-4000-8000-000000001001";
  const commId = "00000000-0000-4000-8000-000000001002";
  const instId = "00000000-0000-4000-8000-000000001003";
  const fundId = "00000000-0000-4000-8000-000000001004";
  const txId = "00000000-0000-4000-8000-000000001005";
  const debtId = "00000000-0000-4000-8000-000000001006";
  const debtTxId = "00000000-0000-4000-8000-000000001007";
  const assetId = "00000000-0000-4000-8000-000000001008";
  const svcId = "00000000-0000-4000-8000-000000001009";
  const svcItemId = "00000000-0000-4000-8000-000000001010";
  const listId = "00000000-0000-4000-8000-000000001011";
  const listItemId = "00000000-0000-4000-8000-000000001012";
  const remId = "00000000-0000-4000-8000-000000001013";
  const runId = "00000000-0000-4000-8000-000000001014";
  const auditId = "00000000-0000-4000-8000-000000001015";

  return {
    format: BACKUP_SNAPSHOT_V2_FORMAT,
    created_at: "2026-12-03T06:00:00Z",
    currency: "MYR",
    household_id: HOUSEHOLD_ID,
    retention_policy: {
      monthly_copies: 12,
      manual_before_major_changes: true,
      preserve_on_failure: true,
      storage_alert_percent: 80,
      permanent_purge_requires_approval: true,
      target_rpo_hours: 24,
      target_rto_hours: 4,
    },
    metadata: {
      household_name: "Zaimu UAT Sandbox",
      timezone: "Asia/Kuala_Lumpur",
      currency: "MYR",
      active_member_count: 2,
      role_summary: { admin: 1, member: 1 },
    },
    tables: {
      categories: [{ id: catId, household_id: HOUSEHOLD_ID, name: "Utilities" }],
      commitments: [
        { id: commId, household_id: HOUSEHOLD_ID, category_id: catId, name: "Electric Bill" },
      ],
      commitment_instances: [
        { id: instId, household_id: HOUSEHOLD_ID, commitment_id: commId, amount_sen: 12000 },
      ],
      funding_sources: [
        { id: fundId, household_id: HOUSEHOLD_ID, name: "Joint funds (UAT)", owner_kind: "joint" },
      ],
      transactions: [
        {
          id: txId,
          household_id: HOUSEHOLD_ID,
          category_id: catId,
          description: "Synthetic W5 fixture payment",
          amount_sen: 12000,
        },
        {
          id: debtTxId,
          household_id: HOUSEHOLD_ID,
          category_id: null,
          description: "Synthetic W5 debt settlement",
          amount_sen: 5000,
        },
      ],
      payment_allocations: [
        {
          household_id: HOUSEHOLD_ID,
          transaction_id: txId,
          commitment_instance_id: instId,
          amount_sen: 12000,
        },
      ],
      contributions: [
        {
          household_id: HOUSEHOLD_ID,
          transaction_id: txId,
          funding_source_id: fundId,
          amount_sen: 12000,
        },
      ],
      audit_logs: [
        { id: auditId, household_id: HOUSEHOLD_ID, entity_type: "backup_run", action: "create" },
      ],
      debt_accounts: [{ id: debtId, household_id: HOUSEHOLD_ID, name: "Car Loan Fixture" }],
      debt_settlements: [
        {
          household_id: HOUSEHOLD_ID,
          debt_id: debtId,
          transaction_id: debtTxId,
          principal_sen: 4500,
          interest_sen: 500,
        },
      ],
      assets: [{ id: assetId, household_id: HOUSEHOLD_ID, name: "Family Car Fixture" }],
      maintenance_services: [
        { id: svcId, household_id: HOUSEHOLD_ID, asset_id: assetId, transaction_id: null },
      ],
      maintenance_items: [
        { id: svcItemId, household_id: HOUSEHOLD_ID, service_id: svcId, name: "Engine oil" },
      ],
      shopping_lists: [
        { id: listId, household_id: HOUSEHOLD_ID, name: "Groceries", transaction_id: null },
      ],
      shopping_items: [
        { id: listItemId, household_id: HOUSEHOLD_ID, list_id: listId, name: "Rice 5kg" },
      ],
      debt_statement_reconciliations: [],
      commitment_reminders: [
        { id: remId, household_id: HOUSEHOLD_ID, commitment_id: commId, days_before: 3, enabled: true },
      ],
      household_digest_settings: [
        { household_id: HOUSEHOLD_ID, enabled: true, digest_hour: 20, digest_minute: 0 },
      ],
      backup_runs: [
        {
          id: runId,
          household_id: HOUSEHOLD_ID,
          trigger_kind: "monthly",
          status: "verified",
          snapshot_format: BACKUP_SNAPSHOT_V2_FORMAT,
        },
      ],
      legacy_archives: [],
    },
  };
}

function buildValidV1Snapshot() {
  const v2 = buildValidV2Snapshot();
  const tables = Object.fromEntries(V1_SNAPSHOT_TABLES.map((t) => [t, v2.tables[t]]));
  return {
    format: BACKUP_SNAPSHOT_V1_FORMAT,
    created_at: v2.created_at,
    currency: "MYR",
    household_id: HOUSEHOLD_ID,
    tables,
  };
}

test("policy constants match W5 release gates", () => {
  assert.equal(MONTHLY_RETENTION_COPIES, 12);
  assert.equal(STORAGE_ALERT_PERCENT, 80);
  assert.equal(TARGET_RPO_HOURS, 24);
  assert.equal(TARGET_RTO_HOURS, 4);
  assert.equal(V1_SNAPSHOT_TABLES.length, 15);
  assert.equal(V2_SNAPSHOT_TABLES.length, 20);
});

test("evaluateStorageAlert computes exact BigInt 79.9% false and 80.0% true boundaries", () => {
  const below = evaluateStorageAlert(799, 1000);
  assert.equal(below.usedBytes, 799n);
  assert.equal(below.quotaBytes, 1000n);
  assert.equal(below.percent, 79.9);
  assert.equal(below.alert80, false);

  // Near-boundary BigInt value (79.9999999999%) must NOT trigger 80% or round up to 80.0
  const nearBoundary = evaluateStorageAlert(799_999_999_999n, 1_000_000_000_000n);
  assert.equal(nearBoundary.alert80, false);
  assert.equal(nearBoundary.percent, 79.9);

  const exact80 = evaluateStorageAlert(800, 1000);
  assert.equal(exact80.usedBytes, 800n);
  assert.equal(exact80.quotaBytes, 1000n);
  assert.equal(exact80.percent, 80);
  assert.equal(exact80.alert80, true);

  const exact80Big = evaluateStorageAlert(800_000_000_000n, 1_000_000_000_000n);
  assert.equal(exact80Big.alert80, true);
  assert.equal(exact80Big.percent, 80);

  const zeroUsed = evaluateStorageAlert(0, 1000);
  assert.equal(zeroUsed.alert80, false);
  assert.equal(zeroUsed.percent, 0);

  const overQuota = evaluateStorageAlert(1250, 1000);
  assert.equal(overQuota.alert80, true);
  assert.equal(overQuota.percent, 125);
});

test("evaluateStorageAlert fails closed on invalid or zero quota", () => {
  assert.throws(() => evaluateStorageAlert(100, 0), RangeError);
  assert.throws(() => evaluateStorageAlert(100, 0n), RangeError);
  assert.throws(() => evaluateStorageAlert(100, -1000), RangeError);
  assert.throws(() => evaluateStorageAlert(-1, 1000), RangeError);
  assert.throws(() => evaluateStorageAlert(100, Number.NaN), RangeError);
  assert.throws(() => evaluateStorageAlert(100, 1000.5), RangeError);
  assert.throws(() => evaluateStorageAlert(100, /** @type {any} */ (null)), RangeError);
  assert.throws(() => evaluateStorageAlert(/** @type {any} */ ("100"), 1000), RangeError);
});

test("planMonthlyRetention preserves ALL backups on failed job even if >12 and approved", () => {
  const backups = Array.from({ length: 15 }, (_, i) => ({
    id: `m-${String(i + 1).padStart(2, "0")}`,
    triggerKind: "monthly",
    status: "verified",
    createdAt: `2026-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
  }));

  const failedPlan = planMonthlyRetention(backups, {
    currentJobSucceeded: false,
    explicitPurgeApproved: true,
  });
  assert.equal(failedPlan.preservedOnFailure, true);
  assert.equal(failedPlan.requiresApproval, false);
  assert.equal(failedPlan.toKeep.length, 15);
  assert.deepEqual(failedPlan.eligibleForPurge, []);
  assert.deepEqual(failedPlan.toPrune, []);

  // Default omitted options also fail-closed (preserve all).
  const defaultPlan = planMonthlyRetention(backups);
  assert.equal(defaultPlan.preservedOnFailure, true);
  assert.equal(defaultPlan.toKeep.length, 15);
  assert.deepEqual(defaultPlan.toPrune, []);
});

test("planMonthlyRetention enforces 12-month cap, preserves manual backups, and blocks purge without explicit approval", () => {
  const monthly = Array.from({ length: 15 }, (_, i) => ({
    id: `monthly-${String(i + 1).padStart(2, "0")}`,
    triggerKind: "monthly",
    status: "verified",
    createdAt: `2025-${String((i % 12) + 1).padStart(2, "0")}-01T00:00:00Z`,
  })).map((b, i) => ({
    ...b,
    createdAt: new Date(Date.UTC(2025, i, 1)).toISOString(),
  }));
  const manual = [
    {
      id: "manual-01",
      triggerKind: "manual",
      status: "verified",
      createdAt: "2024-01-01T00:00:00Z",
    },
    {
      id: "pre-change-01",
      triggerKind: "manual_pre_change",
      status: "verified",
      createdAt: "2024-06-01T00:00:00Z",
    },
    {
      id: "failed-01",
      triggerKind: "monthly",
      status: "failed",
      createdAt: "2024-02-01T00:00:00Z",
    },
  ];
  const all = [...monthly, ...manual];

  // Without explicit approval: marks 3 oldest monthly as eligibleForPurge, prunes NOTHING.
  const unapproved = planMonthlyRetention(all, {
    currentJobSucceeded: true,
    explicitPurgeApproved: false,
  });
  assert.equal(unapproved.preservedOnFailure, false);
  assert.equal(unapproved.requiresApproval, true);
  assert.equal(unapproved.verifiedMonthlyCount, 15);
  assert.equal(unapproved.toKeep.length, all.length);
  assert.deepEqual(unapproved.toPrune, []);
  assert.deepEqual(
    unapproved.eligibleForPurge.map((b) => b.id),
    ["monthly-03", "monthly-02", "monthly-01"]
  );

  // With explicit approval: prunes ONLY the 3 oldest verified monthly copies; keeps newest 12 + all manual/pre-change/failed.
  const approved = planMonthlyRetention(all, {
    currentJobSucceeded: true,
    explicitPurgeApproved: true,
  });
  assert.equal(approved.preservedOnFailure, false);
  assert.equal(approved.requiresApproval, false);
  assert.deepEqual(
    approved.toPrune.map((b) => b.id),
    ["monthly-03", "monthly-02", "monthly-01"]
  );
  assert.equal(approved.toKeep.length, 12 + manual.length);
  const keptIds = new Set(approved.toKeep.map((b) => b.id));
  assert.ok(keptIds.has("manual-01"));
  assert.ok(keptIds.has("pre-change-01"));
  assert.ok(keptIds.has("failed-01"));
  assert.ok(keptIds.has("monthly-15"));
  assert.ok(keptIds.has("monthly-04"));
  assert.ok(!keptIds.has("monthly-01"));
  assert.ok(!keptIds.has("monthly-02"));
  assert.ok(!keptIds.has("monthly-03"));
});

test("full encrypted roundtrip: encryptSnapshot -> decryptSnapshot (v1) and decryptBackupEnvelope -> verifyBackupSnapshotIntegrity (v2 PASS)", async () => {
  // v1 backwards compatibility with existing lib/backup-crypto.ts decryptSnapshot
  const v1 = buildValidV1Snapshot();
  const v1Envelope = await encryptSnapshot(JSON.stringify(v1), PASSPHRASE);
  assert.ok(!v1Envelope.includes("Synthetic W5 fixture"));
  const v1DecryptedMeta = await decryptSnapshot(v1Envelope, PASSPHRASE);
  assert.equal(v1DecryptedMeta.createdAt, v1.created_at);
  const v1DecryptedFull = await decryptBackupEnvelope(v1Envelope, PASSPHRASE);
  const v1Check = verifyBackupSnapshotIntegrity(v1DecryptedFull);
  assert.equal(v1Check.ok, true);
  assert.equal(v1Check.format, BACKUP_SNAPSHOT_V1_FORMAT);
  assert.deepEqual(v1Check.errors, []);

  // v2 full encrypted roundtrip + integrity verification
  const v2 = buildValidV2Snapshot();
  const v2Envelope = await encryptSnapshot(JSON.stringify(v2), PASSPHRASE);
  assert.ok(!v2Envelope.includes("Synthetic W5 fixture"));
  assert.ok(!v2Envelope.includes(PASSPHRASE));

  const v2Decrypted = await decryptBackupEnvelope(v2Envelope, PASSPHRASE);
  const v2Check = verifyBackupSnapshotIntegrity(v2Decrypted);
  assert.equal(v2Check.ok, true, `Unexpected integrity errors: ${v2Check.errors.join("; ")}`);
  assert.equal(v2Check.format, BACKUP_SNAPSHOT_V2_FORMAT);
  assert.equal(Object.keys(v2Check.tableCounts).length, 20);
  assert.equal(v2Check.tableCounts.transactions, 2);
  assert.equal(v2Check.tableCounts.commitment_reminders, 1);
  assert.equal(v2Check.tableCounts.household_digest_settings, 1);
  assert.equal(v2Check.tableCounts.backup_runs, 1);
  assert.equal(v2Check.totalRows, 19);
  assert.deepEqual(v2Check.errors, []);

  // Wrong passphrase rejected on v2 envelope
  await assert.rejects(
    decryptBackupEnvelope(v2Envelope, "wrong-w5-backup-passphrase-2026")
  );
});

test("full encrypted roundtrip detects orphan FK references and cross-household/secret violations (FAIL)", async () => {
  const broken = buildValidV2Snapshot();
  broken.tables.transactions[0].category_id = "00000000-0000-4000-8000-999999999901";
  broken.tables.contributions[0].funding_source_id = "00000000-0000-4000-8000-999999999902";
  broken.tables.payment_allocations[0].commitment_instance_id = "00000000-0000-4000-8000-999999999903";
  broken.tables.commitment_instances[0].commitment_id = "00000000-0000-4000-8000-999999999904";
  broken.tables.debt_settlements[0].debt_id = "00000000-0000-4000-8000-999999999905";
  broken.tables.commitment_reminders[0].commitment_id = "00000000-0000-4000-8000-999999999906";

  const encryptedBroken = await encryptSnapshot(JSON.stringify(broken), PASSPHRASE);
  const decryptedBroken = await decryptBackupEnvelope(encryptedBroken, PASSPHRASE);
  const result = verifyBackupSnapshotIntegrity(decryptedBroken);

  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("transactions[0].category_id")));
  assert.ok(result.errors.some((e) => e.includes("contributions[0].funding_source_id")));
  assert.ok(result.errors.some((e) => e.includes("payment_allocations[0].commitment_instance_id")));
  assert.ok(result.errors.some((e) => e.includes("commitment_instances[0].commitment_id")));
  assert.ok(result.errors.some((e) => e.includes("debt_settlements[0].debt_id")));
  assert.ok(result.errors.some((e) => e.includes("commitment_reminders[0].commitment_id")));

  // Cross-household leak + secret table + empty PK checks
  const leaky = buildValidV2Snapshot();
  leaky.tables.assets[0].household_id = "00000000-0000-4000-8000-000000000999";
  leaky.tables.categories[0].id = "   ";
  /** @type {any} */ (leaky.tables).initial_access = [];
  /** @type {any} */ (leaky.metadata).email = "leak@example.invalid";

  const leakResult = verifyBackupSnapshotIntegrity(leaky);
  assert.equal(leakResult.ok, false);
  assert.ok(leakResult.errors.some((e) => e.includes("household_id mismatch")));
  assert.ok(leakResult.errors.some((e) => e.includes("missing non-empty primary key")));
  assert.ok(leakResult.errors.some((e) => e.includes("Forbidden secret/private table")));
  assert.ok(leakResult.errors.some((e) => e.includes("Forbidden secret or PII key in metadata")));
});
