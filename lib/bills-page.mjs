const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const MAX_QUERY_LENGTH = 120;
const BILL_STATUSES = ["estimate", "paid", "partial", "unpaid"];
const BILL_FILTERS = ["all", ...BILL_STATUSES];
const BILL_SORTS = ["due", "latest", "outstanding"];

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
  return Number.isSafeInteger(parsed) ? parsed : null;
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

function safeAdd(a, b) {
  const sum = a + b;
  return Number.isSafeInteger(sum) ? sum : null;
}

/**
 * Normalize URL search parameters for public.uat_bills_page.
 * @param {Record<string, unknown> | null | undefined} params
 */
export function normalizeBillsQuery(params) {
  const raw = isRecord(params) ? params : {};
  const q = typeof raw.q === "string" ? raw.q.trim().slice(0, MAX_QUERY_LENGTH).trim() : "";
  const filter = typeof raw.filter === "string" && BILL_FILTERS.includes(raw.filter) ? raw.filter : "all";
  const sort = typeof raw.sort === "string" && BILL_SORTS.includes(raw.sort) ? raw.sort : "due";
  const parsedOffset = parseNonNegIntParam(raw.offset);
  const offset = parsedOffset ?? 0;
  const parsedLimit = parseNonNegIntParam(raw.limit);
  const limit = parsedLimit !== null && parsedLimit >= 1 && parsedLimit <= MAX_LIMIT ? parsedLimit : DEFAULT_LIMIT;
  return { q, filter, sort, offset, limit };
}

/**
 * Build a /dashboard/uat URL preserving non-default q, filter, sort, and offset (omitting offset when 0).
 * @param {Record<string, unknown> | null | undefined} params
 */
export function buildBillsHref(params) {
  const { q, filter, sort, offset } = normalizeBillsQuery(params);
  const sp = new URLSearchParams();
  if (q !== "") sp.set("q", q);
  if (filter !== "all") sp.set("filter", filter);
  if (sort !== "due") sp.set("sort", sort);
  if (offset > 0) sp.set("offset", String(offset));
  const queryString = sp.toString();
  return queryString ? `/dashboard/uat?${queryString}` : "/dashboard/uat";
}

/**
 * Strictly validate and parse the JSON payload returned by public.uat_bills_page.
 * Fails closed by returning null on any malformed or unsafe value.
 * @param {unknown} data
 */
export function parseBillsPage(data) {
  if (!isRecord(data) || data.version !== 1) return null;

  const { offset, limit, total_count, matched_count, totals, rows } = data;
  if (
    !isNonNegSafeInt(offset) ||
    !isNonNegSafeInt(limit) ||
    limit < 1 ||
    limit > MAX_LIMIT ||
    !isNonNegSafeInt(total_count) ||
    !isNonNegSafeInt(matched_count) ||
    matched_count > total_count
  ) {
    return null;
  }

  if (!isRecord(totals)) return null;
  const amount = parseMoneyString(totals.amount_sen);
  const paid = parseMoneyString(totals.paid_sen);
  const outstanding = parseMoneyString(totals.outstanding_sen);
  const confirmedOutstanding = parseMoneyString(totals.confirmed_outstanding_sen);
  const estimatedOutstanding = parseMoneyString(totals.estimated_outstanding_sen);
  const excessCount = totals.excess_count;

  if (
    amount === null ||
    paid === null ||
    outstanding === null ||
    confirmedOutstanding === null ||
    estimatedOutstanding === null ||
    !isNonNegSafeInt(excessCount) ||
    safeAdd(confirmedOutstanding, estimatedOutstanding) !== outstanding
  ) {
    return null;
  }

  if (!Array.isArray(rows) || rows.length > limit || rows.length > matched_count) {
    return null;
  }

  const seenIds = new Set();
  const parsedRows = [];

  for (const row of rows) {
    if (!isRecord(row)) return null;
    if (
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.commitment_id) ||
      !isNonEmptyString(row.name)
    ) {
      return null;
    }
    if (seenIds.has(row.id)) return null;
    seenIds.add(row.id);

    if (
      typeof row.priority !== "number" ||
      !Number.isInteger(row.priority) ||
      row.priority < 1 ||
      row.priority > 4
    ) {
      return null;
    }

    if (!isValidIsoDate(row.period_start) || !isValidIsoDate(row.due_on)) {
      return null;
    }

    const rowAmount = parseMoneyString(row.amount_sen);
    const rowPaid = parseMoneyString(row.paid_sen);
    const rowOutstanding = parseMoneyString(row.outstanding_sen);
    if (rowAmount === null || rowPaid === null || rowOutstanding === null) {
      return null;
    }

    if (typeof row.is_estimate !== "boolean" || typeof row.expected_debit !== "boolean") {
      return null;
    }

    if (typeof row.status !== "string" || !BILL_STATUSES.includes(row.status)) {
      return null;
    }

    parsedRows.push({
      id: row.id,
      commitment_id: row.commitment_id,
      name: row.name,
      priority: row.priority,
      period_start: row.period_start,
      due_on: row.due_on,
      amount_sen: row.amount_sen,
      paid_sen: row.paid_sen,
      outstanding_sen: row.outstanding_sen,
      amount: rowAmount,
      paid: rowPaid,
      outstanding: rowOutstanding,
      is_estimate: row.is_estimate,
      expected_debit: row.expected_debit,
      status: row.status,
    });
  }

  return {
    version: 1,
    offset,
    limit,
    total_count,
    matched_count,
    totalCount: total_count,
    matchedCount: matched_count,
    totals: {
      amount_sen: totals.amount_sen,
      paid_sen: totals.paid_sen,
      outstanding_sen: totals.outstanding_sen,
      confirmed_outstanding_sen: totals.confirmed_outstanding_sen,
      estimated_outstanding_sen: totals.estimated_outstanding_sen,
      excess_count: excessCount,
      amount,
      paid,
      outstanding,
      confirmedOutstanding,
      estimatedOutstanding,
      excessCount,
    },
    rows: parsedRows,
  };
}
