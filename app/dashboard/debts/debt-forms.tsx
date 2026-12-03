"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import { ModernSelect } from "../custom-select";
import { ModernDatePicker } from "../modern-date-picker";
import { emitActionToast } from "../action-toast";
import { createDebtState, settleDebtState } from "./actions";

const inputClass = "mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2.5";
const btnClass = "zaimu-action";

function nextRequestId(): string {
  return crypto.randomUUID();
}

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
      state.ok ? "Rekod hutang disimpan" : "Semak rekod hutang",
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
          Nilai borang dikekalkan. Tekan simpan semula untuk mencuba lagi dengan permintaan yang sama.
        </p>
      )}
    </div>
  );
}

export function CreateDebtForm({
  today,
  initialRequestId,
}: {
  today: string;
  initialRequestId: string;
}) {
  const idPrefix = useId();
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    createDebtState,
    null,
  );
  const [requestId, setRequestId] = useState(initialRequestId);
  const [rotateOnEdit, setRotateOnEdit] = useState(false);
  const [name, setName] = useState("");
  const [direction, setDirection] = useState<"payable" | "receivable">("payable");
  const [principal, setPrincipal] = useState("");
  const [opening, setOpening] = useState(today);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const lastHandledStateRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastHandledStateRef.current) return;
    lastHandledStateRef.current = state;
    if (state.ok) {
      setName("");
      setDirection("payable");
      setPrincipal("");
      setOpening(today);
      setFieldErrors({});
      setRotateOnEdit(false);
      setRequestId(nextRequestId());
    } else {
      setFieldErrors(state.fieldErrors ?? {});
      if (state.code === "conflict" || Boolean(state.fieldErrors?.request)) {
        setRequestId(nextRequestId());
        setRotateOnEdit(false);
      } else {
        setRotateOnEdit(true);
      }
    }
  }, [state, today]);

  function onUserEdit(clearedKeys: string[]) {
    if (rotateOnEdit) {
      setRequestId(nextRequestId());
      setRotateOnEdit(false);
    }
    setFieldErrors((prev) => {
      if (!clearedKeys.some((k) => k in prev)) return prev;
      const next = { ...prev };
      for (const k of clearedKeys) delete next[k];
      return next;
    });
  }

  const nameErrId = `${idPrefix}-name-err`;
  const directionErrId = `${idPrefix}-direction-err`;
  const principalErrId = `${idPrefix}-principal-err`;
  const openingErrId = `${idPrefix}-opening-err`;
  const requestErrId = `${idPrefix}-request-err`;

  return (
    <form action={formAction} className="mt-4 space-y-3">
      <input type="hidden" name="request" value={requestId} />
      <ActionBanner state={state} />
      <FieldError id={requestErrId} message={fieldErrors.request} />

      <label className="block text-sm">
        Nama hutang
        <input
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            onUserEdit(["name"]);
          }}
          required
          maxLength={120}
          aria-invalid={Boolean(fieldErrors.name)}
          aria-describedby={fieldErrors.name ? nameErrId : undefined}
          className={inputClass}
        />
        <FieldError id={nameErrId} message={fieldErrors.name} />
      </label>

      <div className="space-y-1 text-sm">
        <span>Jenis</span>
        <ModernSelect
          name="direction"
          defaultValue={direction}
          ariaLabel="Jenis hutang"
          ariaInvalid={Boolean(fieldErrors.direction)}
          ariaDescribedby={fieldErrors.direction ? directionErrId : undefined}
          onValueChange={(val) => {
            setDirection(val === "receivable" ? "receivable" : "payable");
            onUserEdit(["direction"]);
          }}
          options={[
            { value: "payable", label: "Perlu dibayar (Payable)" },
            { value: "receivable", label: "Perlu diterima (Receivable)" },
          ]}
        />
        <FieldError id={directionErrId} message={fieldErrors.direction} />
      </div>

      <label className="block text-sm">
        Baki prinsipal pembukaan (RM)
        <input
          name="principal"
          inputMode="decimal"
          value={principal}
          onChange={(e) => {
            setPrincipal(e.target.value);
            onUserEdit(["principal"]);
          }}
          required
          aria-invalid={Boolean(fieldErrors.principal)}
          aria-describedby={fieldErrors.principal ? principalErrId : undefined}
          className={inputClass}
        />
        <FieldError id={principalErrId} message={fieldErrors.principal} />
      </label>

      <div className="space-y-1 text-sm">
        <span>Tarikh baki pembukaan</span>
        <ModernDatePicker
          name="opening"
          defaultValue={opening}
          max={today}
          required
          ariaLabel="Tarikh baki pembukaan hutang"
          onValueChange={(iso) => {
            setOpening(iso);
            onUserEdit(["opening"]);
          }}
        />
        <FieldError id={openingErrId} message={fieldErrors.opening} />
      </div>

      <button type="submit" disabled={isPending} className={btnClass}>
        {isPending ? "Menyimpan..." : "Simpan baki pembukaan"}
      </button>
    </form>
  );
}

export function SettleDebtForm({
  debtId,
  direction,
  openingOn,
  today,
  initialRequestId,
}: {
  debtId: string;
  direction: "payable" | "receivable";
  openingOn: string;
  today: string;
  initialRequestId: string;
}) {
  const idPrefix = useId();
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    settleDebtState,
    null,
  );
  const [requestId, setRequestId] = useState(initialRequestId);
  const [rotateOnEdit, setRotateOnEdit] = useState(false);
  const [principal, setPrincipal] = useState("0");
  const [interest, setInterest] = useState("0");
  const [personal, setPersonal] = useState("0");
  const [date, setDate] = useState(today);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const lastHandledStateRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastHandledStateRef.current) return;
    lastHandledStateRef.current = state;
    if (state.ok) {
      setPrincipal("0");
      setInterest("0");
      setPersonal("0");
      setDate(today);
      setFieldErrors({});
      setRotateOnEdit(false);
      setRequestId(nextRequestId());
    } else {
      setFieldErrors(state.fieldErrors ?? {});
      if (state.code === "conflict" || Boolean(state.fieldErrors?.request)) {
        setRequestId(nextRequestId());
        setRotateOnEdit(false);
      } else {
        setRotateOnEdit(true);
      }
    }
  }, [state, today]);

  function onUserEdit(clearedKeys: string[]) {
    if (rotateOnEdit) {
      setRequestId(nextRequestId());
      setRotateOnEdit(false);
    }
    setFieldErrors((prev) => {
      if (!clearedKeys.some((k) => k in prev)) return prev;
      const next = { ...prev };
      for (const k of clearedKeys) delete next[k];
      return next;
    });
  }

  const principalErrId = `${idPrefix}-principal-err`;
  const interestErrId = `${idPrefix}-interest-err`;
  const personalErrId = `${idPrefix}-personal-err`;
  const dateErrId = `${idPrefix}-date-err`;
  const requestErrId = `${idPrefix}-request-err`;
  const debtErrId = `${idPrefix}-debt-err`;

  return (
    <form action={formAction} className="mt-3 space-y-3">
      <input type="hidden" name="request" value={requestId} />
      <input type="hidden" name="debt" value={debtId} />
      <ActionBanner state={state} />
      <FieldError id={requestErrId} message={fieldErrors.request} />
      <FieldError id={debtErrId} message={fieldErrors.debt} />

      <label className="block text-sm">
        Prinsipal (RM)
        <input
          name="principal"
          inputMode="decimal"
          value={principal}
          onChange={(e) => {
            setPrincipal(e.target.value);
            onUserEdit(["principal", "personal"]);
          }}
          required
          aria-invalid={Boolean(fieldErrors.principal)}
          aria-describedby={fieldErrors.principal ? principalErrId : undefined}
          className={inputClass}
        />
        <FieldError id={principalErrId} message={fieldErrors.principal} />
      </label>

      {direction === "payable" ? (
        <>
          <label className="block text-sm">
            Faedah (RM)
            <input
              name="interest"
              inputMode="decimal"
              value={interest}
              onChange={(e) => {
                setInterest(e.target.value);
                onUserEdit(["interest", "principal", "personal"]);
              }}
              required
              aria-invalid={Boolean(fieldErrors.interest)}
              aria-describedby={fieldErrors.interest ? interestErrId : undefined}
              className={inputClass}
            />
            <FieldError id={interestErrId} message={fieldErrors.interest} />
          </label>
          <label className="block text-sm">
            Dana peribadi (RM) — baki dari dana bersama
            <input
              name="personal"
              inputMode="decimal"
              value={personal}
              onChange={(e) => {
                setPersonal(e.target.value);
                onUserEdit(["personal"]);
              }}
              required
              aria-invalid={Boolean(fieldErrors.personal)}
              aria-describedby={fieldErrors.personal ? personalErrId : undefined}
              className={inputClass}
            />
            <FieldError id={personalErrId} message={fieldErrors.personal} />
          </label>
        </>
      ) : (
        <>
          <input type="hidden" name="interest" value="0" />
          <input type="hidden" name="personal" value="0" />
        </>
      )}

      <div className="space-y-1 text-sm">
        <span>Tarikh</span>
        <ModernDatePicker
          name="date"
          defaultValue={date}
          min={openingOn}
          max={today}
          required
          ariaLabel="Tarikh bayaran hutang"
          onValueChange={(iso) => {
            setDate(iso);
            onUserEdit(["date"]);
          }}
        />
        <FieldError id={dateErrId} message={fieldErrors.date} />
      </div>

      <button type="submit" disabled={isPending} className={btnClass}>
        {isPending ? "Menyimpan..." : "Sahkan bayaran hutang"}
      </button>
    </form>
  );
}
