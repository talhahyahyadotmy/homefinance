"use client";

import { useMemo, useState } from "react";
import type { BillStatus } from "../../../lib/bills-page.mjs";

export type FolderBillRow = {
  id: string;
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
};

const statusLabels: Record<BillStatus, string> = {
  paid: "Selesai",
  partial: "Separuh",
  estimate: "Anggaran",
  unpaid: "Belum bayar",
};

const folderAccent: Record<BillStatus, { tab: string; bar: string; pill: string }> = {
  unpaid: { tab: "bg-rose-50 text-rose-700 border-rose-200", bar: "bg-rose-500", pill: "unpaid" },
  partial: { tab: "bg-amber-50 text-amber-800 border-amber-200", bar: "bg-amber-500", pill: "partial" },
  estimate: { tab: "bg-sky-50 text-sky-800 border-sky-200", bar: "bg-sky-500", pill: "estimate" },
  paid: { tab: "bg-emerald-50 text-emerald-700 border-emerald-200", bar: "bg-emerald-500", pill: "paid" },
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

export type FolderTab = "all" | "overdue" | "pending" | "estimate" | "paid";

export function BillsFolderDeck({
  rows,
  ready,
  todayIso,
  totalGenerated,
  initialTab = "all",
  confirmBillAction,
  recordPaymentAction,
}: {
  rows: FolderBillRow[];
  ready: boolean;
  todayIso: string;
  totalGenerated: number;
  initialTab?: FolderTab;
  confirmBillAction: (formData: FormData) => void | Promise<void>;
  recordPaymentAction: (formData: FormData) => void | Promise<void>;
}) {
  const [tab, setTab] = useState<FolderTab>(initialTab);
  const [activeId, setActiveId] = useState<string>(() => {
    if (initialTab === "overdue") {
      const firstOverdue = rows.find((r) => r.status !== "paid" && r.due_on < todayIso);
      if (firstOverdue) return firstOverdue.id;
    }
    if (initialTab === "paid") {
      const firstPaid = rows.find((r) => r.status === "paid");
      if (firstPaid) return firstPaid.id;
    }
    const firstPending = rows.find((r) => r.status !== "paid");
    return firstPending?.id ?? rows[0]?.id ?? "";
  });
  const [payDraft, setPayDraft] = useState<Record<string, string>>({});
  const [reqIds, setReqIds] = useState<Record<string, string>>({});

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
      else if (r.status === "estimate") estimate += 1;
      else pending += 1;
    }
    return { all: rows.length, overdue, overdueSen, pending, estimate, paid };
  }, [rows, todayIso]);

  const filtered = useMemo(() => {
    if (tab === "all") return rows;
    if (tab === "overdue") return rows.filter((r) => r.status !== "paid" && r.due_on < todayIso);
    if (tab === "pending") return rows.filter((r) => r.status === "unpaid" || r.status === "partial");
    if (tab === "estimate") return rows.filter((r) => r.status === "estimate");
    return rows.filter((r) => r.status === "paid");
  }, [rows, tab, todayIso]);

  const summaryText = useMemo(() => {
    const total = Math.max(totalGenerated, rows.length);
    if (tab === "all") {
      return `Memaparkan ${filtered.length} daripada ${total} bil keseluruhan`;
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

  function getRequestId(rowId: string): string {
    if (reqIds[rowId]) return reqIds[rowId];
    const generated =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `00000000-0000-4000-8000-${rowId.replace(/-/g, "").slice(0, 12).padEnd(12, "0")}`;
    return generated;
  }

  function handleSelectFolder(id: string) {
    setActiveId((prev) => (prev === id ? "" : id));
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      setReqIds((prev) => ({ ...prev, [id]: crypto.randomUUID() }));
    }
  }

  return (
    <div className="space-y-3.5">
      {/* Folder Cabinet Quick Tabs */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Folder status bil">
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
              onClick={() => {
                setTab(key);
                const nextList =
                  key === "all"
                    ? rows
                    : key === "overdue"
                      ? rows.filter((r) => r.status !== "paid" && r.due_on < todayIso)
                      : key === "pending"
                        ? rows.filter((r) => r.status === "unpaid" || r.status === "partial")
                        : key === "estimate"
                          ? rows.filter((r) => r.status === "estimate")
                          : rows.filter((r) => r.status === "paid");
                if (nextList.length > 0 && !nextList.some((x) => x.id === activeId)) {
                  setActiveId(nextList[0].id);
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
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

      {/* Live recalculated counter matching the active folder tab */}
      <p role="status" className="text-xs font-medium text-slate-600">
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
        /* Stacked Transition Folder File Deck */
        <div className="zaimu-folder-stack">
          {filtered.map((row, idx) => {
            const open = row.id === activeId;
            const accent = folderAccent[row.status];
            const pct = row.amount > 0 ? Math.min(100, Math.round((row.paid / row.amount) * 100)) : 0;

            return (
              <article
                key={row.id}
                data-open={open}
                style={{ zIndex: open ? 20 : idx + 1 }}
                className="zaimu-folder-file"
              >
                {/* Folder Top Tab Trigger */}
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => handleSelectFolder(row.id)}
                  className="zaimu-folder-trigger"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={`h-9 w-1.5 shrink-0 rounded-full ${accent.bar}`}
                    />
                    <div className="min-w-0 flex-1 text-left">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          P{row.priority}
                        </span>
                        <span className="zaimu-status" data-kind={accent.pill}>
                          {statusLabels[row.status]}
                        </span>
                        {row.expected_debit && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            Auto-debit
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 truncate text-sm font-bold text-slate-900 sm:text-[15px]">
                        {row.name}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Matang {formatDue(row.due_on)}
                        {row.paid > 0 ? ` · Dibayar ${money(row.paid)} (${pct}%)` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 text-right">
                    <div>
                      <p className="zaimu-money text-sm font-extrabold text-slate-900 sm:text-base">
                        {row.outstanding > 0 ? money(row.outstanding) : money(row.amount)}
                      </p>
                      <p className="zaimu-money text-[11px] text-slate-500">
                        {row.outstanding > 0 ? `baki drpd ${money(row.amount)}` : "Selesai dibayar"}
                      </p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-transform duration-200 ${
                        open ? "rotate-180 bg-blue-100 text-blue-700" : ""
                      }`}
                    >
                      <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5.5 7.5L10 12l4.5-4.5" />
                      </svg>
                    </span>
                  </div>
                </button>

                {/* Expanded Folder Sheet */}
                {open && (
                  <div className="zaimu-folder-body">
                    {/* Slim Progress Bar */}
                    <div className="mb-4">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Kemajuan pembayaran</span>
                        <span className="font-semibold text-slate-700">
                          {money(row.paid)} / {money(row.amount)} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${accent.bar}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {row.is_estimate ? (
                      <form action={confirmBillAction} className="max-w-lg space-y-3 text-xs">
                        <input type="hidden" name="instance" value={row.id} />
                        <p className="rounded-xl border border-sky-100 bg-sky-50/70 px-3 py-2 text-sky-900">
                          Bil ini masih berstatus <strong>Anggaran</strong>. Sahkan amaun bil sebenar dahulu sebelum merekodkan bayaran.
                        </p>
                        <label className="block space-y-1 font-medium text-slate-700">
                          Amaun bil sebenar (RM)
                          <input
                            name="amount"
                            inputMode="decimal"
                            required
                            defaultValue={(row.amount / 100).toFixed(2)}
                            className="w-full"
                          />
                        </label>
                        <button type="submit" className="zaimu-action">
                          Sahkan amaun bil
                        </button>
                      </form>
                    ) : row.outstanding > 0 && ready ? (
                      <form action={recordPaymentAction} className="max-w-lg space-y-3 text-xs">
                        <input type="hidden" name="instance" value={row.id} />
                        <input type="hidden" name="request" value={getRequestId(row.id)} />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block space-y-1 font-medium text-slate-700">
                            <span className="flex items-center justify-between gap-2">
                              <span>Amaun bayaran (RM)</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPayDraft((prev) => ({
                                    ...prev,
                                    [row.id]: (row.outstanding / 100).toFixed(2),
                                  }))
                                }
                                className="text-[11px] font-semibold text-blue-700 hover:underline"
                              >
                                Isi baki penuh
                              </button>
                            </span>
                            <input
                              name="amount"
                              inputMode="decimal"
                              required
                              placeholder={(row.outstanding / 100).toFixed(2)}
                              value={payDraft[row.id] ?? ""}
                              onChange={(e) =>
                                setPayDraft((prev) => ({ ...prev, [row.id]: e.target.value }))
                              }
                              className="w-full"
                            />
                          </label>
                          <label className="block space-y-1 font-medium text-slate-700">
                            Dana peribadi RM (baki dana bersama)
                            <input
                              name="personal"
                              inputMode="decimal"
                              required
                              defaultValue="0"
                              className="w-full"
                            />
                          </label>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Pembayar: akaun aktif semasa · Tarikh: hari ini (MYT). Pasangan anda akan dimaklumkan secara automatik.
                        </p>
                        <button type="submit" className="zaimu-action">
                          Rekod bayaran bil
                        </button>
                      </form>
                    ) : row.outstanding > 0 ? (
                      <p className="text-xs text-slate-600">
                        Tekan &ldquo;Segerak data&rdquo; di bahagian atas untuk menyediakan sumber dana.
                      </p>
                    ) : (
                      <p className="rounded-xl border border-emerald-100 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                        Bil ini telah diselesaikan sepenuhnya. Rekod transaksi tersimpan dalam Sejarah Pembayaran di bawah.
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
