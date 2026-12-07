"use client";

import { useState } from "react";

const cellInput =
  "w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900";

export type ServiceItemPrefill = {
  name: string;
  qty: number;
  amountRm: string;
};

export default function ServiceItems({
  isVehicle = true,
  prefillItems,
  prefillKey = 0,
}: {
  isVehicle?: boolean;
  prefillItems?: ServiceItemPrefill[];
  prefillKey?: number;
}) {
  const initialCount =
    prefillItems && prefillItems.length > 0 ? Math.min(10, prefillItems.length) : 1;
  const [count, setCount] = useState(initialCount);

  return (
    <div key={prefillKey} className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Senarai Item Servis / Gantian
        </span>
        <span className="text-[11px] text-slate-400">Amaun ialah jumlah baris</span>
      </div>

      <div className="space-y-2.5">
        {Array.from({ length: count }, (_, i) => {
          const pre = prefillItems?.[i];
          return (
            <div
              key={`${prefillKey}-${i}`}
              className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3"
            >
              <div className="grid grid-cols-12 gap-2">
                <label className="col-span-9 block space-y-1 text-[11px] font-semibold text-slate-700">
                  <span>Item {i + 1}</span>
                  <input
                    name={"name" + i}
                    required
                    maxLength={120}
                    defaultValue={pre?.name ?? ""}
                    placeholder={isVehicle ? "cth: Minyak Enjin 0W-20" : "cth: Servis Cuci Kimia"}
                    className={cellInput}
                  />
                </label>

                <label className="col-span-3 block space-y-1 text-[11px] font-semibold text-slate-700">
                  <span>Qty</span>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    name={"qty" + i}
                    defaultValue={pre?.qty ?? 1}
                    required
                    className={`${cellInput} zaimu-money`}
                  />
                </label>
              </div>

              <div className={`grid gap-2 ${isVehicle ? "grid-cols-3" : "grid-cols-2"}`}>
                <label className="block space-y-1 text-[11px] font-medium text-slate-600">
                  <span>Kos (RM)</span>
                  <input
                    name={"amount" + i}
                    inputMode="decimal"
                    defaultValue={pre?.amountRm ?? ""}
                    placeholder="180.00"
                    required
                    className={`${cellInput} zaimu-money`}
                  />
                </label>

                <label className="block space-y-1 text-[11px] font-medium text-slate-600">
                  <span>Ulang (hari)</span>
                  <input
                    name={"days" + i}
                    type="number"
                    min={1}
                    max={36500}
                    placeholder="180"
                    className={`${cellInput} zaimu-money`}
                  />
                </label>

                {isVehicle && (
                  <label className="block space-y-1 text-[11px] font-medium text-slate-600">
                    <span>Ulang (km)</span>
                    <input
                      name={"mileage" + i}
                      type="number"
                      min={1}
                      max={1000000}
                      placeholder="10000"
                      className={`${cellInput} zaimu-money`}
                    />
                  </label>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={count === 10}
          onClick={() => setCount((c) => c + 1)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50"
        >
          + Tambah Item
        </button>
        {count > 1 && (
          <button
            type="button"
            onClick={() => setCount((c) => Math.max(1, c - 1))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50"
          >
            Buang Baris
          </button>
        )}
      </div>
    </div>
  );
}
