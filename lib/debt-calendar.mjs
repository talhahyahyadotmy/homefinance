/**
 * Pure helper that projects active payable Debt & PayLater due dates
 * into CalendarRow-compatible events across any Kalendar horizon (7/14/30/90 days).
 *
 * Rules:
 * - Respects `opening_on`: a due date earlier than `opening_on` is never flagged as overdue.
 * - Skips any month already settled in `debt_settlements` (`settledByMonth` has `${debtId}:${YYYY-MM}`).
 * - Clamps `due_day` safely to the target month's last day (e.g. 31 -> 28 in Feb).
 * - Only includes past-due dates from the current month (`asOf.slice(0, 7)`) or upcoming dates <= `until`.
 */
export function buildDebtCalendarRows({ debts, settledByMonth, asOf, until }) {
  if (!Array.isArray(debts) || !asOf || !until) return [];

  const startYm = asOf.slice(0, 7);
  const endYm = until.slice(0, 7);
  const [startYr, startMo] = startYm.split("-").map(Number);
  const [endYr, endMo] = endYm.split("-").map(Number);
  if (!Number.isInteger(startYr) || !Number.isInteger(startMo) || !Number.isInteger(endYr) || !Number.isInteger(endMo)) {
    return [];
  }

  const months = [];
  let y = startYr;
  let m = startMo;
  while (y < endYr || (y === endYr && m <= endMo)) {
    months.push({ y, m, ym: `${y}-${String(m).padStart(2, "0")}`, days: new Date(Date.UTC(y, m, 0)).getUTCDate() });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  const settled = settledByMonth instanceof Set ? settledByMonth : new Set();
  const rows = [];

  for (const d of debts) {
    const id = String(d.id ?? "");
    const name = String(d.name ?? "").trim();
    const rawDay = Number(d.due_day);
    const remaining = Number(d.remaining_principal_sen ?? 0);
    if (!id || !name || !Number.isInteger(rawDay) || rawDay < 1 || rawDay > 31 || remaining <= 0) {
      continue;
    }

    const openingOn = typeof d.opening_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.opening_on) ? d.opening_on : null;
    const instSen = Number(d.monthly_installment_sen ?? 0);
    const hasInst = Number.isSafeInteger(instSen) && instSen > 0;
    const isPayLater = d.debt_category === "paylater" || d.debt_category === "credit_card";

    for (const mo of months) {
      const clampedDay = Math.min(rawDay, mo.days);
      const dueIso = `${mo.ym}-${String(clampedDay).padStart(2, "0")}`;

      if (openingOn && dueIso < openingOn) continue;
      if (dueIso > until) continue;
      if (dueIso < asOf && mo.ym !== startYm) continue;
      if (settled.has(`${id}:${mo.ym}`)) continue;

      rows.push({
        event_id: `debt-due-${id}-${dueIso}`,
        event_type: isPayLater ? "paylater_due" : "debt_installment",
        title: name,
        due_on: dueIso,
        amount_sen: hasInst ? String(instSen) : null,
        amount: hasInst ? instSen : null,
        is_estimate: false,
        date_status: dueIso < asOf ? "past_date" : "upcoming",
      });
    }
  }

  return rows.sort((a, b) => a.due_on.localeCompare(b.due_on) || a.title.localeCompare(b.title));
}
