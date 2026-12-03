export const MONTHLY_RETENTION_COPIES: 12;
export const STORAGE_ALERT_PERCENT: 80;
export const TARGET_RPO_HOURS: 24;
export const TARGET_RTO_HOURS: 4;

export const BACKUP_SNAPSHOT_V1_FORMAT: "zaimu-uat-financial-snapshot-v1";
export const BACKUP_SNAPSHOT_V2_FORMAT: "zaimu-uat-financial-snapshot-v2";

export const V1_SNAPSHOT_TABLES: readonly string[];
export const V2_SNAPSHOT_TABLES: readonly string[];
export const FORBIDDEN_SNAPSHOT_TABLES: readonly string[];

export type BackupTriggerKind = "monthly" | "manual_pre_change" | "manual";
export type BackupRunStatus = "verified" | "failed";

export type StorageAlertEvaluation = {
  usedBytes: bigint;
  quotaBytes: bigint;
  percent: number;
  alert80: boolean;
};

export type BackupRetentionItem = {
  id: string;
  triggerKind?: BackupTriggerKind;
  trigger_kind?: BackupTriggerKind;
  status: BackupRunStatus;
  createdAt?: string;
  created_at?: string;
  [key: string]: unknown;
};

export type RetentionPlanOptions = {
  currentJobSucceeded?: boolean;
  explicitPurgeApproved?: boolean;
};

export type RetentionPlan<T extends BackupRetentionItem = BackupRetentionItem> = {
  retentionLimit: number;
  preservedOnFailure: boolean;
  requiresApproval: boolean;
  verifiedMonthlyCount: number;
  toKeep: T[];
  eligibleForPurge: T[];
  toPrune: T[];
};

export type BackupSnapshotIntegrityResult = {
  ok: boolean;
  format: string | null;
  tableCounts: Record<string, number>;
  totalRows: number;
  errors: string[];
};

export function evaluateStorageAlert(
  usedBytes: number | bigint,
  quotaBytes: number | bigint
): StorageAlertEvaluation;

export function planMonthlyRetention<T extends BackupRetentionItem>(
  backups: T[],
  options?: RetentionPlanOptions
): RetentionPlan<T>;

export function verifyBackupSnapshotIntegrity(
  snapshot: unknown
): BackupSnapshotIntegrityResult;

export function decryptBackupEnvelope(
  envelope: string,
  passphrase: string
): Promise<Record<string, unknown>>;
