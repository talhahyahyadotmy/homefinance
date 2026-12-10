"use client";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import type { ActorProfile } from "../../../lib/household-actors";
import {
  MALAYSIA_CATALOG,
  computeLivePriceInsights,
  normalizeToBase,
  parseMyrDraftToSen,
  type PriceHistoryRef,
} from "../../../lib/malaysia-catalog";
import { emitActionToast } from "../action-toast";
import { ActorBadge } from "../actor-badge";
import { ModernSelect } from "../custom-select";
import { shoppingActionState } from "./actions";
import { CheckoutShoppingListForm, LivePriceInsightPanel } from "./shopping-forms";

export type ShoppingItemData = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  checked: boolean;
  actual_sen: number | null;
  estimated_sen: number | null;
  created_at: string;
  created_by: string | null;
};

export type ShoppingListData = {
  id: string;
  name: string;
  planned_on: string;
  merchant: string | null;
  transaction_id: string | null;
  revision: number | string;
  created_by: string | null;
  items: ShoppingItemData[];
};

function money(sen: number | null | undefined): string {
  if (sen === null || sen === undefined || !Number.isFinite(sen)) return "—";
  return new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(sen / 100);
}

function newUuid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
}

function resolveBadge(
  actors: readonly ActorProfile[],
  userId: string | null | undefined,
): { name: string; variant: "primary" | "partner" } | null {
  if (!userId) return null;
  const found = actors.find((a) => a.userId === userId);
  if (!found) return null;
  return { name: found.name, variant: found.isPrimary ? "primary" : "partner" };
}

function RemoveXButton({
  label,
  confirmText,
  onConfirm,
  disabled,
}: {
  label: string;
  confirmText: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <span className="inline-flex items-center gap-1">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
          className="whitespace-nowrap rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
        >
          {confirmText}
        </button>
        <button
          type="button"
          onClick={() => setAsking(false)}
          className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600"
        >
          Batal
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => setAsking(true)}
      aria-label={label}
      title={label}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
    >
      <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M4 4l8 8M12 4l-8 8" />
      </svg>
    </button>
  );
}

function DeleteListX({ listId, listName }: { listId: string; listName: string }) {
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    shoppingActionState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);
  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(state.ok ? "success" : "error", state.ok ? "Senarai dibuang" : "Tidak dapat membuang senarai", state.message);
  }, [state]);
  return (
    <RemoveXButton
      label={`Buang senarai ${listName}`}
      confirmText="Buang senarai"
      disabled={isPending}
      onConfirm={() => {
        const fd = new FormData();
        fd.set("operation", "delete_list");
        fd.set("list", listId);
        startTransition(() => {
          formAction(fd);
        });
      }}
    />
  );
}

function ChecklistRow({
  listId,
  item,
  locked,
  history,
  badge,
}: {
  listId: string;
  item: ShoppingItemData;
  locked: boolean;
  history: readonly PriceHistoryRef[];
  badge: { name: string; variant: "primary" | "partner" } | null;
}) {
  const [optimisticChecked, setOptimisticChecked] = useState(item.checked);
  const [editing, setEditing] = useState(false);
  const [actualDraft, setActualDraft] = useState(() =>
    item.actual_sen !== null
      ? (item.actual_sen / 100).toFixed(2)
      : item.estimated_sen !== null
        ? (item.estimated_sen / 100).toFixed(2)
        : "",
  );
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    shoppingActionState,
    null,
  );
  const lastStateRef = useRef<ActionState | null>(null);

  useEffect(() => {
    setOptimisticChecked(item.checked);
  }, [item.checked]);

  useEffect(() => {
    const nextDraft =
      item.actual_sen !== null
        ? (item.actual_sen / 100).toFixed(2)
        : item.estimated_sen !== null
          ? (item.estimated_sen / 100).toFixed(2)
          : "";
    setActualDraft(nextDraft);
  }, [item.actual_sen, item.estimated_sen]);

  useEffect(() => {
    if (!state || state === lastStateRef.current) return;
    lastStateRef.current = state;
    if (!state.ok) {
      setOptimisticChecked(item.checked);
      emitActionToast("error", "Semak maklumat belian", state.message);
    } else {
      setEditing(false);
      emitActionToast("success", "Item dikemas kini", state.message);
    }
  }, [state, item.checked]);

  const effectiveSen = item.actual_sen ?? item.estimated_sen;
  const norm = normalizeToBase(item.quantity, item.unit);
  const insight = useMemo(() => {
    if (effectiveSen === null || effectiveSen <= 0) return null;
    return computeLivePriceInsights({
      itemName: item.name,
      quantity: item.quantity,
      unit: item.unit,
      lineTotalSen: effectiveSen,
      history,
      excludeItemId: item.id,
    });
  }, [item.id, item.name, item.quantity, item.unit, effectiveSen, history]);

  const primaryCmp = insight?.comparisons[0] ?? null;

  function toggleCheckbox(nextChecked: boolean) {
    if (locked) return;
    setOptimisticChecked(nextChecked);
    const priceStr =
      item.actual_sen !== null
        ? (item.actual_sen / 100).toFixed(2)
        : item.estimated_sen !== null
          ? (item.estimated_sen / 100).toFixed(2)
          : "";

    if (nextChecked && !priceStr) {
      setEditing(true);
    }

    const fd = new FormData();
    fd.set("operation", "check_item");
    fd.set("list", listId);
    fd.set("item", item.id);
    if (nextChecked) fd.set("checked", "on");
    fd.set("actual", priceStr);
    startTransition(() => {
      formAction(fd);
    });
  }

  return (
    <div className="rounded-xl px-2 py-2.5 transition hover:bg-slate-50">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          <input
            type="checkbox"
            checked={optimisticChecked}
            disabled={locked || isPending}
            aria-label={`Tandakan ${item.name}`}
            onChange={(e) => toggleCheckbox(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-[#1e3a5f] sm:mt-0"
          />
          <div className="min-w-0 flex-1">
            <p
              className={`line-clamp-2 text-xs font-bold sm:line-clamp-none sm:truncate ${
                optimisticChecked ? "text-slate-400 line-through" : "text-slate-900"
              }`}
            >
              {item.name}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 sm:gap-2">
              <span className="whitespace-nowrap">
                {item.quantity} {item.unit}
                {insight ? ` · ${money(insight.unitPriceSen)}/${norm.base}` : ""}
              </span>
              {primaryCmp && primaryCmp.kind === "lower" && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                    <path d="M8 3v10m0 0-3-3m3 3 3-3" />
                  </svg>
                  {primaryCmp.pctDiff.toFixed(0)}% vs {primaryCmp.sourceLabel.replace(/^Rujukan\s+/i, "")}
                </span>
              )}
              {primaryCmp && primaryCmp.kind === "higher" && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                  <svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                    <path d="M8 13V3m0 0-3 3m3-3 3 3" />
                  </svg>
                  +{primaryCmp.pctDiff.toFixed(0)}% vs {primaryCmp.sourceLabel.replace(/^Rujukan\s+/i, "")}
                </span>
              )}
              {item.actual_sen === null && !locked && (
                <span className="whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                  Anggaran
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 pl-7 sm:justify-end sm:pl-0">
          <div className="flex items-center gap-2">
            {badge && <ActorBadge name={badge.name} variant={badge.variant} />}
            {!locked && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                title="Ubah harga sebenar"
                className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
              >
                {editing ? "Tutup" : item.actual_sen === null ? "Isi RM" : "Edit"}
              </button>
            )}
            {!locked && (
              <RemoveXButton
                label={`Buang ${item.name} daripada senarai`}
                confirmText="Buang"
                disabled={isPending}
                onConfirm={() => {
                  const fd = new FormData();
                  fd.set("operation", "delete_item");
                  fd.set("list", listId);
                  fd.set("item", item.id);
                  startTransition(() => {
                    formAction(fd);
                  });
                }}
              />
            )}
          </div>
          <span
            className={`zaimu-money whitespace-nowrap text-xs font-extrabold ${
              optimisticChecked ? "text-slate-400" : "text-slate-900"
            }`}
          >
            {money(effectiveSen)}
          </span>
        </div>
      </div>

      {editing && !locked && (
        <div className="mt-2.5 rounded-xl border border-slate-200 bg-white p-3">
          <form action={formAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="operation" value="check_item" />
            <input type="hidden" name="list" value={listId} />
            <input type="hidden" name="item" value={item.id} />
            {optimisticChecked && <input type="hidden" name="checked" value="on" />}
            <label className="min-w-[160px] flex-1 space-y-1 text-[11px] font-medium text-slate-700">
              <span>Harga sebenar di rak / resit (RM)</span>
              <input
                name="actual"
                inputMode="decimal"
                value={actualDraft}
                onChange={(e) => setActualDraft(e.target.value)}
                placeholder="cth: 15.90"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs zaimu-money"
              />
            </label>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-[38px] items-center rounded-xl bg-[#1e3a5f] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-600"
            >
              {isPending ? "Menyimpan..." : "Simpan harga"}
            </button>
          </form>
          <LivePriceInsightPanel
            itemName={item.name}
            quantity={item.quantity}
            unit={item.unit}
            rawPrice={actualDraft}
            history={history}
          />
        </div>
      )}
    </div>
  );
}

export function ShoppingWorkspace({
  lists,
  historyRefs,
  actors,
  categories = [],
  creditCards = [],
  today,
}: {
  lists: ShoppingListData[];
  historyRefs: PriceHistoryRef[];
  actors: ActorProfile[];
  categories?: Array<{ id: string; name: string }>;
  creditCards?: ReadonlyArray<{ id: string; name: string; category?: string }>;
  today: string;
}) {
  const [selectedListId, setSelectedListId] = useState<string>(() => {
    const firstActive = lists.find((l) => !l.transaction_id);
    return firstActive?.id ?? lists[0]?.id ?? "";
  });
  const knownIdsRef = useRef<Set<string>>(new Set(lists.map((l) => l.id)));

  // Auto-switch to a newly created list
  useEffect(() => {
    const prev = knownIdsRef.current;
    const newlyAdded = lists.find((l) => !prev.has(l.id));
    if (newlyAdded) {
      setSelectedListId(newlyAdded.id);
    }
    knownIdsRef.current = new Set(lists.map((l) => l.id));
  }, [lists]);

  const activeList = lists.find((l) => l.id === selectedListId) ?? lists[0] ?? null;

  const quickInputRef = useRef<HTMLInputElement>(null);
  const [mobileSubTab, setMobileSubTab] = useState<"checklist" | "history">("checklist");

  // Quick Add Bar state
  const [quickItemId, setQuickItemId] = useState(() => newUuid());
  const [quickName, setQuickName] = useState("");
  const [quickPrice, setQuickPrice] = useState("");
  const [quickQty, setQuickQty] = useState("1");
  const [quickUnit, setQuickUnit] = useState("unit");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const focusQuickAdd = () => {
      setMobileSubTab("checklist");
      setTimeout(() => {
        quickInputRef.current?.focus();
        quickInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
    };
    if (window.location.hash === "#tambah") {
      focusQuickAdd();
    }
    const onHash = () => {
      if (window.location.hash === "#tambah") focusQuickAdd();
    };
    window.addEventListener("zaimu:focus-shop-add", focusQuickAdd);
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("zaimu:focus-shop-add", focusQuickAdd);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  const [addState, addFormAction, isAddPending] = useActionState<ActionState | null, FormData>(
    shoppingActionState,
    null,
  );
  const lastAddRef = useRef<ActionState | null>(null);
  useEffect(() => {
    if (!addState || addState === lastAddRef.current) return;
    lastAddRef.current = addState;
    emitActionToast(
      addState.ok ? "success" : "error",
      addState.ok ? "Barang ditambah" : "Semak maklumat item",
      addState.message,
    );
    if (addState.ok) {
      setQuickName("");
      setQuickPrice("");
      setQuickQty("1");
      setQuickUnit("unit");
      setShowSuggestions(false);
      setQuickItemId(newUuid());
    }
  }, [addState]);

  const suggestions = useMemo(() => {
    const q = quickName.trim().toLowerCase();
    if (q.length < 2) return [];
    const seen = new Set<string>();
    const results: Array<{
      name: string;
      unit: string;
      defaultQty: number;
      refUnitSen: number;
      normalizedUnit: string;
      source: string;
      group: string;
    }> = [];

    for (const h of historyRefs) {
      const key = h.name.trim().toLowerCase();
      if (key.includes(q) && !seen.has(key)) {
        seen.add(key);
        results.push({
          name: h.name,
          unit: h.normalized_unit,
          defaultQty: 1,
          refUnitSen: h.unit_price_sen,
          normalizedUnit: h.normalized_unit,
          source: h.merchant || "Belian lepas",
          group: "Sejarah Keluarga",
        });
      }
      if (results.length >= 6) break;
    }

    for (const c of MALAYSIA_CATALOG) {
      const key = c.name.toLowerCase();
      if (key.includes(q) && !seen.has(key)) {
        seen.add(key);
        results.push({
          name: c.name,
          unit: c.unit,
          defaultQty: c.defaultQty,
          refUnitSen: c.refUnitSen,
          normalizedUnit: c.normalizedUnit,
          source: `Rujukan ${c.source}`,
          group: c.group,
        });
      }
      if (results.length >= 8) break;
    }

    return results;
  }, [quickName, historyRefs]);

  // Deduplicated lowest family price per item for right-hand reference card
  const bestFamilyPrices = useMemo(() => {
    const map = new Map<
      string,
      { name: string; merchant: string; unitPriceSen: number; unit: string; occurredOn: string }
    >();
    for (const h of historyRefs) {
      const key = h.name.trim().toLowerCase();
      if (!key || h.unit_price_sen <= 0) continue;
      const prev = map.get(key);
      if (!prev || h.unit_price_sen < prev.unitPriceSen) {
        map.set(key, {
          name: h.name,
          merchant: h.merchant || "Rekod keluarga",
          unitPriceSen: h.unit_price_sen,
          unit: h.normalized_unit,
          occurredOn: h.occurred_on,
        });
      }
    }
    return Array.from(map.values()).slice(0, 12);
  }, [historyRefs]);

  const fallbackCatalogRefs = useMemo(
    () =>
      bestFamilyPrices.length >= 4
        ? []
        : MALAYSIA_CATALOG.slice(0, Math.max(0, 5 - bestFamilyPrices.length)),
    [bestFamilyPrices.length],
  );

  // Active list KPIs
  const listItems = activeList?.items ?? [];
  const totalEstSen = listItems.reduce(
    (sum, it) => sum + Number(it.actual_sen ?? it.estimated_sen ?? 0),
    0,
  );
  const doneCnt = listItems.filter((it) => it.checked).length;
  const readyForCheckoutCnt = listItems.filter(
    (it) => it.checked && (it.actual_sen !== null || it.estimated_sen !== null),
  ).length;
  const readyStrictCnt = listItems.filter((it) => it.checked && it.actual_sen !== null).length;
  const allReadyStrict = listItems.length > 0 && readyStrictCnt === listItems.length;
  const pctDone = listItems.length > 0 ? Math.round((doneCnt / listItems.length) * 100) : 0;

  const totalSaveSen = useMemo(() => {
    let netSave = 0;
    for (const it of listItems) {
      const lineSen = it.actual_sen ?? it.estimated_sen;
      if (lineSen === null || lineSen <= 0) continue;
      const ins = computeLivePriceInsights({
        itemName: it.name,
        quantity: it.quantity,
        unit: it.unit,
        lineTotalSen: lineSen,
        history: historyRefs,
        excludeItemId: it.id,
      });
      const firstCmp = ins?.comparisons[0];
      if (!firstCmp) continue;
      if (firstCmp.kind === "lower") netSave += firstCmp.totalDiffSen;
      else if (firstCmp.kind === "higher") netSave -= firstCmp.totalDiffSen;
    }
    return netSave;
  }, [listItems, historyRefs]);

  const parsedQuickQty = Number(quickQty);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Mobile Compact 2-Col Shopping KPIs */}
      <section className="grid grid-cols-2 gap-2.5 sm:hidden" aria-label="Ringkasan belian mudah alih">
        <div className="zaimu-card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Anggaran Aktif
          </p>
          <p className="zaimu-money mt-1 text-lg font-extrabold text-slate-900">
            {money(totalEstSen)}
          </p>
        </div>
        <div className="zaimu-card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Status Belian
          </p>
          <p className="zaimu-money mt-1 text-lg font-extrabold text-slate-900">
            {doneCnt}/{listItems.length} item
          </p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-300"
              style={{ width: `${pctDone}%` }}
            />
          </div>
        </div>
        {totalSaveSen !== 0 && (
          <div className="col-span-2 flex items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-emerald-900">Penjimatan vs Rujukan MY</span>
            <span className="zaimu-money font-extrabold text-emerald-700">
              {totalSaveSen > 0 ? `Jimat ${money(totalSaveSen)}` : `+${money(Math.abs(totalSaveSen))}`}
            </span>
          </div>
        )}
      </section>

      {/* Desktop 3 Shopping Summary KPIs */}
      <section className="hidden sm:grid sm:grid-cols-3 gap-3">
        <div className="zaimu-card flex items-center justify-between gap-3 p-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Anggaran Senarai Aktif
            </p>
            <p className="zaimu-money mt-1 text-xl font-extrabold text-slate-900">
              {money(totalEstSen)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">Dikira automatik mengikut item</p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
              <path d="M3 6h18" />
            </svg>
          </span>
        </div>

        <div className="zaimu-card flex items-center justify-between gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Status Belian
            </p>
            <p className="zaimu-money mt-1 text-xl font-extrabold text-slate-900">
              {doneCnt} / {listItems.length} item
            </p>
            <div className="mt-1.5 h-1.5 w-32 max-w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-300"
                style={{ width: `${pctDone}%` }}
              />
            </div>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m9 11 3 3L22 4" />
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
            </svg>
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/55 p-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800/80">
              Penjimatan vs Rujukan
            </p>
            <p className="zaimu-money mt-1 text-xl font-extrabold text-emerald-700">
              {totalSaveSen > 0
                ? `Jimat ${money(totalSaveSen)}`
                : totalSaveSen < 0
                  ? `+${money(Math.abs(totalSaveSen))}`
                  : "RM 0.00"}
            </p>
            <p className="mt-0.5 text-xs text-emerald-800/80">
              Berbanding harga Lotus&apos;s / Mydin
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <polyline points="23 18 13.5 8.5 8.5 13.5 1 6" />
              <polyline points="17 18 23 18 23 12" />
            </svg>
          </span>
        </div>
      </section>

      {!activeList ? (
        <div className="zaimu-card p-8 text-center space-y-2">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
              <path d="M3 6h18" />
              <path d="M16 10a4 4 0 0 1-8 0" />
            </svg>
          </div>
          <p className="text-sm font-bold text-slate-800">Belum ada senarai rancangan belian.</p>
          <p className="text-xs text-slate-500">
            Klik <strong>+ Senarai Baharu</strong> di atas untuk mula merancang belian pasar raya atau farmasi.
          </p>
        </div>
      ) : (
        <>
          {/* List Switcher Pills (Single-row horizontal scroll on mobile) */}
          <div
            className="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 [&_button]:shrink-0 sm:flex-wrap"
            role="tablist"
            aria-label="Pilih senarai belian"
          >
            {lists.map((l) => {
              const selected = l.id === activeList.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setSelectedListId(l.id);
                    setShowCheckout(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    selected
                      ? "border-blue-300 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <span>{l.name}</span>
                  <span className="opacity-70">({l.items.length})</span>
                  {l.transaction_id && (
                    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.3" className="text-emerald-600" aria-label="Selesai">
                      <path d="m3.5 8 3 3 6-6" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>

          {/* Mobile Segmented Sub-Tab: Senarai Semak | Sejarah Harga */}
          <div
            className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold lg:hidden"
            role="tablist"
            aria-label="Paparan rancangan mudah alih"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileSubTab === "checklist"}
              onClick={() => setMobileSubTab("checklist")}
              className={`rounded-lg py-1.5 text-center transition ${
                mobileSubTab === "checklist"
                  ? "bg-[#1e3a5f] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Senarai Semak ({listItems.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileSubTab === "history"}
              onClick={() => setMobileSubTab("history")}
              className={`rounded-lg py-1.5 text-center transition ${
                mobileSubTab === "history"
                  ? "bg-[#1e3a5f] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Sejarah Harga ({bestFamilyPrices.length + fallbackCatalogRefs.length})
            </button>
          </div>

          {/* 12-Col Split: Checklist (8) + Price History (4) */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div
              className={`zaimu-card space-y-4 p-4 sm:p-5 lg:col-span-8 ${
                mobileSubTab === "checklist" ? "block" : "hidden lg:block"
              }`}
            >
              {/* Active List Meta Bar */}
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">
                    {activeList.name}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        activeList.transaction_id
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      {activeList.transaction_id
                        ? "Sudah dibeli"
                        : `${readyStrictCnt}/${listItems.length} sedia bayar`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeList.planned_on}</span>
                    {activeList.merchant && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{activeList.merchant}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 text-right">
                  <p className="zaimu-money whitespace-nowrap text-sm font-extrabold text-slate-900 sm:text-base">
                    {money(totalEstSen)}
                  </p>
                  {!activeList.transaction_id && (
                    <DeleteListX key={activeList.id} listId={activeList.id} listName={activeList.name} />
                  )}
                </div>
              </div>

              {/* Quick Add Bar */}
              {!activeList.transaction_id && (() => {
                const isPackUnit = quickUnit === "g" || quickUnit === "ml";
                const rawUnitSen = parseMyrDraftToSen(quickPrice);
                const safeQty = Number.isFinite(parsedQuickQty) && parsedQuickQty > 0 ? parsedQuickQty : 1;
                const computedLineSen =
                  rawUnitSen !== null
                    ? isPackUnit
                      ? rawUnitSen
                      : Math.round(rawUnitSen * safeQty)
                    : null;
                const submittedEstimate =
                  computedLineSen !== null ? (computedLineSen / 100).toFixed(2) : "";
                return (
                  <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 sm:p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-800">Tambah Item</p>
                      {!isPackUnit && rawUnitSen !== null && safeQty > 1 && computedLineSen !== null && (
                        <span className="zaimu-money rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                          {safeQty} {quickUnit} × {money(rawUnitSen)} = {money(computedLineSen)}
                        </span>
                      )}
                    </div>
                    <form action={addFormAction} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                      <input type="hidden" name="operation" value="add_item" />
                      <input type="hidden" name="list" value={activeList.id} />
                      <input type="hidden" name="item" value={quickItemId} />
                      <input type="hidden" name="estimate" value={submittedEstimate} />

                      <div className="relative sm:col-span-5">
                        <input
                          ref={quickInputRef}
                          name="name"
                          value={quickName}
                          autoComplete="off"
                          required
                          maxLength={120}
                          onFocus={() => setShowSuggestions(true)}
                          onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                          onChange={(e) => {
                            setQuickName(e.target.value);
                            setShowSuggestions(true);
                          }}
                          placeholder="Nama barang (cth: Ikan, Beras...)"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                        />

                        {showSuggestions && suggestions.length > 0 && (
                          <ul
                            role="listbox"
                            aria-label="Cadangan barang"
                            className="zaimu-select-menu"
                          >
                            {suggestions.map((s) => (
                              <li key={`${s.name}-${s.source}`}>
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    setQuickName(s.name);
                                    setQuickUnit(s.unit);
                                    setQuickQty(String(s.defaultQty));
                                    const isPack = s.unit === "g" || s.unit === "ml";
                                    const priceSen = isPack
                                      ? Math.round(s.refUnitSen * (s.defaultQty / 1000))
                                      : s.refUnitSen;
                                    if (priceSen > 0) setQuickPrice((priceSen / 100).toFixed(2));
                                    setShowSuggestions(false);
                                  }}
                                  className="zaimu-select-option"
                                >
                                  <span className="min-w-0 flex-1 text-left">
                                    <span className="block truncate font-semibold text-slate-900">
                                      {s.name}
                                    </span>
                                    <span className="block truncate text-[11px] text-slate-500">
                                      {s.group} · {s.source}
                                    </span>
                                  </span>
                                  <span className="zaimu-money shrink-0 text-[11px] font-semibold text-blue-700">
                                    ~{money(s.refUnitSen)}/{s.normalizedUnit}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          inputMode="decimal"
                          value={quickPrice}
                          onChange={(e) => setQuickPrice(e.target.value)}
                          placeholder={isPackUnit ? "Harga (RM)" : "Harga / unit (RM)"}
                          aria-label={isPackUnit ? "Harga pek RM" : "Harga seunit RM"}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs zaimu-money"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 sm:col-span-3">
                        <input
                          name="quantity"
                          inputMode="decimal"
                          value={quickQty}
                          onChange={(e) => setQuickQty(e.target.value)}
                          required
                          aria-label="Kuantiti"
                          className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs zaimu-money"
                        />
                        <ModernSelect
                          name="unit"
                          defaultValue={quickUnit}
                          onValueChange={setQuickUnit}
                          ariaLabel="Unit barang"
                          options={["unit", "kg", "g", "l", "ml"].map((u) => ({ value: u, label: u }))}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <button
                          type="submit"
                          disabled={isAddPending}
                          className="min-h-[38px] w-full rounded-xl bg-[#1e3a5f] px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-600"
                        >
                          {isAddPending ? "Simpan..." : "+ Tambah"}
                        </button>
                      </div>
                    </form>

                    <LivePriceInsightPanel
                      itemName={quickName}
                      quantity={safeQty}
                      unit={quickUnit}
                      rawPrice={submittedEstimate}
                      history={historyRefs}
                    />
                  </div>
                );
              })()}

              {/* Checklist Rows */}
              {listItems.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center text-xs text-slate-500">
                  Senarai ini masih kosong. Gunakan bar <strong>Tambah Item Pantas</strong> di atas untuk menambah barang.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {listItems.map((it) => (
                    <ChecklistRow
                      key={it.id}
                      listId={activeList.id}
                      item={it}
                      locked={Boolean(activeList.transaction_id)}
                      history={historyRefs}
                      badge={resolveBadge(actors, it.created_by ?? activeList.created_by)}
                    />
                  ))}
                </div>
              )}

              {/* Compact Checkout Bar */}
              {!activeList.transaction_id && listItems.length > 0 && (
                <div className="space-y-3 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600">
                      {allReadyStrict ? (
                        <span className="font-semibold text-emerald-700">
                          Semua {listItems.length} item disahkan — sedia untuk checkout ke Perbelanjaan.
                        </span>
                      ) : (
                        <span>
                          {readyStrictCnt}/{listItems.length} item disahkan harga sebenar ({readyForCheckoutCnt} ditanda).
                        </span>
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowCheckout((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                        allReadyStrict
                          ? "bg-[#1e3a5f] text-white hover:bg-blue-600"
                          : "border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/60"
                      }`}
                    >
                      <span>{showCheckout ? "Tutup Checkout" : `Checkout Senarai (${money(totalEstSen)})`}</span>
                    </button>
                  </div>

                  {showCheckout && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      {allReadyStrict ? (
                        <CheckoutShoppingListForm
                          listId={activeList.id}
                          revision={activeList.revision}
                          today={today}
                          totalSen={totalEstSen}
                          totalLabel={money(totalEstSen)}
                          categories={categories}
                          creditCards={creditCards}
                        />
                      ) : (
                        <p className="text-xs text-slate-600">
                          Tandakan kotak semak semua barang dan pastikan setiap item mempunyai harga sebenar (klik <strong>Isi RM</strong> atau tanda kotak item beranggaran) sebelum checkout.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right 4-Col Sticky Side Panel: Sejarah Harga Keluarga */}
            <aside
              className={`zaimu-card h-fit space-y-3 p-4 sm:p-5 lg:col-span-4 lg:sticky lg:top-20 ${
                mobileSubTab === "history" ? "block" : "hidden lg:block"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">Sejarah Harga Keluarga</h2>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                  Rujukan
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Harga terendah pernah direkodkan untuk bantu buat keputusan di pasar raya.
              </p>

              <div className="max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
                {bestFamilyPrices.map((entry) => (
                  <div
                    key={`${entry.name}-${entry.merchant}`}
                    className="space-y-1 rounded-xl border border-slate-100 bg-slate-50/70 p-3 transition hover:border-blue-200 hover:bg-blue-50/35"
                  >
                    <p className="text-xs font-bold text-slate-800">{entry.name}</p>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500">
                        Terendah:{" "}
                        <strong className="zaimu-money text-emerald-700">
                          {money(entry.unitPriceSen)}/{entry.unit}
                        </strong>
                      </span>
                      <span className="rounded-md border border-slate-200/80 bg-white px-2 py-0.5 text-slate-600">
                        {entry.merchant}
                      </span>
                    </div>
                  </div>
                ))}

                {fallbackCatalogRefs.length > 0 && (
                  <>
                    <p className="pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Rujukan Pasaran MY
                    </p>
                    {fallbackCatalogRefs.map((c) => (
                      <div
                        key={c.name}
                        className="space-y-1 rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                      >
                        <p className="text-xs font-bold text-slate-800">{c.name}</p>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-500">
                            Rujukan:{" "}
                            <strong className="zaimu-money text-blue-700">
                              {money(c.refUnitSen)}/{c.normalizedUnit}
                            </strong>
                          </span>
                          <span className="rounded-md border border-slate-200/80 bg-white px-2 py-0.5 text-slate-600">
                            {c.source}
                          </span>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </aside>
          </section>
        </>
      )}
    </div>
  );
}
