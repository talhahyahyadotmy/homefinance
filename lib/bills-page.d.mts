export type BillStatus = "estimate" | "paid" | "partial" | "unpaid";
export type BillsFilter = "all" | BillStatus;
export type BillsSort = "due" | "latest" | "outstanding";

export type BillsQueryInput = {
  q?: unknown;
  filter?: unknown;
  sort?: unknown;
  offset?: unknown;
  limit?: unknown;
};

export type BillsQuery = {
  q: string;
  filter: BillsFilter;
  sort: BillsSort;
  offset: number;
  limit: number;
};

export type BillsPageTotals = {
  amount_sen: string;
  paid_sen: string;
  outstanding_sen: string;
  confirmed_outstanding_sen: string;
  estimated_outstanding_sen: string;
  excess_count: number;
  amount: number;
  paid: number;
  outstanding: number;
  confirmedOutstanding: number;
  estimatedOutstanding: number;
  excessCount: number;
};

export type BillsPageRow = {
  id: string;
  commitment_id: string;
  name: string;
  priority: 1 | 2 | 3 | 4;
  period_start: string;
  due_on: string;
  amount_sen: string;
  paid_sen: string;
  outstanding_sen: string;
  amount: number;
  paid: number;
  outstanding: number;
  is_estimate: boolean;
  expected_debit: boolean;
  status: BillStatus;
};

export type BillsPageData = {
  version: 1;
  offset: number;
  limit: number;
  total_count: number;
  matched_count: number;
  totalCount: number;
  matchedCount: number;
  totals: BillsPageTotals;
  rows: BillsPageRow[];
};

export function normalizeBillsQuery(params?: BillsQueryInput | null): BillsQuery;
export function buildBillsHref(params?: BillsQueryInput | null): string;
export function parseBillsPage(data: unknown): BillsPageData | null;
