"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import {
  pickDefaultCategoryId,
  suggestCategoryId,
  type CategoryHistoryHint,
} from "../../../lib/category-matcher.mjs";
import type { HistoryKind, HistoryPageRow } from "../../../lib/history-page.mjs";
import { parseMyrDraftToSen } from "../../../lib/malaysia-catalog";
import { emitActionToast } from "../action-toast";
import { ModernDatePicker } from "../modern-date-picker";
import { ModernSelect } from "../custom-select";
import {
  createCategoryState,
  manageTransactionState,
  parseExpenseReceiptAction,
  recordTransferState,
} from "./actions";

export type CategoryOption = {
  id: string;
  name: string;
};

export type CreditCardOption = {
  id: string;
  name: string;
};

type FundingMode = "joint" | "personal" | "split" | "credit";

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
    <form action={formAction} className="mt-2.5 flex items-center gap-2">
      <input
        name="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Nama kategori baru (cth: Alat Elektrik)"
        maxLength={60}
        required
        className="h-9 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
      />
      <button
        type="submit"
        disabled={isPending}
        title="Tambah kategori"
        aria-label="Tambah kategori baharu"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1e3a5f] text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
      >
        <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M10 4v12M4 10h12" />
        </svg>
      </button>
    </form>
  );
}

export type TxPrefill = {
  description: string;
  amount: string;
  kind: string;
  categoryId?: string;
  fundingMode?: FundingMode;
  nonce: number;
};

export function TransactionInlineForm({
  row,
  today,
  externalSen = 0,
  categories = [],
  creditCards = [],
  historyHints = [],
  partnerActor = null,
  selfName = "Duit sendiri",
  initialCategoryId = "",
  initialScope,
  defaultScope = "household",
  prefill = null,
  onCancel,
}: {
  row?: HistoryPageRow;
  today: string;
  externalSen?: number;
  categories?: readonly CategoryOption[];
  creditCards?: readonly CreditCardOption[];
  historyHints?: readonly CategoryHistoryHint[];
  partnerActor?: { userId: string; name: string } | null;
  selfName?: string;
  initialCategoryId?: string;
  initialScope?: "household" | "business";
  defaultScope?: "household" | "business";
  prefill?: TxPrefill | null;
  onCancel?: () => void;
}) {
  const defaultCategoryId = pickDefaultCategoryId(categories);
  const [txId, setTxId] = useState(() => row?.id ?? newUuid());
  const [kind, setKind] = useState<string>(row?.kind ?? prefill?.kind ?? "expense");
  const [expenseScope, setExpenseScope] = useState<"household" | "business">(
    initialScope ?? defaultScope,
  );
  const [categoryId, setCategoryId] = useState<string>(
    initialCategoryId || prefill?.categoryId || defaultCategoryId,
  );
  const [manualCategoryPicked, setManualCategoryPicked] = useState<boolean>(
    Boolean(row || initialCategoryId || prefill?.categoryId),
  );
  const [autoDetectedSource, setAutoDetectedSource] = useState<"history" | "keyword" | null>(null);
  const [description, setDescription] = useState(row?.description ?? prefill?.description ?? "");
  const [amount, setAmount] = useState(
    row ? (row.amount / 100).toFixed(2) : (prefill?.amount ?? ""),
  );
  const [date, setDate] = useState(row?.occurred_on ?? today);

  const initialMode: FundingMode = row
    ? externalSen > 0 || (row.personal > 0 && row.personal < row.amount)
      ? "split"
      : row.personal > 0 && row.personal === row.amount
        ? "personal"
        : "joint"
    : (prefill?.fundingMode ?? "joint");

  const [fundingMode, setFundingMode] = useState<FundingMode>(initialMode);
  const [creditDebtId, setCreditDebtId] = useState<string>(creditCards[0]?.id ?? "");
  const [personal, setPersonal] = useState(row ? (row.personal / 100).toFixed(2) : "");
  const [external, setExternal] = useState(row ? (externalSen / 100).toFixed(2) : "0");

  useEffect(() => {
    if (!prefill || row) return;
    setKind(prefill.kind === "income" ? "income" : "expense");
    setDescription(prefill.description);
    setAmount(prefill.amount);
    if (prefill.categoryId) {
      setCategoryId(prefill.categoryId);
      setManualCategoryPicked(true);
      setAutoDetectedSource(null);
    } else {
      setCategoryId(defaultCategoryId);
      setManualCategoryPicked(false);
      setAutoDetectedSource(null);
    }
    if (prefill.fundingMode) setFundingMode(prefill.fundingMode);
    setPersonal("");
    setExternal("0");
    setDate(today);
    setTxId(newUuid());
  }, [prefill, row, today, defaultCategoryId]);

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
    if (state.ok) {
      if (!row) {
        setDescription("");
        setAmount("");
        setPersonal("");
        setExternal("0");
        setFundingMode("joint");
        setCategoryId(defaultCategoryId);
        setManualCategoryPicked(false);
        setAutoDetectedSource(null);
        setDate(today);
        setTxId(newUuid());
      }
      onCancel?.();
    }
  }, [state, row, today, onCancel, defaultCategoryId]);

  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptNote, setReceiptNote] = useState<string | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleDescriptionChange(nextDesc: string) {
    setDescription(nextDesc);
    if (row || manualCategoryPicked || categories.length === 0) return;
    const suggestion = suggestCategoryId({
      description: nextDesc,
      categories,
      historyHints,
    });
    if (suggestion) {
      setCategoryId(suggestion.categoryId);
      setAutoDetectedSource(suggestion.source);
    } else {
      setCategoryId(defaultCategoryId);
      setAutoDetectedSource(null);
    }
  }

  async function compressReceiptImage(file: File): Promise<File> {
    if (!file.type.startsWith("image/") || file.size <= 350_000) return file;
    try {
      const bitmap = await createImageBitmap(file);
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        bitmap.close();
        return file;
      }
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.82),
      );
      if (!blob || blob.size >= file.size) return file;
      const baseName = file.name.replace(/\.[^.]+$/, "") || "receipt";
      return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
    } catch {
      return file;
    }
  }

  async function handleReceiptFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    setReceiptBusy(true);
    setReceiptNote("Memampatkan & mengimbas resit...");
    try {
      const uploadFile = await compressReceiptImage(rawFile);
      const fd = new FormData();
      fd.append("receipt", uploadFile);
      const res = await parseExpenseReceiptAction(fd);
      if (!res.ok) {
        setReceiptNote(res.message);
        emitActionToast("error", "Imbasan Resit", res.message);
        return;
      }
      if (res.description) {
        handleDescriptionChange(res.description);
      }
      if (res.amount) {
        setAmount(res.amount);
      }
      if (res.date && res.date <= today) {
        setDate(res.date);
      }
      setReceiptNote(res.message);
      emitActionToast("success", "Resit Diimbas", res.message);
    } catch {
      const msg =
        "Gagal menghantar gambar resit ke server (fail terlalu besar atau sambungan terputus). Cuba semula.";
      setReceiptNote(msg);
      emitActionToast("error", "Imbasan Resit", msg);
    } finally {
      setReceiptBusy(false);
      if (cameraInputRef.current) cameraInputRef.current.value = "";
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  const isExpense = kind === "expense";
  const hasCreditCards = !row && creditCards.length > 0;
  const amountSen = parseMyrDraftToSen(amount) ?? 0;
  const personalSen =
    !isExpense
      ? 0
      : fundingMode === "personal"
        ? amountSen
        : fundingMode === "joint" || fundingMode === "credit"
          ? 0
          : (parseMyrDraftToSen(personal) ?? 0);
  const extSen =
    !isExpense
      ? 0
      : fundingMode === "credit"
        ? amountSen
        : 0;
  const autoPartnerSen =
    isExpense && fundingMode === "split" && partnerActor
      ? Math.max(0, amountSen - personalSen)
      : 0;
  const splitOverflow =
    isExpense && fundingMode === "split" && amountSen > 0 && personalSen > amountSen;

  const submittedPersonal = !isExpense
    ? "0"
    : fundingMode === "personal"
      ? amount.trim() || "0"
      : fundingMode === "joint" || fundingMode === "credit"
        ? "0"
        : personal;
  const submittedExternal = !isExpense
    ? "0"
    : fundingMode === "credit"
      ? amount.trim() || "0"
      : "0";

  return (
    <form action={formAction} className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
      <input type="hidden" name="id" value={row?.id ?? txId} />
      <input type="hidden" name="operation" value={row ? "edit" : "create"} />
      {row && <input type="hidden" name="revision" value={row.revision} />}

      {/* Hybrid Snap & Capture Resit Bar (Create Mode Only) */}
      {!row && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200/80 bg-white/90 px-3 py-2.5 sm:col-span-2">
          <div className="min-w-0">
            <p className="font-bold text-slate-800">Snap &amp; Capture Resit</p>
            <p className="text-[11px] text-slate-500">
              Tangkap gambar resit atau muat naik PDF — auto-isi kedai, jumlah &amp; kategori.
            </p>
            {receiptNote && (
              <p className="mt-1 text-[11px] font-semibold text-blue-700">{receiptNote}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleReceiptFileChange}
              className="hidden"
              aria-label="Tangkap gambar resit dengan kamera"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf,.pdf"
              onChange={handleReceiptFileChange}
              className="hidden"
              aria-label="Muat naik gambar atau PDF resit"
            />
            <button
              type="button"
              disabled={receiptBusy}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a5f] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-blue-600 disabled:opacity-50"
            >
              <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 7a2 2 0 0 1 2-2h1.5L8 3.5h4L13.5 5H15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
                <circle cx="10" cy="11" r="2.75" />
              </svg>
              <span>{receiptBusy ? "Mengimbas..." : "Tangkap Resit"}</span>
            </button>
            <button
              type="button"
              disabled={receiptBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 transition hover:bg-blue-100 disabled:opacity-50"
            >
              <span>Fail / PDF</span>
            </button>
          </div>
        </div>
      )}

      {row ? (
        <input type="hidden" name="kind" value={row.kind} />
      ) : (
        <div className="space-y-1 font-medium text-slate-700">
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

      <div className="space-y-1 font-medium text-slate-700">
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

      {row && categories.length > 0 && (
        <div className="space-y-1 font-medium text-slate-700">
          <span>Kategori</span>
          <ModernSelect
            name="category_id"
            defaultValue={categoryId}
            onValueChange={setCategoryId}
            searchable
            searchPlaceholder="Cari kategori..."
            ariaLabel="Pilih kategori perbelanjaan"
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
          />
        </div>
      )}

      <label className="block space-y-1 font-medium text-slate-700 sm:col-span-2">
        <span>Butiran</span>
        <input
          name="description"
          required
          maxLength={240}
          placeholder="Contoh: Ayam Gunting / Petronas Setel / Taska Anak"
          value={description}
          onChange={(e) => handleDescriptionChange(e.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600"
        />
      </label>

      <label className={`block space-y-1 font-medium text-slate-700 ${!row && categories.length === 0 ? "sm:col-span-2" : row ? "sm:col-span-2" : ""}`}>
        <span>Amaun (RM)</span>
        <input
          name="amount"
          inputMode="decimal"
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
          className="zaimu-money w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600"
        />
      </label>

      {!row && categories.length > 0 && (
        <div className="space-y-1 font-medium text-slate-700">
          <div className="flex items-center justify-between gap-2">
            <span>Kategori</span>
            {autoDetectedSource && !manualCategoryPicked && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                {autoDetectedSource === "history" ? "Auto · Sejarah" : "Auto"}
              </span>
            )}
          </div>
          <ModernSelect
            name="category_id"
            defaultValue={categoryId}
            onValueChange={(val) => {
              setCategoryId(val);
              setManualCategoryPicked(true);
              setAutoDetectedSource(null);
            }}
            searchable
            searchPlaceholder="Cari kategori..."
            ariaLabel="Pilih kategori perbelanjaan"
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
          />
        </div>
      )}

      {/* Skop Perbelanjaan: Rumah Tangga vs Bisnes Kakmin */}
      {isExpense && (
        <div className="flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2.5 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
          <input type="hidden" name="expense_scope" value={expenseScope} />
          <div className="min-w-0">
            <span className="block font-medium text-slate-700">Skop rekod</span>
            <span className="block text-[11px] text-slate-500">
              Asingkan belanja peribadi &amp; bisnes tanpa perlu 2 kategori.
            </span>
          </div>
          <div
            className="grid w-full grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold sm:inline-flex sm:w-auto sm:shrink-0"
            role="radiogroup"
            aria-label="Skop perbelanjaan"
          >
            <button
              type="button"
              role="radio"
              aria-checked={expenseScope === "household"}
              onClick={() => setExpenseScope("household")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 transition ${
                expenseScope === "household"
                  ? "bg-[#1e3a5f] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                <path d="M3 9.5 10 3.5l7 6" />
                <path d="M5 8.5V16a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8.5" />
              </svg>
              <span className="whitespace-nowrap">
                <span className="sm:hidden">Rumah</span>
                <span className="hidden sm:inline">Rumah Tangga</span>
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={expenseScope === "business"}
              onClick={() => setExpenseScope("business")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 transition ${
                expenseScope === "business"
                  ? "bg-amber-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-amber-700"
              }`}
            >
              <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                <rect x="2.5" y="6.5" width="15" height="10" rx="2" />
                <path d="M7 6.5V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 13 5v1.5" />
                <path d="M2.5 10.5h15" />
              </svg>
              <span className="whitespace-nowrap">
                <span className="sm:hidden">Bisnes</span>
                <span className="hidden sm:inline">Bisnes Kakmin</span>
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Quick-Pick Funding Source Buttons (auto-hidden when Jenis = Pendapatan) */}
      {isExpense ? (
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-white/80 p-3 sm:col-span-2 sm:p-3.5">
          <span className="block font-medium text-slate-700">Bayar guna duit mana?</span>
          <div
            className={`grid gap-1.5 sm:gap-2 ${hasCreditCards ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}
            role="radiogroup"
            aria-label="Sumber dana bayaran"
          >
            {(
              hasCreditCards
                ? ([
                    ["personal", "Sendiri", "Duit Sendiri"],
                    ["joint", "Bersama", "Akaun Bersama"],
                    ["split", "Kongsi", "Kongsi Dana"],
                    ["credit", "PayLater", "Kredit / PayLater"],
                  ] as const)
                : ([
                    ["personal", "Sendiri", "Duit Sendiri"],
                    ["joint", "Bersama", "Akaun Bersama"],
                    ["split", "Kongsi", "Kongsi Dana"],
                  ] as const)
            ).map(([mode, shortLabel, fullLabel]) => {
              const active = fundingMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setFundingMode(mode)}
                  className={`whitespace-nowrap rounded-xl border px-2 py-2 text-[11px] font-semibold transition sm:text-xs ${
                    active
                      ? mode === "credit"
                        ? "border-violet-700 bg-violet-700 text-white shadow-xs"
                        : "border-[#1e3a5f] bg-[#1e3a5f] text-white shadow-xs"
                      : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50"
                  }`}
                >
                  <span className="sm:hidden">{shortLabel}</span>
                  <span className="hidden sm:inline">{fullLabel}</span>
                </button>
              );
            })}
          </div>

          {fundingMode === "credit" && hasCreditCards ? (
            <div className="space-y-2 pt-1">
              <input type="hidden" name="personal" value={submittedPersonal} />
              <input type="hidden" name="external" value={submittedExternal} />
              <div className="space-y-1 font-medium text-slate-700">
                <span>Pilih Kad Kredit / PayLater</span>
                <ModernSelect
                  name="credit_debt_id"
                  defaultValue={creditDebtId || creditCards[0].id}
                  onValueChange={setCreditDebtId}
                  ariaLabel="Pilih kad kredit atau PayLater"
                  options={creditCards.map((c) => ({ value: c.id, label: c.name }))}
                />
              </div>
              <p className="text-[11px] text-violet-700">
                Baki hutang kad ini akan bertambah automatik (+RM). Bayar balik di halaman <strong>Hutang &amp; Pinjaman</strong> (tiada kiraan 2 kali).
              </p>
            </div>
          ) : fundingMode === "split" ? (
            <div className="space-y-2 pt-1">
              <input type="hidden" name="external" value={submittedExternal} />
              {partnerActor && (
                <>
                  <input type="hidden" name="partner_user_id" value={partnerActor.userId} />
                  <input
                    type="hidden"
                    name="partner_amount"
                    value={(autoPartnerSen / 100).toFixed(2)}
                  />
                </>
              )}
              <div className={`grid items-end gap-2.5 ${partnerActor ? "grid-cols-2" : "grid-cols-1"}`}>
                <label className="block min-w-0 space-y-1 font-medium text-slate-700">
                  <span className="block truncate">{selfName} (RM)</span>
                  <input
                    name="personal"
                    inputMode="decimal"
                    required
                    placeholder="0.00"
                    value={personal}
                    onChange={(e) => setPersonal(e.target.value)}
                    className={`zaimu-money h-9 w-full rounded-xl border bg-white px-3 text-xs ${
                      splitOverflow ? "border-rose-400 text-rose-700" : "border-slate-300"
                    }`}
                  />
                </label>
                {partnerActor && (
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate font-medium text-slate-700">
                        {partnerActor.name} (RM)
                      </span>
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                        Auto
                      </span>
                    </div>
                    <div
                      aria-label={`Bahagian ${partnerActor.name} dikira automatik`}
                      className="zaimu-money flex h-9 w-full cursor-not-allowed items-center rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-semibold text-slate-600"
                    >
                      {(autoPartnerSen / 100).toFixed(2)}
                    </div>
                  </div>
                )}
              </div>
              {splitOverflow ? (
                <p className="text-[11px] font-semibold text-rose-600">
                  Bahagian {selfName} melebihi jumlah perbelanjaan ({money(amountSen)}).
                </p>
              ) : partnerActor ? (
                <p className="text-[11px] text-slate-500">
                  Isi bahagian <strong>{selfName}</strong> sahaja — baki untuk{" "}
                  <strong>{partnerActor.name}</strong> dikira automatik.
                </p>
              ) : amountSen > 0 ? (
                <p className="text-xs text-slate-600">
                  Baki automatik daripada <strong>Akaun Bersama</strong>:{" "}
                  <span className="zaimu-money font-bold text-slate-900">
                    {money(Math.max(0, amountSen - personalSen - extSen))}
                  </span>
                </p>
              ) : null}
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

      <div className="flex flex-nowrap items-center justify-end gap-2 pt-2 sm:col-span-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 sm:px-4"
          >
            Batal
          </button>
        )}
        <button
          type="submit"
          disabled={isPending}
          className="whitespace-nowrap rounded-xl bg-[#1e3a5f] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-600 disabled:opacity-60 sm:px-5"
        >
          {isPending ? "Menyimpan..." : row ? "Simpan" : "Simpan Rekod"}
        </button>
      </div>
    </form>
  );
}

export function TransferInlineForm({
  today,
  onCancel,
}: {
  today: string;
  onCancel?: () => void;
}) {
  const [requestId, setRequestId] = useState(() => newUuid());
  const [kind, setKind] = useState("savings");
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
      onCancel?.();
    }
  }, [state, today, onCancel]);

  return (
    <form action={formAction} className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
      <input type="hidden" name="request" value={requestId} />
      <p className="text-xs text-slate-500 sm:col-span-2">
        Pindahan dalaman dan simpanan direkod berasingan supaya tidak dikira sebagai perbelanjaan hangus (BR-011).
      </p>
      <div className="space-y-1 font-medium text-slate-700">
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
      <div className="space-y-1 font-medium text-slate-700">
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
      <label className="block space-y-1 font-medium text-slate-700">
        <span>Butiran</span>
        <input
          name="description"
          required
          maxLength={240}
          placeholder="Contoh: Simpanan Tabung Haji / ASB"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600"
        />
      </label>
      <label className="block space-y-1 font-medium text-slate-700">
        <span>Amaun (RM)</span>
        <input
          name="amount"
          inputMode="decimal"
          required
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="zaimu-money w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600"
        />
      </label>
      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 sm:col-span-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
          >
            Batal
          </button>
        )}
        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-[#1e3a5f] px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-600 disabled:opacity-60"
        >
          {isPending ? "Menyimpan..." : "Simpan Rekod"}
        </button>
      </div>
    </form>
  );
}
