export type ActionErrorCode = "invalid" | "denied" | "conflict" | "unavailable" | "unknown";

export type ActionState =
  | { ok: true; code: "saved"; requestId: string; message: string }
  | {
      ok: false;
      code: ActionErrorCode;
      requestId?: string;
      message: string;
      fieldErrors?: Record<string, string>;
      retryable: boolean;
    };

export interface MapRpcErrorOptions {
  conflict?: boolean;
  allowConflict?: boolean;
  unavailable?: boolean;
  invalidMessage?: string;
  deniedMessage?: string;
  conflictMessage?: string;
  unavailableMessage?: string;
  unknownMessage?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MYR_DECIMAL_RE = /^\d+(?:\.\d{1,2})?$/;

const MAX_SAFE_INTEGER_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

const SAFE_ERROR_MESSAGES: Record<ActionErrorCode, string> = {
  invalid: "Maklumat tidak sah. Semak input anda dan cuba lagi.",
  denied: "Akses ditolak. Pastikan sesi dan sandbox UAT aktif.",
  conflict: "Permintaan ini telah digunakan atau data telah berubah. Muat semula sebelum mencuba lagi.",
  unavailable: "Perkhidmatan tidak tersedia buat sementara waktu. Anda boleh cuba semula.",
  unknown: "Status simpanan tidak dapat disahkan. Cuba semula dengan permintaan yang sama atau muat semula untuk menyemak.",
};

const UNAVAILABLE_PG_PREFIXES = ["08", "53", "57"];
const UNAVAILABLE_CODES = new Set([
  "PGRST000",
  "PGRST001",
  "PGRST002",
  "PGRST003",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
  "FETCH_ERROR",
  "NETWORK_ERROR",
  "ABORT_ERR",
  "UNAVAILABLE",
  "TIMEOUT",
]);
const UNAVAILABLE_NAMES = new Set(["AbortError", "TimeoutError", "FetchError"]);
const UNAVAILABLE_MESSAGE_RE =
  /fetch failed|network error|networkerror|timed out|timeout|econnrefused|econnreset|service unavailable|bad gateway|gateway timeout|temporarily unavailable|failed to fetch/i;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !ISO_DATE_RE.test(v)) return false;
  const year = Number(v.slice(0, 4));
  const month = Number(v.slice(5, 7));
  const day = Number(v.slice(8, 10));
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function parseMyrToSen(v: unknown, maxWholeDigits = 10): number | null {
  if (typeof v !== "string") return null;
  if (!Number.isInteger(maxWholeDigits) || maxWholeDigits < 1) return null;
  const trimmed = v.trim();
  if (!MYR_DECIMAL_RE.test(trimmed)) return null;
  const dotIdx = trimmed.indexOf(".");
  const whole = dotIdx === -1 ? trimmed : trimmed.slice(0, dotIdx);
  const frac = dotIdx === -1 ? "" : trimmed.slice(dotIdx + 1);
  if (whole.length > maxWholeDigits) return null;
  const senBig = BigInt(whole + frac.padEnd(2, "0"));
  if (senBig > MAX_SAFE_INTEGER_BIGINT) return null;
  const sen = Number(senBig);
  return Number.isSafeInteger(sen) && sen >= 0 ? sen : null;
}

export function validateTextLength(v: unknown, min: number, max: number): string | null {
  if (typeof v !== "string") return null;
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < min) return null;
  const trimmed = v.trim();
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

export function okSaved(
  requestId: string,
  message: string,
): Extract<ActionState, { ok: true }> {
  return {
    ok: true,
    code: "saved",
    requestId,
    message,
  };
}

export function errInvalid(
  fieldErrors: Record<string, string>,
  message: string,
  requestId?: string,
): Extract<ActionState, { ok: false }> {
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  return {
    ok: false,
    code: "invalid",
    ...(requestId ? { requestId } : {}),
    message,
    ...(hasFieldErrors ? { fieldErrors } : {}),
    retryable: false,
  };
}

function buildErrorState(
  code: ActionErrorCode,
  message: string,
  retryable: boolean,
  requestId?: string,
): Extract<ActionState, { ok: false }> {
  return {
    ok: false,
    code,
    ...(requestId ? { requestId } : {}),
    message,
    retryable,
  };
}

export function mapRpcError(
  error: unknown,
  requestId?: string,
  options?: MapRpcErrorOptions,
): Extract<ActionState, { ok: false }> {
  const safeReqId = typeof requestId === "string" && requestId.length > 0 ? requestId : undefined;

  if (options?.conflict === true) {
    return buildErrorState(
      "conflict",
      options.conflictMessage ?? SAFE_ERROR_MESSAGES.conflict,
      false,
      safeReqId,
    );
  }

  if (options?.unavailable === true) {
    return buildErrorState(
      "unavailable",
      options.unavailableMessage ?? SAFE_ERROR_MESSAGES.unavailable,
      true,
      safeReqId,
    );
  }

  let code = "";
  let causeCode = "";
  let status: number | null = null;
  let name = "";
  let rawMessage = "";

  if (error !== null && typeof error === "object") {
    const rec = error as Record<string, unknown>;
    if (typeof rec.code === "string") code = rec.code.trim();
    if (typeof rec.status === "number" && Number.isFinite(rec.status)) {
      status = rec.status;
    } else if (typeof rec.statusCode === "number" && Number.isFinite(rec.statusCode)) {
      status = rec.statusCode;
    }
    if (typeof rec.name === "string") name = rec.name.trim();
    if (typeof rec.message === "string") rawMessage = rec.message;
    if (rec.cause !== null && typeof rec.cause === "object") {
      const causeRec = rec.cause as Record<string, unknown>;
      if (typeof causeRec.code === "string") causeCode = causeRec.code.trim();
    }
  }

  if (code === "22023") {
    return buildErrorState(
      "invalid",
      options?.invalidMessage ?? SAFE_ERROR_MESSAGES.invalid,
      false,
      safeReqId,
    );
  }

  if (code === "42501") {
    return buildErrorState(
      "denied",
      options?.deniedMessage ?? SAFE_ERROR_MESSAGES.denied,
      false,
      safeReqId,
    );
  }

  if (code === "23505" && options?.allowConflict !== false) {
    return buildErrorState(
      "conflict",
      options?.conflictMessage ?? SAFE_ERROR_MESSAGES.conflict,
      false,
      safeReqId,
    );
  }

  const upperCode = code.toUpperCase();
  const upperCauseCode = causeCode.toUpperCase();
  const isUnavailableStatus =
    status !== null && (status >= 500 || status === 408 || status === 429 || status === 0);
  const isUnavailablePgClass =
    code.length === 5 && UNAVAILABLE_PG_PREFIXES.some((prefix) => code.startsWith(prefix));
  const isUnavailableCode =
    UNAVAILABLE_CODES.has(upperCode) || UNAVAILABLE_CODES.has(upperCauseCode);
  const isUnavailableError =
    UNAVAILABLE_NAMES.has(name) ||
    (rawMessage.length > 0 && UNAVAILABLE_MESSAGE_RE.test(rawMessage));

  if (isUnavailableStatus || isUnavailablePgClass || isUnavailableCode || isUnavailableError) {
    return buildErrorState(
      "unavailable",
      options?.unavailableMessage ?? SAFE_ERROR_MESSAGES.unavailable,
      true,
      safeReqId,
    );
  }

  return buildErrorState(
    "unknown",
    options?.unknownMessage ?? SAFE_ERROR_MESSAGES.unknown,
    true,
    safeReqId,
  );
}
