"use client";

import { useState } from "react";

export type CategoryChartItem = {
  key: string;
  label: string;
  amountSen: number;
};

export type ContributorChartItem = {
  key: string;
  label: string;
  amountSen: number;
  color: string;
};

const BAR_PALETTE = [
  "#1e3a5f",
  "#2563eb",
  "#0ea5e9",
  "#38bdf8",
  "#6366f1",
  "#8b5cf6",
  "#64748b",
];

function money(sen: number): string {
  return new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
  }).format(sen / 100);
}

export function ReportCharts({
  categories,
  totalCashOutSen,
  contributors,
}: {
  categories: CategoryChartItem[];
  totalCashOutSen: number;
  contributors: ContributorChartItem[];
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);

  const sortedCategories = [...categories]
    .filter((c) => c.amountSen > 0)
    .sort((a, b) => b.amountSen - a.amountSen);

  const maxCat = sortedCategories.length > 0 ? sortedCategories[0].amountSen : 1;
  const activeCat = sortedCategories[selectedIdx] ?? sortedCategories[0] ?? null;

  const activeContributors = contributors.filter((c) => c.amountSen > 0);
  const totalContrib = activeContributors.reduce((acc, c) => acc + c.amountSen, 0);

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left 7 cols: Interactive Horizontal Category Bar Chart */}
      <div className="zaimu-card p-5 lg:col-span-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Pecahan Mengikut Kategori</h2>
            <p className="text-xs text-slate-500">
              Klik mana-mana kategori untuk sorot peratusan aliran keluar keluarga.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
            {sortedCategories.length} kategori aktif
          </span>
        </div>

        {sortedCategories.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
            Tiada aliran keluar direkodkan dalam tempoh ini.
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {sortedCategories.map((c, idx) => {
                const pct = totalCashOutSen > 0 ? (c.amountSen / totalCashOutSen) * 100 : 0;
                const widthPct = maxCat > 0 ? (c.amountSen / maxCat) * 100 : 0;
                const isSelected = idx === selectedIdx;
                const color = BAR_PALETTE[idx % BAR_PALETTE.length];

                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className={`w-full rounded-xl border p-2.5 text-left transition ${
                      isSelected
                        ? "border-blue-300 bg-blue-50/55"
                        : "border-transparent hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-slate-800">{c.label}</span>
                      <div className="flex shrink-0 items-center gap-2.5 zaimu-money">
                        <span className="font-bold text-slate-900">{money(c.amountSen)}</span>
                        <span className="w-11 text-right text-[11px] text-slate-500">
                          {pct.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${Math.max(2, widthPct).toFixed(1)}%`, backgroundColor: color }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {activeCat && (
              <div className="rounded-xl border border-blue-100 bg-blue-50/50 px-3.5 py-2.5 text-xs text-slate-700">
                <strong className="text-blue-950">{activeCat.label}:</strong>{" "}
                {money(activeCat.amountSen)} (
                {totalCashOutSen > 0
                  ? ((activeCat.amountSen / totalCashOutSen) * 100).toFixed(1)
                  : "0.0"}
                % daripada jumlah aliran keluar tempoh ini).
              </div>
            )}
          </>
        )}
      </div>

      {/* Right 5 cols: Pure-SVG Partner Contribution Donut Chart */}
      <div className="zaimu-card p-5 lg:col-span-5 flex flex-col justify-between space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Sumbangan Keluarga</h2>
          <p className="text-xs text-slate-500">
            Sumber dana bagi aliran keluar sebenar; dana bersama dipaparkan berasingan dan tidak diagih 50:50.
          </p>
        </div>

        <div className="flex flex-col items-center justify-center py-2">
          <div className="relative h-44 w-44">
            <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" aria-label="Carta donat sumbangan keluarga">
              <circle cx="90" cy="90" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="22" />
              {totalContrib > 0 &&
                activeContributors.map((c) => {
                  const frac = c.amountSen / totalContrib;
                  const dash = frac * circumference;
                  const seg = (
                    <circle
                      key={c.key}
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="none"
                      stroke={c.color}
                      strokeWidth="22"
                      strokeDasharray={`${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}`}
                      strokeDashoffset={(-offset).toFixed(2)}
                    />
                  );
                  offset += dash;
                  return seg;
                })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Jumlah Dana
              </span>
              <span className="mt-0.5 text-sm font-extrabold text-slate-900 zaimu-money">
                {money(totalContrib)}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          {contributors.map((c) => {
            const pct = totalContrib > 0 ? ((c.amountSen / totalContrib) * 100).toFixed(1) : "0.0";
            return (
              <div
                key={c.key}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/75 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="truncate font-semibold text-slate-700">{c.label}</span>
                </div>
                <div className="shrink-0 text-right zaimu-money">
                  <span className="font-bold text-slate-900">{money(c.amountSen)}</span>
                  <span className="ml-1.5 text-[11px] text-slate-500">({pct}%)</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
