"use client";

import { useState } from "react";
import type { CalendarRow, CalendarSummary } from "../../../lib/calendar-page.mjs";

type ForecastSimulatorProps = {
  asOf: string;
  until: string;
  matchedCount: number;
  summary: CalendarSummary;
  rows: CalendarRow[];
};

const MYR_DECIMAL = /^\d{1,10}(\.\d{1,2})?$/;

const money = (n: number) =>
  new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
  }).format(n / 100);

export default function ForecastSimulator({
  asOf,
  until,
  matchedCount,
  summary,
  rows,
}: ForecastSimulatorProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [funds, setFunds] = useState("");

  const valid = MYR_DECIMAL.test(funds);
  const [whole, frac = ""] = funds.split(".");
  const parsedFunds = valid ? Number(whole) * 100 + Number(frac.padEnd(2, "0")) : null;
  const available =
    parsedFunds !== null && Number.isSafeInteger(parsedFunds) ? parsedFunds : null;

  const fullKnown = summary.confirmed + summary.estimated;
  const fullKnownSafe = Number.isSafeInteger(fullKnown) ? fullKnown : null;
  const fullDelta =
    available !== null &&
    fullKnownSafe !== null &&
    Number.isSafeInteger(available - fullKnownSafe)
      ? available - fullKnownSafe
      : null;

  const cashRows = rows.filter((r) => r.date_status !== "noncash_reminder");
  const excludedReminders = rows.length - cashRows.length;
  const chosen = cashRows.filter((r) => selected.includes(r.event_id));
  const subsetKnown = chosen.reduce((n, r) => n + (r.amount ?? 0), 0);
  const subsetKnownSafe = Number.isSafeInteger(subsetKnown) ? subsetKnown : null;
  const subsetUnknown = chosen.filter((r) => r.amount === null).length;
  const subsetEstimated = chosen.some((r) => r.is_estimate);
  const subsetDelta =
    available !== null &&
    subsetKnownSafe !== null &&
    Number.isSafeInteger(available - subsetKnownSafe)
      ? available - subsetKnownSafe
      : null;

  return (
    <section className="zaimu-card p-5 space-y-4">
      <div>
        <h2 className="font-bold">Payment Simulator · Horizon {summary.days} hari penuh</h2>
        <p className="mt-1 text-sm text-slate-600">
          Simulasi utama membandingkan dana tersedia dengan jumlah ringkasan horizon penuh sehingga{" "}
          {until} (setakat {asOf}, {matchedCount} acara keseluruhan). Tiada transaksi, pembayaran
          atau perubahan rekod dilakukan.
        </p>
      </div>

      <label className="block text-sm font-medium" htmlFor="calendar-available-funds">
        Available funds RM (optional)
        <input
          id="calendar-available-funds"
          type="text"
          value={funds}
          onChange={(e) => setFunds(e.target.value)}
          inputMode="decimal"
          maxLength={13}
          placeholder="0.00"
          aria-invalid={funds !== "" && available === null}
          className="mt-1 block w-full rounded-lg border border-slate-300 p-2"
        />
      </label>

      {funds !== "" && available === null && (
        <p role="alert" className="text-xs text-red-700">
          Masukkan amaun RM yang sah (maksimum dua tempat perpuluhan).
        </p>
      )}

      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-900">
          Ringkasan horizon penuh ({summary.days} hari · hingga {until})
        </p>
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-blue-900">Known horizon total</dt>
            <dd className="zaimu-money font-bold text-blue-950">
              {fullKnownSafe !== null ? money(fullKnownSafe) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-blue-900">Disahkan (confirmed)</dt>
            <dd className="zaimu-money font-semibold text-blue-950">
              {money(summary.confirmed)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-blue-900">Anggaran (estimated)</dt>
            <dd className="zaimu-money font-semibold text-blue-950">
              {money(summary.estimated)}
            </dd>
          </div>
        </dl>

        <p aria-live="polite" className="zaimu-money pt-1 text-base font-semibold text-blue-950">
          {available === null
            ? "Dana tidak ditetapkan"
            : fullDelta === null
              ? "Pengiraan tidak tersedia"
              : fullDelta >= 0
                ? "Baki horizon penuh berdasarkan amaun diketahui: " + money(fullDelta)
                : "Kekurangan horizon penuh berdasarkan amaun diketahui: " + money(-fullDelta)}
        </p>

        <p className="text-xs text-blue-900">
          {summary.unknownCount} acara tanpa amaun diketahui (tidak dikira RM0) ·{" "}
          {summary.noncashReminderCount} peringatan bukan tunai / waranti (dikecualikan daripada
          jumlah tunai).
        </p>

        {(summary.unknownCount > 0 || summary.estimated > 0) && (
          <p className="text-xs text-amber-900">
            Horizon ini merangkumi acara tanpa amaun diketahui atau anggaran/unjuran. Jumlah akhir
            mungkin berbeza; bukan jaminan dana mencukupi.
          </p>
        )}
      </div>

      <details className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
        <summary className="text-sm font-semibold">
          Simulasi subset halaman ini sahaja (page subset only · {cashRows.length} acara tunai)
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-xs text-slate-600">
            Pilihan di bawah hanya merangkumi acara tunai pada halaman semasa — bukan jumlah
            keseluruhan horizon {summary.days} hari.
            {excludedReminders > 0
              ? ` ${excludedReminders} peringatan bukan tunai (waranti) pada halaman ini dikecualikan daripada kiraan tunai.`
              : ""}
          </p>

          {cashRows.length > 0 ? (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(cashRows.map((r) => r.event_id))}
                  className="zaimu-secondary"
                >
                  Select all (halaman ini)
                </button>
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="zaimu-secondary"
                >
                  Clear
                </button>
              </div>

              <div className="max-h-80 overflow-y-auto">
                {cashRows.map((row) => (
                  <label
                    key={row.event_id}
                    className="flex items-center gap-3 border-t border-slate-200 py-3 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(row.event_id)}
                      onChange={(e) =>
                        setSelected((old) =>
                          e.target.checked
                            ? [...new Set([...old, row.event_id])]
                            : old.filter((id) => id !== row.event_id)
                        )
                      }
                    />
                    <span className="flex-1">
                      {row.title}
                      <span className="block text-xs text-slate-500">
                        {row.due_on}
                        {row.is_estimate ? " · Estimate" : ""}
                      </span>
                    </span>
                    <b className="zaimu-money">
                      {row.amount === null ? "Unknown" : money(row.amount)}
                    </b>
                  </label>
                ))}
              </div>

              <p className="text-sm">
                Selected page subset known amount:{" "}
                <b className="zaimu-money">
                  {subsetKnownSafe !== null ? money(subsetKnownSafe) : "—"}
                </b>
              </p>
              <p aria-live="polite" className="zaimu-money text-sm font-semibold">
                {available === null
                  ? "Dana tidak ditetapkan"
                  : subsetDelta === null
                    ? "Pengiraan tidak tersedia"
                    : subsetDelta >= 0
                      ? "Baki subset halaman ini sahaja: " + money(subsetDelta)
                      : "Kekurangan subset halaman ini sahaja: " + money(-subsetDelta)}
              </p>
              {(subsetUnknown > 0 || subsetEstimated) && (
                <p className="text-xs text-amber-800">
                  {subsetUnknown} acara tanpa amaun diketahui dalam subset ini.{" "}
                  {subsetEstimated ? "Pilihan termasuk unjuran / anggaran. " : ""}
                  Jumlah akhir mungkin berbeza; bukan jaminan dana mencukupi.
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-slate-600">Tiada acara tunai pada halaman ini.</p>
          )}
        </div>
      </details>
    </section>
  );
}
