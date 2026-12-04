"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import type { HistoryKind, HistoryPageRow } from "../../../lib/history-page.mjs";
import { parseMyrDraftToSen } from "../../../lib/malaysia-catalog";
import { emitActionToast } from "../action-toast";
import { ModernDatePicker } from "../modern-date-picker";
import { ModernSelect } from "../custom-select";
import { createCategoryState, manageTransactionState, recordTransferState } from "./actions";

const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2";
const button = "zaimu-action";

export type CategoryOption = {
  id: string;
  name: string;
};

type FundingMode = "joint" | "personal" | "split";

function money(sen: number): string {
  return new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(sen / 100);
}

function newUuid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
}

/**
 * Collapsible wrapper that starts closed by default, and opens automatically
 * only when the user arrives via #rekod (e.g. tapping the mobile center + Rekod button).
 */
export function RecordDisclosureCard({ children }: { children: React.ReactNode }) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#rekod" && detailsRef.current) {
      detailsRef.current.open = true;
    }
  }, []);

  return (
    <details ref={detailsRef} id="rekod" className="zaimu-card p-4">
      <summary className="cursor-pointer font-semibold">+ Rekod belanja atau pendapatan</summary>
      {children}
    </details>
  );
}

/**
 * Zero-jump filter bar for Perbelanjaan: uses router.replace(..., { scroll: false })
 * so changing filter never jumps back to the top of the page.
 */
export function TxFilterBar({
  selectedKind,
  options,
}: {
  selectedKind: HistoryKind;
  options: ReadonlyArray<{ value: HistoryKind; label: string }>;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<string>(selectedKind);

  useEffect(() => {
    setKind(selectedKind);
  }, [selectedKind]);

  function applyKind(nextKind: string) {
    setKind(nextKind);
    const qs = nextKind && nextKind !== "all" ? `?kind=${encodeURIComponent(nextKind)}` : "";
    router.replace(`/dashboard/transactions${qs}`, { scroll: false });
  }

  return (
    <div className="flex flex-wrap items-end gap-2.5">
      <div className="min-w-[13rem] flex-1 space-y-1 text-xs font-medium text-slate-600 sm:max-w-xs">
        <span>Jenis rekod</span>
        <ModernSelect
          name="kind"
          defaultValue={kind}
          onValueChange={applyKind}
          ariaLabel="Tapis mengikut jenis perbelanjaan"
          options={options}
        />
      </div>
      {kind !== "all" && (
        <button
          type="button"
          onClick={() => applyKind("all")}
          className="zaimu-secondary text-xs"
        >
          Reset tapisan
        </button>
      )}
    </div>
  );
}

export function AddCategoryMiniForm() {
  const [name, setName] = useState("");
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    createCategoryState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? "Kategori ditambah" : "Semak nama kategori",
      state.message,
    );
    if (state.ok) setName("");
  }, [state]);

  return (
    <form action={formAction} className="mt-2 flex flex-wrap items-center gap-2">
      <input
        name="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Nama kategori baru (cth: Kucing / Hobi)"
        maxLength={60}
        required
        className="min-w-[12rem] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
      />
      <button type="submit" disabled={isPending} className="zaimu-secondary text-xs">
        {isPending ? "Menambah..." : "+ Tambah"}
      </button>
    </form>
  );
}

export type TxPrefill = {
  description: string;
  amount: string;
  kind: string;
  nonce: number;
};

export function TransactionInlineForm({
  row,
  today,
  externalSen = 0,
  categories = [],
  initialCategoryId = "",
  prefill = null,
}: {
  row?: HistoryPageRow;
  today: string;
  externalSen?: number;
  categories?: readonly CategoryOption[];
  initialCategoryId?: string;
  prefill?: TxPrefill | null;
}) {
  const [txId, setTxId] = useState(() => row?.id ?? newUuid());
  const [kind, setKind] = useState<string>(row?.kind ?? prefill?.kind ?? "expense");
  const [categoryId, setCategoryId] = useState<string>(initialCategoryId || categories[0]?.id || "");
  const [description, setDescription] = useState(row?.description ?? prefill?.description ?? "");
  const [amount, setAmount] = useState(
    row ? (row.amount / 100).toFixed(2) : (prefill?.amount ?? ""),
  );
  const [date, setDate] = useState(row?.occurred_on ?? today);

  useEffect(() => {
    if (!prefill || row) return;
    setKind(prefill.kind === "income" ? "income" : "expense");
    setDescription(prefill.description);
    setAmount(prefill.amount);
    setDate(today);
    setTxId(newUuid());
  }, [prefill, row, today]);

  const initialMode: FundingMode = row
    ? externalSen > 0 || (row.personal > 0 && row.personal < row.amount)
      ? "split"
      : row.personal > 0 && row.personal === row.amount
        ? "personal"
        : "joint"
    : "joint";

  const [fundingMode, setFundingMode] = useState<FundingMode>(initialMode);
  const [personal, setPersonal] = useState(row ? (row.personal / 100).toFixed(2) : "0");
  const [external, setExternal] = useState(row ? (externalSen / 100).toFixed(2) : "0");

  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    manageTransactionState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? (row ? "Perubahan disimpan" : "Perbelanjaan direkodkan") : "Semak maklumat",
      state.message,
    );
    if (state.ok && !row) {
      setDescription("");
      setAmount("");
      setPersonal("0");
      setExternal("0");
      setFundingMode("joint");
      setDate(today);
      setTxId(newUuid());
    }
  }, [state, row, today]);

  const isExpense = kind === "expense";
  const amountSen = parseMyrDraftToSen(amount) ?? 0;
  const personalSen =
    !isExpense
      ? 0
      : fundingMode === "personal"
        ? amountSen
        : fundingMode === "joint"
          ? 0
          : (parseMyrDraftToSen(personal) ?? 0);
  const extSen = !isExpense || fundingMode !== "split" ? 0 : (parseMyrDraftToSen(external) ?? 0);
  const jointSen = Math.max(0, amountSen - personalSen - extSen);

  const submittedPersonal = !isExpense
    ? "0"
    : fundingMode === "personal"
      ? amount.trim() || "0"
      : fundingMode === "joint"
        ? "0"
        : personal;
  const submittedExternal = !isExpense || fundingMode !== "split" ? "0" : external;

  return (
    <form action={formAction} className="mt-3 space-y-3">
      <input type="hidden" name="id" value={row?.id ?? txId} />
      <input type="hidden" name="operation" value={row ? "edit" : "create"} />
      {row && <input type="hidden" name="revision" value={row.revision} />}
      {row ? (
        <input type="hidden" name="kind" value={row.kind} />
      ) : (
        <div className="space-y-1 text-sm">
          <span>Jenis</span>
          <ModernSelect
            name="kind"
            defaultValue={kind}
            onValueChange={setKind}
            ariaLabel="Jenis rekod"
            options={[
              { value: "expense", label: "Perbelanjaan (Duit keluar)" },
              { value: "income", label: "Pendapatan (Gaji / bonus / duit masuk)" },
            ]}
          />
        </div>
      )}

      {categories.length > 0 && (
        <div className="space-y-1 text-sm">
          <span>Kategori</span>
          <ModernSelect
            name="category_id"
            defaultValue={categoryId}
            onValueChange={setCategoryId}
            ariaLabel="Pilih kategori perbelanjaan"
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
          />
        </div>
      )}

      <label className="block text-sm">
        Butiran
        <input
          name="description"
          required
          maxLength={240}
          placeholder="Contoh: Minyak petrol Petronas / Sunscreen Watsons / Gaji"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={input}
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Amaun (RM)
          <input
            name="amount"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            className={input}
          />
        </label>
        <div className="space-y-1 text-sm">
          <span>Tarikh</span>
          <ModernDatePicker
            name="date"
            required
            max={today}
            defaultValue={date}
            onValueChange={setDate}
            ariaLabel="Tarikh perbelanjaan"
          />
        </div>
      </div>

      {/* 3 Quick-Pick Funding Source Buttons (auto-hidden when Jenis = Pendapatan) */}
      {isExpense ? (
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
          <span className="block text-xs font-semibold text-slate-700">Bayar guna duit mana?</span>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3" role="radiogroup" aria-label="Sumber dana bayaran">
            {(
              [
                ["personal", "Duit Sendiri (100%)"],
                ["joint", "Akaun Bersama (100%)"],
                ["split", "Kongsi / Pecah Dana"],
              ] as const
            ).map(([mode, label]) => {
              const active = fundingMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setFundingMode(mode)}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? "border-[#1e3a5f] bg-[#1e3a5f] text-white shadow-xs"
                      : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {fundingMode === "split" ? (
            <div className="space-y-2.5 pt-1">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="block text-xs font-medium text-slate-700">
                  Duit sendiri (RM)
                  <input
                    name="personal"
                    inputMode="decimal"
                    required
                    value={personal}
                    onChange={(e) => setPersonal(e.target.value)}
                    className={input}
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Dana luar / orang lain (RM · pilihan)
                  <input
                    name="external"
                    inputMode="decimal"
                    value={external}
                    onChange={(e) => setExternal(e.target.value)}
                    className={input}
                  />
                </label>
              </div>
              {amountSen > 0 && (
                <p className="text-xs text-slate-600">
                  Baki automatik daripada <strong>Akaun Bersama</strong>:{" "}
                  <span className="zaimu-money font-bold text-slate-900">{money(jointSen)}</span>
                </p>
              )}
            </div>
          ) : (
            <>
              <input type="hidden" name="personal" value={submittedPersonal} />
              <input type="hidden" name="external" value={submittedExternal} />
              <p className="text-[11px] text-slate-500">
                {fundingMode === "personal"
                  ? "100% direkodkan daripada dana peribadi anda."
                  : "100% direkodkan daripada Akaun Bersama keluarga."}
              </p>
            </>
          )}
        </div>
      ) : (
        <>
          <input type="hidden" name="personal" value="0" />
          <input type="hidden" name="external" value="0" />
        </>
      )}

      <button type="submit" disabled={isPending} className={button}>
        {isPending ? "Menyimpan..." : row ? "Simpan perubahan" : "Rekod perbelanjaan"}
      </button>
    </form>
  );
}

export function TransferInlineForm({ today }: { today: string }) {
  const [requestId, setRequestId] = useState(() => newUuid());
  const [kind, setKind] = useState("transfer");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);

  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    recordTransferState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? "Pindahan direkodkan" : "Semak pindahan",
      state.message,
    );
    if (state.ok) {
      setDescription("");
      setAmount("");
      setDate(today);
      setRequestId(newUuid());
    }
  }, [state, today]);

  return (
    <form action={formAction} className="mt-3 max-w-lg space-y-3">
      <input type="hidden" name="request" value={requestId} />
      <p className="text-xs text-slate-600">
        Pindahan dalaman dan simpanan direkod berasingan supaya tidak dikira sebagai perbelanjaan hangus (BR-011).
      </p>
      <div className="space-y-1 text-sm">
        <span>Jenis pergerakan</span>
        <ModernSelect
          name="kind"
          defaultValue={kind}
          onValueChange={setKind}
          ariaLabel="Jenis pergerakan dana"
          options={[
            { value: "transfer", label: "Pindahan dalaman (Internal transfer)" },
            { value: "savings", label: "Simpanan (Tabung Haji / ASB / Dana)" },
          ]}
        />
      </div>
      <label className="block text-sm">
        Butiran
        <input
          name="description"
          required
          maxLength={240}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={input}
        />
      </label>
      <label className="block text-sm">
        Amaun (RM)
        <input
          name="amount"
          inputMode="decimal"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={input}
        />
      </label>
      <div className="space-y-1 text-sm">
        <span>Tarikh</span>
        <ModernDatePicker
          name="date"
          required
          max={today}
          defaultValue={date}
          onValueChange={setDate}
          ariaLabel="Tarikh pindahan"
        />
      </div>
      <button type="submit" disabled={isPending} className={button}>
        {isPending ? "Menyimpan..." : "Rekod pindahan / simpanan"}
      </button>
    </form>
  );
}
