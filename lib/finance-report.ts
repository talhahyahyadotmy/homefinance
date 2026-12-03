export type OwnerKind = "member" | "joint" | "external" | "unallocated";

export const OWNER_KINDS = ["member", "joint", "external", "unallocated"] as const;

export type FinanceRow = {
  id: string;
  occurred_on: string;
  description: string;
  kind: string;
  category: string;
  amount_sen: number;
  cash_in_sen: number;
  cash_out_sen: number;
  expense_sen: number | null;
  principal_repaid_sen: number | null;
  recorded_by: string;
  paid_by: string | null;
};

export type FinanceCategoryRow = {
  category: string;
  cash_out_sen: number;
  known_expense_sen: number | null;
};

export type FinanceContributionRow = {
  category: string;
  owner_kind: OwnerKind;
  owner_user_id: string | null;
  amount_sen: number;
};

export type FinanceReport = {
  summary: Record<string, number>;
  categories: FinanceCategoryRow[];
  contributions: FinanceContributionRow[];
  transactions: FinanceRow[];
};

export type PeriodRange = {
  period: string;
  from: string | null;
  to: string | null;
};

export type PeriodChoice = PeriodRange & {
  value: string;
  label: string;
  kind: "month" | "year" | "all";
};

const REQUIRED_SUMMARY_KEYS = [
  "count",
  "cash_out_sen",
  "cash_in_sen",
  "known_expense_sen",
  "principal_repaid_sen",
  "income_sen",
  "borrowed_sen",
  "collected_sen",
  "internal_movement_sen",
  "unknown_debt_split",
  "funding_mismatch",
] as const;

const OWNER_KIND_SET = new Set<string>(OWNER_KINDS);

// Guard any string cell starting with =, +, -, @, tab, CR, or leading whitespace/control chars before [=+@-].
const FORMULA_INJECTION_RE = /^(?:[=+@\-\t\r]|[\s\u0000-\u001f]+[=+@-])/;

const CSV_COLUMNS = [
  "id",
  "occurred_on",
  "description",
  "kind",
  "category",
  "amount_sen",
  "cash_in_sen",
  "cash_out_sen",
  "expense_sen",
  "principal_repaid_sen",
  "recorded_by",
  "paid_by",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSafeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function isNonNegSafeInt(value: unknown): value is number {
  return isSafeInt(value) && value >= 0;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function todayMalaysiaIso(): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatExactInt(value: number): string {
  if (!isSafeInt(value)) {
    throw new RangeError("Expected safe integer for exact sen formatting");
  }
  return BigInt(normalizeZero(value)).toString();
}

export function guardSpreadsheetFormula(value: string): string {
  return FORMULA_INJECTION_RE.test(value) ? "'" + value : value;
}

export function period(value: unknown, todayIso?: string): PeriodRange {
  const today = isIsoDate(todayIso) ? todayIso : todayMalaysiaIso();
  const p =
    typeof value === "string" &&
    (/^(19|20)\d{2}(-(?:0[1-9]|1[0-2]))?$/.test(value) || value === "all")
      ? value
      : today.slice(0, 7);
  if (p === "all") return { period: p, from: null, to: null };
  if (p.length === 4) return { period: p, from: p + "-01-01", to: p + "-12-31" };
  const [y, m] = p.split("-").map(Number);
  return {
    period: p,
    from: p + "-01",
    to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
  };
}

export function availablePeriods(todayIso?: string): PeriodChoice[] {
  const today = isIsoDate(todayIso) ? todayIso : todayMalaysiaIso();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const thisMonth = today.slice(0, 7);
  const prevYearForMonth = month === 1 ? year - 1 : year;
  const prevMonthNum = month === 1 ? 12 : month - 1;
  const prevMonth = `${String(prevYearForMonth).padStart(4, "0")}-${String(prevMonthNum).padStart(2, "0")}`;
  const thisYear = String(year);
  const priorYear = String(year - 1);

  const raw: { value: string; label: string; kind: "month" | "year" | "all" }[] = [
    { value: thisMonth, label: `This month (${thisMonth})`, kind: "month" },
    { value: prevMonth, label: `Last month (${prevMonth})`, kind: "month" },
    { value: thisYear, label: `This year (${thisYear})`, kind: "year" },
    { value: priorYear, label: `Prior year (${priorYear})`, kind: "year" },
    { value: "all", label: "All time", kind: "all" },
  ];

  return raw
    .filter((item) => item.value === "all" || /^(19|20)\d{2}(-(?:0[1-9]|1[0-2]))?$/.test(item.value))
    .map((item) => {
      const resolved = period(item.value, today);
      return {
        ...item,
        period: resolved.period,
        from: resolved.from,
        to: resolved.to,
      };
    });
}

export function parseFinanceReport(data: unknown): FinanceReport | null {
  if (!isRecord(data)) return null;
  if (!isRecord(data.summary)) return null;
  if (!Array.isArray(data.categories)) return null;
  if (!Array.isArray(data.contributions)) return null;
  if (!Array.isArray(data.transactions)) return null;

  const summary: Record<string, number> = {};
  for (const key of REQUIRED_SUMMARY_KEYS) {
    const val = data.summary[key];
    if (!isNonNegSafeInt(val)) return null;
    summary[key] = normalizeZero(val);
  }
  const extraSummaryKeys = Object.keys(data.summary)
    .filter((k) => !(k in summary))
    .sort();
  for (const key of extraSummaryKeys) {
    const val = data.summary[key];
    if (!isSafeInt(val)) return null;
    summary[key] = normalizeZero(val);
  }

  const expectedCashOut = BigInt(summary.cash_out_sen);
  const expectedCashIn = BigInt(summary.cash_in_sen);

  const categories: FinanceCategoryRow[] = [];
  let categoryCashOutSum = BigInt(0);
  for (const rawCat of data.categories) {
    if (!isRecord(rawCat)) return null;
    if (typeof rawCat.category !== "string") return null;
    if (!isNonNegSafeInt(rawCat.cash_out_sen)) return null;
    if (rawCat.known_expense_sen !== null && !isNonNegSafeInt(rawCat.known_expense_sen)) {
      return null;
    }
    const cashOut = normalizeZero(rawCat.cash_out_sen);
    const knownExpense = rawCat.known_expense_sen === null ? null : normalizeZero(rawCat.known_expense_sen);
    categoryCashOutSum += BigInt(cashOut);
    categories.push({
      category: rawCat.category,
      cash_out_sen: cashOut,
      known_expense_sen: knownExpense,
    });
  }
  if (categoryCashOutSum !== expectedCashOut) return null;

  const contributions: FinanceContributionRow[] = [];
  let contributionSum = BigInt(0);
  for (const rawContrib of data.contributions) {
    if (!isRecord(rawContrib)) return null;
    if (typeof rawContrib.category !== "string") return null;
    if (typeof rawContrib.owner_kind !== "string" || !OWNER_KIND_SET.has(rawContrib.owner_kind)) {
      return null;
    }
    const ownerKind = rawContrib.owner_kind as OwnerKind;
    if (ownerKind === "member") {
      if (!isNonEmptyString(rawContrib.owner_user_id)) return null;
    } else if (rawContrib.owner_user_id !== null) {
      return null;
    }
    if (!isNonNegSafeInt(rawContrib.amount_sen)) return null;
    const amount = normalizeZero(rawContrib.amount_sen);
    contributionSum += BigInt(amount);
    contributions.push({
      category: rawContrib.category,
      owner_kind: ownerKind,
      owner_user_id: rawContrib.owner_user_id as string | null,
      amount_sen: amount,
    });
  }
  if (contributionSum !== expectedCashOut) return null;

  if (data.transactions.length !== summary.count) return null;

  const transactions: FinanceRow[] = [];
  let txCashOutSum = BigInt(0);
  let txCashInSum = BigInt(0);
  const extraTxSenKeys = ["income_sen", "borrowed_sen", "collected_sen", "internal_movement_sen"] as const;
  for (const rawRow of data.transactions) {
    if (!isRecord(rawRow)) return null;
    if (!isNonEmptyString(rawRow.id)) return null;
    if (!isIsoDate(rawRow.occurred_on)) return null;
    if (typeof rawRow.description !== "string") return null;
    if (!isNonEmptyString(rawRow.kind)) return null;
    if (typeof rawRow.category !== "string") return null;
    if (!isNonNegSafeInt(rawRow.amount_sen)) return null;
    if (!isNonNegSafeInt(rawRow.cash_in_sen)) return null;
    if (!isNonNegSafeInt(rawRow.cash_out_sen)) return null;
    if (rawRow.expense_sen !== null && !isNonNegSafeInt(rawRow.expense_sen)) return null;
    if (rawRow.principal_repaid_sen !== null && !isNonNegSafeInt(rawRow.principal_repaid_sen)) {
      return null;
    }
    if (!isNonEmptyString(rawRow.recorded_by)) return null;
    if (rawRow.paid_by !== null && !isNonEmptyString(rawRow.paid_by)) return null;
    for (const extraKey of extraTxSenKeys) {
      if (extraKey in rawRow && rawRow[extraKey] !== undefined && !isNonNegSafeInt(rawRow[extraKey])) {
        return null;
      }
    }

    const cashIn = normalizeZero(rawRow.cash_in_sen);
    const cashOut = normalizeZero(rawRow.cash_out_sen);
    txCashInSum += BigInt(cashIn);
    txCashOutSum += BigInt(cashOut);

    transactions.push({
      id: rawRow.id,
      occurred_on: rawRow.occurred_on,
      description: rawRow.description,
      kind: rawRow.kind,
      category: rawRow.category,
      amount_sen: normalizeZero(rawRow.amount_sen),
      cash_in_sen: cashIn,
      cash_out_sen: cashOut,
      expense_sen: rawRow.expense_sen === null ? null : normalizeZero(rawRow.expense_sen),
      principal_repaid_sen:
        rawRow.principal_repaid_sen === null ? null : normalizeZero(rawRow.principal_repaid_sen),
      recorded_by: rawRow.recorded_by,
      paid_by: rawRow.paid_by,
    });
  }
  if (txCashOutSum !== expectedCashOut || txCashInSum !== expectedCashIn) return null;

  return {
    summary,
    categories,
    contributions,
    transactions,
  };
}

export function reportCsv(report: FinanceReport): string {
  // Prevent spreadsheet formula injection in user-authored cells and enforce RFC 4180 quoting.
  const cell = (value: unknown): string => {
    if (value === null || value === undefined) return '""';
    if (typeof value === "number") {
      return '"' + formatExactInt(value) + '"';
    }
    const raw = String(value);
    const safe = typeof value === "string" ? guardSpreadsheetFormula(raw) : raw;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  return (
    "\uFEFF" +
    [
      CSV_COLUMNS.map(cell).join(","),
      ...report.transactions.map((r) => CSV_COLUMNS.map((c) => cell(r[c])).join(",")),
    ].join("\r\n")
  );
}

export function reportExactJson(report: FinanceReport, periodLabel: string): string {
  const orderedSummaryKeys = [
    ...REQUIRED_SUMMARY_KEYS.filter((k) => k in report.summary),
    ...Object.keys(report.summary)
      .filter((k) => !(REQUIRED_SUMMARY_KEYS as readonly string[]).includes(k))
      .sort(),
  ];

  const numericSummary: Record<string, number> = {};
  const exactSummary: Record<string, number | string> = {};
  for (const key of orderedSummaryKeys) {
    const val = report.summary[key];
    if (!isSafeInt(val)) {
      throw new RangeError(`Unsafe integer in summary.${key}`);
    }
    const clean = normalizeZero(val);
    numericSummary[key] = clean;
    exactSummary[key] = key.endsWith("_sen") ? formatExactInt(clean) : clean;
  }

  const numericCategories = report.categories.map((c) => ({
    category: c.category,
    cash_out_sen: normalizeZero(c.cash_out_sen),
    known_expense_sen: c.known_expense_sen === null ? null : normalizeZero(c.known_expense_sen),
  }));
  const exactCategories = report.categories.map((c) => ({
    category: c.category,
    cash_out_sen: formatExactInt(c.cash_out_sen),
    known_expense_sen: c.known_expense_sen === null ? null : formatExactInt(c.known_expense_sen),
  }));

  const numericContributions = report.contributions.map((c) => ({
    category: c.category,
    owner_kind: c.owner_kind,
    owner_user_id: c.owner_user_id,
    amount_sen: normalizeZero(c.amount_sen),
  }));
  const exactContributions = report.contributions.map((c) => ({
    category: c.category,
    owner_kind: c.owner_kind,
    owner_user_id: c.owner_user_id,
    amount_sen: formatExactInt(c.amount_sen),
  }));

  const numericTransactions = report.transactions.map((t) => ({
    id: t.id,
    occurred_on: t.occurred_on,
    description: t.description,
    kind: t.kind,
    category: t.category,
    amount_sen: normalizeZero(t.amount_sen),
    cash_in_sen: normalizeZero(t.cash_in_sen),
    cash_out_sen: normalizeZero(t.cash_out_sen),
    expense_sen: t.expense_sen === null ? null : normalizeZero(t.expense_sen),
    principal_repaid_sen:
      t.principal_repaid_sen === null ? null : normalizeZero(t.principal_repaid_sen),
    recorded_by: t.recorded_by,
    paid_by: t.paid_by,
  }));
  const exactTransactions = report.transactions.map((t) => ({
    id: t.id,
    occurred_on: t.occurred_on,
    description: t.description,
    kind: t.kind,
    category: t.category,
    amount_sen: formatExactInt(t.amount_sen),
    cash_in_sen: formatExactInt(t.cash_in_sen),
    cash_out_sen: formatExactInt(t.cash_out_sen),
    expense_sen: t.expense_sen === null ? null : formatExactInt(t.expense_sen),
    principal_repaid_sen:
      t.principal_repaid_sen === null ? null : formatExactInt(t.principal_repaid_sen),
    recorded_by: t.recorded_by,
    paid_by: t.paid_by,
  }));

  const payload = {
    schema_version: 2,
    currency: "MYR",
    amount_unit: "sen",
    exact_integer_strings: true,
    workspace: "UAT",
    period: periodLabel,
    report: {
      summary: numericSummary,
      categories: numericCategories,
      contributions: numericContributions,
      transactions: numericTransactions,
    },
    exact: {
      summary: exactSummary,
      categories: exactCategories,
      contributions: exactContributions,
      transactions: exactTransactions,
    },
  };

  return JSON.stringify(payload, null, 2);
}
