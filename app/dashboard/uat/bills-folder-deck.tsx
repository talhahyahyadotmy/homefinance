"use client";

import { useEffect, useMemo, useState } from "react";
import type { BillStatus } from "../../../lib/bills-page.mjs";
import { IslamicCornerOrnament } from "../islamic-motifs";
import { BillerBadge } from "./biller-badge";
import { ConfirmBillInlineForm, EditCommitmentMetaForm, PayBillInlineForm } from "./bill-action-forms";

export type FolderBillRow = {
  id: string;
  commitment_id: string;
  name: string;
  priority: number;
  due_on: string;
  period_start: string;
  expected_debit: boolean;
  is_estimate: boolean;
  status: BillStatus;
  amount: number;
  paid: number;
  outstanding: number;
  provider?: string | null;
  account_ref?: string | null;
  notes?: string | null;
  frequency?: string | null;
};

const statusLabels: Record<BillStatus, string> = {
  paid: "Selesai",
  partial: "Separuh",
  estimate: "Anggaran",
  unpaid: "Belum bayar",
};

const folderAccent: Record<BillStatus, { pill: string; bar: string }> = {
  unpaid: { pill: "border-rose-200 bg-rose-50 text-rose-700", bar: "bg-rose-500" },
  partial: { pill: "border-amber-200 bg-amber-50 text-amber-800", bar: "bg-amber-500" },
  estimate: { pill: "border-sky-200 bg-sky-50 text-sky-800", bar: "bg-sky-500" },
  paid: { pill: "border-emerald-200 bg-emerald-50 text-emerald-700", bar: "bg-emerald-500" },
};

function money(n: number): string {
  return Number.isSafeInteger(n)
    ? new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(n / 100)
    : "—";
}

function formatDue(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("ms-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

function formatPeriod(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("ms-MY", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

export type FolderTab = "all" | "overdue" | "pending" | "estimate" | "paid";

export function BillsFolderDeck({
  rows,
  ready,
  todayIso,
  totalGenerated,
  initialTab = "all",
  selfName = "Duit Sendiri",
}: {
  rows: FolderBillRow[];
  ready: boolean;
  todayIso: string;
  totalGenerated: number;
  initialTab?: FolderTab;
  selfName?: string;
  confirmBillAction?: (formData: FormData) => void | Promise<void>;
  recordPaymentAction?: (formData: FormData) => void | Promise<void>;
}) {
  const [tab, setTab] = useState<FolderTab>(initialTab);
  const [activeId, setActiveId] = useState<string>("");
  const [editingMeta, setEditingMeta] = useState(false);

  useEffect(() => {
    setEditingMeta(false);
  }, [activeId]);

  const counts = useMemo(() => {
    let overdue = 0;
    let overdueSen = 0;
    let pending = 0;
    let estimate = 0;
    let paid = 0;
    for (const r of rows) {
      if (r.status !== "paid" && r.due_on < todayIso) {
        overdue += 1;
        overdueSen += r.outstanding;
      }
      if (r.status === "paid") paid += 1;
      else {
        pending += 1;
        if (r.status === "estimate") estimate += 1;
      }
    }
    return { all: rows.length, overdue, overdueSen, pending, estimate, paid };
  }, [rows, todayIso]);

  const filtered = useMemo(() => {
    if (tab === "all") return rows;
    if (tab === "overdue") return rows.filter((r) => r.status !== "paid" && r.due_on < todayIso);
    if (tab === "pending") return rows.filter((r) => r.status !== "paid");
    if (tab === "estimate") return rows.filter((r) => r.status === "estimate");
    return rows.filter((r) => r.status === "paid");
  }, [rows, tab, todayIso]);

  const activeRow = useMemo(() => {
    if (!activeId) return null;
    return filtered.find((r) => r.id === activeId) ?? rows.find((r) => r.id === activeId) ?? null;
  }, [activeId, filtered, rows]);

  const activeFilteredIdx = useMemo(
    () => (activeRow ? filtered.findIndex((r) => r.id === activeRow.id) : -1),
    [activeRow, filtered],
  );
  const hasPrevBill = activeFilteredIdx > 0;
  const hasNextBill = activeFilteredIdx >= 0 && activeFilteredIdx < filtered.length - 1;

  useEffect(() => {
    if (!activeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveId("");
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft" && activeFilteredIdx > 0) {
        setActiveId(filtered[activeFilteredIdx - 1].id);
      } else if (e.key === "ArrowRight" && activeFilteredIdx >= 0 && activeFilteredIdx < filtered.length - 1) {
        setActiveId(filtered[activeFilteredIdx + 1].id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeId, activeFilteredIdx, filtered]);

  const summaryText = useMemo(() => {
    const total = Math.max(totalGenerated, rows.length);
    if (tab === "all") {
      return `Memaparkan ${filtered.length} daripada ${total} bil keseluruhan — klik mana-mana kad bil untuk urus di helaian terapung.`;
    }
    if (tab === "overdue") {
      return `${filtered.length} bil tertunggak daripada ${total} bil keseluruhan · Jumlah baki ${money(counts.overdueSen)}`;
    }
    const labelMap: Record<Exclude<FolderTab, "all" | "overdue">, string> = {
      pending: "perlu bayar",
      estimate: "anggaran",
      paid: "selesai",
    };
    return `${filtered.length} bil ${labelMap[tab]} daripada ${total} bil keseluruhan`;
  }, [tab, filtered.length, totalGenerated, rows.length, counts.overdueSen]);

  const activePct =
    activeRow && activeRow.amount > 0
      ? Math.min(100, Math.round((activeRow.paid / activeRow.amount) * 100))
      : 0;
  const activeIsOverdue = Boolean(activeRow && activeRow.status !== "paid" && activeRow.due_on < todayIso);

  return (
    <div className="space-y-4">
      {/* Quick Folder Tab Strip (Single-row scroll on mobile) */}
      <div
        className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 [&_button]:shrink-0 sm:flex-wrap"
        role="tablist"
        aria-label="Folder status bil"
      >
        {(
          [
            ["all", "Semua fail", counts.all],
            ...(counts.overdue > 0 || tab === "overdue"
              ? ([["overdue", "Tunggakan", counts.overdue]] as const)
              : []),
            ["pending", "Perlu bayar", counts.pending],
            ["estimate", "Anggaran", counts.estimate],
            ["paid", "Selesai", counts.paid],
          ] as const
        ).map(([key, label, cnt]) => {
          const selected = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                selected
                  ? key === "overdue"
                    ? "border-rose-700 bg-rose-700 text-white shadow-xs"
                    : "border-[#1e3a5f] bg-[#1e3a5f] text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50/50"
              }`}
            >
              <span>{label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  selected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {cnt}
              </span>
            </button>
          );
        })}
      </div>

      {/* Live recalculated status caption */}
      <p role="status" className="text-xs font-medium text-slate-500">
        {summaryText}
      </p>

      {filtered.length === 0 ? (
        <div className="zaimu-empty text-center">
          <p className="text-sm font-semibold text-slate-700">
            {tab === "overdue"
              ? "Alhamdulillah, tiada bil tertunggak pada halaman ini."
              : "Tiada fail bil dalam folder ini."}
          </p>
        </div>
      ) : (
        /* GAYA B: 2-Column Responsive Folder Cabinet Grid */
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((row) => {
            const selected = activeRow?.id === row.id;
            const isOverdue = row.status !== "paid" && row.due_on < todayIso;
            const accent = folderAccent[row.status];
            const pct = row.amount > 0 ? Math.min(100, Math.round((row.paid / row.amount) * 100)) : 0;
            const tabLabel = isOverdue ? "Tunggakan" : statusLabels[row.status];

            return (
              <article key={row.id} className="relative">
                {/* Folder Top Tab Notch */}
                <div
                  className={`ml-4 inline-flex items-center gap-1.5 rounded-t-xl border border-b-0 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider transition ${
                    selected
                      ? "border-[#1e3a5f] bg-[#1e3a5f] text-blue-100"
                      : isOverdue
                        ? "border-rose-200 bg-rose-50/80 text-rose-700"
                        : "border-slate-200/90 bg-slate-100 text-slate-500"
                  }`}
                >
                  <span>P{row.priority}</span>
                  <span aria-hidden="true">·</span>
                  <span>{tabLabel}</span>
                  {row.expected_debit && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Auto</span>
                    </>
                  )}
                </div>

                {/* Folder Card Body */}
                <button
                  type="button"
                  aria-expanded={selected}
                  onClick={() => setActiveId((prev) => (prev === row.id ? "" : row.id))}
                  className={`relative w-full overflow-hidden rounded-2xl rounded-tl-none border p-4 text-left transition-all duration-200 ${
                    selected
                      ? "border-[#1e3a5f] bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] text-white shadow-lg -translate-y-0.5"
                      : "border-slate-200/90 bg-white text-slate-900 shadow-xs hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
                  }`}
                >
                  {selected && (
                    <IslamicCornerOrnament className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 opacity-75" />
                  )}

                  <div className="relative z-10 space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <BillerBadge
                          name={row.name}
                          provider={row.provider}
                          inverted={selected}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                selected ? "border-white/25 bg-white/15 text-white" : accent.pill
                              }`}
                            >
                              {isOverdue ? "Tunggakan" : statusLabels[row.status]}
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                selected ? "text-blue-200" : "text-slate-500"
                              }`}
                            >
                              Due Date {formatDue(row.due_on)}
                            </span>
                          </div>

                          <h3 className="mt-1 truncate text-[15px] font-extrabold tracking-tight">
                            {row.name}
                          </h3>
                          {row.provider && (
                            <p
                              className={`truncate text-xs font-medium ${
                                selected ? "text-blue-200/90" : "text-slate-500"
                              }`}
                            >
                              {row.provider}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="zaimu-money text-base font-extrabold tracking-tight sm:text-lg">
                          {row.is_estimate && row.outstanding > 0 ? "~" : ""}
                          {row.outstanding > 0 ? money(row.outstanding) : money(row.amount)}
                        </p>
                        <p
                          className={`zaimu-money text-[10px] font-medium ${
                            selected ? "text-blue-200" : "text-slate-400"
                          }`}
                        >
                          {row.is_estimate && row.outstanding > 0
                            ? "Nilai anggaran"
                            : row.outstanding > 0
                              ? `drpd ${money(row.amount)}`
                              : "Selesai dibayar"}
                        </p>
                      </div>
                    </div>

                    {row.paid > 0 && row.amount > 0 && (
                      <div
                        className={`h-1.5 w-full overflow-hidden rounded-full ${
                          selected ? "bg-white/20" : "bg-slate-100"
                        }`}
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            selected ? "bg-gradient-to-r from-sky-300 to-emerald-300" : accent.bar
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}

                    <div
                      className={`flex items-center justify-between border-t pt-2.5 text-[11px] font-semibold ${
                        selected ? "border-white/15 text-blue-100" : "border-slate-100 text-slate-500"
                      }`}
                    >
                      <span>{row.expected_debit ? "Auto-debit dijangka" : `Tempoh ${formatPeriod(row.period_start)}`}</span>
                      <span className={selected ? "text-white font-bold" : "text-blue-700 font-bold"}>
                        {selected ? "Sedang dibuka" : "Urus bil ›"}
                      </span>
                    </div>
                  </div>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* MODERN DETACHED FLOATING SHEET (ZERO SCROLL UP) */}
      {activeRow && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-sm transition-opacity"
          onClick={() => setActiveId("")}
          role="presentation"
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Urus bil ${activeRow.name}`}
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-x-2 bottom-2 z-50 flex max-h-[86dvh] flex-col overflow-hidden rounded-[28px] border border-white/60 bg-white/98 shadow-[0_24px_64px_-12px_rgba(15,23,42,0.28)] ring-1 ring-slate-900/10 sm:inset-x-auto sm:top-4 sm:right-4 sm:bottom-4 sm:w-[440px] sm:max-h-none md:w-[468px]"
          >
            {/* Mobile drag handle indicator */}
            <div className="flex shrink-0 justify-center bg-[#1e3a5f] pt-2 sm:hidden" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-white/30" />
            </div>

            {/* Deep-Navy Floating Hero Header */}
            <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] px-5 pt-3.5 pb-4 text-white sm:pt-4 sm:pb-5">
              <IslamicCornerOrnament className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 opacity-50" />

              <div className="relative z-10 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                    <span>P{activeRow.priority}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeIsOverdue ? "Tunggakan" : statusLabels[activeRow.status]}</span>
                  </span>

                  <div className="flex items-center gap-1.5">
                    {filtered.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={!hasPrevBill}
                          onClick={() => hasPrevBill && setActiveId(filtered[activeFilteredIdx - 1].id)}
                          aria-label="Bil sebelumnya"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-35"
                        >
                          ‹
                        </button>
                        <button
                          type="button"
                          disabled={!hasNextBill}
                          onClick={() => hasNextBill && setActiveId(filtered[activeFilteredIdx + 1].id)}
                          aria-label="Bil seterusnya"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-35"
                        >
                          ›
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveId("")}
                      aria-label="Tutup helaian bil"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width={16}
                        height={16}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.4}
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M18 6 6 18M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <BillerBadge
                    name={activeRow.name}
                    provider={activeRow.provider}
                    inverted
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-lg font-extrabold tracking-tight text-white">
                      {activeRow.name}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-blue-200">
                      {activeRow.provider ? `${activeRow.provider} · ` : ""}Due Date {formatDue(activeRow.due_on)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 border-t border-white/15 pt-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-blue-100">
                      {activeRow.is_estimate
                        ? "Anggaran perlu bayar"
                        : activeRow.outstanding > 0
                          ? "Baki perlu bayar"
                          : "Jumlah diselesaikan"}
                    </span>
                    <span className="zaimu-money text-2xl font-extrabold tracking-tight text-white">
                      {activeRow.is_estimate && activeRow.outstanding > 0 ? "~" : ""}
                      {activeRow.outstanding > 0 ? money(activeRow.outstanding) : money(activeRow.amount)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-blue-200">
                      <span>Kemajuan pembayaran</span>
                      <span className="zaimu-money font-semibold text-white">
                        {money(activeRow.paid)} / {money(activeRow.amount)} ({activePct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-300 transition-all duration-300"
                        style={{ width: `${activePct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-gradient-to-b from-slate-50/60 to-white p-4 sm:p-5">
              {/* 2x2 Crisp Metadata Chips */}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-2xl border border-slate-200/70 bg-white p-3">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Due Date
                  </span>
                  <strong className="mt-0.5 block font-bold text-slate-900">
                    {formatDue(activeRow.due_on)}
                  </strong>
                </div>
                <div className="rounded-2xl border border-slate-200/70 bg-white p-3">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {activeRow.account_ref ? "No. Rujukan" : "Tempoh Bil"}
                  </span>
                  <strong className="zaimu-money mt-0.5 block truncate font-bold text-slate-900">
                    {activeRow.account_ref || formatPeriod(activeRow.period_start)}
                  </strong>
                </div>
                <div className="rounded-2xl border border-slate-200/70 bg-white p-3">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Keutamaan
                  </span>
                  <strong className="mt-0.5 block font-bold text-slate-900">
                    P{activeRow.priority} · {activeIsOverdue ? "Tunggakan" : statusLabels[activeRow.status]}
                  </strong>
                </div>
                <div className="rounded-2xl border border-slate-200/70 bg-white p-3">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Kaedah
                  </span>
                  <strong className="mt-0.5 block font-bold text-slate-900">
                    {activeRow.expected_debit ? "Auto-debit" : "Manual / FPX"}
                  </strong>
                </div>
              </div>

              {activeRow.notes && (
                <p className="rounded-2xl border border-blue-100 bg-blue-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-blue-950">
                  {activeRow.notes}
                </p>
              )}

              {/* Action Form: Fasa 2 1-Step Payment (works directly on Estimate bills too!) */}
              <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                {activeRow.outstanding > 0 && ready ? (
                  <>
                    <PayBillInlineForm
                      key={`pay-${activeRow.id}`}
                      instanceId={activeRow.id}
                      outstandingLabel={(activeRow.outstanding / 100).toFixed(2)}
                      outstandingSen={activeRow.outstanding}
                      isEstimate={activeRow.is_estimate}
                      allowAdvance={activeRow.frequency === "monthly"}
                      selfName={selfName}
                    />
                    {activeRow.paid === 0 && (
                      <details className="border-t border-slate-100 pt-2.5">
                        <summary className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-blue-700">
                          Hanya kemas kini nilai bil semasa (belum bayar)
                        </summary>
                        <div className="mt-2.5">
                          <ConfirmBillInlineForm
                            key={`confirm-${activeRow.id}`}
                            instanceId={activeRow.id}
                            initialAmount={(activeRow.amount / 100).toFixed(2)}
                          />
                        </div>
                      </details>
                    )}
                  </>
                ) : activeRow.outstanding > 0 ? (
                  <p className="text-xs leading-relaxed text-slate-600">
                    Tekan <strong>&ldquo;Segerak data&rdquo;</strong> di bahagian atas halaman dahulu untuk menyediakan sumber dana keluarga.
                  </p>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/75 p-3.5 text-xs text-emerald-900">
                    <svg
                      viewBox="0 0 24 24"
                      width={18}
                      height={18}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.2}
                      className="mt-0.5 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                    <p className="font-medium leading-relaxed">
                      Bil ini telah diselesaikan sepenuhnya. Rekod bayaran tersimpan di <strong>Sejarah Pembayaran</strong> di bawah.
                    </p>
                  </div>
                )}
              </div>

              {/* Optional Commitment Metadata Editor & Safe Archive Toggle */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingMeta((v) => !v)}
                  className="text-[11px] font-semibold text-slate-500 transition hover:text-blue-700"
                >
                  {editingMeta
                    ? "Tutup sunting info fail"
                    : "Sunting info fail (Nama / Due Date / No. Rujukan / Arkib)"}
                </button>
                {editingMeta && (
                  <EditCommitmentMetaForm
                    key={`${activeRow.commitment_id}-${activeRow.id}`}
                    commitmentId={activeRow.commitment_id}
                    instanceId={activeRow.id}
                    initialName={activeRow.name}
                    initialDueOn={activeRow.due_on}
                    initialProvider={activeRow.provider}
                    initialAccountRef={activeRow.account_ref}
                    initialNotes={activeRow.notes}
                    onSaved={() => setEditingMeta(false)}
                    onArchived={() => {
                      setEditingMeta(false);
                      setActiveId("");
                    }}
                  />
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
