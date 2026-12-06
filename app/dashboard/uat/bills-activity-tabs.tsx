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
    <section className="zaimu-card p-3.5 sm:p-5 space-y-3.5" aria-label="Aktiviti dan arkib pembayaran bil">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-3">
        <div
          className="grid w-full grid-cols-2 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 text-xs font-semibold sm:inline-flex sm:w-auto"
          role="tablist"
          aria-label="Tab sejarah dan tong kitar semula"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "history"}
            onClick={() => setActiveTab("history")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 whitespace-nowrap transition ${
              activeTab === "history"
                ? "bg-white font-bold text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>Sejarah Bayaran</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                activeTab === "history" ? "bg-blue-50 text-blue-700" : "bg-slate-200/80 text-slate-600"
              }`}
            >
              {historyCount}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bin"}
            onClick={() => setActiveTab("bin")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 whitespace-nowrap transition ${
              activeTab === "bin"
                ? "bg-white font-bold text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>Tong Kitar Semula</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                activeTab === "bin" ? "bg-blue-50 text-blue-700" : "bg-slate-200/80 text-slate-600"
              }`}
            >
              {binCount}
            </span>
          </button>
        </div>

        <span className="text-[11px] font-medium text-slate-400 sm:text-right">
          Audit: <strong className="font-semibold text-slate-600">{auditCount ?? "—"}</strong> rekod
        </span>
      </div>

      <div>{activeTab === "history" ? historySlot : binSlot}</div>
    </section>
  );
}
