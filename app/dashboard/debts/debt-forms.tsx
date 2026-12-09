"use client";

import { useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import type { ActorProfile } from "../../../lib/household-actors";
import { ModernSelect } from "../custom-select";
import { ModernDatePicker } from "../modern-date-picker";
import { emitActionToast } from "../action-toast";
import { createDebtState, settleDebtState, updateDebtMetaState } from "./actions";

const compactInput =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900";

function nextRequestId(): string {
  return crypto.randomUUID();
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-[11px] font-medium text-rose-700">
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
        className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
      >
        {state.message}
      </p>
    );
  }
  return (
    <div role="alert" className="space-y-1 text-xs">
      <p>{state.message}</p>
      {state.retryable && (
        <p className="text-[11px]">
          Nilai borang dikekalkan. Tekan simpan semula untuk mencuba lagi dengan permintaan yang sama.
        </p>
      )}
    </div>
  );
}

export function CreateDebtForm({
  today,
  initialRequestId,
  actors = [],
}: {
  today: string;
  initialRequestId: string;
  actors?: ActorProfile[];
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
  const [monthly, setMonthly] = useState("");
  const [owner, setOwner] = useState("joint");
  const [category, setCategory] = useState("personal");
  const [lender, setLender] = useState("");
  const [dueDay, setDueDay] = useState("");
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
      setMonthly("");
      setOwner("joint");
      setCategory("personal");
      setLender("");
      setDueDay("");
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

  const ownerOptions = useMemo(() => {
    const names = actors.map((a) => a.name).join(" & ");
    return [
      { value: "joint", label: names ? `Bersama (${names})` : "Bersama (Suami & Isteri)" },
      ...actors.map((a) => ({ value: `member:${a.userId}`, label: a.name })),
    ];
  }, [actors]);

  const nameErrId = `${idPrefix}-name-err`;
  const principalErrId = `${idPrefix}-principal-err`;
  const monthlyErrId = `${idPrefix}-monthly-err`;
  const ownerErrId = `${idPrefix}-owner-err`;
  const openingErrId = `${idPrefix}-opening-err`;
  const requestErrId = `${idPrefix}-request-err`;

  return (
    <form action={formAction} className="space-y-3 text-xs">
      <input type="hidden" name="request" value={requestId} />
      <ActionBanner state={state} />
      <FieldError id={requestErrId} message={fieldErrors.request} />

      {/* Row 1: Primary Loan Identity & Amounts (Balanced 3-Column Grid) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block space-y-1 font-medium text-slate-700">
          <span>Nama Pinjaman</span>
          <input
            name="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              onUserEdit(["name"]);
            }}
            placeholder="cth: Kereta JUK7156 / Rumah"
            required
            maxLength={120}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? nameErrId : undefined}
            className={compactInput}
          />
          <FieldError id={nameErrId} message={fieldErrors.name} />
        </label>

        <label className="block space-y-1 font-medium text-slate-700">
          <span>Baki Semasa (RM)</span>
          <input
            name="principal"
            inputMode="decimal"
            value={principal}
            onChange={(e) => {
              setPrincipal(e.target.value);
              onUserEdit(["principal"]);
            }}
            placeholder="15000.00"
            required
            aria-invalid={Boolean(fieldErrors.principal)}
            aria-describedby={fieldErrors.principal ? principalErrId : undefined}
            className={`${compactInput} zaimu-money`}
          />
          <FieldError id={principalErrId} message={fieldErrors.principal} />
        </label>

        <label className="block space-y-1 font-medium text-slate-700">
          <span>
            {category === "paylater" || category === "credit_card"
              ? "Bil Bulan Ini / Anggaran (RM)"
              : "Ansuran Bulanan (RM)"}
          </span>
          <input
            name="monthly"
            inputMode="decimal"
            value={monthly}
            onChange={(e) => {
              setMonthly(e.target.value);
              onUserEdit(["monthly"]);
            }}
            placeholder={category === "paylater" || category === "credit_card" ? "cth: 218.50 (pilihan)" : "580.00"}
            aria-invalid={Boolean(fieldErrors.monthly)}
            aria-describedby={fieldErrors.monthly ? monthlyErrId : undefined}
            className={`${compactInput} zaimu-money`}
          />
          <FieldError id={monthlyErrId} message={fieldErrors.monthly} />
        </label>
      </div>

      {/* Row 2: Due Date (Day), Tarikh Baki (Center so calendar never clips), Account Owner */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block space-y-1 font-medium text-slate-700">
          <span>Due Date (Haribulan)</span>
          <input
            name="due_day"
            type="number"
            min={1}
            max={31}
            inputMode="numeric"
            value={dueDay}
            onChange={(e) => {
              setDueDay(e.target.value);
              onUserEdit(["due_day"]);
            }}
            placeholder="cth: 5 (1–31)"
            className={`${compactInput} zaimu-money`}
          />
          <FieldError id={`${idPrefix}-due-day-err`} message={fieldErrors.due_day} />
        </label>

        <div className="space-y-1 font-medium text-slate-700">
          <span>Tarikh Baki</span>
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

        <div className="space-y-1 font-medium text-slate-700">
          <span>Pemilik Akaun</span>
          <ModernSelect
            name="owner"
            defaultValue={owner}
            ariaLabel="Pemilik akaun pinjaman"
            ariaInvalid={Boolean(fieldErrors.owner)}
            ariaDescribedby={fieldErrors.owner ? ownerErrId : undefined}
            onValueChange={(val) => {
              setOwner(val);
              onUserEdit(["owner"]);
            }}
            options={ownerOptions}
          />
          <FieldError id={ownerErrId} message={fieldErrors.owner} />
        </div>
      </div>

      {/* Row 3: Category, Bank/Institution, Payable vs Receivable */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1 font-medium text-slate-700">
          <span>Kategori</span>
          <ModernSelect
            name="category"
            defaultValue={category}
            ariaLabel="Kategori pinjaman"
            onValueChange={(val) => {
              setCategory(val);
              onUserEdit(["category"]);
            }}
            options={[
              { value: "home", label: "Rumah" },
              { value: "vehicle", label: "Kenderaan" },
              { value: "education", label: "Pendidikan" },
              { value: "credit_card", label: "Kad Kredit" },
              { value: "paylater", label: "PayLater / Kredit (TikTok, RYT, SPay)" },
              { value: "personal", label: "Peribadi" },
              { value: "other", label: "Lain-lain" },
            ]}
          />
        </div>

        <label className="block space-y-1 font-medium text-slate-700">
          <span>Bank / Institusi</span>
          <input
            name="lender"
            value={lender}
            onChange={(e) => {
              setLender(e.target.value);
              onUserEdit(["lender"]);
            }}
            placeholder="cth: Maybank Islamic"
            maxLength={120}
            className={compactInput}
          />
        </label>

        <div className="space-y-1 font-medium text-slate-700">
          <span>Jenis</span>
          <ModernSelect
            name="direction"
            defaultValue={direction}
            ariaLabel="Jenis hutang"
            onValueChange={(val) => {
              setDirection(val === "receivable" ? "receivable" : "payable");
              onUserEdit(["direction"]);
            }}
            options={[
              { value: "payable", label: "Perlu dibayar" },
              { value: "receivable", label: "Perlu diterima" },
            ]}
          />
        </div>
      </div>

      <p className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
        <strong>Tip:</strong> Masukkan baki terkini pada tarikh pembukaan. Jika tarikh ansuran bulan ini sudah lepas sebelum tarikh pembukaan, peringatan ansuran pertama akan bermula bulan hadapan.
      </p>

      <div className="flex justify-end gap-2 pt-1">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1e3a5f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-600"
        >
          {isPending ? "Menyimpan..." : "Simpan Pinjaman"}
        </button>
      </div>
    </form>
  );
}

export function SettleDebtForm({
  debtId,
  direction,
  openingOn,
  today,
  initialRequestId,
  defaultPrincipal = "0",
}: {
  debtId: string;
  direction: "payable" | "receivable";
  openingOn: string;
  today: string;
  initialRequestId: string;
  defaultPrincipal?: string;
}) {
  const idPrefix = useId();
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    settleDebtState,
    null,
  );
  const [requestId, setRequestId] = useState(initialRequestId);
  const [rotateOnEdit, setRotateOnEdit] = useState(false);
  const [principal, setPrincipal] = useState(defaultPrincipal);
  const [interest, setInterest] = useState("0");
  const [personal, setPersonal] = useState("0");
  const [date, setDate] = useState(today);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const lastHandledStateRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastHandledStateRef.current) return;
    lastHandledStateRef.current = state;
    if (state.ok) {
      setPrincipal(defaultPrincipal);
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
  }, [state, today, defaultPrincipal]);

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
    <form action={formAction} className="mt-2 space-y-2.5 text-xs">
      <input type="hidden" name="request" value={requestId} />
      <input type="hidden" name="debt" value={debtId} />
      <ActionBanner state={state} />
      <FieldError id={requestErrId} message={fieldErrors.request} />
      <FieldError id={debtErrId} message={fieldErrors.debt} />

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <label className="block space-y-1 font-medium text-slate-700">
          <span>Prinsipal (RM)</span>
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
            className={`${compactInput} zaimu-money`}
          />
          <FieldError id={principalErrId} message={fieldErrors.principal} />
        </label>

        {direction === "payable" ? (
          <>
            <label className="block space-y-1 font-medium text-slate-700">
              <span>Faedah / Keuntungan (RM)</span>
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
                className={`${compactInput} zaimu-money`}
              />
              <FieldError id={interestErrId} message={fieldErrors.interest} />
            </label>

            <label className="block space-y-1 font-medium text-slate-700">
              <span>Dana peribadi (RM)</span>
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
                className={`${compactInput} zaimu-money`}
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

        <div className="space-y-1 font-medium text-slate-700">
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
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <span className="text-[11px] text-slate-500">
          {direction === "payable"
            ? "Baki bayaran diambil dari Akaun Bersama."
            : "Direkodkan sebagai kutipan masuk."}
        </span>
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-[36px] items-center rounded-xl bg-[#1e3a5f] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-600"
        >
          {isPending
            ? "Menyimpan..."
            : direction === "payable"
              ? "Sahkan Bayaran"
              : "Sahkan Kutipan"}
        </button>
      </div>
    </form>
  );
}

export function EditDebtMetaForm({
  debtId,
  initialName,
  initialRemainingSen = null,
  initialMonthlySen,
  initialDueDay,
  initialLender,
  initialCategory,
  initialOwnerScope,
  initialOwnerUserId,
  actors = [],
  onSaved,
}: {
  debtId: string;
  initialName: string;
  initialRemainingSen?: number | null;
  initialMonthlySen: number | null;
  initialDueDay: number | null;
  initialLender: string | null;
  initialCategory: string | null;
  initialOwnerScope: "joint" | "member";
  initialOwnerUserId: string | null;
  actors?: ActorProfile[];
  onSaved?: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [remainingBalance, setRemainingBalance] = useState(
    initialRemainingSen !== null && initialRemainingSen >= 0
      ? (initialRemainingSen / 100).toFixed(2)
      : "",
  );
  const [monthly, setMonthly] = useState(
    initialMonthlySen && initialMonthlySen > 0 ? (initialMonthlySen / 100).toFixed(2) : "",
  );
  const [dueDay, setDueDay] = useState(initialDueDay ? String(initialDueDay) : "");
  const [lender, setLender] = useState(initialLender ?? "");
  const [category, setCategory] = useState(initialCategory ?? "personal");
  const [owner, setOwner] = useState(
    initialOwnerScope === "member" && initialOwnerUserId
      ? `member:${initialOwnerUserId}`
      : "joint",
  );
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    updateDebtMetaState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? "Pinjaman dikemaskini" : "Semak maklumat pinjaman",
      state.message,
    );
    if (state.ok) {
      onSaved?.();
    }
  }, [state, onSaved]);

  const ownerOptions = useMemo(() => {
    const names = actors.map((a) => a.name).join(" & ");
    return [
      { value: "joint", label: names ? `Bersama (${names})` : "Bersama (Suami & Isteri)" },
      ...actors.map((a) => ({ value: `member:${a.userId}`, label: a.name })),
    ];
  }, [actors]);

  return (
    <form action={formAction} className="space-y-3 text-xs">
      <input type="hidden" name="debt" value={debtId} />
      <input
        type="hidden"
        name="initial_remaining_sen"
        value={initialRemainingSen !== null ? String(initialRemainingSen) : ""}
      />
      <ActionBanner state={state} />

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <label className="block space-y-1 font-medium text-slate-700">
          <span>Nama Pinjaman</span>
          <input
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={120}
            className={compactInput}
          />
        </label>

        <label className="block space-y-1 font-medium text-slate-700">
          <span>Baki Semasa (RM)</span>
          <input
            name="remaining_balance"
            inputMode="decimal"
            value={remainingBalance}
            onChange={(e) => setRemainingBalance(e.target.value)}
            placeholder="cth: 1500.00"
            className={`${compactInput} zaimu-money`}
          />
        </label>

        <label className="block space-y-1 font-medium text-slate-700">
          <span>Bank / Institusi</span>
          <input
            name="lender"
            value={lender}
            onChange={(e) => setLender(e.target.value)}
            placeholder="cth: Maybank Islamic"
            maxLength={120}
            className={compactInput}
          />
        </label>

        <label className="block space-y-1 font-medium text-slate-700">
          <span>
            {category === "paylater" || category === "credit_card"
              ? "Bil Bulan Ini / Anggaran (RM)"
              : "Ansuran Bulanan (RM)"}
          </span>
          <input
            name="monthly"
            inputMode="decimal"
            value={monthly}
            onChange={(e) => setMonthly(e.target.value)}
            placeholder={category === "paylater" || category === "credit_card" ? "cth: 218.50" : "580.00"}
            className={`${compactInput} zaimu-money`}
          />
        </label>

        <label className="block space-y-1 font-medium text-slate-700">
          <span>Due Date (Haribulan, 1–31)</span>
          <input
            name="due_day"
            type="number"
            min={1}
            max={31}
            inputMode="numeric"
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value)}
            placeholder="cth: 5"
            className={`${compactInput} zaimu-money`}
          />
        </label>

        <div className="space-y-1 font-medium text-slate-700">
          <span>Kategori</span>
          <ModernSelect
            name="category"
            defaultValue={category}
            ariaLabel="Sunting kategori pinjaman"
            onValueChange={setCategory}
            options={[
              { value: "home", label: "Rumah" },
              { value: "vehicle", label: "Kenderaan" },
              { value: "education", label: "Pendidikan" },
              { value: "credit_card", label: "Kad Kredit" },
              { value: "paylater", label: "PayLater / Kredit (TikTok, RYT, SPay)" },
              { value: "personal", label: "Peribadi" },
              { value: "other", label: "Lain-lain" },
            ]}
          />
        </div>

        <div className="space-y-1 font-medium text-slate-700">
          <span>Pemilik Akaun</span>
          <ModernSelect
            name="owner"
            defaultValue={owner}
            ariaLabel="Sunting pemilik akaun pinjaman"
            onValueChange={setOwner}
            options={ownerOptions}
          />
        </div>
      </div>

      <div className="flex justify-end pt-1">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-[36px] items-center rounded-xl bg-[#1e3a5f] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-600 disabled:opacity-60"
        >
          {isPending ? "Menyimpan..." : "Simpan Perubahan"}
        </button>
      </div>
    </form>
  );
}

