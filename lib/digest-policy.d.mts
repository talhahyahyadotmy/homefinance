export type DigestMinute = 0 | 15 | 30 | 45;
export type DigestTimezone = "Asia/Kuala_Lumpur";
export type DigestItemKind = "arrears" | "due_today" | "reminder";

export type DigestSchedule = {
  enabled: boolean;
  hour: number;
  minute: DigestMinute;
  timezone: DigestTimezone;
};

export type DigestScheduleInput = {
  enabled?: unknown;
  hour?: unknown;
  minute?: unknown;
  timezone?: unknown;
};

export type ReminderOffsetsValidationResult =
  | { ok: true; offsets: number[] }
  | { ok: false; error: string };

export type DigestScheduleValidationResult =
  | { ok: true; schedule: DigestSchedule }
  | { ok: false; error: string };

export type DigestPreviewItem = {
  title: string;
  category: string;
  due_on: string;
  days_until: number;
  kind: DigestItemKind;
};

export type DigestPreviewData = {
  version: 1;
  as_of: string;
  schedule: DigestSchedule;
  due_today_count: number;
  reminder_match_count: number;
  arrears_count: number;
  items: DigestPreviewItem[];
};

export const DEFAULT_DIGEST_HOUR: 20;
export const DEFAULT_DIGEST_MINUTE: 0;
export const DIGEST_TIMEZONE: DigestTimezone;
export const ALLOWED_DIGEST_MINUTES: readonly DigestMinute[];
export const MAX_REMINDERS_PER_COMMITMENT: 5;
export const MIN_REMINDER_DAYS: 0;
export const MAX_REMINDER_DAYS: 90;
export const DIGEST_ITEM_KINDS: readonly DigestItemKind[];

export function validateReminderOffsets(offsets: unknown): ReminderOffsetsValidationResult;
export function validateDigestSchedule(input: unknown): DigestScheduleValidationResult;
export function formatDigestTime(hour: number, minute: DigestMinute): string;
export function parseDigestPreview(data: unknown): DigestPreviewData | null;
