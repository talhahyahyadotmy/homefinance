export type CalendarHorizon = 7 | 14 | 30 | 90;

export type CalendarDateStatus =
  | "unpaid_invoice"
  | "noncash_reminder"
  | "past_date"
  | "upcoming";

export type CalendarQuery = {
  days: CalendarHorizon;
  offset: number;
  limit: number;
};

export type CalendarSummary = {
  days: CalendarHorizon;
  confirmed: number;
  estimated: number;
  known: number;
  priorDateKnown: number;
  unknownCount: number;
  noncashReminderCount: number;
};

export type CalendarRow = {
  event_id: string;
  event_type: string;
  title: string;
  due_on: string;
  amount_sen: string | null;
  amount: number | null;
  is_estimate: boolean;
  date_status: CalendarDateStatus;
};

export type CalendarPage = {
  version: 1;
  asOf: string;
  until: string;
  days: CalendarHorizon;
  offset: number;
  limit: number;
  matchedCount: number;
  forecastComplete: boolean;
  summary: CalendarSummary;
  rows: CalendarRow[];
};

export const CALENDAR_HORIZONS: readonly CalendarHorizon[];
export const DEFAULT_CALENDAR_DAYS: 30;
export const DEFAULT_CALENDAR_LIMIT: 50;
export const MAX_CALENDAR_LIMIT: 100;
export const CALENDAR_DATE_STATUSES: readonly CalendarDateStatus[];

export function normalizeCalendarQuery(
  params?: Record<string, unknown> | null
): CalendarQuery;

export function buildCalendarHref(days: unknown, offset?: unknown): string;

export function parseCalendarPage(
  data: unknown,
  expectedDays: number
): CalendarPage | null;
