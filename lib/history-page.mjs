export const DEFAULT_HISTORY_LIMIT = 25;
export const MAX_HISTORY_LIMIT = 100;
export const HISTORY_SCOPES = Object.freeze(["active", "deleted"]);
export const HISTORY_KINDS = Object.freeze([
  "all",
  "commitment_payment",
  "expense",
  "income",
  "debt_repayment",
  "receivable_collection",
]);
export const TRANSACTION_KINDS = Object.freeze([
  "expense",
  "commitment_payment",
  "income",
  "borrowing",
  "debt_repayment",
  "transfer",
  "savings",
  "receivable_collection",
]);

const MAX_BILLS_QUERY_LENGTH = 120;
const BILL_FILTERS = Object.freeze(["all", "estimate", "paid", "partial", "unpaid"]);
const BILL_SORTS = Object.freeze(["due", "latest", "outstanding"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonNegSafeInt(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

const MAX_PG_INT4 = 2147483647;

function parseNonNegIntParam(value) {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 && value <= MAX_PG_INT4 ? value : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= MAX_PG_INT4 ? parsed : null;
  }
  return null;
}

function parseMoneyString(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(ms)) return false;
  return new Date(ms).toISOString().slice(0, 10) === value;
}

function isValidIsoTimestamp(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})$/.test(value)
  ) {
    return false;
  }
  if (!isValidIsoDate(value.slice(0, 10))) return false;
  const hours = Number(value.slice(11, 13));
  const minutes = Number(value.slice(14, 16));
  const seconds = Number(value.slice(17, 19));
  if (hours > 23 || minutes > 59 || seconds > 59) return false;
  return Number.isFinite(Date.parse(value));
}

/**
 * Normalize query parameters for public.uat_transactions_page.
 * @param {Record<string, unknown> | null | undefined} params
 */
export function normalizeHistoryQuery(params) {
  const raw = isRecord(params) ? params : {};
  const scope =
    typeof raw.scope === "string" && HISTORY_SCOPES.includes(raw.scope) ? raw.scope : "active";
  const kind =
    typeof raw.kind === "string" && HISTORY_KINDS.includes(raw.kind) ? raw.kind : "all";
  const parsedOffset = parseNonNegIntParam(raw.offset);
  const offset = parsedOffset ?? 0;
  const parsedLimit = parseNonNegIntParam(raw.limit);
  const limit =
    parsedLimit !== null && parsedLimit >= 1 && parsedLimit <= MAX_HISTORY_LIMIT
      ? parsedLimit
      : DEFAULT_HISTORY_LIMIT;
  return { scope, kind, offset, limit };
}

/**
 * Build a history-aware URL preserving non-default query parameters cleanly.
 * Supports both standalone history query params (scope, kind, offset, limit)
 * and multi-section dashboard params (q, filter, sort, activeOffset, deletedOffset, payOffset, binOffset).
 * @param {string} basePath
 * @param {Record<string, unknown> | null | undefined} params
 */
export function buildHistoryHref(basePath, params) {
  const cleanBase =
    typeof basePath === "string" && basePath.startsWith("/")
      ? basePath.split("?")[0].split("#")[0]
      : "/dashboard/transactions";
  const raw = isRecord(params) ? params : {};
  const normalized = normalizeHistoryQuery(raw);
  const sp = new URLSearchParams();

  if (typeof raw.q === "string") {
    const q = raw.q.trim().slice(0, MAX_BILLS_QUERY_LENGTH).trim();
    if (q !== "") sp.set("q", q);
  }
  if (typeof raw.filter === "string" && BILL_FILTERS.includes(raw.filter) && raw.filter !== "all") {
    sp.set("filter", raw.filter);
  }
  if (typeof raw.sort === "string" && BILL_SORTS.includes(raw.sort) && raw.sort !== "due") {
    sp.set("sort", raw.sort);
  }

  if (normalized.scope !== "active") sp.set("scope", normalized.scope);
  if (normalized.kind !== "all") sp.set("kind", normalized.kind);
  if (normalized.offset > 0) sp.set("offset", String(normalized.offset));
  if (raw.limit !== undefined && normalized.limit !== DEFAULT_HISTORY_LIMIT) {
    sp.set("limit", String(normalized.limit));
  }

  for (const key of ["activeOffset", "deletedOffset", "payOffset", "binOffset"]) {
    const val = parseNonNegIntParam(raw[key]);
    if (val !== null && val > 0) sp.set(key, String(val));
  }

  const queryString = sp.toString();
  return queryString ? `${cleanBase}?${queryString}` : cleanBase;
}

/**
 * Strictly validate and parse the JSON payload returned by public.uat_transactions_page.
 * Fails closed by returning null on any malformed, mismatched, or unsafe value.
 * @param {unknown} data
 * @param {string} [expectedScope]
 * @param {string} [expectedKind]
 */
export function parseHistoryPage(data, expectedScope, expectedKind) {
  if (!isRecord(data) || data.version !== 1) return null;

  if (typeof data.scope !== "string" || !HISTORY_SCOPES.includes(data.scope)) return null;
  if (expectedScope !== undefined) {
    if (typeof expectedScope !== "string" || !HISTORY_SCOPES.includes(expectedScope)) return null;
    if (data.scope !== expectedScope) return null;
  }

  if (typeof data.kind !== "string" || !HISTORY_KINDS.includes(data.kind)) return null;
  if (expectedKind !== undefined) {
    if (typeof expectedKind !== "string" || !HISTORY_KINDS.includes(expectedKind)) return null;
    if (data.kind !== expectedKind) return null;
  }

  const { offset, limit, total_count, rows } = data;
  if (
    !isNonNegSafeInt(offset) ||
    !isNonNegSafeInt(limit) ||
    limit < 1 ||
    limit > MAX_HISTORY_LIMIT ||
    !isNonNegSafeInt(total_count)
  ) {
    return null;
  }

  if (!Array.isArray(rows) || rows.length > limit || rows.length > total_count) {
    return null;
  }

  const seenIds = new Set();
  const parsedRows = [];

  for (const row of rows) {
    if (!isRecord(row)) return null;

    if (!isNonEmptyString(row.id) || seenIds.has(row.id)) return null;
    seenIds.add(row.id);

    if (typeof row.kind !== "string" || !TRANSACTION_KINDS.includes(row.kind)) return null;
    if (data.kind !== "all" && row.kind !== data.kind) return null;

    if (!isNonEmptyString(row.description)) return null;
    if (!isValidIsoDate(row.occurred_on)) return null;

    const amount = parseMoneyString(row.amount_sen);
    const personal = parseMoneyString(row.personal_sen);
    if (amount === null || personal === null) return null;

    if (!isNonNegSafeInt(row.revision)) return null;
    if (!isNonEmptyString(row.recorded_by)) return null;
    if (row.paid_by !== null && !isNonEmptyString(row.paid_by)) return null;
    if (typeof row.protected_link !== "boolean") return null;

    if (data.scope === "active") {
      if (row.deleted_at !== null || row.restore_expires_at !== null) return null;
    } else {
      if (!isValidIsoTimestamp(row.deleted_at) || !isValidIsoTimestamp(row.restore_expires_at)) {
        return null;
      }
      if (Date.parse(row.restore_expires_at) <= Date.parse(row.deleted_at)) {
        return null;
      }
    }

    parsedRows.push({
      id: row.id,
      kind: row.kind,
      description: row.description,
      occurred_on: row.occurred_on,
      amount_sen: row.amount_sen,
      personal_sen: row.personal_sen,
      amount,
      personal,
      revision: row.revision,
      recorded_by: row.recorded_by,
      paid_by: row.paid_by,
      deleted_at: row.deleted_at,
      protected_link: row.protected_link,
      restore_expires_at: row.restore_expires_at,
    });
  }

  return {
    version: 1,
    scope: data.scope,
    kind: data.kind,
    offset,
    limit,
    total_count,
    totalCount: total_count,
    rows: parsedRows,
  };
}
