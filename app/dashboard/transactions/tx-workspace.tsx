"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { HistoryKind, HistoryPageRow } from "../../../lib/history-page.mjs";
import {
  AddCategoryMiniForm,
  TransactionInlineForm,
  TransferInlineForm,
  type CategoryOption,
  type TxPrefill,
} from "./tx-forms";

export type ActorProfile = {
  userId: string;
  name: string;
  initial: string;
  isPrimary: boolean;
};

type PeriodMode = "month" | "year" | "all";

const MONTHS_MS = [
  "Januari",
  "Februari",
  "Mac",
  "April",
  "Mei",
  "Jun",
  "Julai",
  "Ogos",
  "September",
  "Oktober",
  "November",
  "Disember",
];

const KIND_DISPLAY: Record<string, string> = {
  expense: "Perbelanjaan",
  income: "Pendapatan",
  commitment_payment: "Bayaran bil",
  debt_repayment: "Bayaran hutang",
  receivable_collection: "Kutipan hutang",
  transfer: "Pindahan dalaman",
  savings: "Simpanan",
  borrowing: "Pinjaman",
};

const OUTFLOW_KINDS = new Set(["expense", "commitment_payment", "debt_repayment"]);
const INFLOW_OR_SAVE_KINDS = new Set(["income", "savings", "receivable_collection"]);

function money(sen: number): string {
  return Number.isSafeInteger(sen)
    ? new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(sen / 100)
    : "—";
}

function shiftMonth(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split("-");
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const idx = Number(mStr) - 1;
  return `${MONTHS_MS[idx] ?? mStr} ${yStr}`;
}

function formatDateHeading(iso: string, today: string): string {
  if (iso === today) return `Hari ini · ${iso}`;
  const [y, m, d] = iso.split("-");
  const monthName = MONTHS_MS[Number(m) - 1] ?? m;
  return `${Number(d)} ${monthName} ${y}`;
}

export function TxWorkspace({
  today,
  selectedKind,
  kindOptions,
  activeRows,
  categories,
  actors,
  externalMap,
  memberRole,
  manageTransactionAction,
  manageLinkedAction,
}: {
  today: string;
  selectedKind: HistoryKind;
  kindOptions: ReadonlyArray<{ value: HistoryKind; label: string }>;
  activeRows: HistoryPageRow[];
  categories: readonly CategoryOption[];
  actors: ActorProfile[];
  externalMap: Record<string, number>;
  memberRole: string;
  manageTransactionAction: (formData: FormData) => void | Promise<void>;
  manageLinkedAction: (formData: FormData) => void | Promise<void>;
}) {
  const router = useRouter();
  const [drawer, setDrawer] = useState<"none" | "record" | "transfer">("none");
  const [prefill, setPrefill] = useState<TxPrefill | null>(null);
  const [periodMode, setPeriodMode] = useState<PeriodMode>("month");
  const [selectedMonth, setSelectedMonth] = useState<string>(() => today.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState<string>(() => today.slice(0, 4));
  const [actorFilter, setActorFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash === "#rekod") {
      setDrawer("record");
    }
    const onOpenRecord = () => setDrawer("record");
    const onHash = () => {
      if (window.location.hash === "#rekod") setDrawer("record");
    };
    window.addEventListener("zaimu:open-tx-record", onOpenRecord);
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("zaimu:open-tx-record", onOpenRecord);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  const actorById = useMemo(() => {
    const m = new Map<string, ActorProfile>();
    for (const a of actors) m.set(a.userId, a);
    return m;
  }, [actors]);

  // Quick Repeat templates derived from unique recent manual expenses/incomes
  const quickTemplates = useMemo(() => {
    const seen = new Set<string>();
    const out: HistoryPageRow[] = [];
    for (const r of activeRows) {
      if (r.protected_link) continue;
      if (r.kind !== "expense" && r.kind !== "income") continue;
      const key = r.description.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(r);
      if (out.length >= 5) break;
    }
    return out;
  }, [activeRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeRows.filter((r) => {
      if (periodMode === "month" && !r.occurred_on.startsWith(selectedMonth)) return false;
      if (periodMode === "year" && !r.occurred_on.startsWith(selectedYear)) return false;
      if (actorFilter !== "all" && r.recorded_by !== actorFilter) return false;
      if (q && !r.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activeRows, periodMode, selectedMonth, selectedYear, actorFilter, search]);

  const kpiOutSen = useMemo(
    () => filteredRows.reduce((s, r) => (OUTFLOW_KINDS.has(r.kind) ? s + r.amount : s), 0),
    [filteredRows],
  );
  const kpiInSaveSen = useMemo(
    () => filteredRows.reduce((s, r) => (INFLOW_OR_SAVE_KINDS.has(r.kind) ? s + r.amount : s), 0),
    [filteredRows],
  );

  const actorCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of filteredRows) {
      counts.set(r.recorded_by, (counts.get(r.recorded_by) ?? 0) + 1);
    }
    return actors.map((a) => ({ ...a, count: counts.get(a.userId) ?? 0 }));
  }, [filteredRows, actors]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, HistoryPageRow[]>();
    for (const r of filteredRows) {
      const list = groups.get(r.occurred_on) ?? [];
      list.push(r);
      groups.set(r.occurred_on, list);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredRows]);

  function triggerRepeat(row: HistoryPageRow) {
    setPrefill({
      description: row.description,
      amount: (row.amount / 100).toFixed(2),
      kind: row.kind === "income" ? "income" : "expense",
      nonce: Date.now(),
    });
    setDrawer("record");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function applyKind(nextKind: HistoryKind) {
    const qs = nextKind !== "all" ? `?kind=${encodeURIComponent(nextKind)}` : "";
    router.replace(`/dashboard/transactions${qs}`, { scroll: false });
  }

  const periodSummaryLabel =
    periodMode === "month"
      ? formatMonthLabel(selectedMonth)
      : periodMode === "year"
        ? `Tahun ${selectedYear}`
        : "Semua Masa";

  return (
    <div className="space-y-5">
      {/* Unified Header + Primary Action Anchor (Matches V2.3 Preview 1:1) */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700">
            Buku Lejar Keluarga
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Perbelanjaan
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Pantau semua aliran tunai suami &amp; isteri, ulang rekod biasa dalam 1 klik.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawer((d) => (d === "record" ? "none" : "record"))}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1e3a5f] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-600"
          >
            <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              {drawer === "record" ? <path d="M5 10h10" /> : <path d="M10 4v12M4 10h12" />}
            </svg>
            <span>{drawer === "record" ? "Tutup Borang" : "Rekod Belanja"}</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawer((d) => (d === "transfer" ? "none" : "transfer"))}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
          >
            <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h12m0 0-3-3m3 3-3 3M16 13H4m0 0 3 3m-3-3 3-3" />
            </svg>
            <span>Pindah / Simpan</span>
          </button>
        </div>
      </header>

      {/* Period Picker Bar (Option 1: Default Bulan Ini + Tahunan + Semua) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {periodMode === "month" && (
            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-1 text-xs font-semibold text-slate-800 shadow-2xs">
              <button
                type="button"
                aria-label="Bulan sebelumnya"
                onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="m12 5-5 5 5 5" />
                </svg>
              </button>
              <span className="min-w-[8.5rem] text-center">{formatMonthLabel(selectedMonth)}</span>
              <button
                type="button"
                aria-label="Bulan seterusnya"
                onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="m8 5 5 5-5 5" />
                </svg>
              </button>
            </div>
          )}

          {periodMode === "year" && (
            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-1 text-xs font-semibold text-slate-800 shadow-2xs">
              <button
                type="button"
                aria-label="Tahun sebelumnya"
                onClick={() => setSelectedYear((y) => String(Number(y) - 1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="m12 5-5 5 5 5" />
                </svg>
              </button>
              <span className="min-w-[4.5rem] text-center">{selectedYear}</span>
              <button
                type="button"
                aria-label="Tahun seterusnya"
                onClick={() => setSelectedYear((y) => String(Number(y) + 1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="m8 5 5 5-5 5" />
                </svg>
              </button>
            </div>
          )}

          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-1 text-xs font-semibold">
            {(
              [
                ["month", "Bulan Ini"],
                ["year", "Tahunan"],
                ["all", "Semua"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPeriodMode(mode)}
                className={`rounded-lg px-2.5 py-1 transition ${
                  periodMode === mode
                    ? "bg-[#1e3a5f] text-white shadow-2xs"
                    : "text-slate-600 hover:bg-white hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Slide-down Drawer: Rekod Belanja / Pendapatan */}
      {drawer === "record" && (
        <section id="rekod" className="zaimu-card border-blue-200 bg-blue-50/25 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-blue-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {prefill ? `Ulang Rekod: ${prefill.description}` : "Rekod Perbelanjaan atau Pendapatan"}
              </h2>
              <p className="text-xs text-slate-500">
                Pilih sumber dana 1-klik atau kategori keluarga — simpan tanpa muat semula halaman.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDrawer("none");
                setPrefill(null);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Tutup
            </button>
          </div>

          <TransactionInlineForm
            today={today}
            categories={categories}
            prefill={prefill}
          />

          <details className="mt-4 border-t border-slate-200/70 pt-3">
            <summary className="cursor-pointer text-xs font-semibold text-blue-700">
              + Tambah kategori keluarga baharu
            </summary>
            <AddCategoryMiniForm />
          </details>
        </section>
      )}

      {/* Slide-down Drawer: Pindah / Simpan */}
      {drawer === "transfer" && (
        <section className="zaimu-card border-blue-200 bg-blue-50/25 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-blue-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Pindahan Dalaman &amp; Simpanan</h2>
              <p className="text-xs text-slate-500">
                Diasingkan daripada perbelanjaan keluarga (cth: Tabung Haji, ASB, pindahan akaun).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDrawer("none")}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Tutup
            </button>
          </div>
          <TransferInlineForm today={today} />
        </section>
      )}

      {/* Mobile Compact 2-Col KPI Strip */}
      <section className="grid grid-cols-2 gap-2.5 sm:hidden" aria-label="Ringkasan perbelanjaan mudah alih">
        <div className="zaimu-card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Keluar ({periodSummaryLabel})
          </p>
          <p className="zaimu-money mt-1 text-lg font-extrabold tracking-tight text-slate-900">
            {money(kpiOutSen)}
          </p>
        </div>
        <div className="zaimu-card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Masuk &amp; Simpan
          </p>
          <p className="zaimu-money mt-1 text-lg font-extrabold tracking-tight text-emerald-700">
            {money(kpiInSaveSen)}
          </p>
        </div>
        <div className="col-span-2 flex items-center justify-between gap-2 rounded-2xl border border-blue-200/70 bg-gradient-to-br from-[#f0f6ff] to-[#e6f0ff] px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-900/70">
              Aktiviti Pasangan
            </p>
            <p className="truncate text-xs font-bold text-blue-950">
              {actorCounts.length > 0
                ? actorCounts.map((a) => `${a.name} (${a.count})`).join(" · ")
                : `${filteredRows.length} rekod`}
            </p>
          </div>
          <div className="flex -space-x-1.5 shrink-0">
            {actorCounts.slice(0, 2).map((a) => (
              <span
                key={a.userId}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-bold text-white shadow-xs ${
                  a.isPrimary ? "bg-[#1e3a5f]" : "bg-sky-600"
                }`}
              >
                {a.initial}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Desktop 3 Visual Anchor Summary Cards */}
      <section className="hidden sm:grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="zaimu-card p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Jumlah Keluar ({periodSummaryLabel})
            </p>
            <p className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 zaimu-money">
              {money(kpiOutSen)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Termasuk bil, dapur &amp; hutang</p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 17L17 7M9 7h8v8" />
            </svg>
          </span>
        </div>

        <div className="zaimu-card p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Simpanan &amp; Masuk
            </p>
            <p className="mt-1 text-xl font-extrabold tracking-tight text-emerald-700 zaimu-money">
              {money(kpiInSaveSen)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Pendapatan, simpanan &amp; kutipan</p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v18M17 8l-5-5-5 5" />
            </svg>
          </span>
        </div>

        <div className="rounded-2xl border border-blue-200/70 bg-gradient-to-br from-[#f0f6ff] to-[#e6f0ff] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-900/70">
              Aktiviti Pasangan
            </p>
            <p className="mt-1 truncate text-sm font-bold text-blue-950">
              {actorCounts.length > 0
                ? actorCounts.map((a) => `${a.name} (${a.count})`).join(" · ")
                : `${filteredRows.length} rekod`}
            </p>
            <p className="mt-0.5 text-[11px] text-blue-800/80">Hak kemas kini sama rata aktif</p>
          </div>
          <div className="flex -space-x-2 shrink-0">
            {actorCounts.slice(0, 2).map((a) => (
              <span
                key={a.userId}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-white text-xs font-bold text-white shadow-2xs ${
                  a.isPrimary ? "bg-[#1e3a5f]" : "bg-sky-600"
                }`}
              >
                {a.initial}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Quick Repeat Strip (1-Click Templates) */}
      {quickTemplates.length > 0 && (
        <section className="zaimu-card p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M16 10a6 6 0 1 1-1.76-4.24M16 4v3.5h-3.5" />
                </svg>
              </span>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Ulang Pantas (1-Klik)
              </h2>
            </div>
            <span className="text-[11px] text-slate-500">Klik untuk pra-isi borang terus</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {quickTemplates.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => triggerRepeat(t)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-900"
              >
                <span className="truncate max-w-[11rem]">{t.description}</span>
                <span className="zaimu-money text-[11px] font-bold text-blue-700">
                  {money(t.amount)}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Filter Bar: Kind Pills + Member Filter + Instant Search */}
      <section className="zaimu-card p-4 space-y-3" aria-label="Tapis perbelanjaan">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {kindOptions.map((opt) => {
              const active = selectedKind === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => applyKind(opt.value)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[#1e3a5f] bg-[#1e3a5f] text-white shadow-2xs"
                      : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-blue-50/50"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-56">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari butiran..."
              aria-label="Cari butiran perbelanjaan"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-1.5 text-xs text-slate-800 focus:border-blue-400 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {actors.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
            <span className="text-[11px] font-semibold text-slate-400 mr-1">Direkod oleh:</span>
            <button
              type="button"
              onClick={() => setActorFilter("all")}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                actorFilter === "all"
                  ? "border-blue-300 bg-blue-50 text-blue-800"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              Semua Ahli
            </button>
            {actors.map((a) => (
              <button
                key={a.userId}
                type="button"
                onClick={() => setActorFilter(a.userId)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  actorFilter === a.userId
                    ? "border-blue-300 bg-blue-50 text-blue-800"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white ${
                    a.isPrimary ? "bg-[#1e3a5f]" : "bg-sky-600"
                  }`}
                >
                  {a.initial}
                </span>
                {a.name}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Date-Grouped Active Transactions Feed */}
      <section id="active-transactions" className="zaimu-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Senarai Perbelanjaan ({periodSummaryLabel})
            </h2>
            <p className="text-xs text-slate-500">
              Menunjukkan {filteredRows.length} rekod sepadan
            </p>
          </div>
          {(periodMode !== "all" || actorFilter !== "all" || search.trim() !== "") && (
            <button
              type="button"
              onClick={() => {
                setPeriodMode("all");
                setActorFilter("all");
                setSearch("");
              }}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              Lihat semua rekod
            </button>
          )}
        </div>

        {groupedByDate.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center space-y-2">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 7h16M4 12h10M4 17h7" />
                <circle cx="18" cy="16" r="3" />
              </svg>
            </div>
            <p className="text-sm font-bold text-slate-800">
              Belum ada perbelanjaan direkodkan untuk tapisan ini.
            </p>
            <p className="text-xs text-slate-500">
              Cuba tukar tempoh kepada <strong>Tahunan</strong> atau <strong>Semua</strong>, atau klik <strong>Rekod Belanja</strong> di atas.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDate.map(([dateKey, rows]) => (
              <div key={dateKey} className="space-y-1.5">
                <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {formatDateHeading(dateKey, today)}
                </p>
                <div className="space-y-1.5">
                  {rows.map((r) => {
                    const actor = actorById.get(r.recorded_by);
                    const editable =
                      !r.protected_link &&
                      (r.kind === "expense" || r.kind === "income") &&
                      !r.deleted_at;
                    const isPositive = INFLOW_OR_SAVE_KINDS.has(r.kind);
                    const extSen = externalMap[r.id] ?? 0;

                    return (
                      <article
                        key={r.id}
                        className="rounded-xl border border-slate-100 bg-white px-3.5 py-3 transition duration-150 hover:-translate-y-[1px] hover:border-blue-200 hover:bg-slate-50/75 hover:shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <b className="break-words text-sm text-slate-900">{r.description}</b>
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                {KIND_DISPLAY[r.kind] ?? r.kind}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              {actor && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white pr-2 pl-0.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                  <span
                                    className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white ${
                                      actor.isPrimary ? "bg-[#1e3a5f]" : "bg-sky-600"
                                    }`}
                                  >
                                    {actor.initial}
                                  </span>
                                  {actor.name}
                                </span>
                              )}
                              {r.protected_link && (
                                <span className="text-[11px] text-slate-400">
                                  Invois berpaut · belian/servis
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {editable && (
                              <button
                                type="button"
                                onClick={() => triggerRepeat(r)}
                                title="Ulang rekod ini"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
                              >
                                <svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M16 10a6 6 0 1 1-1.76-4.24M16 4v3.5h-3.5" />
                                </svg>
                                <span className="hidden sm:inline">Ulang</span>
                              </button>
                            )}
                            <b
                              className={`zaimu-money text-sm ${
                                isPositive ? "text-emerald-700" : "text-slate-900"
                              }`}
                            >
                              {isPositive ? "+" : ""}
                              {money(r.amount)}
                            </b>
                          </div>
                        </div>

                        {/* Inline Edit & Delete Disclosures */}
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          {editable && (
                            <details className="w-full sm:w-auto">
                              <summary className="cursor-pointer text-xs font-semibold text-blue-700">
                                Sunting
                              </summary>
                              <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3">
                                <TransactionInlineForm
                                  key={`${r.id}:${r.revision}:${extSen}`}
                                  row={r}
                                  today={today}
                                  externalSen={extSen}
                                  categories={categories}
                                />
                              </div>
                            </details>
                          )}

                          {!r.protected_link && (
                            <details>
                              <summary className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-rose-700">
                                Padam
                              </summary>
                              <form action={manageTransactionAction} className="mt-2">
                                <input type="hidden" name="id" value={r.id} />
                                <input type="hidden" name="operation" value="soft_delete" />
                                <button className="zaimu-secondary text-xs">Sahkan padam</button>
                              </form>
                            </details>
                          )}

                          {r.protected_link && (
                            <details>
                              <summary className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-rose-700">
                                Padam invois berpaut
                              </summary>
                              <form action={manageLinkedAction} className="mt-2">
                                <input type="hidden" name="id" value={r.id} />
                                <input type="hidden" name="operation" value="soft_delete" />
                                <button className="zaimu-secondary text-xs">Sahkan padam invois</button>
                              </form>
                            </details>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
