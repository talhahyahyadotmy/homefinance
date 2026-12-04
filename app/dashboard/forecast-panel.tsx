"use client";

import Link from "next/link";
import { useState } from "react";
import AvailableFunds from "./available-funds";

export type HorizonForecast = {
  days: number;
  until: string;
  confirmed: number;
  estimate: number;
  known: number;
  unknown: number;
  reminders: number;
};

const HORIZONS = [7, 14, 30, 90] as const;

function money(v: number): string {
  return Number.isSafeInteger(v)
    ? new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(v / 100)
    : "—";
}

function formatHumanDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("ms-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

/**
 * Interactive cashflow forecast panel: switches between 7/14/30/90 days instantly
 * on the client with zero page reload and zero scroll jump.
 */
export function ForecastPanel({
  initialDays,
  forecasts,
}: {
  initialDays: number;
  forecasts: Record<number, HorizonForecast | null>;
}) {
  const [days, setDays] = useState<number>(
    HORIZONS.includes(initialDays as (typeof HORIZONS)[number]) ? initialDays : 30,
  );
  const f = forecasts[days] ?? null;

  return (
    <section className="order-3 zaimu-card min-w-0 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            Unjuran aliran tunai
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {f
              ? `Hingga ${formatHumanDate(f.until)} (termasuk tunggakan; berasingan daripada Perlu Dibayar)`
              : "Unjuran tempoh terpilih"}
          </p>
        </div>
        <div role="tablist" aria-label="Tempoh unjuran" className="flex flex-wrap gap-1.5">
          {HORIZONS.map((d) => {
            const selected = d === days;
            return (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setDays(d)}
                className={`inline-flex min-h-9 items-center rounded-lg border px-3 text-xs font-semibold transition ${
                  selected
                    ? "border-[#1e3a5f] bg-[#1e3a5f] text-white shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50"
                }`}
              >
                {d} hari
              </button>
            );
          })}
        </div>
      </div>

      {f ? (
        <>
          <div className="mt-5 flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Jumlah diketahui</p>
              <p className="zaimu-money mt-1 text-3xl font-bold tracking-tight text-slate-900">
                {money(f.known)}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
              <div>
                <dt className="text-slate-500">Disahkan</dt>
                <dd className="zaimu-money mt-0.5 font-semibold text-slate-900">
                  {money(f.confirmed)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Anggaran</dt>
                <dd className="zaimu-money mt-0.5 font-semibold text-slate-900">
                  {money(f.estimate)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Tiada amaun</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{f.unknown} acara</dd>
              </div>
              <div>
                <dt className="text-slate-500">Peringatan</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{f.reminders}</dd>
              </div>
            </dl>
          </div>

          <p className="mt-3 text-xs text-slate-500">
            Acara tanpa amaun tidak diandaikan sebagai RM 0.00.
          </p>

          <details className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-900">
              Simulasi dana tersedia ({days} hari)
            </summary>
            <p className="mt-1 text-xs text-slate-600">
              Bandingkan tunai di tangan dengan keperluan tempoh ini tanpa menyimpan sebarang rekod.
            </p>
            <AvailableFunds
              key={days}
              known={f.known}
              estimate={f.estimate}
              unknown={f.unknown}
            />
            <Link
              href={`/dashboard/calendar?days=${days}`}
              prefetch={false}
              className="mt-3 inline-block text-xs font-semibold text-blue-700 hover:underline"
            >
              Pilih item khusus dalam simulator Kalendar ›
            </Link>
          </details>
        </>
      ) : (
        <p
          role="status"
          className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-sm text-slate-600"
        >
          Unjuran aliran tunai tidak tersedia. Tiada jumlah separa dipaparkan.
        </p>
      )}
    </section>
  );
}
