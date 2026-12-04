"use client";

import { useState } from "react";
import { parseMyrDraftToSen } from "../../../lib/malaysia-catalog";
import { ModernDatePicker } from "../modern-date-picker";

function money(sen: number): string {
  return new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
  }).format(sen / 100);
}

export function DebtReconcilePanel({
  debtId,
  systemBalanceSen,
  today,
  action,
  lastReconciledOn,
  lastDiffSen,
}: {
  debtId: string;
  systemBalanceSen: number;
  today: string;
  action: (formData: FormData) => void | Promise<void>;
  lastReconciledOn: string | null;
  lastDiffSen: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");

  const parsedSen = parseMyrDraftToSen(draft);
  const hasLiveDiff = parsedSen !== null;
  const diffSen = hasLiveDiff ? parsedSen - systemBalanceSen : 0;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {lastReconciledOn ? (
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              lastDiffSen === 0 ? "text-emerald-700" : "text-amber-700"
            }`}
          >
            <svg
              viewBox="0 0 20 20"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {lastDiffSen === 0 ? (
                <path d="m4 10 4 4 8-8" />
              ) : (
                <>
                  <circle cx="10" cy="10" r="7" />
                  <path d="M10 6.5v4M10 13.5h.01" />
                </>
              )}
            </svg>
            {lastDiffSen === 0
              ? `Penyata disahkan (${lastReconciledOn})`
              : `Selisih ${money(Math.abs(lastDiffSen ?? 0))} (${lastReconciledOn})`}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <svg
              viewBox="0 0 20 20"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="M10 6.5v3.5l2.2 1.3" />
            </svg>
            Belum sahkan penyata
          </span>
        )}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
        >
          {open ? "Tutup Penyata" : "Sahkan Penyata"}
        </button>
      </div>

      {open && (
        <form
          action={action}
          className="rounded-xl border border-blue-200/80 bg-blue-50/35 p-3.5 space-y-3 text-xs"
        >
          <input type="hidden" name="debt" value={debtId} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <span>
              Baki buku Zaimu: <strong className="text-slate-900 zaimu-money">{money(systemBalanceSen)}</strong>
            </span>
            <span>Masukkan baki penyata bank untuk semak selisih</span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <span className="font-medium text-slate-700">Tarikh penyata</span>
              <ModernDatePicker
                name="statement_on"
                required
                defaultValue={today}
                max={today}
                ariaLabel="Tarikh penyata hutang"
              />
            </div>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Baki dalam penyata (RM)</span>
              <input
                name="statement_balance"
                inputMode="decimal"
                required
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={(systemBalanceSen / 100).toFixed(2)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs zaimu-money"
              />
            </label>
          </div>

          {hasLiveDiff && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-medium flex items-start gap-2 ${
                diffSen === 0
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-amber-200 bg-amber-50 text-amber-950"
              }`}
            >
              <svg
                viewBox="0 0 20 20"
                width="15"
                height="15"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              >
                {diffSen === 0 ? (
                  <path d="m4 10 4 4 8-8" />
                ) : (
                  <>
                    <path d="M10 3 2.5 16.5h15L10 3Z" />
                    <path d="M10 8v3.5M10 14h.01" />
                  </>
                )}
              </svg>
              <span>
                {diffSen === 0
                  ? "Sepadan dengan penyata bank! Baki Zaimu tepat 100%."
                  : `Beza ${money(Math.abs(diffSen))} (${diffSen > 0 ? "penyata lebih tinggi" : "penyata lebih rendah"}) — semak faedah/keuntungan atau bayaran yang mungkin tertinggal.`}
              </span>
            </div>
          )}

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Catatan (pilihan)</span>
            <input
              name="note"
              maxLength={240}
              placeholder="Contoh: Penyata Maybank / PTPTN Disember"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </label>

          <div className="flex justify-end">
            <button type="submit" className="zaimu-action text-xs">
              Simpan Pengesahan Penyata
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
