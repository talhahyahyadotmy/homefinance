"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import { ModernSelect } from "../custom-select";
import { emitActionToast } from "../action-toast";
import {
  ALLOWED_DIGEST_MINUTES,
  DEFAULT_DIGEST_HOUR,
  DEFAULT_DIGEST_MINUTE,
  DIGEST_TIMEZONE,
  MAX_REMINDER_DAYS,
  MAX_REMINDERS_PER_COMMITMENT,
  MIN_REMINDER_DAYS,
  formatDigestTime,
  type DigestMinute,
} from "../../../lib/digest-policy.mjs";
import {
  generateCommitmentMonthState,
  saveCommitmentRemindersState,
  saveDigestSettingsState,
} from "./actions";

const inputClass = "mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2.5";
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-xs">
      {message}
    </p>
  );
}

function ActionBanner({ state }: { state: ActionState | null }) {
  const lastRef = useRef<ActionState | null>(null);
  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? "Berjaya disimpan" : "Semak input",
      state.message,
    );
  }, [state]);

  if (!state) return null;
  if (state.ok) {
    return (
      <p
        role="status"
        aria-live="polite"
        className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
      >
        {state.message}
      </p>
    );
  }
  return (
    <div role="alert" className="space-y-1">
      <p>{state.message}</p>
      {state.retryable && (
        <p className="text-xs">
          Nilai borang dikekalkan. Cuba simpan semula sebentar lagi.
        </p>
      )}
    </div>
  );
}

function coerceHour(value: number): number {
  return Number.isInteger(value) && value >= 0 && value <= 23 ? value : DEFAULT_DIGEST_HOUR;
}

function coerceMinute(value: number): DigestMinute {
  return ALLOWED_DIGEST_MINUTES.includes(value as DigestMinute)
    ? (value as DigestMinute)
    : DEFAULT_DIGEST_MINUTE;
}

function formatHourOption(hour: number): string {
  const hh = String(hour).padStart(2, "0");
  const period = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hh}:00 (${h12} ${period})`;
}

export function DigestSettingsForm({
  initialEnabled = true,
  initialHour = DEFAULT_DIGEST_HOUR,
  initialMinute = DEFAULT_DIGEST_MINUTE,
  isAdmin = true,
}: {
  initialEnabled?: boolean;
  initialHour?: number;
  initialMinute?: DigestMinute;
  isAdmin?: boolean;
}) {
  const idPrefix = useId();
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    saveDigestSettingsState,
    null,
  );
  const [enabled, setEnabled] = useState(initialEnabled);
  const [hour, setHour] = useState<number>(() => coerceHour(initialHour));
  const [minute, setMinute] = useState<DigestMinute>(() => coerceMinute(initialMinute));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const lastHandledRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastHandledRef.current) return;
    lastHandledRef.current = state;
    if (state.ok) {
      setFieldErrors({});
    } else {
      setFieldErrors(state.fieldErrors ?? {});
    }
  }, [state]);

  function clearError(key: string) {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  const formattedTime = formatDigestTime(hour, minute);
  const enabledErrId = `${idPrefix}-enabled-err`;
  const hourErrId = `${idPrefix}-hour-err`;
  const minuteErrId = `${idPrefix}-minute-err`;

  if (!isAdmin) {
    return (
      <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <p>
          Jadual semasa: <strong>{formattedTime}</strong> ({enabled ? "Aktif" : "Dinyahaktifkan"}) ·{" "}
          {DIGEST_TIMEZONE}
        </p>
        <p className="text-xs text-slate-600">
          Tetapan jadual ringkasan harian hanya boleh diubah oleh Admin rumah tangga (BR-031).
          Paparan ini adalah mod baca sahaja untuk Member.
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="mt-4 space-y-4">
      <input type="hidden" name="timezone" value={DIGEST_TIMEZONE} />
      <ActionBanner state={state} />

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
        <p>
          Pratonton masa ringkasan: <strong>{formattedTime}</strong> ·{" "}
          <span>{enabled ? "Aktif" : "Dinyahaktifkan"}</span>
        </p>
        <p className="mt-1 text-xs text-slate-600">
          Zon masa tetap: {DIGEST_TIMEZONE} (lalai 20:00 MYT / 8:00 PM).
        </p>
      </div>

      <label className="flex items-center gap-3 text-sm font-medium text-slate-800">
        <input
          type="checkbox"
          name="enabled"
          value="true"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.target.checked);
            clearError("enabled");
          }}
          aria-invalid={Boolean(fieldErrors.enabled)}
          aria-describedby={fieldErrors.enabled ? enabledErrId : undefined}
        />
        <span>Aktifkan ringkasan harian dalam aplikasi</span>
      </label>
      <FieldError id={enabledErrId} message={fieldErrors.enabled} />

      <div className="zaimu-grid">
        <div className="space-y-1 text-sm">
          <span>Jam (MYT)</span>
          <ModernSelect
            name="hour"
            defaultValue={String(hour)}
            ariaLabel="Jam ringkasan harian (MYT)"
            ariaInvalid={Boolean(fieldErrors.hour)}
            ariaDescribedby={fieldErrors.hour ? hourErrId : undefined}
            onValueChange={(val) => {
              setHour(coerceHour(Number(val)));
              clearError("hour");
            }}
            options={HOURS.map((h) => ({
              value: String(h),
              label: formatHourOption(h),
            }))}
          />
          <FieldError id={hourErrId} message={fieldErrors.hour} />
        </div>

        <div className="space-y-1 text-sm">
          <span>Minit</span>
          <ModernSelect
            name="minute"
            defaultValue={String(minute)}
            ariaLabel="Minit ringkasan harian"
            ariaInvalid={Boolean(fieldErrors.minute)}
            ariaDescribedby={fieldErrors.minute ? minuteErrId : undefined}
            onValueChange={(val) => {
              setMinute(coerceMinute(Number(val)));
              clearError("minute");
            }}
            options={ALLOWED_DIGEST_MINUTES.map((m) => ({
              value: String(m),
              label: `:${String(m).padStart(2, "0")}`,
            }))}
          />
          <FieldError id={minuteErrId} message={fieldErrors.minute} />
        </div>
      </div>

      <button type="submit" disabled={isPending} className="zaimu-action">
        {isPending ? "Menyimpan..." : "Simpan jadual ringkasan"}
      </button>
    </form>
  );
}

export function CommitmentReminderForm({
  commitmentId,
  commitmentName,
  initialDays,
}: {
  commitmentId: string;
  commitmentName: string;
  initialDays: number[];
}) {
  const idPrefix = useId();
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    saveCommitmentRemindersState,
    null,
  );
  const [daysInput, setDaysInput] = useState(() =>
    initialDays
      .slice()
      .sort((a, b) => b - a)
      .join(", "),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const lastHandledRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastHandledRef.current) return;
    lastHandledRef.current = state;
    if (state.ok) {
      setFieldErrors({});
    } else {
      setFieldErrors(state.fieldErrors ?? {});
    }
  }, [state]);

  function clearError(key: string) {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  const daysErrId = `${idPrefix}-days-err`;
  const daysHintId = `${idPrefix}-days-hint`;
  const commitmentErrId = `${idPrefix}-commitment-err`;

  return (
    <form action={formAction} className="mt-3 space-y-3">
      <input type="hidden" name="commitment" value={commitmentId} />
      <ActionBanner state={state} />
      <FieldError id={commitmentErrId} message={fieldErrors.commitment} />

      <label className="block text-sm">
        Hari peringatan sebelum tarikh matang untuk {commitmentName}
        <input
          type="text"
          name="days"
          inputMode="text"
          value={daysInput}
          placeholder="Contoh: 7, 3, 1, 0"
          onChange={(e) => {
            setDaysInput(e.target.value);
            clearError("days");
          }}
          aria-invalid={Boolean(fieldErrors.days)}
          aria-describedby={fieldErrors.days ? `${daysHintId} ${daysErrId}` : daysHintId}
          className={inputClass}
        />
        <span id={daysHintId} className="mt-1 block text-xs text-slate-600">
          Masukkan nombor hari ({MIN_REMINDER_DAYS}–{MAX_REMINDER_DAYS}, maks{" "}
          {MAX_REMINDERS_PER_COMMITMENT}) dipisahkan koma. Kosongkan untuk padam semua peringatan.
        </span>
        <FieldError id={daysErrId} message={fieldErrors.days} />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={isPending} className="zaimu-action">
          {isPending ? "Menyimpan..." : "Simpan peringatan"}
        </button>
        {daysInput.trim().length > 0 && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              setDaysInput("");
              clearError("days");
            }}
            className="zaimu-secondary"
          >
            Kosongkan medan
          </button>
        )}
      </div>
    </form>
  );
}

export function GenerateMonthForm({
  defaultMonth,
  minMonth,
  maxMonth,
}: {
  defaultMonth: string;
  minMonth?: string;
  maxMonth?: string;
}) {
  const idPrefix = useId();
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    generateCommitmentMonthState,
    null,
  );
  const [month, setMonth] = useState(defaultMonth);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const lastHandledRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastHandledRef.current) return;
    lastHandledRef.current = state;
    if (state.ok) {
      setFieldErrors({});
    } else {
      setFieldErrors(state.fieldErrors ?? {});
    }
  }, [state]);

  function clearError(key: string) {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  const monthErrId = `${idPrefix}-month-err`;
  const monthHintId = `${idPrefix}-month-hint`;

  return (
    <form action={formAction} className="mt-4 space-y-3">
      <ActionBanner state={state} />

      <label className="block text-sm">
        Bulan sasaran (YYYY-MM)
        <input
          type="month"
          name="month"
          value={month}
          min={minMonth}
          max={maxMonth}
          placeholder="YYYY-MM"
          pattern="\d{4}-\d{2}"
          required
          onChange={(e) => {
            setMonth(e.target.value);
            clearError("month");
          }}
          aria-invalid={Boolean(fieldErrors.month)}
          aria-describedby={fieldErrors.month ? `${monthHintId} ${monthErrId}` : monthHintId}
          className={inputClass}
        />
        <span id={monthHintId} className="mt-1 block text-xs text-slate-600">
          Julat dibenarkan dalam sandbox: bulan lepas hingga 3 bulan ke hadapan (MYT).
        </span>
        <FieldError id={monthErrId} message={fieldErrors.month} />
      </label>

      <button type="submit" disabled={isPending} className="zaimu-action">
        {isPending ? "Menjana bil..." : "Jana bil bulanan"}
      </button>
    </form>
  );
}
