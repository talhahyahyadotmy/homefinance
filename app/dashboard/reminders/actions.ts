"use server";

import { randomUUID } from "node:crypto";
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uatContext } from "../../../lib/uat-context";
import {
  errInvalid,
  isIsoDate,
  isUuid,
  mapRpcError,
  okSaved,
  type ActionState,
} from "../../../lib/action-state";
import {
  ALLOWED_DIGEST_MINUTES,
  DIGEST_TIMEZONE,
  MAX_REMINDER_DAYS,
  MAX_REMINDERS_PER_COMMITMENT,
  MIN_REMINDER_DAYS,
  formatDigestTime,
  validateDigestSchedule,
  validateReminderOffsets,
} from "../../../lib/digest-policy.mjs";

const REMINDERS_PATH = "/dashboard/reminders";
const MONTH_RE = /^\d{4}-\d{2}$/;

function revalidateReminderViews() {
  revalidatePath(REMINDERS_PATH);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/uat");
  revalidatePath("/dashboard/calendar");
}

function resolveRequestId(form: FormData): string {
  const raw = form.get("request");
  return isUuid(raw) ? raw : randomUUID();
}

function parseStrictNonNegInt(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function parseEnabledFlag(value: FormDataEntryValue | null): boolean | null {
  if (value === null || value === "false" || value === "off" || value === "0") {
    return false;
  }
  if (value === "on" || value === "true" || value === "1") {
    return true;
  }
  return null;
}

function parseReminderDaysInput(
  entries: FormDataEntryValue[],
): { ok: true; values: number[] } | { ok: false; error: string } {
  const values: number[] = [];
  for (const entry of entries) {
    if (typeof entry !== "string") {
      return { ok: false, error: "Format hari peringatan tidak sah." };
    }
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/[\s,]+/).filter((token) => token.length > 0);
    for (const token of tokens) {
      if (!/^-?\d+(?:\.\d+)?$/.test(token)) {
        return {
          ok: false,
          error: `Gunakan nombor hari bulat antara ${MIN_REMINDER_DAYS} hingga ${MAX_REMINDER_DAYS} dipisahkan koma (contoh: 7, 3, 1, 0).`,
        };
      }
      values.push(Number(token));
    }
  }
  return { ok: true, values };
}

export async function saveDigestSettingsState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  const requestId = resolveRequestId(form);

  let ctx: Awaited<ReturnType<typeof uatContext>>;
  try {
    ctx = await uatContext();
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err, requestId, { unavailable: true });
  }

  const { db, member, sandbox } = ctx;
  if (!sandbox) {
    return {
      ok: false,
      code: "denied",
      requestId,
      message: "Sandbox UAT belum aktif. Sila aktifkan sandbox melalui Bills terlebih dahulu.",
      retryable: false,
    };
  }

  if (member.role !== "admin") {
    return {
      ok: false,
      code: "denied",
      requestId,
      message: "Hanya Admin rumah tangga boleh mengubah tetapan jadual ringkasan harian.",
      retryable: false,
    };
  }

  const fieldErrors: Record<string, string> = {};
  const enabled = parseEnabledFlag(form.get("enabled"));
  if (enabled === null) {
    fieldErrors.enabled = "Status aktif ringkasan tidak sah.";
  }

  const hour = parseStrictNonNegInt(form.get("hour"));
  if (hour === null || hour < 0 || hour > 23) {
    fieldErrors.hour = "Pilih jam yang sah antara 00 hingga 23 (MYT).";
  }

  const minute = parseStrictNonNegInt(form.get("minute"));
  if (
    minute === null ||
    !ALLOWED_DIGEST_MINUTES.includes(minute as (typeof ALLOWED_DIGEST_MINUTES)[number])
  ) {
    fieldErrors.minute = "Pilih minit yang sah (00, 15, 30, atau 45).";
  }

  const rawTimezone = form.has("timezone") ? form.get("timezone") : DIGEST_TIMEZONE;
  const scheduleCheck = validateDigestSchedule({
    enabled,
    hour,
    minute,
    timezone: rawTimezone,
  });

  if (!scheduleCheck.ok || Object.keys(fieldErrors).length > 0) {
    return errInvalid(
      fieldErrors,
      "Tetapan jadual ringkasan harian tidak sah. Semak jam dan minit (MYT).",
      requestId,
    );
  }

  const { schedule } = scheduleCheck;

  try {
    const { error } = await db.rpc("set_uat_digest_settings", {
      p_household: sandbox.id,
      p_enabled: schedule.enabled,
      p_hour: schedule.hour,
      p_minute: schedule.minute,
    });
    if (error) {
      return mapRpcError(error, requestId, {
        invalidMessage: "Tetapan jadual ringkasan tidak sah. Semak jam dan minit MYT.",
        deniedMessage: "Hanya Admin rumah tangga boleh mengubah tetapan jadual ringkasan harian.",
      });
    }
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err, requestId);
  }

  revalidateReminderViews();
  const formatted = formatDigestTime(schedule.hour, schedule.minute);
  return okSaved(
    requestId,
    schedule.enabled
      ? `Jadual ringkasan harian disimpan: ${formatted}.`
      : `Ringkasan harian dinyahaktifkan (jadual disimpan: ${formatted}).`,
  );
}

export async function saveCommitmentRemindersState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  const requestId = resolveRequestId(form);

  let ctx: Awaited<ReturnType<typeof uatContext>>;
  try {
    ctx = await uatContext();
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err, requestId, { unavailable: true });
  }

  const { db, sandbox } = ctx;
  if (!sandbox) {
    return {
      ok: false,
      code: "denied",
      requestId,
      message: "Sandbox UAT belum aktif. Sila aktifkan sandbox melalui Bills terlebih dahulu.",
      retryable: false,
    };
  }

  const fieldErrors: Record<string, string> = {};
  const rawCommitment = form.get("commitment");
  const commitmentId = isUuid(rawCommitment) ? rawCommitment : null;
  if (commitmentId === null) {
    fieldErrors.commitment = "Komitmen tidak sah. Muat semula halaman dan cuba lagi.";
  }

  const parsedDays = parseReminderDaysInput(form.getAll("days"));
  let validatedOffsets: number[] | null = null;
  if (!parsedDays.ok) {
    fieldErrors.days = parsedDays.error;
  } else {
    const offsetsCheck = validateReminderOffsets(parsedDays.values);
    if (!offsetsCheck.ok) {
      fieldErrors.days = `Masukkan sehingga ${MAX_REMINDERS_PER_COMMITMENT} nombor hari bulat antara ${MIN_REMINDER_DAYS} hingga ${MAX_REMINDER_DAYS} (contoh: 7, 3, 1, 0).`;
    } else {
      validatedOffsets = offsetsCheck.offsets;
    }
  }

  if (Object.keys(fieldErrors).length > 0 || commitmentId === null || validatedOffsets === null) {
    return errInvalid(
      fieldErrors,
      "Semak tetapan hari peringatan sebelum menyimpan.",
      requestId,
    );
  }

  try {
    const { error } = await db.rpc("set_uat_commitment_reminders", {
      p_household: sandbox.id,
      p_commitment: commitmentId,
      p_days_before: validatedOffsets,
    });
    if (error) {
      return mapRpcError(error, requestId, {
        invalidMessage:
          "Tetapan peringatan ditolak. Pastikan komitmen aktif dan maksimum 5 hari (0 hingga 90).",
      });
    }
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err, requestId);
  }

  revalidateReminderViews();
  if (validatedOffsets.length === 0) {
    return okSaved(requestId, "Peringatan khas dikosongkan untuk komitmen ini.");
  }
  const labels = validatedOffsets
    .slice()
    .sort((a, b) => b - a)
    .map((d) => (d === 0 ? "hari matang (0)" : `${d} hari sebelum`))
    .join(", ");
  return okSaved(
    requestId,
    `Peringatan disimpan (${validatedOffsets.length} jadual: ${labels}).`,
  );
}

export async function generateCommitmentMonthState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  const requestId = resolveRequestId(form);

  let ctx: Awaited<ReturnType<typeof uatContext>>;
  try {
    ctx = await uatContext();
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err, requestId, { unavailable: true });
  }

  const { db, sandbox } = ctx;
  if (!sandbox) {
    return {
      ok: false,
      code: "denied",
      requestId,
      message: "Sandbox UAT belum aktif. Sila aktifkan sandbox melalui Bills terlebih dahulu.",
      retryable: false,
    };
  }

  const rawMonth = form.get("month");
  const trimmedMonth = typeof rawMonth === "string" ? rawMonth.trim() : "";
  const monthDate = MONTH_RE.test(trimmedMonth) ? `${trimmedMonth}-01` : "";

  if (!monthDate || !isIsoDate(monthDate)) {
    return errInvalid(
      { month: "Pilih bulan yang sah dalam format YYYY-MM." },
      "Bulan janaan tidak sah. Gunakan format YYYY-MM.",
      requestId,
    );
  }

  let createdCount: number;
  try {
    const { data, error } = await db.rpc("uat_generate_commitment_month", {
      p_household: sandbox.id,
      p_month: monthDate,
    });
    if (error) {
      return mapRpcError(error, requestId, {
        invalidMessage:
          "Bulan di luar julat janaan sandbox yang dibenarkan (bulan lepas hingga 3 bulan ke hadapan).",
      });
    }
    if (typeof data !== "number" || !Number.isInteger(data) || data < 0) {
      return mapRpcError(new Error("Unexpected generation count"), requestId);
    }
    createdCount = data;
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err, requestId);
  }

  revalidateReminderViews();
  const summary =
    createdCount === 0
      ? `0 bil baharu (semua sudah dijana) untuk ${trimmedMonth}.`
      : `${createdCount} bil baharu dijana untuk ${trimmedMonth}.`;
  return okSaved(requestId, summary);
}
