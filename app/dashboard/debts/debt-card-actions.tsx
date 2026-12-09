"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import type { ActorProfile } from "../../../lib/household-actors";
import { parseMyrDraftToSen } from "../../../lib/malaysia-catalog";
import { emitActionToast } from "../action-toast";
import { ModernDatePicker } from "../modern-date-picker";
import { deleteDebtAccountState } from "./actions";
import { EditDebtMetaForm, SettleDebtForm } from "./debt-forms";

function money(sen: number): string {
  return new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
  }).format(sen / 100);
}

export function DebtCardActions({
  debtId,
  debtName,
  direction,
  openingOn,
  remainingSen,
  monthlyInstallmentSen = null,
  dueDay = null,
  lender = null,
  debtCategory = null,
  ownerScope = "joint",
  ownerUserId = null,
  actors = [],
  today,
  initialRequestId,
  reconcileAction,
  lastReconciledOn,
  lastDiffSen,
  isVerifiedThisMonth = false,
}: {
  debtId: string;
  debtName: string;
  direction: "payable" | "receivable";
  openingOn: string;
  remainingSen: number | null;
  monthlyInstallmentSen?: number | null;
  dueDay?: number | null;
  lender?: string | null;
  debtCategory?: string | null;
  ownerScope?: "joint" | "member";
  ownerUserId?: string | null;
  actors?: ActorProfile[];
  today: string;
  initialRequestId: string;
  reconcileAction: (formData: FormData) => void | Promise<void>;
  lastReconciledOn: string | null;
  lastDiffSen: number | null;
  isVerifiedThisMonth?: boolean;
}) {
  const [panel, setPanel] = useState<"none" | "pay" | "reconcile" | "edit">("none");
  const [draft, setDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [delState, delAction, isDeleting] = useActionState<ActionState | null, FormData>(
    deleteDebtAccountState,
    null,
  );
  const lastDelRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!delState || delState === lastDelRef.current) return;
    lastDelRef.current = delState;
    emitActionToast(
      delState.ok ? "success" : "error",
      delState.ok ? "Akaun dipadam" : "Tidak dapat dipadam",
      delState.message,
    );
    if (delState.ok) {
      setConfirmDelete(false);
      setPanel("none");
    }
  }, [delState]);

  const systemBalanceSen = remainingSen ?? 0;
  const parsedSen = parseMyrDraftToSen(draft);
  const hasLiveDiff = parsedSen !== null;
  const diffSen = hasLiveDiff ? parsedSen - systemBalanceSen : 0;

  const suggestedPrincipal =
    monthlyInstallmentSen && monthlyInstallmentSen > 0 && remainingSen && remainingSen > 0
      ? (Math.min(monthlyInstallmentSen, remainingSen) / 100).toFixed(2)
      : "0";

  return (
    <div className="space-y-3 border-t border-slate-100 pt-3">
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
              ? "Penyata disahkan"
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

        <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
          <button
            type="button"
            onClick={() => setPanel((p) => (p === "edit" ? "none" : "edit"))}
            className={`flex-1 rounded-lg border px-2.5 py-2 text-center text-xs font-semibold transition sm:flex-none sm:py-1.5 ${
              panel === "edit"
                ? "border-blue-300 bg-blue-50 text-blue-800"
                : "border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
            }`}
          >
            Sunting
          </button>

          <button
            type="button"
            onClick={() => setPanel((p) => (p === "reconcile" ? "none" : "reconcile"))}
            className={`flex-1 rounded-lg border px-2.5 py-2 text-center text-xs font-semibold transition sm:flex-none sm:py-1.5 ${
              panel === "reconcile"
                ? "border-blue-300 bg-blue-50 text-blue-800"
                : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
            }`}
          >
            {isVerifiedThisMonth && lastDiffSen === 0 ? "Disahkan" : "Sahkan Penyata"}
          </button>

          {remainingSen !== null && remainingSen > 0 && (
            <button
              type="button"
              onClick={() => setPanel((p) => (p === "pay" ? "none" : "pay"))}
              className="w-full rounded-lg bg-[#1e3a5f] px-3 py-2 text-center text-xs font-semibold text-white transition hover:bg-blue-600 sm:w-auto sm:py-1.5"
            >
              {direction === "payable" ? "Bayar Ansuran" : "Rekod Kutipan"}
            </button>
          )}
        </div>
      </div>

      {panel === "edit" && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
            <span className="font-semibold text-slate-700">Sunting Maklumat &amp; Due Date</span>
            <button
              type="button"
              onClick={() => setPanel("none")}
              className="shrink-0 whitespace-nowrap font-semibold text-slate-500 hover:text-slate-800"
            >
              Tutup
            </button>
          </div>
          <EditDebtMetaForm
            debtId={debtId}
            initialName={debtName}
            initialRemainingSen={remainingSen}
            initialMonthlySen={monthlyInstallmentSen}
            initialDueDay={dueDay}
            initialLender={lender}
            initialCategory={debtCategory}
            initialOwnerScope={ownerScope}
            initialOwnerUserId={ownerUserId}
            actors={actors}
            onSaved={() => setPanel("none")}
          />

          <div className="mt-3.5 border-t border-slate-200/80 pt-3">
            {!confirmDelete ? (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[11px] text-slate-500">
                  Tersalah cipta akaun ini?
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="shrink-0 whitespace-nowrap rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-50"
                >
                  Padam Akaun
                </button>
              </div>
            ) : (
              <form
                action={delAction}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-2.5 text-xs"
              >
                <input type="hidden" name="debt" value={debtId} />
                <span className="text-[11px] font-medium text-rose-800">
                  Padam <strong>{debtName}</strong>? (Hanya dibenarkan jika belum ada rekod bayaran aktif.)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={isDeleting}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isDeleting}
                    className="rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {isDeleting ? "Memadam..." : "Sah Padam"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {panel === "reconcile" && (
        <form
          action={reconcileAction}
          className="space-y-3 rounded-xl border border-blue-200/80 bg-blue-50/35 p-3.5 text-xs"
        >
          <input type="hidden" name="debt" value={debtId} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <span>
              Baki buku Zaimu:{" "}
              <strong className="zaimu-money text-slate-900">{money(systemBalanceSen)}</strong>
            </span>
            <button
              type="button"
              onClick={() => setPanel("none")}
              className="shrink-0 whitespace-nowrap font-semibold text-slate-500 hover:text-slate-800"
            >
              Tutup
            </button>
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
                className="zaimu-money w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </label>
          </div>

          {hasLiveDiff && (
            <div
              className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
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
                  : `Beza ${money(Math.abs(diffSen))} (${diffSen > 0 ? "penyata lebih tinggi" : "penyata lebih rendah"}) — semak faedah/keuntungan atau bayaran tertinggal.`}
              </span>
            </div>
          )}

          {hasLiveDiff && diffSen !== 0 && (
            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-blue-200 bg-white px-3 py-2.5 text-xs text-slate-700">
              <input
                type="checkbox"
                name="sync_balance"
                className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-slate-300 accent-[#1e3a5f]"
              />
              <span className="leading-snug">
                <strong className="text-slate-900">
                  Selaraskan baki Zaimu ikut penyata ini ({money(parsedSen)})
                </strong>
                <span className="mt-0.5 block text-[11px] text-slate-500">
                  Kemas kini baki kad hutang terus supaya sepadan dengan app bank / SPayLater (sejarah bayaran dikekalkan).
                </span>
              </span>
            </label>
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
            <button
              type="submit"
              className="inline-flex min-h-[36px] items-center rounded-xl bg-[#1e3a5f] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-600"
            >
              Simpan Pengesahan Penyata
            </button>
          </div>
        </form>
      )}

      {panel === "pay" && remainingSen !== null && remainingSen > 0 && (
        <div className="rounded-xl border border-blue-200/80 bg-blue-50/35 p-3.5">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-bold text-[#1e3a5f]">
              {direction === "payable" ? "Rekod Bayaran Ansuran" : "Rekod Kutipan Hutang"}
            </span>
            <button
              type="button"
              onClick={() => setPanel("none")}
              className="shrink-0 whitespace-nowrap font-semibold text-slate-500 hover:text-slate-800"
            >
              Tutup
            </button>
          </div>
          <SettleDebtForm
            debtId={debtId}
            direction={direction}
            openingOn={openingOn}
            today={today}
            initialRequestId={initialRequestId}
            defaultPrincipal={suggestedPrincipal}
          />
        </div>
      )}
    </div>
  );
}
