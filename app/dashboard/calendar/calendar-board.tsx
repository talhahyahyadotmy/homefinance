"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { CalendarRow } from "../../../lib/calendar-page.mjs";

const WEEKDAYS = ["Isn", "Sel", "Rab", "Kha", "Jum", "Sab", "Aha"];
const MONTHS_MY = [
  "Januari", "Februari", "Mac", "April", "Mei", "Jun",
  "Julai", "Ogos", "September", "Oktober", "November", "Disember",
];
const SHORT_MONTHS = ["JAN", "FEB", "MAC", "APR", "MEI", "JUN", "JUL", "OGO", "SEP", "OKT", "NOV", "DIS"];

function money(v: number | null): string {
  if (v === null) return "Belum pasti";
  return new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(v / 100);
}

function eventVisual(row: CalendarRow) {
  if (row.date_status === "past_date" || row.date_status === "unpaid_invoice") {
    return {
      pill: "bg-rose-50 text-rose-700 border-rose-200",
      dot: "bg-rose-500",
      badgeBg: "bg-rose-50 text-rose-700",
      tag: row.event_type === "bill" ? "Bil tertunggak" : "Perlu tindakan",
      actionLabel: row.event_type === "bill" ? "Bayar bil →" : "Semak →",
      actionHref: row.event_type === "bill" ? "/dashboard/uat" : "/dashboard/assets",
    };
  }
  if (row.event_type === "shopping") {
    return {
      pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dot: "bg-emerald-500",
      badgeBg: "bg-emerald-50 text-emerald-700",
      tag: "Senarai belian",
      actionLabel: "Buka belian →",
      actionHref: "/dashboard/shopping",
    };
  }
  if (row.event_type === "maintenance" || row.date_status === "noncash_reminder") {
    return {
      pill: "bg-amber-50 text-amber-800 border-amber-200",
      dot: "bg-amber-500",
      badgeBg: "bg-amber-50 text-amber-800",
      tag: row.date_status === "noncash_reminder" ? "Peringatan" : "Servis aset",
      actionLabel: "Lihat aset →",
      actionHref: "/dashboard/assets",
    };
  }
  if (row.event_type === "projected_bill") {
    return {
      pill: "bg-sky-50 text-sky-700 border-sky-200",
      dot: "bg-sky-500",
      badgeBg: "bg-sky-50 text-sky-700",
      tag: "Unjuran bil",
      actionLabel: "Lihat komitmen →",
      actionHref: "/dashboard/reminders",
    };
  }
  return {
    pill: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-600",
    badgeBg: "bg-blue-50 text-blue-700",
    tag: "Bil bulan ini",
    actionLabel: "Bayar bil →",
    actionHref: "/dashboard/uat",
  };
}

function buildMonthGrid(year: number, monthIndex: number) {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const startOffset = (first.getUTCDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: Array<{ iso: string | null; day: number | null }> = [];
  for (let i = 0; i < startOffset; i += 1) cells.push({ iso: null, day: null });
  for (let d = 1; d <= daysInMonth; d += 1) {
    const mm = String(monthIndex + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    cells.push({ iso: `${year}-${mm}-${dd}`, day: d });
  }
  while (cells.length % 7 !== 0) cells.push({ iso: null, day: null });
  return cells;
}

export function CalendarBoard({
  asOf,
  rows,
}: {
  asOf: string;
  rows: CalendarRow[];
}) {
  const [initY, initM] = asOf.split("-").map(Number);
  const [viewYear, setViewYear] = useState(initY || 2026);
  const [viewMonth, setViewMonth] = useState((initM || 12) - 1);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarRow[]>();
    for (const r of rows) {
      const list = map.get(r.due_on) ?? [];
      list.push(r);
      map.set(r.due_on, list);
    }
    return map;
  }, [rows]);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const visibleRows = useMemo(() => {
    if (!selectedDate) return rows;
    return rows.filter((r) => r.due_on === selectedDate);
  }, [rows, selectedDate]);

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  }

  return (
    <div className="grid gap-4 xl:grid-cols-12">
      {/* Left: Modern SaaS Ops Monthly Calendar Grid */}
      <section className="zaimu-card p-4 sm:p-5 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900">
              {MONTHS_MY[viewMonth]} {viewYear}
            </h2>
            <p className="text-[11px] text-slate-500">
              Klik mana-mana tarikh bertanda untuk menapis agenda di sebelah.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Bulan sebelumnya"
              className="zaimu-secondary px-2.5 text-xs"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => {
                setViewYear(initY || 2026);
                setViewMonth((initM || 12) - 1);
                setSelectedDate(null);
              }}
              className="zaimu-secondary px-3 text-xs"
            >
              Hari ini
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Bulan seterusnya"
              className="zaimu-secondary px-2.5 text-xs"
            >
              ›
            </button>
          </div>
        </div>

        {/* Weekday header */}
        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-1">{w}</div>
          ))}
        </div>

        {/* Day cells */}
        <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-1.5">
          {cells.map((cell, idx) => {
            if (!cell.iso || cell.day === null) {
              return <div key={`empty-${idx}`} className="min-h-[3.3rem] rounded-xl bg-slate-50/40 sm:min-h-[4.6rem]" />;
            }
            const dayEvents = byDate.get(cell.iso) ?? [];
            const isToday = cell.iso === asOf;
            const isSelected = cell.iso === selectedDate;
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelectedDate(isSelected ? null : cell.iso)}
                className={`flex min-h-[3.3rem] flex-col items-start justify-between rounded-xl border p-1.5 text-left transition sm:min-h-[4.6rem] sm:p-2 ${
                  isSelected
                    ? "border-blue-600 bg-blue-50/75 ring-2 ring-blue-600/20"
                    : isToday
                      ? "border-blue-300 bg-blue-50/35"
                      : dayEvents.length > 0
                        ? "border-slate-200 bg-white hover:border-blue-300"
                        : "border-slate-100 bg-white/70 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                    isToday
                      ? "bg-blue-600 text-white"
                      : isSelected
                        ? "text-blue-800"
                        : "text-slate-700"
                  }`}
                >
                  {cell.day}
                </span>

                {/* Desktop event chips / Mobile color dots */}
                {dayEvents.length > 0 && (
                  <div className="mt-1 w-full">
                    <div className="flex flex-wrap gap-1 sm:hidden">
                      {dayEvents.slice(0, 3).map((ev) => (
                        <span
                          key={ev.event_id}
                          className={`h-1.5 w-1.5 rounded-full ${eventVisual(ev).dot}`}
                        />
                      ))}
                    </div>
                    <div className="hidden space-y-0.5 sm:block">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <span
                          key={ev.event_id}
                          className={`block truncate rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-tight ${eventVisual(ev).pill}`}
                        >
                          {ev.title}
                        </span>
                      ))}
                      {dayEvents.length > 2 && (
                        <span className="block pl-1 text-[10px] font-semibold text-slate-500">
                          +{dayEvents.length - 2} lagi
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Color Legend */}
        <div className="mt-3.5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-500" />Tunggakan</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-blue-600" />Bil semasa</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" />Belian</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-500" />Servis / Peringatan</span>
        </div>
      </section>

      {/* Right: Actionable Agenda Cards */}
      <section className="zaimu-card flex flex-col justify-between p-4 sm:p-5 xl:col-span-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold tracking-tight text-slate-900">
                {selectedDate ? `Agenda ${selectedDate}` : "Agenda & Tindakan"}
              </h2>
              <p className="text-[11px] text-slate-500">
                {visibleRows.length} perkara — klik butang tindakan di setiap kad untuk terus urus.
              </p>
            </div>
            {selectedDate && (
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                className="zaimu-secondary px-2.5 text-xs"
              >
                Tunjuk semua
              </button>
            )}
          </div>

          {visibleRows.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
              <p className="text-sm font-semibold text-slate-700">Tiada acara pada tarikh ini</p>
              <p className="mt-1 text-xs text-slate-500">
                Pilih tarikh bertanda pada kalendar atau klik &ldquo;Tunjuk semua&rdquo;.
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {visibleRows.map((row) => {
                const vis = eventVisual(row);
                const [, mStr, dStr] = row.due_on.split("-");
                const monthShort = SHORT_MONTHS[Math.max(0, Number(mStr) - 1)] ?? mStr;
                return (
                  <li
                    key={row.event_id}
                    className="rounded-xl border border-slate-200/80 bg-white p-3 transition hover:border-blue-200 hover:shadow-xs"
                  >
                    <div className="flex items-start gap-3">
                      <div className={`flex w-11 shrink-0 flex-col items-center justify-center rounded-xl py-1.5 text-center ${vis.badgeBg}`}>
                        <span className="text-[10px] font-bold tracking-wider">{monthShort}</span>
                        <span className="text-base font-extrabold leading-tight">{dStr}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${vis.pill}`}>
                            {vis.tag}
                          </span>
                          <span className="zaimu-money text-sm font-bold text-slate-900">
                            {row.date_status === "noncash_reminder" ? "Peringatan" : money(row.amount)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                          {row.title}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>
                            {row.is_estimate && row.date_status !== "noncash_reminder"
                              ? "Anggaran awal"
                              : row.date_status === "past_date"
                                ? "Sudah melepasi tarikh"
                                : "Amaun disahkan"}
                          </span>
                          <Link
                            href={vis.actionHref}
                            prefetch={false}
                            className="font-semibold text-blue-700 hover:underline"
                          >
                            {vis.actionLabel}
                          </Link>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
