export const TARGET_FRESH_START = "2027-01-01";
export const OPENING_ENTITY_TYPES = Object.freeze(["commitment", "asset", "debt"]);
export const LEGACY_ARCHIVE_FORMATS = Object.freeze([
  "csv",
  "xlsx",
  "json",
  "zip",
  "pdf",
  "other",
]);

const SHA256_RE = /^[0-9a-f]{64}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const ALLOWED_ROOT_KEYS = new Set([
  "version",
  "target_fresh_start",
  "counts",
  "ready_for_opening_review",
]);

const ALLOWED_COUNT_KEYS = new Set([
  "active_commitments",
  "incomplete_commitments",
  "assets",
  "incomplete_assets",
  "opening_debts",
  "incomplete_debts",
  "total_incomplete",
  "legacy_archives",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(obj, allowed) {
  const keys = Object.keys(obj);
  if (keys.length !== allowed.size) return false;
  for (const key of keys) {
    if (!allowed.has(key)) return false;
  }
  return true;
}

function isNonNegSafeInt(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(ms)) return false;
  return new Date(ms).toISOString().slice(0, 10) === value;
}

/**
 * Strict 64-character lowercase hexadecimal SHA-256 validator (BR-043).
 * @param {unknown} value
 * @returns {value is string}
 */
export function isValidSha256(value) {
  return typeof value === "string" && SHA256_RE.test(value);
}

/**
 * Fail-closed validator for public.uat_opening_readiness_summary payloads
 * (BR-037, BR-038, BR-039, BR-043).
 * @param {unknown} data
 */
export function parseOpeningReadiness(data) {
  if (!isRecord(data) || !hasExactKeys(data, ALLOWED_ROOT_KEYS)) {
    return null;
  }

  if (data.version !== 1) {
    return null;
  }

  if (!isValidIsoDate(data.target_fresh_start)) {
    return null;
  }

  if (typeof data.ready_for_opening_review !== "boolean") {
    return null;
  }

  const rawCounts = data.counts;
  if (!isRecord(rawCounts) || !hasExactKeys(rawCounts, ALLOWED_COUNT_KEYS)) {
    return null;
  }

  const {
    active_commitments,
    incomplete_commitments,
    assets,
    incomplete_assets,
    opening_debts,
    incomplete_debts,
    total_incomplete,
    legacy_archives,
  } = rawCounts;

  if (
    !isNonNegSafeInt(active_commitments) ||
    !isNonNegSafeInt(incomplete_commitments) ||
    !isNonNegSafeInt(assets) ||
    !isNonNegSafeInt(incomplete_assets) ||
    !isNonNegSafeInt(opening_debts) ||
    !isNonNegSafeInt(incomplete_debts) ||
    !isNonNegSafeInt(total_incomplete) ||
    !isNonNegSafeInt(legacy_archives)
  ) {
    return null;
  }

  if (
    incomplete_commitments > active_commitments ||
    incomplete_assets > assets ||
    incomplete_debts > opening_debts
  ) {
    return null;
  }

  const computedIncomplete = incomplete_commitments + incomplete_assets + incomplete_debts;
  if (!Number.isSafeInteger(computedIncomplete) || total_incomplete !== computedIncomplete) {
    return null;
  }

  const totalOpeningRecords = active_commitments + assets + opening_debts;
  if (!Number.isSafeInteger(totalOpeningRecords)) {
    return null;
  }

  const expectedReady = total_incomplete === 0 && totalOpeningRecords > 0;
  if (data.ready_for_opening_review !== expectedReady) {
    return null;
  }

  return {
    version: 1,
    target_fresh_start: data.target_fresh_start,
    counts: {
      active_commitments: active_commitments === 0 ? 0 : active_commitments,
      incomplete_commitments: incomplete_commitments === 0 ? 0 : incomplete_commitments,
      assets: assets === 0 ? 0 : assets,
      incomplete_assets: incomplete_assets === 0 ? 0 : incomplete_assets,
      opening_debts: opening_debts === 0 ? 0 : opening_debts,
      incomplete_debts: incomplete_debts === 0 ? 0 : incomplete_debts,
      total_incomplete: total_incomplete === 0 ? 0 : total_incomplete,
      legacy_archives: legacy_archives === 0 ? 0 : legacy_archives,
    },
    ready_for_opening_review: data.ready_for_opening_review,
  };
}
