"use client";

import { useState, type ReactNode } from "react";

export function BillsActivityTabs({
  initialTab = "history",
  historyCount,
  binCount,
  auditCount,
  historySlot,
  binSlot,
}: {
  initialTab?: "history" | "bin";
  historyCount: number;
  binCount: number;
  auditCount: number | null;
  historySlot: ReactNode;
  binSlot: ReactNode;
}) {
  const [activeTab, setActiveTab] = useState<"history" | "bin">(initialTab);

  return (
    <section className="zaimu-card p-4 sm:p-5 space-y-4" aria-label="Aktiviti dan arkib pembayaran bil">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
        <div
          className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 text-xs font-semibold"
          role="tablist"
          aria-label="Tab sejarah dan tong kitar semula"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "history"}
            onClick={() => setActiveTab("history")}
            className={`rounded-lg px-3 py-1.5 transition ${
              activeTab === "history"
                ? "bg-white font-bold text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Sejarah Pembayaran ({historyCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bin"}
            onClick={() => setActiveTab("bin")}
            className={`rounded-lg px-3 py-1.5 transition ${
              activeTab === "bin"
                ? "bg-white font-bold text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Tong Kitar Semula · 14 Hari ({binCount})
          </button>
        </div>

        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
          Rekod audit: {auditCount ?? "—"}
        </span>
      </div>

      <div>{activeTab === "history" ? historySlot : binSlot}</div>
    </section>
  );
}
