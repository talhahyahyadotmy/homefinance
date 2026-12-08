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

const UTCDAY_LABELS = ["Aha", "Isn", "Sel", "Rab", "Kha", "Jum", "Sab"];

function buildWeekStrip(asOf: string) {
  const base = new Date(`${asOf}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return [];
  const items: Array<{ iso: string; dayNum: number; wk: string; isToday: boolean }> = [];
  for (let i = 0; i < 7; i += 1) {
    const cur = new Date(base.getTime());
    cur.setUTCDate(base.getUTCDate() + i);
    const iso = cur.toISOString().slice(0, 10);
    items.push({
      iso,
      dayNum: cur.getUTCDate(),
      wk: UTCDAY_LABELS[cur.getUTCDay()] ?? "",
      isToday: i === 0,
    });
  }
  return items;
}

function formatCalendarTitle(title: string): string {
  return title
    .replace(/ · road_tax$/i, " · Cukai Jalan")
    .replace(/ · insurance$/i, " · Takaful")
    .replace(/ · warranty$/i, " · Waranti")
    .replace(/ · unpaid service$/i, " · Invois Servis");
}

function eventVisual(row: CalendarRow) {
  if (row.date_status === "past_date" || row.date_status === "unpaid_invoice") {
    const isDebt = row.event_type === "paylater_due" || row.event_type === "debt_installment";
    return {
      pill: "bg-rose-50 text-rose-700 border-rose-200",
      dot: "bg-rose-500",
      badgeBg: "bg-rose-50 text-rose-700",
      tag: isDebt
        ? row.event_type === "paylater_due"
          ? "PayLater lewat"
          : "Ansuran lewat"
        : row.event_type === "bill"
          ? "Bil tertunggak"
          : "Perlu tindakan",
      actionLabel: isDebt ? "Bayar hutang ›" : row.event_type === "bill" ? "Bayar bil ›" : "Semak ›",
      actionHref: isDebt
        ? "/dashboard/debts"
        : row.event_type === "bill"
          ? row.date_status === "past_date"
            ? "/dashboard/bills?tab=overdue"
            : "/dashboard/bills"
          : "/dashboard/assets",
    };
  }
  if (row.event_type === "paylater_due" || row.event_type === "debt_installment") {
    return {
      pill: "bg-violet-50 text-violet-700 border-violet-200",
      dot: "bg-violet-500",
      badgeBg: "bg-violet-50 text-violet-700",
      tag: row.event_type === "paylater_due" ? "PayLater / Kredit" : "Ansuran hutang",
      actionLabel: "Bayar hutang ›",
      actionHref: "/dashboard/debts",
    };
  }
  if (row.event_type === "shopping") {
    return {
      pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dot: "bg-emerald-500",
      badgeBg: "bg-emerald-50 text-emerald-700",
      tag: "Senarai belian",
      actionLabel: "Buka belian ›",
      actionHref: "/dashboard/shopping",
    };
  }
  if (
    row.event_type === "maintenance" ||
    row.event_type === "road_tax" ||
    row.event_type === "insurance" ||
    row.event_type === "warranty" ||
    row.date_status === "noncash_reminder"
  ) {
    const assetTag =
      row.event_type === "road_tax"
        ? "Cukai jalan"
        : row.event_type === "insurance"
          ? "Takaful aset"
          : row.event_type === "warranty" || row.date_status === "noncash_reminder"
            ? "Waranti aset"
            : "Servis aset";
    return {
      pill: "bg-amber-50 text-amber-800 border-amber-200",
      dot: "bg-amber-500",
      badgeBg: "bg-amber-50 text-amber-800",
      tag: assetTag,
      actionLabel: "Lihat aset ›",
      actionHref: "/dashboard/assets",
    };
  }
  if (row.event_type === "paid_bill") {
    return {
      pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dot: "bg-emerald-500",
      badgeBg: "bg-emerald-50 text-emerald-700",
      tag: "PAID",
      actionLabel: "Lihat sejarah ›",
      actionHref: "/dashboard/bills",
    };
  }
  if (row.event_type === "projected_bill") {
    return {
      pill: "bg-sky-50 text-sky-700 border-sky-200",
      dot: "bg-sky-500",
      badgeBg: "bg-sky-50 text-sky-700",
      tag: "Unjuran bil",
      actionLabel: "Lihat komitmen ›",
      actionHref: "/dashboard/bills",
    };
  }
  return {
    pill: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-600",
    badgeBg: "bg-blue-50 text-blue-700",
    tag: "Bil bulan ini",
    actionLabel: "Bayar bil ›",
    actionHref: "/dashboard/bills",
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
  paidRows = [],
}: {
  asOf: string;
  rows: CalendarRow[];
  paidRows?: CalendarRow[];
}) {
  const [initY, initM] = asOf.split("-").map(Number);
  const [viewYear, setViewYear] = useState(initY || 2026);
  const [viewMonth, setViewMonth] = useState((initM || 12) - 1);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [mobileMode, setMobileMode] = useState<"week" | "month">("week");
  const [showPaid, setShowPaid] = useState(false);

  const effectiveRows = useMemo(
    () =>
      showPaid && paidRows.length > 0
        ? [...rows, ...paidRows].sort((a, b) => a.due_on.localeCompare(b.due_on) || a.title.localeCompare(b.title))
        : rows,
    [rows, paidRows, showPaid],
  );

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarRow[]>();
    for (const r of effectiveRows) {
      const list = map.get(r.due_on) ?? [];
      list.push(r);
      map.set(r.due_on, list);
    }
    return map;
  }, [effectiveRows]);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const weekDays = useMemo(() => buildWeekStrip(asOf), [asOf]);

  const visibleRows = useMemo(() => {
    if (!selectedDate) return effectiveRows;
    return effectiveRows.filter((r) => r.due_on === selectedDate);
  }, [effectiveRows, selectedDate]);

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  }

  return (
    <>
      {/* MOBILE CALENDAR VIEW (1:1 V2.5 Preview: Minggu/Bulan + Week Strip + Visible Agenda) */}
      <div className="space-y-3.5 sm:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setMobileMode("week")}
              className={`rounded-lg px-2.5 py-1 transition ${
                mobileMode === "week"
                  ? "bg-blue-50 font-bold text-blue-700"
                  : "text-slate-600"
              }`}
            >
              Minggu
            </button>
            <button
              type="button"
              onClick={() => setMobileMode("month")}
              className={`rounded-lg px-2.5 py-1 transition ${
                mobileMode === "month"
                  ? "bg-blue-50 font-bold text-blue-700"
                  : "text-slate-600"
              }`}
            >
              Bulan
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="font-bold text-slate-900">
              {MONTHS_MY[viewMonth]} {viewYear}
            </span>
            {selectedDate && (
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                className="font-semibold text-blue-700"
              >
                Semua
              </button>
            )}
          </div>
        </div>

        {mobileMode === "week" ? (
          <section
            aria-label="Jalur minggu kalendar"
            className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2 shadow-xs"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="text-[11px] font-semibold text-slate-500">
                7 hari bermula hari ini
              </span>
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="text-[11px] font-semibold text-blue-700"
                >
                  Tunjuk semua hari
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {weekDays.map((it) => {
                const cnt = (byDate.get(it.iso) ?? []).length;
                const active = selectedDate === it.iso;
                return (
                  <button
                    key={it.iso}
                    type="button"
                    onClick={() => setSelectedDate(active ? null : it.iso)}
                    className={`flex min-w-[46px] flex-1 flex-col items-center gap-1 rounded-xl border py-2 text-center transition ${
                      active
                        ? "border-[#1e3a5f] bg-[#1e3a5f] text-white"
                        : it.isToday
                          ? "border-blue-300 bg-blue-50/50 text-slate-900"
                          : "border-slate-100 bg-slate-50/70 text-slate-700"
                    }`}
                  >
                    <span
                      className={`text-[10px] font-semibold ${
                        active ? "text-blue-200" : "text-slate-400"
                      }`}
                    >
                      {it.wk}
                    </span>
                    <span className="text-xs font-extrabold">{it.dayNum}</span>
                    <span
                      className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold ${
                        cnt > 0
                          ? active
                            ? "bg-white/20 text-white"
                            : "bg-blue-100 text-blue-800"
                          : "opacity-0"
                      }`}
                    >
                      {cnt || "0"}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : (
          <section
            aria-label="Grid mini bulan"
            className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Bulan sebelumnya"
                  className="rounded-lg border border-slate-200 px-2 py-1 text-slate-600"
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
                  className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700"
                >
                  Hari ini
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Bulan seterusnya"
                  className="rounded-lg border border-slate-200 px-2 py-1 text-slate-600"
                >
                  ›
                </button>
              </div>
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="text-[11px] font-semibold text-blue-700"
                >
                  Semua hari
                </button>
              )}
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase text-slate-400">
              {WEEKDAYS.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell, idx) => {
                if (!cell.iso || cell.day === null) {
                  return <div key={`m-empty-${idx}`} className="h-9 rounded-lg bg-slate-50/40" />;
                }
                const cnt = (byDate.get(cell.iso) ?? []).length;
                const active = selectedDate === cell.iso;
                const isToday = cell.iso === asOf;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(active ? null : cell.iso)}
                    className={`relative flex h-9 flex-col items-center justify-center rounded-lg border text-[11px] font-bold transition ${
                      active
                        ? "border-[#1e3a5f] bg-[#1e3a5f] text-white"
                        : cnt > 0
                          ? "border-blue-200 bg-blue-50/60 text-blue-900"
                          : isToday
                            ? "border-blue-300 text-blue-700"
                            : "border-slate-100 text-slate-600"
                    }`}
                  >
                    <span>{cell.day}</span>
                    {cnt > 0 && (
                      <span
                        className={`text-[8px] font-extrabold leading-none ${
                          active ? "text-blue-200" : "text-blue-700"
                        }`}
                      >
                        {cnt}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Mobile Agenda & Tindakan (Immediately Visible Above The Fold) */}
        <section aria-label="Agenda dan tindakan mudah alih" className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {selectedDate ? `Agenda ${selectedDate}` : "Agenda & Tindakan"}
            </h2>
            <div className="flex items-center gap-2">
              {paidRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPaid((v) => !v)}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
                    showPaid
                      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-white text-slate-500 hover:border-emerald-200 hover:text-emerald-700"
                  }`}
                >
                  {showPaid ? `PAID (${paidRows.length}) ✓` : `+ PAID (${paidRows.length})`}
                </button>
              )}
              <span className="text-[11px] font-semibold text-slate-500">
                {visibleRows.length} perkara
              </span>
            </div>
          </div>

          {visibleRows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-4 text-center text-xs text-slate-500">
              Tiada acara pada tarikh ini.
            </div>
          ) : (
            <div className="space-y-2">
              {visibleRows.map((row) => {
                const vis = eventVisual(row);
                const [, mStr, dStr] = row.due_on.split("-");
                const monthShort = SHORT_MONTHS[Math.max(0, Number(mStr) - 1)] ?? mStr;
                return (
                  <div
                    key={row.event_id}
                    className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs"
                  >
                    <div
                      className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl text-center ${vis.badgeBg}`}
                    >
                      <span className="text-[9px] font-bold uppercase">{monthShort}</span>
                      <span className="text-sm font-extrabold leading-tight">{dStr}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${vis.pill}`}
                        >
                          {vis.tag}
                        </span>
                        <span className="zaimu-money text-xs font-extrabold text-slate-900">
                          {row.date_status === "noncash_reminder"
                            ? "Peringatan"
                            : money(row.amount)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-bold text-slate-900">
                        {formatCalendarTitle(row.title)}
                      </p>
                      <Link
                        href={vis.actionHref}
                        prefetch={false}
                        className="mt-1 inline-block text-[11px] font-bold text-blue-700 hover:underline"
                      >
                        {vis.actionLabel}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* DESKTOP & TABLET CALENDAR GRID + AGENDA */}
      <div className="hidden sm:grid gap-4 xl:grid-cols-12">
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
                          {formatCalendarTitle(ev.title)}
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
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-violet-500" />Hutang / PayLater</span>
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
            <div className="flex items-center gap-1.5">
              {paidRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPaid((v) => !v)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                    showPaid
                      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-white text-slate-600 hover:border-emerald-200 hover:text-emerald-700"
                  }`}
                >
                  {showPaid ? `PAID (${paidRows.length}) ✓` : `+ Tunjuk PAID (${paidRows.length})`}
                </button>
              )}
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
                          {formatCalendarTitle(row.title)}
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
    </>
  );
}
