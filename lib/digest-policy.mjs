export const DEFAULT_DIGEST_HOUR = 20;
export const DEFAULT_DIGEST_MINUTE = 0;
export const DIGEST_TIMEZONE = "Asia/Kuala_Lumpur";
export const ALLOWED_DIGEST_MINUTES = Object.freeze([0, 15, 30, 45]);
export const MAX_REMINDERS_PER_COMMITMENT = 5;
export const MIN_REMINDER_DAYS = 0;
export const MAX_REMINDER_DAYS = 90;
export const DIGEST_ITEM_KINDS = Object.freeze(["arrears", "due_today", "reminder"]);

const MAX_RAW_REMINDER_INPUT = 50;
const MAX_DIGEST_ITEMS = 100;
const MS_PER_DAY = 86_400_000;

const ALLOWED_PREVIEW_KEYS = new Set([
  "version",
  "as_of",
  "schedule",
  "due_today_count",
  "reminder_match_count",
  "arrears_count",
  "items",
]);

const ALLOWED_SCHEDULE_KEYS = new Set(["enabled", "hour", "minute", "timezone"]);

const ALLOWED_ITEM_KEYS = new Set(["title", "category", "due_on", "days_until", "kind"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyAllowedKeys(obj, allowed) {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) return false;
  }
  return true;
}

function isNonNegSafeInt(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(ms)) return false;
  return new Date(ms).toISOString().slice(0, 10) === value;
}

function diffIsoDays(targetIso, baseIso) {
  const targetMs = Date.parse(`${targetIso}T00:00:00Z`);
  const baseMs = Date.parse(`${baseIso}T00:00:00Z`);
  return Math.round((targetMs - baseMs) / MS_PER_DAY);
}

/**
 * Validate per-commitment reminder offsets (BR-004).
 * Accepts strict integers in 0..90, deduplicates and sorts ascending, max 5 offsets.
 * @param {unknown} offsets
 */
export function validateReminderOffsets(offsets) {
  if (!Array.isArray(offsets)) {
    return { ok: false, error: "Reminder offsets must be an array" };
  }
  if (offsets.length > MAX_RAW_REMINDER_INPUT) {
    return { ok: false, error: "Too many reminder offsets" };
  }

  const seen = new Set();
  for (const entry of offsets) {
    if (
      typeof entry !== "number" ||
      !Number.isInteger(entry) ||
      entry < MIN_REMINDER_DAYS ||
      entry > MAX_REMINDER_DAYS
    ) {
      return {
        ok: false,
        error: `Reminder offsets must be integers between ${MIN_REMINDER_DAYS} and ${MAX_REMINDER_DAYS}`,
      };
    }
    seen.add(entry === 0 ? 0 : entry);
  }

  const sorted = Array.from(seen).sort((a, b) => a - b);
  if (sorted.length > MAX_REMINDERS_PER_COMMITMENT) {
    return {
      ok: false,
      error: `At most ${MAX_REMINDERS_PER_COMMITMENT} reminders per commitment are allowed`,
    };
  }

  return { ok: true, offsets: sorted };
}

/**
 * Validate configurable in-app digest schedule (BR-022).
 * Strictly enforces Asia/Kuala_Lumpur, hour 0..23, minute in 0/15/30/45.
 * @param {unknown} input
 */
export function validateDigestSchedule(input) {
  if (!isRecord(input)) {
    return { ok: false, error: "Digest schedule must be an object" };
  }
  const { enabled, hour, minute, timezone } = input;
  if (typeof enabled !== "boolean") {
    return { ok: false, error: "Digest enabled flag must be a boolean" };
  }
  if (typeof hour !== "number" || !Number.isInteger(hour) || hour < 0 || hour > 23) {
    return { ok: false, error: "Digest hour must be an integer between 0 and 23" };
  }
  if (
    typeof minute !== "number" ||
    !Number.isInteger(minute) ||
    !ALLOWED_DIGEST_MINUTES.includes(minute)
  ) {
    return { ok: false, error: "Digest minute must be one of 0, 15, 30, or 45" };
  }
  if (timezone !== DIGEST_TIMEZONE) {
    return { ok: false, error: `Digest timezone must be ${DIGEST_TIMEZONE}` };
  }

  return {
    ok: true,
    schedule: {
      enabled,
      hour: hour === 0 ? 0 : hour,
      minute: minute === 0 ? 0 : minute,
      timezone: DIGEST_TIMEZONE,
    },
  };
}

/**
 * Format an Asia/Kuala_Lumpur digest time, e.g. "20:00 MYT (8:00 PM)".
 * @param {number} hour
 * @param {number} minute
 */
export function formatDigestTime(hour, minute) {
  if (
    typeof hour !== "number" ||
    !Number.isInteger(hour) ||
    hour < 0 ||
    hour > 23 ||
    typeof minute !== "number" ||
    !Number.isInteger(minute) ||
    !ALLOWED_DIGEST_MINUTES.includes(minute)
  ) {
    throw new RangeError("Invalid digest time");
  }
  const normalizedHour = hour === 0 ? 0 : hour;
  const normalizedMinute = minute === 0 ? 0 : minute;
  const hh24 = String(normalizedHour).padStart(2, "0");
  const mm = String(normalizedMinute).padStart(2, "0");
  const period = normalizedHour >= 12 ? "PM" : "AM";
  const h12 = normalizedHour % 12 === 0 ? 12 : normalizedHour % 12;
  return `${hh24}:${mm} MYT (${h12}:${mm} ${period})`;
}

/**
 * Fail-closed parser for public.uat_daily_digest_preview payloads (BR-022 & BR-036).
 * Rejects malformed values, broken date math, invalid kinds, or unexpected sensitive keys.
 * @param {unknown} data
 */
export function parseDigestPreview(data) {
  if (!isRecord(data) || !hasOnlyAllowedKeys(data, ALLOWED_PREVIEW_KEYS)) {
    return null;
  }
  if (data.version !== 1 || !isValidIsoDate(data.as_of)) {
    return null;
  }

  if (!isRecord(data.schedule) || !hasOnlyAllowedKeys(data.schedule, ALLOWED_SCHEDULE_KEYS)) {
    return null;
  }
  const scheduleResult = validateDigestSchedule(data.schedule);
  if (!scheduleResult.ok) {
    return null;
  }

  const { due_today_count, reminder_match_count, arrears_count, items } = data;
  if (
    !isNonNegSafeInt(due_today_count) ||
    !isNonNegSafeInt(reminder_match_count) ||
    !isNonNegSafeInt(arrears_count)
  ) {
    return null;
  }

  if (!Array.isArray(items) || items.length > MAX_DIGEST_ITEMS) {
    return null;
  }

  const parsedItems = [];
  let arrearsSeen = 0;
  let dueTodaySeen = 0;
  let reminderSeen = 0;

  for (const item of items) {
    if (!isRecord(item) || !hasOnlyAllowedKeys(item, ALLOWED_ITEM_KEYS)) {
      return null;
    }
    if (
      typeof item.title !== "string" ||
      item.title.trim().length === 0 ||
      item.title.length > 200
    ) {
      return null;
    }
    if (
      typeof item.category !== "string" ||
      item.category.trim().length === 0 ||
      item.category.length > 120
    ) {
      return null;
    }
    if (!isValidIsoDate(item.due_on)) {
      return null;
    }
    if (typeof item.days_until !== "number" || !Number.isSafeInteger(item.days_until)) {
      return null;
    }
    if (diffIsoDays(item.due_on, data.as_of) !== item.days_until) {
      return null;
    }
    if (typeof item.kind !== "string" || !DIGEST_ITEM_KINDS.includes(item.kind)) {
      return null;
    }

    if (item.kind === "arrears") {
      if (item.days_until >= 0) return null;
      arrearsSeen += 1;
    } else if (item.kind === "due_today") {
      if (item.days_until !== 0) return null;
      dueTodaySeen += 1;
    } else if (item.kind === "reminder") {
      if (item.days_until <= 0 || item.days_until > MAX_REMINDER_DAYS) return null;
      reminderSeen += 1;
    }

    parsedItems.push({
      title: item.title,
      category: item.category,
      due_on: item.due_on,
      days_until: item.days_until === 0 ? 0 : item.days_until,
      kind: item.kind,
    });
  }

  if (
    arrearsSeen > arrears_count ||
    dueTodaySeen > due_today_count ||
    reminderSeen > reminder_match_count
  ) {
    return null;
  }

  return {
    version: 1,
    as_of: data.as_of,
    schedule: scheduleResult.schedule,
    due_today_count,
    reminder_match_count,
    arrears_count,
    items: parsedItems,
  };
}
