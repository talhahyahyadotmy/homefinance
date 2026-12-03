export type HistoryScope = "active" | "deleted";
export type HistoryKind =
  | "all"
  | "commitment_payment"
  | "expense"
  | "income"
  | "debt_repayment"
  | "receivable_collection";
export type TransactionKind =
  | "expense"
  | "commitment_payment"
  | "income"
  | "borrowing"
  | "debt_repayment"
  | "transfer"
  | "savings"
  | "receivable_collection";

export declare const DEFAULT_HISTORY_LIMIT: 25;
export declare const MAX_HISTORY_LIMIT: 100;
export declare const HISTORY_SCOPES: readonly HistoryScope[];
export declare const HISTORY_KINDS: readonly HistoryKind[];
export declare const TRANSACTION_KINDS: readonly TransactionKind[];

export type HistoryQueryInput = {
  scope?: unknown;
  kind?: unknown;
  offset?: unknown;
  limit?: unknown;
};

export type HistoryHrefParams = HistoryQueryInput & {
  q?: unknown;
  filter?: unknown;
  sort?: unknown;
  activeOffset?: unknown;
  deletedOffset?: unknown;
  payOffset?: unknown;
  binOffset?: unknown;
};

export type HistoryQuery = {
  scope: HistoryScope;
  kind: HistoryKind;
  offset: number;
  limit: number;
};

export type HistoryPageRow = {
  id: string;
  kind: TransactionKind;
  description: string;
  occurred_on: string;
  amount_sen: string;
  personal_sen: string;
  amount: number;
  personal: number;
  revision: number;
  recorded_by: string;
  paid_by: string | null;
  deleted_at: string | null;
  protected_link: boolean;
  restore_expires_at: string | null;
};

export type HistoryPageData = {
  version: 1;
  scope: HistoryScope;
  kind: HistoryKind;
  offset: number;
  limit: number;
  total_count: number;
  totalCount: number;
  rows: HistoryPageRow[];
};

export function normalizeHistoryQuery(params?: HistoryQueryInput | null): HistoryQuery;
export function buildHistoryHref(basePath: string, params?: HistoryHrefParams | null): string;
export function parseHistoryPage(
  data: unknown,
  expectedScope?: HistoryScope,
  expectedKind?: HistoryKind
): HistoryPageData | null;
