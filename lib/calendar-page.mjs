export const CALENDAR_HORIZONS = Object.freeze([7, 14, 30, 90]);
export const DEFAULT_CALENDAR_DAYS = 30;
export const DEFAULT_CALENDAR_LIMIT = 50;
export const MAX_CALENDAR_LIMIT = 100;
export const CALENDAR_DATE_STATUSES = Object.freeze([
  "unpaid_invoice",
  "noncash_reminder",
  "past_date",
  "upcoming",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const ts = Date.parse(value + "T00:00:00Z");
  if (!Number.isFinite(ts)) {
    return false;
  }
  return new Date(ts).toISOString().slice(0, 10) === value;
}

function addDaysIso(isoDate, deltaDays) {
  const dt = new Date(isoDate + "T00:00:00Z");
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function parseMoneyString(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function parseNonNegativeSafeInt(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

const MAX_PG_INT4 = 2147483647;

function parseQueryDigits(value) {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 && value <= MAX_PG_INT4 ? value : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const n = Number(value);
    return Number.isSafeInteger(n) && n >= 0 && n <= MAX_PG_INT4 ? n : null;
  }
  return null;
}

/**
 * Normalize query parameters for the paginated calendar page.
 * @param {Record<string, unknown> | null | undefined} params
 */
export function normalizeCalendarQuery(params) {
  const input = isRecord(params) ? params : {};
  const rawDays = parseQueryDigits(input.days);
  const days =
    rawDays !== null && CALENDAR_HORIZONS.includes(rawDays)
      ? rawDays
      : DEFAULT_CALENDAR_DAYS;
  const rawOffset = parseQueryDigits(input.offset);
  const offset = rawOffset !== null ? rawOffset : 0;
  const rawLimit = parseQueryDigits(input.limit);
  const limit =
    rawLimit !== null && rawLimit >= 1 && rawLimit <= MAX_CALENDAR_LIMIT
      ? rawLimit
      : DEFAULT_CALENDAR_LIMIT;
  return { days, offset, limit };
}

/**
 * Build a calendar URL preserving normalized horizon and optional non-zero offset.
 * @param {unknown} days
 * @param {unknown} [offset=0]
 */
export function buildCalendarHref(days, offset = 0) {
  const q = normalizeCalendarQuery({ days, offset });
  return q.offset > 0
    ? `/dashboard/calendar?days=${q.days}&offset=${q.offset}`
    : `/dashboard/calendar?days=${q.days}`;
}

/**
 * Strictly validate and parse the JSON response returned by public.uat_calendar_page(...).
 * Fails closed by returning null on any malformed or inconsistent payload.
 * @param {unknown} data
 * @param {number} expectedDays
 */
export function parseCalendarPage(data, expectedDays) {
  if (
    !isRecord(data) ||
    data.version !== 1 ||
    !CALENDAR_HORIZONS.includes(expectedDays) ||
    data.days !== expectedDays ||
    !isIsoDate(data.as_of) ||
    !isIsoDate(data.until) ||
    data.until !== addDaysIso(data.as_of, expectedDays - 1) ||
    typeof data.forecast_complete !== "boolean"
  ) {
    return null;
  }

  const offset = parseNonNegativeSafeInt(data.offset);
  const limit = parseNonNegativeSafeInt(data.limit);
  const matchedCount = parseNonNegativeSafeInt(data.matched_count);
  if (
    offset === null ||
    limit === null ||
    limit < 1 ||
    limit > MAX_CALENDAR_LIMIT ||
    matchedCount === null
  ) {
    return null;
  }

  const rawSummary = data.summary;
  if (!isRecord(rawSummary) || rawSummary.days !== expectedDays) {
    return null;
  }

  const confirmed = parseMoneyString(rawSummary.confirmed_sen);
  const estimated = parseMoneyString(rawSummary.estimated_sen);
  const priorDateKnown = parseMoneyString(rawSummary.prior_date_known_sen);
  const unknownCount = parseNonNegativeSafeInt(rawSummary.unknown_count);
  const noncashReminderCount = parseNonNegativeSafeInt(
    rawSummary.noncash_reminder_count
  );
  if (
    confirmed === null ||
    estimated === null ||
    priorDateKnown === null ||
    unknownCount === null ||
    noncashReminderCount === null
  ) {
    return null;
  }

  const known = confirmed + estimated;
  if (!Number.isSafeInteger(known) || priorDateKnown > known) {
    return null;
  }

  if (
    !Array.isArray(data.rows) ||
    data.rows.length > limit ||
    data.rows.length > matchedCount ||
    (offset >= matchedCount && data.rows.length > 0)
  ) {
    return null;
  }

  const seenIds = new Set();
  const rows = [];
  for (const rawRow of data.rows) {
    if (!isRecord(rawRow)) {
      return null;
    }
    if (
      typeof rawRow.event_id !== "string" ||
      rawRow.event_id.length === 0 ||
      seenIds.has(rawRow.event_id)
    ) {
      return null;
    }
    if (
      typeof rawRow.event_type !== "string" ||
      rawRow.event_type.trim().length === 0 ||
      typeof rawRow.title !== "string" ||
      rawRow.title.trim().length === 0
    ) {
      return null;
    }
    if (!isIsoDate(rawRow.due_on) || rawRow.due_on > data.until) {
      return null;
    }
    if (
      typeof rawRow.is_estimate !== "boolean" ||
      !CALENDAR_DATE_STATUSES.includes(rawRow.date_status)
    ) {
      return null;
    }

    let amount = null;
    if (rawRow.amount_sen !== null) {
      amount = parseMoneyString(rawRow.amount_sen);
      if (amount === null) {
        return null;
      }
    }

    seenIds.add(rawRow.event_id);
    rows.push({
      event_id: rawRow.event_id,
      event_type: rawRow.event_type,
      title: rawRow.title,
      due_on: rawRow.due_on,
      amount_sen: rawRow.amount_sen,
      amount,
      is_estimate: rawRow.is_estimate,
      date_status: rawRow.date_status,
    });
  }

  return {
    version: 1,
    asOf: data.as_of,
    until: data.until,
    days: data.days,
    offset,
    limit,
    matchedCount,
    forecastComplete: data.forecast_complete,
    summary: {
      days: rawSummary.days,
      confirmed,
      estimated,
      known,
      priorDateKnown,
      unknownCount,
      noncashReminderCount,
    },
    rows,
  };
}
