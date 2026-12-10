"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { HistoryKind, HistoryPageRow } from "../../../lib/history-page.mjs";
import {
  AddCategoryMiniForm,
  TransactionInlineForm,
  TransferInlineForm,
  type CategoryOption,
  type CreditCardOption,
  type TxPrefill,
} from "./tx-forms";

export type ActorProfile = {
  userId: string;
  name: string;
  initial: string;
  isPrimary: boolean;
};

export type TxMeta = {
  categoryId: string;
  categoryName: string;
  fundingLabel: string;
  expenseScope?: "household" | "business";
};

type PeriodMode = "month" | "year" | "all";
type FilterTab = "all" | "expense" | "bill" | "debt" | "income" | "savings" | "bin";

const SHORT_MONTHS_MS = [
  "Jan",
  "Feb",
  "Mac",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Ogo",
  "Sep",
  "Okt",
  "Nov",
  "Dis",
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

function formatShortMonthYear(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const idx = Number(mStr) - 1;
  return `${SHORT_MONTHS_MS[idx] ?? mStr} ${yStr}`;
}

function formatShortMonthOnly(ym: string): string {
  const [, mStr] = ym.split("-");
  const idx = Number(mStr) - 1;
  return SHORT_MONTHS_MS[idx] ?? mStr;
}

function formatShortDate(iso: string, today: string): string {
  const [y, m, d] = iso.split("-");
  const monthName = SHORT_MONTHS_MS[Number(m) - 1] ?? m;
  const base = `${Number(d)} ${monthName} ${y}`;
  return iso === today ? `${base} · Hari ini` : base;
}

function mapUrlKindToTab(kind: HistoryKind): FilterTab {
  if (kind === "expense") return "expense";
  if (kind === "commitment_payment") return "bill";
  if (kind === "debt_repayment" || kind === "receivable_collection") return "debt";
  if (kind === "income") return "income";
  return "all";
}

function kindVisual(kind: string) {
  if (kind === "commitment_payment") {
    return {
      bg: "bg-blue-50 text-blue-700",
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8M8 12h6" />
        </svg>
      ),
    };
  }
  if (kind === "savings" || kind === "income" || kind === "transfer" || kind === "receivable_collection") {
    return {
      bg: "bg-emerald-50 text-emerald-700",
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v18M17 8l-5-5-5 5" />
        </svg>
      ),
    };
  }
  if (kind === "debt_repayment" || kind === "borrowing") {
    return {
      bg: "bg-violet-50 text-violet-700",
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="6" width="18" height="12" rx="2" />
          <path d="M3 10h18M7 15h3" />
        </svg>
      ),
    };
  }
  return {
    bg: "bg-sky-50 text-sky-700",
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 7h12l-1 13H7L6 7zM9 7V5a3 3 0 0 1 6 0v2" />
      </svg>
    ),
  };
}

function matchesTab(kind: string, tab: FilterTab): boolean {
  if (tab === "all" || tab === "bin") return true;
  if (tab === "expense") return kind === "expense";
  if (tab === "bill") return kind === "commitment_payment";
  if (tab === "debt") {
    return kind === "debt_repayment" || kind === "receivable_collection" || kind === "borrowing";
  }
  if (tab === "income") return kind === "income";
  if (tab === "savings") return kind === "savings" || kind === "transfer";
  return true;
}

export function TxWorkspace({
  today,
  selectedKind,
  activeRows,
  deletedRows,
  deletedTotalCount,
  categories,
  creditCards = [],
  actors,
  externalMap,
  txMetaMap,
  memberRole,
  manageTransactionAction,
  manageLinkedAction,
  headerExtra,
}: {
  today: string;
  selectedKind: HistoryKind;
  activeRows: HistoryPageRow[];
  deletedRows: HistoryPageRow[];
  deletedTotalCount: number;
  categories: readonly CategoryOption[];
  creditCards?: readonly CreditCardOption[];
  actors: ActorProfile[];
  externalMap: Record<string, number>;
  txMetaMap: Record<string, TxMeta>;
  memberRole: string;
  manageTransactionAction: (formData: FormData) => void | Promise<void>;
  manageLinkedAction: (formData: FormData) => void | Promise<void>;
  headerExtra?: React.ReactNode;
}) {
  const router = useRouter();
  const drawerRef = useRef<HTMLElement>(null);

  const [drawer, setDrawer] = useState<"none" | "record" | "transfer">("none");
  const [prefill, setPrefill] = useState<TxPrefill | null>(null);
  const [tab, setTab] = useState<FilterTab>(() => mapUrlKindToTab(selectedKind));
  const [periodMode, setPeriodMode] = useState<PeriodMode>(() => {
    const curMonth = today.slice(0, 7);
    if (activeRows.length === 0 || activeRows.some((r) => r.occurred_on.startsWith(curMonth))) {
      return "month";
    }
    return "all";
  });
  const [selectedMonth, setSelectedMonth] = useState<string>(() => today.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState<string>(() => today.slice(0, 4));
  const [actorFilter, setActorFilter] = useState<string>("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | "household" | "business">("all");
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const tabStripRef = useRef<HTMLDivElement>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const openRec = () => {
      setPrefill(null);
      setDrawer("record");
      setTimeout(() => {
        drawerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 40);
    };
    if (window.location.hash === "#rekod") {
      openRec();
    }
    const onHash = () => {
      if (window.location.hash === "#rekod") openRec();
    };
    window.addEventListener("zaimu:open-tx-record", openRec);
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("zaimu:open-tx-record", openRec);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  const actorById = useMemo(() => {
    const m = new Map<string, ActorProfile>();
    for (const a of actors) m.set(a.userId, a);
    return m;
  }, [actors]);

  function getMeta(row: HistoryPageRow): TxMeta {
    return (
      txMetaMap[row.id] ?? {
        categoryId: "",
        categoryName: KIND_DISPLAY[row.kind] ?? row.kind,
        fundingLabel: row.personal > 0 ? "Duit Sendiri" : "Akaun Bersama",
      }
    );
  }

  // Up to 4 unique quick templates (prefer selected month first, fallback to recent rows)
  const quickTemplates = useMemo(() => {
    const seen = new Set<string>();
    const out: HistoryPageRow[] = [];
    const curMonth = today.slice(0, 7);
    const prioritized = [
      ...activeRows.filter((r) => r.occurred_on.startsWith(curMonth)),
      ...activeRows.filter((r) => !r.occurred_on.startsWith(curMonth)),
    ];
    for (const r of prioritized) {
      if (r.protected_link) continue;
      if (r.kind !== "expense" && r.kind !== "income") continue;
      const key = r.description.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(r);
      if (out.length >= 4) break;
    }
    return out;
  }, [activeRows, today]);

  // Period-filtered active records for top KPI cards
  const periodActiveRows = useMemo(() => {
    return activeRows.filter((r) => {
      if (periodMode === "month" && !r.occurred_on.startsWith(selectedMonth)) return false;
      if (periodMode === "year" && !r.occurred_on.startsWith(selectedYear)) return false;
      return true;
    });
  }, [activeRows, periodMode, selectedMonth, selectedYear]);

  const kpiOutSen = useMemo(
    () => periodActiveRows.reduce((s, r) => (OUTFLOW_KINDS.has(r.kind) ? s + r.amount : s), 0),
    [periodActiveRows],
  );
  const kpiInSaveSen = useMemo(
    () => periodActiveRows.reduce((s, r) => (INFLOW_OR_SAVE_KINDS.has(r.kind) ? s + r.amount : s), 0),
    [periodActiveRows],
  );
  const actorCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of periodActiveRows) {
      counts.set(r.recorded_by, (counts.get(r.recorded_by) ?? 0) + 1);
    }
    return actors.map((a) => ({ ...a, count: counts.get(a.userId) ?? 0 }));
  }, [periodActiveRows, actors]);

  // Active & Bin sets after period + actor + scope + search (used for tab counts & feed)
  const scopedActiveRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodActiveRows.filter((r) => {
      if (actorFilter !== "all" && r.recorded_by !== actorFilter) return false;
      const meta = getMeta(r);
      const rowScope = meta.expenseScope ?? "household";
      if (scopeFilter !== "all" && rowScope !== scopeFilter) return false;
      if (q) {
        const actorName = actorById.get(r.recorded_by)?.name.toLowerCase() ?? "";
        if (
          !r.description.toLowerCase().includes(q) &&
          !meta.categoryName.toLowerCase().includes(q) &&
          !actorName.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [periodActiveRows, actorFilter, scopeFilter, search, txMetaMap, actorById]);

  const scopedBinRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deletedRows.filter((r) => {
      if (periodMode === "month" && !r.occurred_on.startsWith(selectedMonth)) return false;
      if (periodMode === "year" && !r.occurred_on.startsWith(selectedYear)) return false;
      if (actorFilter !== "all" && r.recorded_by !== actorFilter) return false;
      const meta = getMeta(r);
      const rowScope = meta.expenseScope ?? "household";
      if (scopeFilter !== "all" && rowScope !== scopeFilter) return false;
      if (q) {
        const actorName = actorById.get(r.recorded_by)?.name.toLowerCase() ?? "";
        if (
          !r.description.toLowerCase().includes(q) &&
          !meta.categoryName.toLowerCase().includes(q) &&
          !actorName.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [deletedRows, periodMode, selectedMonth, selectedYear, actorFilter, scopeFilter, search, txMetaMap, actorById]);

  const tabCounts = useMemo(() => {
    const binDisplayCount =
      periodMode === "all" && actorFilter === "all" && !search.trim()
        ? Math.max(deletedTotalCount, scopedBinRows.length)
        : scopedBinRows.length;

    return {
      all: scopedActiveRows.length,
      expense: scopedActiveRows.filter((r) => matchesTab(r.kind, "expense")).length,
      bill: scopedActiveRows.filter((r) => matchesTab(r.kind, "bill")).length,
      debt: scopedActiveRows.filter((r) => matchesTab(r.kind, "debt")).length,
      income: scopedActiveRows.filter((r) => matchesTab(r.kind, "income")).length,
      savings: scopedActiveRows.filter((r) => matchesTab(r.kind, "savings")).length,
      bin: binDisplayCount,
    };
  }, [scopedActiveRows, scopedBinRows, deletedTotalCount, periodMode, actorFilter, search]);

  const visibleRows = useMemo(() => {
    if (tab === "bin") return scopedBinRows;
    return scopedActiveRows.filter((r) => matchesTab(r.kind, tab));
  }, [tab, scopedActiveRows, scopedBinRows]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, HistoryPageRow[]>();
    for (const r of visibleRows) {
      const list = groups.get(r.occurred_on) ?? [];
      list.push(r);
      groups.set(r.occurred_on, list);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [visibleRows]);

  function openRecordDrawer(nextPrefill: TxPrefill | null = null) {
    setPrefill(nextPrefill);
    setDrawer("record");
    setTimeout(() => {
      drawerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 40);
  }

  function triggerRepeat(row: HistoryPageRow) {
    const meta = getMeta(row);
    const extSen = externalMap[row.id] ?? 0;
    const fundingMode =
      extSen > 0 || (row.personal > 0 && row.personal < row.amount)
        ? "split"
        : row.personal > 0 && row.personal === row.amount
          ? "personal"
          : "joint";

    openRecordDrawer({
      description: row.description,
      amount: (row.amount / 100).toFixed(2),
      kind: row.kind === "income" ? "income" : "expense",
      categoryId: meta.categoryId,
      fundingMode,
      nonce: Date.now(),
    });
  }

  function selectTab(nextTab: FilterTab) {
    setTab(nextTab);
    setExpandedId(null);
    setEditingId(null);
    if (selectedKind !== "all") {
      router.replace("/dashboard/transactions", { scroll: false });
    }
  }

  function resetAllFilters() {
    setTab("all");
    setPeriodMode("all");
    setActorFilter("all");
    setSearch("");
    setExpandedId(null);
    setEditingId(null);
    if (selectedKind !== "all") {
      router.replace("/dashboard/transactions", { scroll: false });
    }
  }

  const shortPeriodBadge =
    periodMode === "month"
      ? formatShortMonthOnly(selectedMonth)
      : periodMode === "year"
        ? selectedYear
        : "Semua";

  const tabs: ReadonlyArray<{ key: FilterTab; label: string; count: number }> = [
    { key: "all", label: "Semua", count: tabCounts.all },
    { key: "expense", label: "Perbelanjaan", count: tabCounts.expense },
    { key: "bill", label: "Bayaran Bil", count: tabCounts.bill },
    { key: "debt", label: "Hutang", count: tabCounts.debt },
    { key: "income", label: "Pendapatan", count: tabCounts.income },
    { key: "savings", label: "Simpanan", count: tabCounts.savings },
    { key: "bin", label: "Tong Kitar Semula", count: tabCounts.bin },
  ];

  return (
    <div className="space-y-5">
      {/* 1) Header + Primary Action Anchor */}
      <header className="space-y-3 sm:flex sm:items-end sm:justify-between sm:gap-4 sm:space-y-0">
        <div className="flex items-start justify-between gap-2 sm:block sm:min-w-0">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700">
              Buku Lejar Keluarga ✦
            </p>
            <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:mt-1 sm:text-3xl">
              Perbelanjaan
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Pantau semua aliran tunai suami &amp; isteri, ulang rekod biasa dalam 1 klik.
            </p>
          </div>
          {headerExtra && <div className="shrink-0 pt-0.5 sm:hidden">{headerExtra}</div>}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={() => {
              if (drawer === "record") {
                setDrawer("none");
                setPrefill(null);
              } else {
                openRecordDrawer(null);
              }
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1e3a5f] px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-600 sm:px-4"
          >
            <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              {drawer === "record" ? <path d="M5 10h10" /> : <path d="M10 4v12M4 10h12" />}
            </svg>
            <span>{drawer === "record" ? "Tutup Borang" : "Rekod Belanja"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (drawer === "transfer") {
                setDrawer("none");
              } else {
                setDrawer("transfer");
                setTimeout(() => {
                  drawerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                }, 40);
              }
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800 sm:px-3.5"
          >
            <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h12m0 0-3-3m3 3-3 3M16 13H4m0 0 3 3m-3-3 3-3" />
            </svg>
            <span>Pindah / Simpan</span>
          </button>

          {headerExtra && <div className="hidden sm:block">{headerExtra}</div>}
        </div>
      </header>

      {/* 2) 3 Visual Anchor Summary Cards (Mobile 2-col compact + Desktop 1:1 3-col) */}
      <section className="grid grid-cols-2 gap-2.5 sm:hidden" aria-label="Ringkasan perbelanjaan mudah alih">
        <div className="zaimu-card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Jumlah Keluar ({shortPeriodBadge})
          </p>
          <p className="zaimu-money mt-1 text-lg font-extrabold tracking-tight text-slate-900">
            {money(kpiOutSen)}
          </p>
        </div>
        <div className="zaimu-card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Simpanan &amp; Masuk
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
                : `${periodActiveRows.length} rekod`}
            </p>
          </div>
          <div className="flex shrink-0 -space-x-1.5">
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

      <section className="hidden gap-3 sm:grid sm:grid-cols-3">
        <div className="zaimu-card flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Jumlah Keluar ({shortPeriodBadge})
            </p>
            <p className="zaimu-money mt-1 text-xl font-extrabold tracking-tight text-slate-900">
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

        <div className="zaimu-card flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Simpanan &amp; Masuk
            </p>
            <p className="zaimu-money mt-1 text-xl font-extrabold tracking-tight text-emerald-700">
              {money(kpiInSaveSen)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Tabung Haji, ASB &amp; pendapatan</p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v18M17 8l-5-5-5 5" />
            </svg>
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-200/70 bg-gradient-to-br from-[#f0f6ff] to-[#e6f0ff] p-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-900/70">
              Aktiviti Pasangan
            </p>
            <p className="mt-1 truncate text-sm font-bold text-blue-950">
              {actorCounts.length > 0
                ? actorCounts.map((a) => `${a.name} (${a.count})`).join(" · ")
                : `${periodActiveRows.length} rekod`}
            </p>
            <p className="mt-1 text-[11px] text-blue-800/80">Hak kemas kini sama rata aktif</p>
          </div>
          <div className="flex shrink-0 -space-x-2">
            {actorCounts.slice(0, 2).map((a) => (
              <span
                key={a.userId}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-white text-xs font-bold text-white shadow-xs ${
                  a.isPrimary ? "bg-[#1e3a5f]" : "bg-sky-600"
                }`}
              >
                {a.initial}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 3) Quick Repeat / Recurring Strip (4-Column 1-Click Template Cards, 1:1 Preview) */}
      {quickTemplates.length > 0 && (
        <section className="zaimu-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M16 10a6 6 0 1 1-1.76-4.24M16 4v3.5h-3.5" />
                </svg>
              </span>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Ulang Pantas Bulan Ini (1-Klik)
              </h2>
            </div>
            <span className="text-[11px] text-slate-400">
              Klik mana-mana kad untuk isi borang automatik
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {quickTemplates.map((t) => {
              const meta = getMeta(t);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => triggerRepeat(t)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50/70 px-3 py-2.5 text-left transition duration-150 hover:-translate-y-[1px] hover:border-blue-300 hover:bg-blue-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-800">{t.description}</p>
                    <p className="zaimu-money truncate text-[11px] text-slate-500">
                      {money(t.amount)} · {meta.fundingLabel}
                    </p>
                  </div>
                  <span
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-blue-700"
                    title="Ulang rekod"
                  >
                    <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M16 10a6 6 0 1 1-1.76-4.24M16 4v3.5h-3.5" />
                    </svg>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 4) Compact Slide-Down Interactive Record / Transfer Drawer (1:1 Preview Position) */}
      {drawer !== "none" && (
        <section
          ref={drawerRef}
          id={drawer === "record" ? "rekod" : undefined}
          className="zaimu-card border-blue-200 bg-gradient-to-b from-white to-blue-50/30 p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                {drawer === "transfer"
                  ? "Pindahan Dalaman / Simpanan"
                  : prefill
                    ? `Ulang Rekod Pantas: ${prefill.description}`
                    : "Rekod Perbelanjaan Baharu"}
              </h2>
              <p className="text-xs text-slate-500">
                {drawer === "transfer"
                  ? "Diasingkan daripada perbelanjaan keluarga (cth: Tabung Haji, ASB, pindahan akaun)."
                  : "Lengkapkan butiran di bawah — pasangan akan dimaklumkan secara automatik."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDrawer("none");
                setPrefill(null);
              }}
              aria-label="Tutup"
              className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" />
              </svg>
            </button>
          </div>

          {drawer === "record" ? (
            <>
              <TransactionInlineForm
                today={today}
                categories={categories}
                creditCards={creditCards}
                partnerActor={actors.find((a) => !a.isPrimary) ?? null}
                selfName={actors.find((a) => a.isPrimary)?.name ?? "Duit sendiri"}
                defaultScope={
                  (actors.find((a) => a.isPrimary)?.name ?? "").toLowerCase().includes("kakmin")
                    ? "business"
                    : "household"
                }
                historyHints={activeRows
                  .filter((r) => !r.deleted_at && r.kind === "expense")
                  .slice(0, 120)
                  .map((r) => ({
                    description: r.description,
                    categoryId: txMetaMap[r.id]?.categoryId ?? "",
                  }))
                  .filter((h) => Boolean(h.categoryId))}
                prefill={prefill}
                onCancel={() => {
                  setDrawer("none");
                  setPrefill(null);
                }}
              />
              <div className="mt-3 border-t border-slate-200/70 pt-2.5">
                <details className="w-full">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-blue-700">+ Tambah kategori</span>
                    <Link
                      href="/dashboard/categories"
                      prefetch={false}
                      onClick={(e) => e.stopPropagation()}
                      className="shrink-0 whitespace-nowrap font-semibold text-slate-600 transition hover:text-blue-700"
                    >
                      Urus kategori ›
                    </Link>
                  </summary>
                  <AddCategoryMiniForm />
                </details>
              </div>
            </>
          ) : (
            <TransferInlineForm today={today} onCancel={() => setDrawer("none")} />
          )}
        </section>
      )}

      {/* 5) Counted Pill Tabs + Search Input + Compact Period Switcher + Actor Switcher (1:1 Preview) */}
      <section className="zaimu-card space-y-3 p-3.5 sm:p-4" aria-label="Tapis perbelanjaan">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Skrol tab ke kiri"
            onClick={() => tabStripRef.current?.scrollBy({ left: -200, behavior: "smooth" })}
            className="inline-flex h-8 w-7 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-500 transition hover:border-blue-300 hover:bg-white hover:text-slate-900"
          >
            ‹
          </button>
          <div
            ref={tabStripRef}
            className="no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto scroll-smooth"
            role="tablist"
            aria-label="Kategori aliran transaksi"
          >
            {tabs.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectTab(item.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[#1e3a5f] bg-[#1e3a5f] text-white shadow-2xs"
                      : "border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50/50"
                  }`}
                >
                  <span className="whitespace-nowrap">{item.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold zaimu-money ${
                      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-label="Skrol tab ke kanan"
            onClick={() => tabStripRef.current?.scrollBy({ left: 200, behavior: "smooth" })}
            className="inline-flex h-8 w-7 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-500 transition hover:border-blue-300 hover:bg-white hover:text-slate-900"
          >
            ›
          </button>
        </div>

        <div className="space-y-2">
          {searchOpen && (
            <div className="relative flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <svg
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                  viewBox="0 0 20 20"
                  width="15"
                  height="15"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <circle cx="9" cy="9" r="6" />
                  <path d="m14 14 3.5 3.5" />
                </svg>
                <input
                  type="search"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari petrol, taska, grocer..."
                  aria-label="Cari butiran perbelanjaan"
                  className="w-full rounded-xl border border-blue-300 bg-white py-2 pr-3 !pl-9 text-xs text-slate-800 outline-none ring-2 ring-blue-500/15"
                />
              </div>
              <button
                type="button"
                aria-label="Tutup carian"
                onClick={() => {
                  setSearch("");
                  setSearchOpen(false);
                }}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              >
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M5 5l10 10M15 5L5 15" />
                </svg>
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={searchOpen ? "Tutup kotak carian" : "Buka carian perbelanjaan"}
                aria-expanded={searchOpen}
                onClick={() => {
                  if (searchOpen && !search) {
                    setSearchOpen(false);
                  } else {
                    setSearchOpen((v) => !v);
                  }
                }}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition ${
                  searchOpen || search
                    ? "border-blue-300 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-slate-50 text-slate-500 hover:border-blue-200 hover:bg-white hover:text-slate-800"
                }`}
              >
                <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="9" cy="9" r="6" />
                  <path d="m14 14 3.5 3.5" />
                </svg>
              </button>

              {/* Compact Period Switcher (tucked inside filter bar per A2) */}
              <div
                className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs"
                role="group"
                aria-label="Tempoh rekod"
              >
              {periodMode === "month" ? (
                <>
                  <button
                    type="button"
                    aria-label="Bulan sebelumnya"
                    onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
                    className="rounded-lg px-1.5 py-1.5 font-medium text-slate-500 transition hover:text-slate-900"
                  >
                    ‹
                  </button>
                  <span className="whitespace-nowrap rounded-lg bg-white px-2.5 py-1.5 font-semibold text-slate-900 shadow-2xs">
                    {formatShortMonthYear(selectedMonth)}
                  </span>
                  <button
                    type="button"
                    aria-label="Bulan seterusnya"
                    onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
                    className="rounded-lg px-1.5 py-1.5 font-medium text-slate-500 transition hover:text-slate-900"
                  >
                    ›
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setPeriodMode("month")}
                  className="whitespace-nowrap rounded-lg px-2.5 py-1.5 font-medium text-slate-600 transition hover:text-slate-900"
                >
                  Bulan
                </button>
              )}

              {periodMode === "year" ? (
                <>
                  <button
                    type="button"
                    aria-label="Tahun sebelumnya"
                    onClick={() => setSelectedYear((y) => String(Number(y) - 1))}
                    className="rounded-lg px-1.5 py-1.5 font-medium text-slate-500 transition hover:text-slate-900"
                  >
                    ‹
                  </button>
                  <span className="whitespace-nowrap rounded-lg bg-white px-2.5 py-1.5 font-semibold text-slate-900 shadow-2xs">
                    {selectedYear}
                  </span>
                  <button
                    type="button"
                    aria-label="Tahun seterusnya"
                    onClick={() => setSelectedYear((y) => String(Number(y) + 1))}
                    className="rounded-lg px-1.5 py-1.5 font-medium text-slate-500 transition hover:text-slate-900"
                  >
                    ›
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setPeriodMode("year")}
                  className="whitespace-nowrap rounded-lg px-2.5 py-1.5 font-medium text-slate-600 transition hover:text-slate-900"
                >
                  Tahunan
                </button>
              )}

              <button
                type="button"
                onClick={() => setPeriodMode("all")}
                className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 transition ${
                  periodMode === "all"
                    ? "bg-white font-semibold text-slate-900 shadow-2xs"
                    : "font-medium text-slate-600 hover:text-slate-900"
                }`}
              >
                Semua
              </button>
            </div>
            </div>

            {/* Right Controls: Compact Actor Filter + Icon Scope Filter (Home / Briefcase) */}
            <div className="flex flex-wrap items-center gap-2">
              {actors.length > 0 && (
                <div
                  className="inline-flex items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs"
                  role="group"
                  aria-label="Tapis mengikut ahli"
                >
                  <button
                    type="button"
                    title="Semua ahli keluarga"
                    aria-label="Semua ahli keluarga"
                    aria-pressed={actorFilter === "all"}
                    onClick={() => setActorFilter("all")}
                    className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg px-2 transition ${
                      actorFilter === "all"
                        ? "bg-white font-semibold text-[#1e3a5f] shadow-2xs"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="7.5" cy="7" r="2.5" />
                      <path d="M3 15.5c.5-2.3 2.2-3.5 4.5-3.5s4 1.2 4.5 3.5" />
                      <circle cx="13.5" cy="7.5" r="2" />
                      <path d="M13.5 12c1.7 0 3 .9 3.5 2.8" />
                    </svg>
                    <span className="hidden lg:inline">Semua</span>
                  </button>
                  {actors.map((a) => {
                    const active = actorFilter === a.userId;
                    return (
                      <button
                        key={a.userId}
                        type="button"
                        title={a.name}
                        aria-label={`Tapis ${a.name}`}
                        aria-pressed={active}
                        onClick={() => setActorFilter(a.userId)}
                        className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-lg px-1.5 transition lg:px-2 ${
                          active
                            ? "bg-white font-semibold text-slate-900 shadow-2xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <span
                          className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-extrabold text-white ${
                            a.isPrimary ? "bg-[#1e3a5f]" : "bg-sky-600"
                          } ${active ? "ring-2 ring-blue-200" : "opacity-80"}`}
                        >
                          {a.initial}
                        </span>
                        <span className="hidden lg:inline">{a.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Compact Icon Scope Switcher: All (Grid) | Rumah Tangga (Home) | Bisnes Kakmin (Briefcase) */}
              <div
                className="inline-flex items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs"
                role="group"
                aria-label="Tapis skop perbelanjaan"
              >
                <button
                  type="button"
                  title="Semua skop"
                  aria-label="Semua skop"
                  aria-pressed={scopeFilter === "all"}
                  onClick={() => setScopeFilter("all")}
                  className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg px-2 transition ${
                    scopeFilter === "all"
                      ? "bg-white font-semibold text-[#1e3a5f] shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="5.5" height="5.5" rx="1.2" />
                    <rect x="11.5" y="3" width="5.5" height="5.5" rx="1.2" />
                    <rect x="3" y="11.5" width="5.5" height="5.5" rx="1.2" />
                    <rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.2" />
                  </svg>
                  <span className="hidden md:inline">Semua</span>
                </button>
                <button
                  type="button"
                  title="Rumah Tangga"
                  aria-label="Tapis Rumah Tangga"
                  aria-pressed={scopeFilter === "household"}
                  onClick={() => setScopeFilter("household")}
                  className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg px-2 transition ${
                    scopeFilter === "household"
                      ? "bg-white font-semibold text-[#1e3a5f] shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 9.5 10 3.5l7 6" />
                    <path d="M5 8.5V16a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8.5" />
                  </svg>
                  <span className="hidden md:inline">Rumah</span>
                </button>
                <button
                  type="button"
                  title="Bisnes Kakmin"
                  aria-label="Tapis Bisnes Kakmin"
                  aria-pressed={scopeFilter === "business"}
                  onClick={() => setScopeFilter("business")}
                  className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg px-2 transition ${
                    scopeFilter === "business"
                      ? "bg-amber-600 font-semibold text-white shadow-2xs"
                      : "text-slate-500 hover:text-amber-700"
                  }`}
                >
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2.5" y="6.5" width="15" height="10" rx="2" />
                    <path d="M7 6.5V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 13 5v1.5" />
                    <path d="M2.5 10.5h15" />
                  </svg>
                  <span className="hidden md:inline">Bisnes</span>
                </button>
              </div>
            </div>
          </div>

          {scopeFilter !== "all" && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-1.5 text-[11px]">
              <span className="font-medium text-slate-600">
                Paparan ditapis:{" "}
                <strong className={scopeFilter === "business" ? "text-amber-700" : "text-[#1e3a5f]"}>
                  {scopeFilter === "business" ? "Bisnes Kakmin" : "Rumah Tangga"}
                </strong>
              </span>
              <span className="zaimu-money font-bold text-slate-900">
                {money(
                  scopedActiveRows
                    .filter((r) => OUTFLOW_KINDS.has(r.kind))
                    .reduce((sum, r) => sum + r.amount, 0),
                )}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* 6) Separate Date-Grouped Fintech Activity Feed Cards (independently scrollable) */}
      <section id="active-transactions" className="max-h-[540px] space-y-4 overflow-y-auto pr-1">
        {groupedByDate.length === 0 ? (
          <div className="zaimu-card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-blue-50 to-sky-100/70 text-blue-600">
              <svg viewBox="0 0 64 64" width="46" height="46" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="12" y="14" width="40" height="36" rx="8" fill="#ffffff" stroke="#93c5fd" />
                <path d="M22 26h20M22 34h12" stroke="#2563eb" />
                <circle cx="44" cy="40" r="9" fill="#eff6ff" stroke="#2563eb" />
                <path d="M44 36v8M40 40h8" stroke="#1e3a5f" />
              </svg>
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              {tab === "bin"
                ? "Tong Kitar Semula kosong untuk tapisan ini"
                : "Belum ada perbelanjaan direkodkan untuk tapisan ini"}
            </h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
              {tab === "bin"
                ? "Rekod yang dipadam akan disimpan selama 14 hari sebelum luput untuk pemulihan Admin."
                : "Cuba tukar kategori atau tempoh tapisan di atas, atau mula rekod transaksi baharu untuk keluarga anda sekarang."}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {tab !== "bin" && (
                <button
                  type="button"
                  onClick={() => openRecordDrawer(null)}
                  className="rounded-xl bg-[#1e3a5f] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-600"
                >
                  + Rekod sekarang
                </button>
              )}
              <button
                type="button"
                onClick={resetAllFilters}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Lihat semua rekod
              </button>
            </div>
          </div>
        ) : (
          groupedByDate.map(([dateKey, rows]) => {
            const dayTotalSen = rows.reduce((acc, item) => acc + item.amount, 0);
            return (
              <div key={dateKey} className="zaimu-card overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs sm:px-4">
                  <span className="font-bold text-slate-700">
                    {formatShortDate(dateKey, today)}
                  </span>
                  <span className="zaimu-money whitespace-nowrap font-semibold text-slate-500">
                    <span className="hidden sm:inline">Jumlah harian: </span>
                    {money(dayTotalSen)}
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {rows.map((r) => {
                    const actor = actorById.get(r.recorded_by);
                    const meta = getMeta(r);
                    const vis = kindVisual(r.kind);
                    const isPositive = INFLOW_OR_SAVE_KINDS.has(r.kind);
                    const open = expandedId === r.id;
                    const extSen = externalMap[r.id] ?? 0;
                    const editable =
                      !r.protected_link &&
                      (r.kind === "expense" || r.kind === "income") &&
                      !r.deleted_at;

                    const deadline = r.restore_expires_at ? Date.parse(r.restore_expires_at) : 0;
                    const expired =
                      Boolean(r.deleted_at) && (!Number.isFinite(deadline) || deadline <= Date.now());
                    const fundingText = r.protected_link ? "Invois berpaut" : meta.fundingLabel;
                    const isCreditFunded =
                      !r.protected_link &&
                      fundingText !== "Akaun Bersama" &&
                      fundingText !== "Duit Sendiri" &&
                      fundingText !== "Kongsi Dana" &&
                      fundingText !== "Dana Luar";

                    return (
                      <div key={r.id} className="px-3.5 py-2.5 transition duration-150 hover:bg-slate-50/75 sm:px-4 sm:py-3">
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => {
                            setExpandedId((prev) => (prev === r.id ? null : r.id));
                            setEditingId((prev) => (prev === r.id ? null : prev));
                          }}
                          className="flex w-full items-center gap-2.5 text-left sm:gap-3"
                        >
                          <span
                            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${vis.bg}`}
                          >
                            {vis.icon}
                          </span>

                          <div className="min-w-0 flex-1 space-y-1">
                            {/* Line 1: Title (left) ↔ Amount & Chevron (right) */}
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-[13.5px] font-bold leading-tight text-slate-900 sm:text-sm">
                                {r.description}
                              </p>
                              <div className="flex shrink-0 items-center gap-1 text-right sm:gap-1.5">
                                <span
                                  className={`zaimu-money whitespace-nowrap text-[13.5px] font-extrabold sm:text-sm ${
                                    isPositive ? "text-emerald-700" : "text-slate-900"
                                  }`}
                                >
                                  {isPositive ? "+" : "-"}
                                  {money(r.amount)}
                                </span>
                                <svg
                                  className={`text-slate-400 transition-transform duration-150 ${
                                    open ? "rotate-180 text-blue-600" : ""
                                  }`}
                                  viewBox="0 0 20 20"
                                  width="14"
                                  height="14"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  aria-hidden="true"
                                >
                                  <path d="M5.5 7.5L10 12l4.5-4.5" />
                                </svg>
                              </div>
                            </div>

                            {/* Line 2: Actor · Category (left) ↔ Funding source (right) */}
                            <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
                              <div className="flex min-w-0 items-center gap-1.5 text-slate-500">
                                {actor && (
                                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-slate-700">
                                    <span
                                      className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-[8.5px] font-bold text-white ${
                                        actor.isPrimary ? "bg-[#1e3a5f]" : "bg-sky-600"
                                      }`}
                                    >
                                      {actor.initial}
                                    </span>
                                    <span className="hidden sm:inline">{actor.name}</span>
                                  </span>
                                )}
                                <span className="truncate font-medium text-slate-500">
                                  {meta.categoryName}
                                </span>
                                {meta.expenseScope === "business" && (
                                  <span className="shrink-0 whitespace-nowrap rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-800">
                                    Bisnes
                                  </span>
                                )}
                                <span className="hidden text-slate-300 sm:inline" aria-hidden="true">·</span>
                                <span className="hidden whitespace-nowrap text-slate-400 sm:inline">
                                  {KIND_DISPLAY[r.kind] ?? r.kind}
                                </span>
                              </div>

                              <span
                                className={`shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                  isCreditFunded
                                    ? "border border-amber-200/80 bg-amber-50 text-amber-800"
                                    : "bg-slate-100/90 text-slate-600"
                                }`}
                              >
                                {fundingText}
                              </span>
                            </div>
                          </div>
                        </button>

                        {open && (
                          <div className="mt-2.5 space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 text-xs sm:px-3.5 sm:py-3">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <div className="space-y-0.5 text-[11px] text-slate-500">
                                <p>
                                  Direkodkan oleh{" "}
                                  <strong className="text-slate-800">
                                    {actor ? actor.name : "Ahli keluarga"}
                                  </strong>{" "}
                                  · {r.protected_link ? "Invois berpaut · belian/servis" : meta.fundingLabel}
                                </p>
                                {r.deleted_at && !expired && (
                                  <p className="text-[11px] text-slate-500">
                                    Boleh dipulihkan sebelum{" "}
                                    {new Intl.DateTimeFormat("ms-MY", {
                                      timeZone: "Asia/Kuala_Lumpur",
                                      dateStyle: "medium",
                                      timeStyle: "short",
                                    }).format(deadline)}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                {!r.deleted_at ? (
                                  <>
                                    {editable && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => triggerRepeat(r)}
                                          className="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100 sm:flex-none"
                                        >
                                          <svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <path d="M16 10a6 6 0 1 1-1.76-4.24M16 4v3.5h-3.5" />
                                          </svg>
                                          Ulang
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setEditingId((prev) => (prev === r.id ? null : r.id))
                                          }
                                          className="flex-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 sm:flex-none"
                                        >
                                          {editingId === r.id ? "Tutup" : "Sunting"}
                                        </button>
                                      </>
                                    )}
                                    <form
                                      action={r.protected_link ? manageLinkedAction : manageTransactionAction}
                                      className={editable ? "flex-1 sm:flex-none" : ""}
                                    >
                                      <input type="hidden" name="id" value={r.id} />
                                      <input type="hidden" name="operation" value="soft_delete" />
                                      <button
                                        type="submit"
                                        className="w-full whitespace-nowrap rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-50"
                                      >
                                        {r.protected_link ? "Padam invois" : "Padam"}
                                      </button>
                                    </form>
                                  </>
                                ) : !expired && memberRole === "admin" ? (
                                  <form action={r.protected_link ? manageLinkedAction : manageTransactionAction}>
                                    <input type="hidden" name="id" value={r.id} />
                                    <input type="hidden" name="operation" value="restore" />
                                    <button
                                      type="submit"
                                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-800 transition hover:bg-emerald-100"
                                    >
                                      Pulihkan rekod
                                    </button>
                                  </form>
                                ) : (
                                  <span className="text-[11px] font-medium text-slate-500">
                                    {expired
                                      ? "Tempoh pulih 14 hari tamat"
                                      : "Pemulihan terhad kepada Admin dalam 14 hari"}
                                  </span>
                                )}
                              </div>
                            </div>

                            {editingId === r.id && editable && (
                              <div className="rounded-xl border border-slate-200/90 bg-white p-3 sm:p-4">
                                <TransactionInlineForm
                                  key={`${r.id}:${r.revision}:${extSen}:${meta.expenseScope ?? "household"}`}
                                  row={r}
                                  today={today}
                                  externalSen={extSen}
                                  categories={categories}
                                  partnerActor={actors.find((a) => !a.isPrimary) ?? null}
                                  selfName={actors.find((a) => a.isPrimary)?.name ?? "Duit sendiri"}
                                  initialCategoryId={meta.categoryId}
                                  initialScope={meta.expenseScope}
                                  onCancel={() => setEditingId(null)}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
