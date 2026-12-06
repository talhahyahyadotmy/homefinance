"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import { emitActionToast } from "../action-toast";
import { ModernDatePicker } from "../modern-date-picker";
import { ModernSelect } from "../custom-select";
import { confirmExpenseDraftState, dismissExpenseDraftState } from "./actions";
import type { CategoryOption } from "./tx-forms";

export type ExpenseDraftRow = {
  id: string;
  source: string;
  provider: string | null;
  merchant: string;
  amount_sen: number;
  occurred_on: string;
  payment_channel: string | null;
  suggested_category: string | null;
  raw_excerpt: string | null;
  created_at: string;
};

const SOURCE_LABELS: Record<string, string> = {
  apple_pay: "iPhone Apple Pay",
  android_notification: "Notifikasi Android",
  gmail_alert: "Alert Gmail",
  manual_webhook: "Webhook",
};

function findBestCategoryId(suggested: string | null, categories: CategoryOption[]): string {
  if (!categories.length) return "";
  if (suggested) {
    const target = suggested.toLowerCase();
    const exact = categories.find((c) => c.name.toLowerCase() === target);
    if (exact) return exact.id;
    const partial = categories.find(
      (c) => c.name.toLowerCase().includes(target) || target.includes(c.name.toLowerCase()),
    );
    if (partial) return partial.id;
    // Keyword fallback against household's Malay category names
    const kwMap: Record<string, string[]> = {
      "makan & minum": ["makan", "minum", "restoran", "kafe"],
      "barangan dapur": ["dapur", "runcit", "pasar", "grocer", "beli"],
      pengangkutan: ["minyak", "tol", "pengangkutan", "kereta", "kenderaan"],
      "langganan digital": ["langganan", "hiburan", "digital", "internet"],
      kesihatan: ["kesihatan", "perubatan", "klinik", "farmasi"],
      "beli-belah": ["beli", "keluarga", "peribadi", "rumah"],
      "utiliti & bil": ["utiliti", "bil", "komitmen"],
    };
    const kws = kwMap[target] ?? [];
    if (kws.length) {
      const hit = categories.find((c) => kws.some((k) => c.name.toLowerCase().includes(k)));
      if (hit) return hit.id;
    }
  }
  return categories[0].id;
}

function DraftReviewItem({
  draft,
  categories,
}: {
  draft: ExpenseDraftRow;
  categories: CategoryOption[];
}) {
  const [confirmState, confirmAction, confirmPending] = useActionState<ActionState | null, FormData>(
    confirmExpenseDraftState,
    null,
  );
  const [dismissState, dismissAction, dismissPending] = useActionState<ActionState | null, FormData>(
    dismissExpenseDraftState,
    null,
  );
  const lastConfirmRef = useRef<ActionState | null>(null);
  const lastDismissRef = useRef<ActionState | null>(null);

  const [description, setDescription] = useState(
    draft.provider && !draft.merchant.toLowerCase().includes(draft.provider.toLowerCase())
      ? `${draft.merchant} (${draft.provider})`
      : draft.merchant,
  );
  const [amount, setAmount] = useState((draft.amount_sen / 100).toFixed(2));
  const [date, setDate] = useState(draft.occurred_on);
  const [categoryId, setCategoryId] = useState(() =>
    findBestCategoryId(draft.suggested_category, categories),
  );

  useEffect(() => {
    if (confirmState && confirmState !== lastConfirmRef.current) {
      lastConfirmRef.current = confirmState;
      emitActionToast(
        confirmState.ok ? "success" : "error",
        confirmState.ok ? "Perbelanjaan disahkan" : "Gagal mengesahkan draf",
        confirmState.message,
      );
    }
  }, [confirmState]);

  useEffect(() => {
    if (dismissState && dismissState !== lastDismissRef.current) {
      lastDismissRef.current = dismissState;
      emitActionToast(
        dismissState.ok ? "success" : "error",
        dismissState.ok ? "Draf dibuang" : "Gagal membuang draf",
        dismissState.message,
      );
    }
  }, [dismissState]);

  const busy = confirmPending || dismissPending;
  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name }));

  return (
    <div className="rounded-xl border border-blue-100 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-1.5">
          {draft.provider && (
            <span className="inline-flex items-center rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold text-white">
              {draft.provider}
            </span>
          )}
          {draft.payment_channel && (
            <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 ring-1 ring-blue-100">
              {draft.payment_channel}
            </span>
          )}
          <span className="text-[11px] font-medium text-slate-400">
            {SOURCE_LABELS[draft.source] ?? draft.source}
          </span>
        </div>
        {draft.suggested_category && (
          <span className="text-[11px] font-semibold text-emerald-700">
            Cadangan: {draft.suggested_category}
          </span>
        )}
      </div>

      <form action={confirmAction} className="mt-3 space-y-2.5">
        <input type="hidden" name="draft_id" value={draft.id} />
        <input type="hidden" name="personal" value="0" />

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <label className="sm:col-span-5 block space-y-1 text-xs font-semibold text-slate-700">
            <span>Butiran / Kedai</span>
            <input
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              maxLength={240}
              className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            />
          </label>

          <label className="sm:col-span-2 block space-y-1 text-xs font-semibold text-slate-700">
            <span>Amaun (RM)</span>
            <div className="flex items-center rounded-xl border border-slate-200 bg-white px-2.5 py-2 focus-within:border-blue-500">
              <span className="mr-1.5 shrink-0 whitespace-nowrap text-[11px] font-bold text-slate-400">
                RM
              </span>
              <input
                name="amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                className="zaimu-money zaimu-bare-input w-full border-0 bg-transparent p-0 text-xs font-bold text-slate-900 outline-none focus:ring-0"
              />
            </div>
          </label>

          <div className="sm:col-span-3 space-y-1 text-xs font-semibold text-slate-700">
            <span>Kategori</span>
            <ModernSelect
              name="category_id"
              defaultValue={categoryId}
              onValueChange={setCategoryId}
              options={categoryOptions}
              ariaLabel="Kategori draf perbelanjaan"
            />
          </div>

          <div className="sm:col-span-2 space-y-1 text-xs font-semibold text-slate-700">
            <span>Tarikh</span>
            <ModernDatePicker
              name="date"
              required
              defaultValue={date}
              onValueChange={setDate}
              ariaLabel="Tarikh draf perbelanjaan"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {draft.raw_excerpt ? (
            <p className="max-w-xl truncate text-[11px] text-slate-400" title={draft.raw_excerpt}>
              Teks dikesan: {draft.raw_excerpt}
            </p>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
            >
              {confirmPending ? "Mengesahkan..." : "Sahkan & Rekod"}
            </button>
            <button
              type="submit"
              formAction={dismissAction}
              disabled={busy}
              className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
            >
              {dismissPending ? "..." : "Buang"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export function ExpenseDraftsInbox({
  drafts,
  categories,
}: {
  drafts: ExpenseDraftRow[];
  categories: CategoryOption[];
}) {
  if (!drafts.length) return null;

  return (
    <section
      aria-label="Peti masuk draf perbelanjaan automatik"
      className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/70 via-white to-slate-50/80 p-4 shadow-sm"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 12h-6l-2 3h-4l-2-3H2" strokeLinecap="round" strokeLinejoin="round" />
              <path
                d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Peti Masuk Draf Automatik ({drafts.length})
            </h2>
            <p className="text-xs text-slate-500">
              Transaksi dikesan daripada PayWave, kad debit &amp; online — semak &amp; klik Sahkan untuk masuk ke buku keluarga.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        {drafts.map((draft) => (
          <DraftReviewItem key={draft.id} draft={draft} categories={categories} />
        ))}
      </div>
    </section>
  );
}
