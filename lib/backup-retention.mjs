// Pure W5 backup retention, 80% storage alert, v1/v2 encrypted envelope decryption,
// and in-memory snapshot referential integrity verification.
// Browser- and Node 22+-compatible (Web Crypto API only, no node:* imports).

export const MONTHLY_RETENTION_COPIES = 12;
export const STORAGE_ALERT_PERCENT = 80;
export const TARGET_RPO_HOURS = 24;
export const TARGET_RTO_HOURS = 4;

export const BACKUP_SNAPSHOT_V1_FORMAT = "zaimu-uat-financial-snapshot-v1";
export const BACKUP_SNAPSHOT_V2_FORMAT = "zaimu-uat-financial-snapshot-v2";

export const V1_SNAPSHOT_TABLES = Object.freeze([
  "categories",
  "commitments",
  "commitment_instances",
  "funding_sources",
  "transactions",
  "payment_allocations",
  "contributions",
  "audit_logs",
  "debt_accounts",
  "debt_settlements",
  "assets",
  "maintenance_services",
  "maintenance_items",
  "shopping_lists",
  "shopping_items",
]);

export const V2_SNAPSHOT_TABLES = Object.freeze([
  ...V1_SNAPSHOT_TABLES,
  "debt_statement_reconciliations",
  "commitment_reminders",
  "household_digest_settings",
  "backup_runs",
  "legacy_archives",
]);

export const FORBIDDEN_SNAPSHOT_TABLES = Object.freeze([
  "initial_access",
  "household_invitations",
  "payment_notifications",
  "profiles",
  "household_members",
  "users",
  "identities",
]);

const FORBIDDEN_METADATA_KEYS = new Set([
  "email",
  "emails",
  "token",
  "access_token",
  "refresh_token",
  "secret",
  "password",
  "passphrase",
  "initial_access",
]);

const TABLE_PRIMARY_KEYS = {
  categories: ["id"],
  commitments: ["id"],
  commitment_instances: ["id"],
  funding_sources: ["id"],
  transactions: ["id"],
  payment_allocations: ["household_id", "transaction_id", "commitment_instance_id"],
  contributions: ["household_id", "transaction_id", "funding_source_id"],
  audit_logs: ["id"],
  debt_accounts: ["id"],
  debt_settlements: ["household_id", "transaction_id"],
  assets: ["id"],
  maintenance_services: ["id"],
  maintenance_items: ["id"],
  shopping_lists: ["id"],
  shopping_items: ["id"],
  commitment_reminders: ["id"],
  household_digest_settings: ["household_id"],
  backup_runs: ["id"],
};

const FOREIGN_KEY_RULES = [
  { table: "commitments", column: "category_id", target: "categories", nullable: false },
  { table: "commitment_instances", column: "commitment_id", target: "commitments", nullable: false },
  { table: "transactions", column: "category_id", target: "categories", nullable: true },
  { table: "payment_allocations", column: "transaction_id", target: "transactions", nullable: false },
  { table: "payment_allocations", column: "commitment_instance_id", target: "commitment_instances", nullable: false },
  { table: "contributions", column: "transaction_id", target: "transactions", nullable: false },
  { table: "contributions", column: "funding_source_id", target: "funding_sources", nullable: false },
  { table: "debt_settlements", column: "debt_id", target: "debt_accounts", nullable: false },
  { table: "debt_settlements", column: "transaction_id", target: "transactions", nullable: false },
  { table: "maintenance_services", column: "asset_id", target: "assets", nullable: false },
  { table: "maintenance_services", column: "transaction_id", target: "transactions", nullable: true },
  { table: "maintenance_items", column: "service_id", target: "maintenance_services", nullable: false },
  { table: "shopping_lists", column: "transaction_id", target: "transactions", nullable: true },
  { table: "shopping_items", column: "list_id", target: "shopping_lists", nullable: false },
  { table: "commitment_reminders", column: "commitment_id", target: "commitments", nullable: false },
];

const ENVELOPE_FORMAT = "zaimu-encrypted-uat-v1";
const KDF_ITERATIONS = 600000;
const MAX_ENVELOPE_CHARS = 21000000;
const MAX_CIPHERTEXT_BYTES = 15000016;
const textEncoder = new TextEncoder();
const envelopeAad = textEncoder.encode(ENVELOPE_FORMAT);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function toBigIntStrict(value, { allowZero }) {
  if (typeof value === "bigint") {
    if (allowZero ? value < 0n : value <= 0n) {
      throw new RangeError("Invalid byte count");
    }
    return value;
  }
  if (typeof value === "number" && Number.isSafeInteger(value)) {
    if (allowZero ? value < 0 : value <= 0) {
      throw new RangeError("Invalid byte count");
    }
    return BigInt(value);
  }
  throw new RangeError("Byte count must be a safe integer or BigInt");
}

/**
 * Exact BigInt evaluation of the 80% backup storage alert threshold.
 * Fails closed (throws RangeError) on invalid, negative, or zero quota inputs.
 * @param {number | bigint} usedBytes
 * @param {number | bigint} quotaBytes
 */
export function evaluateStorageAlert(usedBytes, quotaBytes) {
  const used = toBigIntStrict(usedBytes, { allowZero: true });
  const quota = toBigIntStrict(quotaBytes, { allowZero: false });
  const alert80 = used * 100n >= quota * BigInt(STORAGE_ALERT_PERCENT);
  // Truncate to tenths of a percent with BigInt so 79.99% never rounds up to 80.0%.
  const tenths = (used * 1000n) / quota;
  const percent = Number(tenths) / 10;
  return {
    usedBytes: used,
    quotaBytes: quota,
    percent,
    alert80,
  };
}

function parseTimestampMs(raw) {
  if (typeof raw !== "string" || raw.trim().length === 0) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

function readTriggerKind(backup) {
  return backup.triggerKind ?? backup.trigger_kind;
}

function readCreatedAt(backup) {
  return backup.createdAt ?? backup.created_at;
}

/**
 * Plans 12-month backup retention under Zaimu's safety invariants:
 * - If currentJobSucceeded is not strictly true, NEVER prune any prior backup.
 * - Keeps newest 12 verified monthly backups + all manual / manual_pre_change backups.
 * - Excess verified monthly backups (>12) require explicitPurgeApproved === true before pruning.
 * @param {Array<Record<string, unknown>>} backups
 * @param {{ currentJobSucceeded?: boolean; explicitPurgeApproved?: boolean }} [options]
 */
export function planMonthlyRetention(backups, options = {}) {
  if (!Array.isArray(backups)) {
    throw new TypeError("backups must be an array");
  }
  const currentJobSucceeded = isPlainObject(options) && options.currentJobSucceeded === true;
  const explicitPurgeApproved = isPlainObject(options) && options.explicitPurgeApproved === true;

  for (const entry of backups) {
    if (!isPlainObject(entry) || !isNonEmptyString(entry.id)) {
      throw new TypeError("Each backup record must be an object with a non-empty id");
    }
  }

  const verifiedMonthly = backups
    .filter((entry) => readTriggerKind(entry) === "monthly" && entry.status === "verified")
    .slice()
    .sort((a, b) => {
      const diff = parseTimestampMs(readCreatedAt(b)) - parseTimestampMs(readCreatedAt(a));
      if (diff !== 0) return diff;
      return String(b.id).localeCompare(String(a.id));
    });

  if (!currentJobSucceeded) {
    return {
      retentionLimit: MONTHLY_RETENTION_COPIES,
      preservedOnFailure: true,
      requiresApproval: false,
      verifiedMonthlyCount: verifiedMonthly.length,
      toKeep: [...backups],
      eligibleForPurge: [],
      toPrune: [],
    };
  }

  const excessMonthly = verifiedMonthly.slice(MONTHLY_RETENTION_COPIES);
  if (excessMonthly.length === 0) {
    return {
      retentionLimit: MONTHLY_RETENTION_COPIES,
      preservedOnFailure: false,
      requiresApproval: false,
      verifiedMonthlyCount: verifiedMonthly.length,
      toKeep: [...backups],
      eligibleForPurge: [],
      toPrune: [],
    };
  }

  if (!explicitPurgeApproved) {
    return {
      retentionLimit: MONTHLY_RETENTION_COPIES,
      preservedOnFailure: false,
      requiresApproval: true,
      verifiedMonthlyCount: verifiedMonthly.length,
      toKeep: [...backups],
      eligibleForPurge: excessMonthly,
      toPrune: [],
    };
  }

  const pruneSet = new Set(excessMonthly);
  const toKeep = backups.filter((entry) => !pruneSet.has(entry));
  return {
    retentionLimit: MONTHLY_RETENTION_COPIES,
    preservedOnFailure: false,
    requiresApproval: false,
    verifiedMonthlyCount: verifiedMonthly.length,
    toKeep,
    eligibleForPurge: excessMonthly,
    toPrune: excessMonthly,
  };
}

/**
 * Validates a v1 or v2 Zaimu backup snapshot object in memory:
 * structure, required/forbidden tables, household_id consistency, non-empty unique PKs,
 * and cross-table referential integrity (foreign keys).
 * @param {unknown} snapshot
 */
export function verifyBackupSnapshotIntegrity(snapshot) {
  /** @type {string[]} */
  const errors = [];
  /** @type {Record<string, number>} */
  const tableCounts = {};
  let totalRows = 0;

  if (!isPlainObject(snapshot)) {
    return {
      ok: false,
      format: null,
      tableCounts,
      totalRows,
      errors: ["Snapshot must be a JSON object"],
    };
  }

  const format = typeof snapshot.format === "string" ? snapshot.format : null;
  const isV1 = format === BACKUP_SNAPSHOT_V1_FORMAT;
  const isV2 = format === BACKUP_SNAPSHOT_V2_FORMAT;
  if (!isV1 && !isV2) {
    errors.push(`Unsupported snapshot format: ${String(snapshot.format)}`);
  }

  if (snapshot.currency !== "MYR") {
    errors.push(`Unsupported snapshot currency: ${String(snapshot.currency)}`);
  }

  if (!isNonEmptyString(snapshot.created_at)) {
    errors.push("Missing snapshot created_at timestamp");
  }

  const householdId = isNonEmptyString(snapshot.household_id) ? snapshot.household_id : null;
  if (!householdId) {
    errors.push("Missing snapshot household_id");
  }

  if (isV2) {
    const policy = snapshot.retention_policy;
    if (!isPlainObject(policy)) {
      errors.push("Missing v2 retention_policy object");
    } else {
      if (policy.monthly_copies !== MONTHLY_RETENTION_COPIES) {
        errors.push(`Expected retention_policy.monthly_copies = ${MONTHLY_RETENTION_COPIES}`);
      }
      if (policy.storage_alert_percent !== STORAGE_ALERT_PERCENT) {
        errors.push(`Expected retention_policy.storage_alert_percent = ${STORAGE_ALERT_PERCENT}`);
      }
      if (policy.preserve_on_failure !== true) {
        errors.push("Expected retention_policy.preserve_on_failure = true");
      }
      if (policy.permanent_purge_requires_approval !== true) {
        errors.push("Expected retention_policy.permanent_purge_requires_approval = true");
      }
      if (policy.target_rpo_hours !== TARGET_RPO_HOURS) {
        errors.push(`Expected retention_policy.target_rpo_hours = ${TARGET_RPO_HOURS}`);
      }
      if (policy.target_rto_hours !== TARGET_RTO_HOURS) {
        errors.push(`Expected retention_policy.target_rto_hours = ${TARGET_RTO_HOURS}`);
      }
    }

    const metadata = snapshot.metadata;
    if (!isPlainObject(metadata)) {
      errors.push("Missing v2 metadata object");
    } else {
      for (const key of Object.keys(metadata)) {
        if (FORBIDDEN_METADATA_KEYS.has(key.toLowerCase())) {
          errors.push(`Forbidden secret or PII key in metadata: ${key}`);
        }
      }
    }
  }

  if (!isPlainObject(snapshot.tables)) {
    errors.push("Missing snapshot tables object");
    return {
      ok: false,
      format,
      tableCounts,
      totalRows,
      errors,
    };
  }

  const expectedTables = isV2 ? V2_SNAPSHOT_TABLES : V1_SNAPSHOT_TABLES;
  const expectedSet = new Set(expectedTables);
  const forbiddenSet = new Set(FORBIDDEN_SNAPSHOT_TABLES);

  for (const tableName of Object.keys(snapshot.tables)) {
    if (forbiddenSet.has(tableName)) {
      errors.push(`Forbidden secret/private table included: ${tableName}`);
    } else if (!expectedSet.has(tableName)) {
      errors.push(`Unexpected table in snapshot: ${tableName}`);
    }
  }

  /** @type {Map<string, Set<string>>} */
  const idIndexByTable = new Map();

  for (const tableName of expectedTables) {
    const rows = snapshot.tables[tableName];
    if (!Array.isArray(rows)) {
      errors.push(`Missing or non-array table: ${tableName}`);
      continue;
    }

    tableCounts[tableName] = rows.length;
    totalRows += rows.length;

    const pkColumns = TABLE_PRIMARY_KEYS[tableName] ?? ["id"];
    const seenPrimaryKeys = new Set();
    const idSet = new Set();

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!isPlainObject(row)) {
        errors.push(`${tableName}[${i}] is not an object`);
        continue;
      }

      if (!isNonEmptyString(row.household_id)) {
        errors.push(`${tableName}[${i}] missing household_id`);
      } else if (householdId && row.household_id !== householdId) {
        errors.push(`${tableName}[${i}] household_id mismatch`);
      }

      const pkParts = [];
      let pkValid = true;
      for (const pkCol of pkColumns) {
        if (!isNonEmptyString(row[pkCol])) {
          errors.push(`${tableName}[${i}] missing non-empty primary key column ${pkCol}`);
          pkValid = false;
        } else {
          pkParts.push(row[pkCol].trim());
        }
      }

      if (pkValid) {
        const compositeKey = pkParts.join("\u001f");
        if (seenPrimaryKeys.has(compositeKey)) {
          errors.push(`${tableName}[${i}] duplicate primary key`);
        } else {
          seenPrimaryKeys.add(compositeKey);
        }
      }

      if (pkColumns.length === 1 && pkColumns[0] === "id" && isNonEmptyString(row.id)) {
        idSet.add(row.id.trim());
      }
    }

    idIndexByTable.set(tableName, idSet);
  }

  for (const rule of FOREIGN_KEY_RULES) {
    if (!expectedSet.has(rule.table)) continue;
    const rows = snapshot.tables[rule.table];
    const targetIds = idIndexByTable.get(rule.target);
    if (!Array.isArray(rows) || !targetIds) continue;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!isPlainObject(row)) continue;
      const value = row[rule.column];
      if (value === null || value === undefined) {
        if (!rule.nullable) {
          errors.push(`${rule.table}[${i}].${rule.column} is required`);
        }
        continue;
      }
      if (!isNonEmptyString(value)) {
        errors.push(`${rule.table}[${i}].${rule.column} must be a non-empty ID`);
        continue;
      }
      if (!targetIds.has(value.trim())) {
        errors.push(
          `Orphan reference: ${rule.table}[${i}].${rule.column} (${value}) not found in ${rule.target}`
        );
      }
    }
  }

  return {
    ok: errors.length === 0,
    format,
    tableCounts,
    totalRows,
    errors,
  };
}

function decodeBase64(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/**
 * Decrypts a Zaimu encrypted backup envelope (PBKDF2-SHA256 600k + AES-256-GCM)
 * locally using Web Crypto and returns the parsed v1 or v2 snapshot object.
 * @param {string} envelope
 * @param {string} passphrase
 */
export async function decryptBackupEnvelope(envelope, passphrase) {
  if (typeof passphrase !== "string" || passphrase.length < 16 || passphrase.length > 256) {
    throw new Error("Use a passphrase of 16–256 characters.");
  }
  if (typeof envelope !== "string" || envelope.length > MAX_ENVELOPE_CHARS) {
    throw new Error("File too large.");
  }
  const parsedEnvelope = JSON.parse(envelope);
  if (
    !isPlainObject(parsedEnvelope) ||
    parsedEnvelope.format !== ENVELOPE_FORMAT ||
    parsedEnvelope.kdf !== "PBKDF2-SHA256" ||
    parsedEnvelope.iterations !== KDF_ITERATIONS ||
    parsedEnvelope.cipher !== "AES-256-GCM" ||
    typeof parsedEnvelope.salt !== "string" ||
    typeof parsedEnvelope.iv !== "string" ||
    typeof parsedEnvelope.ciphertext !== "string"
  ) {
    throw new Error("Unsupported backup format.");
  }

  const salt = decodeBase64(parsedEnvelope.salt);
  const iv = decodeBase64(parsedEnvelope.iv);
  const ciphertext = decodeBase64(parsedEnvelope.ciphertext);
  if (
    salt.length !== 16 ||
    iv.length !== 12 ||
    ciphertext.length < 16 ||
    ciphertext.length > MAX_CIPHERTEXT_BYTES
  ) {
    throw new Error("Invalid backup.");
  }

  const material = await crypto.subtle.importKey(
    "raw",
    textEncoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: KDF_ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const plainBytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: envelopeAad },
    key,
    ciphertext
  );
  const snapshot = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plainBytes));
  if (!isPlainObject(snapshot)) {
    throw new Error("Invalid snapshot.");
  }
  return snapshot;
}
