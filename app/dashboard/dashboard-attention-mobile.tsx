"use client";

import { useState } from "react";
import Link from "next/link";

export type AttentionRowItem = {
  event_id: string;
  title: string;
  due_on: string;
  date_status: string;
  event_type: string;
  is_estimate: boolean;
  amount: number | null;
};

function formatShortDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("ms-MY", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(parsed);
}

function formatMoney(sen: number): string {
  return new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
  }).format(sen / 100);
}

function resolveAttentionHref(row: AttentionRowItem): string {
  const et = row.event_type.toLowerCase();
  if (et.includes("shop")) return "/dashboard/shopping";
  if (et.includes("asset") || et.includes("service")) return "/dashboard/assets";
  if (et.includes("debt") || et.includes("installment")) return "/dashboard/debts";
  if (row.date_status === "past_date") return "/dashboard/bills?tab=overdue";
  if (et.includes("bill") || row.date_status === "unpaid_invoice") return "/dashboard/bills";
  if (row.date_status === "noncash_reminder") return "/dashboard/calendar";
  return "/dashboard/calendar";
}

function getMobileBadge(row: AttentionRowItem, asOf: string) {
  if (row.date_status === "past_date" || row.due_on < asOf) {
    return {
      label: "Tunggakan",
      badgeClass: "bg-rose-50 text-rose-700",
      iconClass: "bg-rose-50 text-rose-700",
    };
  }
  if (row.date_status === "unpaid_invoice") {
    return {
      label: row.due_on === asOf ? "Hari ini" : "Belum bayar",
      badgeClass: row.due_on === asOf ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-800",
      iconClass: "bg-blue-50 text-blue-700",
    };
  }
  if (row.date_status === "noncash_reminder") {
    return {
      label: "Peringatan",
      badgeClass: "bg-amber-50 text-amber-800",
      iconClass: "bg-amber-50 text-amber-800",
    };
  }
  if (row.due_on === asOf) {
    return {
      label: "Hari ini",
      badgeClass: "bg-blue-50 text-blue-700",
      iconClass: "bg-blue-50 text-blue-700",
    };
  }
  return {
    label: row.event_type === "projected_bill" ? "Dijadualkan" : "Akan datang",
    badgeClass: "bg-slate-100 text-slate-600",
    iconClass: "bg-slate-100 text-slate-600",
  };
}

export function DashboardAttentionMobile({
  rows,
  count,
  asOf,
}: {
  rows: AttentionRowItem[];
  count: number;
  asOf: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? rows : rows.slice(0, 3);

  return (
    <section
      aria-label="Perlu perhatian terdekat"
      className="rounded-2xl border border-slate-200/80 bg-white p-3.5 space-y-2.5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-extrabold text-slate-900">Perlu perhatian terdekat</h2>
          <p className="text-[10px] text-slate-500">
            {count} perkara dalam 7 hari &amp; tunggakan
          </p>
        </div>
        <Link
          href="/dashboard/calendar"
          prefetch={false}
          className="text-[11px] font-bold text-blue-700 hover:underline"
        >
          Kalendar ›
        </Link>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center">
          <p className="text-xs font-semibold text-slate-700">
            Tiada perkara mendesak buat masa ini
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Semua bil &amp; peringatan dalam 7 hari teratur.
          </p>
        </div>
      ) : (
        <>
          <div className="divide-y divide-slate-100">
            {visible.map((row) => {
              const meta = getMobileBadge(row, asOf);
              const isReminder = row.date_status === "noncash_reminder";
              return (
                <Link
                  key={row.event_id}
                  href={resolveAttentionHref(row)}
                  prefetch={false}
                  className="flex items-center justify-between gap-2.5 py-2.5 first:pt-1 last:pb-1 transition active:bg-slate-50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${meta.iconClass}`}
                      aria-hidden="true"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width={15}
                        height={15}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        {isReminder ? (
                          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4" />
                        ) : (
                          <path d="M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h5" />
                        )}
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{row.title}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                        <span>{formatShortDate(row.due_on)}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        {row.is_estimate && (
                          <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-[9px] font-semibold text-sky-700">
                            Angg.
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span className="zaimu-money shrink-0 text-xs font-extrabold text-slate-900">
                    {isReminder
                      ? "Peringatan"
                      : row.amount === null
                        ? "Belum pasti"
                        : formatMoney(row.amount)}
                  </span>
                </Link>
              );
            })}
          </div>

          {rows.length > 3 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-blue-50/60 hover:text-blue-700"
            >
              {expanded ? "Ringkaskan (3 terdekat)" : `Lihat semua (${rows.length} perkara)`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
