import type { CalendarRow } from "./calendar-page.mjs";

export type DebtCalendarInput = {
  id: string;
  name: string;
  due_day: number | null;
  opening_on?: string | null;
  remaining_principal_sen: number | string | null;
  monthly_installment_sen?: number | string | null;
  debt_category?: string | null;
};

export function buildDebtCalendarRows(params: {
  debts: readonly DebtCalendarInput[];
  settledByMonth: ReadonlySet<string>;
  asOf: string;
  until: string;
}): CalendarRow[];
