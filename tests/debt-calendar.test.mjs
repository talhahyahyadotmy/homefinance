import test from "node:test";
import assert from "node:assert/strict";
import { buildDebtCalendarRows } from "../lib/debt-calendar.mjs";

test("projects PayLater/Credit and Loan due dates into Kalendar while respecting opening_on", () => {
  const rows = buildDebtCalendarRows({
    asOf: "2026-12-07",
    until: "2027-01-05",
    settledByMonth: new Set(),
    debts: [
      {
        id: "d-ryt",
        name: "RYT Credit",
        due_day: 24,
        opening_on: "2026-12-07",
        remaining_principal_sen: 197436,
        monthly_installment_sen: null,
        debt_category: "paylater",
      },
      {
        id: "d-tiktok",
        name: "Tiktok PayLater",
        due_day: 10,
        opening_on: "2026-12-07",
        remaining_principal_sen: 87307,
        monthly_installment_sen: null,
        debt_category: "paylater",
      },
      {
        id: "d-rumah",
        name: "Rumah Tasik Indah",
        due_day: 1,
        opening_on: "2026-12-07",
        remaining_principal_sen: 15816348,
        monthly_installment_sen: 75900,
        debt_category: "home",
      },
    ],
  });

  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((r) => [r.title, r.due_on, r.event_type, r.date_status, r.amount]),
    [
      ["Tiktok PayLater", "2026-12-10", "paylater_due", "upcoming", null],
      ["RYT Credit", "2026-12-24", "paylater_due", "upcoming", null],
      ["Rumah Tasik Indah", "2027-01-01", "debt_installment", "upcoming", 75900],
    ],
  );
});

test("skips settled months and clamps due_day=31 safely in February", () => {
  const rows = buildDebtCalendarRows({
    asOf: "2027-01-20",
    until: "2027-03-05",
    settledByMonth: new Set(["d-card:2027-01"]),
    debts: [
      {
        id: "d-card",
        name: "Kad Kredit",
        due_day: 31,
        opening_on: "2026-01-01",
        remaining_principal_sen: 50000,
        monthly_installment_sen: null,
        debt_category: "credit_card",
      },
    ],
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].due_on, "2027-02-28");
  assert.equal(rows[0].event_type, "paylater_due");
});
