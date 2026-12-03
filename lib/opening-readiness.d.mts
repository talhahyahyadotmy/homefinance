export type OpeningEntityType = "commitment" | "asset" | "debt";
export type LegacyArchiveFormat = "csv" | "xlsx" | "json" | "zip" | "pdf" | "other";

export type OpeningReadinessCounts = {
  active_commitments: number;
  incomplete_commitments: number;
  assets: number;
  incomplete_assets: number;
  opening_debts: number;
  incomplete_debts: number;
  total_incomplete: number;
  legacy_archives: number;
};

export type OpeningReadinessSummary = {
  version: 1;
  target_fresh_start: string;
  counts: OpeningReadinessCounts;
  ready_for_opening_review: boolean;
};

export const TARGET_FRESH_START: "2027-01-01";
export const OPENING_ENTITY_TYPES: readonly OpeningEntityType[];
export const LEGACY_ARCHIVE_FORMATS: readonly LegacyArchiveFormat[];

export function isValidSha256(value: unknown): value is string;
export function parseOpeningReadiness(data: unknown): OpeningReadinessSummary | null;
