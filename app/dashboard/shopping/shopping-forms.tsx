"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import {
  MALAYSIA_CATALOG,
  computeLivePriceInsights,
  parseMyrDraftToSen,
  type PriceHistoryRef,
} from "../../../lib/malaysia-catalog";
import { emitActionToast } from "../action-toast";
import { ModernDatePicker } from "../modern-date-picker";
import { ModernSelect } from "../custom-select";
import { shoppingActionState } from "./actions";

const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5";
const btn = "zaimu-action";

function money(sen: number): string {
  return new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(sen / 100);
}

function newUuid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
}

function useToastActionState(
  action: (prev: ActionState | null, form: FormData) => Promise<ActionState>,
  onSuccess?: () => void,
) {
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(action, null);
  const lastRef = useRef<ActionState | null>(null);
  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? "Rancangan dikemas kini" : "Semak maklumat belian",
      state.message,
    );
    if (state.ok) onSuccess?.();
  }, [state, onSuccess]);
  return { state, formAction, isPending };
}

/**
 * Sleek modern fintech price-delta panel with crisp SVG trend arrows (no classic emoji dots).
 * Updates live as the user types — zero clicks required.
 */
export function LivePriceInsightPanel({
  itemName,
  quantity,
  unit,
  rawPrice,
  history,
}: {
  itemName: string;
  quantity: number;
  unit: string;
  rawPrice: string;
  history: readonly PriceHistoryRef[];
}) {
  const lineTotalSen = parseMyrDraftToSen(rawPrice);
  const insight = useMemo(() => {
    if (!lineTotalSen) return null;
    return computeLivePriceInsights({ itemName, quantity, unit, lineTotalSen, history });
  }, [itemName, quantity, unit, lineTotalSen, history]);

  if (!insight) return null;

  return (
    <div className="mt-2 rounded-xl border border-slate-200/80 bg-white/90 p-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-slate-500">Kiraan harga seunit</span>
        <span className="zaimu-money font-bold text-slate-900">
          {money(insight.unitPriceSen)} / {insight.normalizedUnit}
        </span>
      </div>

      {insight.comparisons.length > 0 && (
        <div className="mt-2 space-y-1.5 border-t border-slate-200/70 pt-2">
          {insight.comparisons.map((cmp) => {
            const isLower = cmp.kind === "lower";
            const isHigher = cmp.kind === "higher";
            const pillClass = isLower
              ? "border-emerald-200/80 bg-emerald-50/80 text-emerald-900"
              : isHigher
                ? "border-amber-200/80 bg-amber-50/80 text-amber-900"
                : "border-slate-200 bg-white text-slate-700";
            const iconBg = isLower
              ? "bg-emerald-600/12 text-emerald-700"
              : isHigher
                ? "bg-amber-600/12 text-amber-700"
                : "bg-slate-200/70 text-slate-600";

            return (
              <div
                key={cmp.sourceLabel}
                className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 ${pillClass}`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${iconBg}`}
                >
                  {isLower ? (
                    <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 6l10 10M15 8v8H7" />
                    </svg>
                  ) : isHigher ? (
                    <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 14L15 4M7 4h8v8" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                      <path d="M5 10h10" />
                    </svg>
                  )}
                </span>
                <div className="min-w-0 flex-1 leading-snug">
                  {isLower ? (
                    <p>
                      <strong>Harga lebih rendah {cmp.pctDiff.toFixed(1)}%</strong> daripada{" "}
                      <strong>{cmp.sourceLabel}</strong> ({money(cmp.refUnitSen)}/{cmp.normalizedUnit}) ·{" "}
                      <span className="zaimu-money font-bold">Jimat {money(cmp.totalDiffSen)}</span>
                    </p>
                  ) : isHigher ? (
                    <p>
                      <strong>Harga lebih tinggi {cmp.pctDiff.toFixed(1)}%</strong> daripada{" "}
                      <strong>{cmp.sourceLabel}</strong> ({money(cmp.refUnitSen)}/{cmp.normalizedUnit}) ·{" "}
                      <span className="zaimu-money font-bold">+{money(cmp.totalDiffSen)}</span>
                    </p>
                  ) : (
                    <p>
                      Harga setara dengan <strong>{cmp.sourceLabel}</strong> ({money(cmp.refUnitSen)}/{cmp.normalizedUnit})
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function CreateShoppingListForm({ today }: { today: string }) {
  const [listId, setListId] = useState(() => newUuid());
  const [name, setName] = useState("");
  const [plannedDate, setPlannedDate] = useState(today);
  const { formAction, isPending } = useToastActionState(shoppingActionState, () => {
    setName("");
    setPlannedDate(today);
    setListId(newUuid());
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("zaimu:close-header-drawer"));
    }
  });

  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-end">
      <input type="hidden" name="operation" value="create_list" />
      <input type="hidden" name="list" value={listId} />
      <label className="min-w-0 flex-1 space-y-1 text-xs font-semibold text-slate-700">
        <span>Nama Senarai / Kedai</span>
        <input
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="cth: Barang Dapo Kakmin / Lotus's Kluang"
          required
          maxLength={120}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
        />
      </label>
      <div className="w-full space-y-1 text-xs font-semibold text-slate-700 sm:w-48">
        <span>Tarikh dirancang</span>
        <ModernDatePicker
          name="date"
          required
          defaultValue={plannedDate}
          onValueChange={setPlannedDate}
          ariaLabel="Tarikh belian dirancang"
        />
      </div>
      <button
        type="submit"
        disabled={isPending}
        className="inline-flex min-h-[42px] w-full items-center justify-center rounded-xl bg-[#1e3a5f] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-600 sm:w-auto"
      >
        {isPending ? "Menyimpan..." : "Wujudkan Senarai"}
      </button>
    </form>
  );
}

export function CheckShoppingItemForm({
  listId,
  itemId,
  itemName,
  quantity,
  unit,
  initialChecked,
  initialActual,
  history,
}: {
  listId: string;
  itemId: string;
  itemName: string;
  quantity: number;
  unit: string;
  initialChecked: boolean;
  initialActual: string;
  history: readonly PriceHistoryRef[];
}) {
  const [checked, setChecked] = useState(initialChecked);
  const [actual, setActual] = useState(initialActual);
  const { formAction, isPending } = useToastActionState(shoppingActionState);

  return (
    <div className="mt-2">
      <form action={formAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="operation" value="check_item" />
        <input type="hidden" name="list" value={listId} />
        <input type="hidden" name="item" value={itemId} />
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            name="checked"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
          />{" "}
          Sedia
        </label>
        <label className="flex-1 text-xs">
          Harga sebenar (RM)
          <input
            name="actual"
            inputMode="decimal"
            placeholder="Taip harga cth: 15.00"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
            className={input}
          />
        </label>
        <button type="submit" disabled={isPending} className="zaimu-secondary">
          {isPending ? "Menyimpan..." : "Simpan item"}
        </button>
      </form>
      <LivePriceInsightPanel
        itemName={itemName}
        quantity={quantity}
        unit={unit}
        rawPrice={actual}
        history={history}
      />
    </div>
  );
}

export function AddShoppingItemForm({
  listId,
  history,
}: {
  listId: string;
  history: readonly PriceHistoryRef[];
}) {
  const [itemId, setItemId] = useState(() => newUuid());
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState("unit");
  const [estimate, setEstimate] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);

  const { formAction, isPending } = useToastActionState(shoppingActionState, () => {
    setName("");
    setQuantity("1");
    setUnit("unit");
    setEstimate("");
    setShowSuggestions(false);
    setItemId(newUuid());
  });

  const suggestions = useMemo(() => {
    const q = name.trim().toLowerCase();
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

    // 1) Family's own history first
    for (const h of history) {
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

    // 2) Built-in Malaysian catalog (Lotus's, Mydin, Watsons)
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
  }, [name, history]);

  const parsedQty = Number(quantity);

  return (
    <form action={formAction} className="mt-3 max-w-lg space-y-3">
      <input type="hidden" name="operation" value="add_item" />
      <input type="hidden" name="list" value={listId} />
      <input type="hidden" name="item" value={itemId} />

      <div className="relative">
        <label className="block text-sm">
          Nama barang (taip 2 huruf untuk cadangan pantas)
          <input
            name="name"
            value={name}
            autoComplete="off"
            placeholder="Contoh: Ayam, Beras, Pencuci Muka, Sunscreen..."
            onFocus={() => setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
            onChange={(e) => {
              setName(e.target.value);
              setShowSuggestions(true);
            }}
            required
            maxLength={120}
            className={input}
          />
        </label>

        {showSuggestions && suggestions.length > 0 && (
          <ul
            role="listbox"
            aria-label="Cadangan barang Malaysia"
            className="zaimu-select-menu"
          >
            {suggestions.map((s) => (
              <li key={`${s.name}-${s.source}`}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setName(s.name);
                    setUnit(s.unit);
                    setQuantity(String(s.defaultQty));
                    const baseFactor = s.unit === "g" || s.unit === "ml" ? s.defaultQty / 1000 : s.defaultQty;
                    const estSen = Math.round(s.refUnitSen * baseFactor);
                    if (estSen > 0) setEstimate((estSen / 100).toFixed(2));
                    setShowSuggestions(false);
                  }}
                  className="zaimu-select-option"
                >
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate font-semibold text-slate-900">{s.name}</span>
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

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="text-sm">
          Kuantiti
          <input
            name="quantity"
            inputMode="decimal"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
            className={input}
          />
        </label>
        <div className="space-y-1 text-sm">
          <span>Unit</span>
          <ModernSelect
            name="unit"
            defaultValue={unit}
            onValueChange={setUnit}
            ariaLabel="Unit barang"
            options={["unit", "kg", "g", "l", "ml"].map((u) => ({ value: u, label: u }))}
          />
        </div>
      </div>

      <div>
        <label className="block text-sm">
          Anggaran / harga RM (pilihan — perbandingan keluar serta-merta)
          <input
            name="estimate"
            inputMode="decimal"
            value={estimate}
            onChange={(e) => setEstimate(e.target.value)}
            placeholder="Contoh: 15.00"
            className={input}
          />
        </label>
        <LivePriceInsightPanel
          itemName={name}
          quantity={Number.isFinite(parsedQty) ? parsedQty : 0}
          unit={unit}
          rawPrice={estimate}
          history={history}
        />
      </div>

      <button type="submit" disabled={isPending} className={btn}>
        {isPending ? "Menyimpan..." : "Tambah barang"}
      </button>
    </form>
  );
}

export function CheckoutShoppingListForm({
  listId,
  revision,
  today,
  totalSen,
  totalLabel,
  categories = [],
  creditCards = [],
}: {
  listId: string;
  revision: number | string;
  today: string;
  totalSen: number;
  totalLabel: string;
  categories?: Array<{ id: string; name: string }>;
  creditCards?: ReadonlyArray<{ id: string; name: string; category?: string }>;
}) {
  const [requestId, setRequestId] = useState(() => newUuid());
  const [merchant, setMerchant] = useState("");
  const [buyDate, setBuyDate] = useState(today);
  const [fundingMode, setFundingMode] = useState<"joint" | "personal" | "split" | "credit">("joint");
  const [splitPersonal, setSplitPersonal] = useState("");
  const [creditDebtId, setCreditDebtId] = useState(() => creditCards[0]?.id ?? "");
  const defaultCategoryId = useMemo(() => {
    if (!categories.length) return "";
    const dapur = categories.find((c) => /dapur|runcit|grocer/i.test(c.name));
    return dapur ? dapur.id : categories[0].id;
  }, [categories]);
  const [categoryId, setCategoryId] = useState(defaultCategoryId);

  const { formAction, isPending } = useToastActionState(shoppingActionState, () => {
    setRequestId(newUuid());
  });

  const computedPersonal =
    fundingMode === "joint" || fundingMode === "credit"
      ? "0"
      : fundingMode === "personal"
        ? (totalSen / 100).toFixed(2)
        : splitPersonal || "0";

  const fundingOptions: Array<readonly ["personal" | "joint" | "split" | "credit", string]> = [
    ["personal", "Duit Sendiri"],
    ["joint", "Akaun Bersama"],
    ["split", "Kongsi Dana"],
    ...(creditCards.length > 0 ? ([["credit", "Kredit / PayLater"]] as const) : []),
  ];

  return (
    <form action={formAction} className="space-y-3.5 text-xs">
      <input type="hidden" name="operation" value="checkout" />
      <input type="hidden" name="list" value={listId} />
      <input type="hidden" name="request" value={requestId} />
      <input type="hidden" name="revision" value={String(revision)} />
      {fundingMode !== "split" && <input type="hidden" name="personal" value={computedPersonal} />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block space-y-1 font-semibold text-slate-700">
          <span>Kedai / Pasar</span>
          <input
            name="merchant"
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            placeholder="cth: Lotus's / Mydin / Watsons"
            required
            maxLength={120}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
          />
        </label>
        <div className="space-y-1 font-semibold text-slate-700">
          <span>Tarikh belian</span>
          <ModernDatePicker
            name="date"
            defaultValue={buyDate}
            max={today}
            required
            onValueChange={setBuyDate}
            ariaLabel="Tarikh belian"
          />
        </div>
      </div>

      {categories.length > 0 && (
        <div className="space-y-1 font-semibold text-slate-700">
          <span>Kategori Perbelanjaan</span>
          <ModernSelect
            name="category_id"
            defaultValue={categoryId || defaultCategoryId}
            onValueChange={setCategoryId}
            searchable
            searchPlaceholder="Cari kategori..."
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
            ariaLabel="Kategori perbelanjaan checkout"
          />
        </div>
      )}

      <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3">
        <p className="text-[11px] font-bold text-slate-700">Bayar guna duit mana?</p>
        <div className={`grid gap-1.5 ${creditCards.length > 0 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
          {fundingOptions.map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFundingMode(mode)}
              className={`rounded-xl px-2 py-2 text-center text-[11px] font-semibold transition ${
                fundingMode === mode
                  ? mode === "credit"
                    ? "bg-amber-600 text-white shadow-xs"
                    : "bg-[#1e3a5f] text-white shadow-xs"
                  : "border border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {fundingMode === "split" ? (
          <label className="mt-2 block space-y-1 font-medium text-slate-700">
            <span>Bahagian Duit Sendiri (RM)</span>
            <div className="flex items-center rounded-xl border border-slate-200 bg-white px-3 py-2 focus-within:border-blue-500">
              <span className="mr-2 shrink-0 whitespace-nowrap text-xs font-bold text-slate-400">
                RM
              </span>
              <input
                name="personal"
                inputMode="decimal"
                value={splitPersonal}
                onChange={(e) => setSplitPersonal(e.target.value)}
                placeholder="0.00"
                required
                className="zaimu-money zaimu-bare-input w-full border-0 bg-transparent p-0 text-xs font-bold text-slate-900 outline-none focus:ring-0"
              />
            </div>
            <p className="text-[11px] text-slate-400">
              Baki daripada {totalLabel} akan diambil automatik daripada Akaun Bersama.
            </p>
          </label>
        ) : fundingMode === "credit" && creditCards.length > 0 ? (
          <div className="mt-2 space-y-1.5 rounded-xl border border-amber-200/80 bg-amber-50/60 p-2.5">
            <span className="block text-[11px] font-semibold text-amber-900">
              Pilih Kad / PayLater
            </span>
            <ModernSelect
              name="credit_debt_id"
              defaultValue={creditDebtId || creditCards[0].id}
              onValueChange={setCreditDebtId}
              options={creditCards.map((c) => ({ value: c.id, label: c.name }))}
              ariaLabel="Pilih kad atau PayLater"
            />
            <p className="text-[11px] text-amber-800">
              Baki hutang kad ini akan bertambah {totalLabel} secara automatik tanpa menolak tunai sekarang.
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">
            {fundingMode === "joint"
              ? `100% (${totalLabel}) direkodkan daripada Akaun Bersama keluarga.`
              : `100% (${totalLabel}) direkodkan daripada Duit Sendiri akaun yang sedang log masuk.`}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex min-h-[42px] w-full items-center justify-center rounded-xl bg-[#1e3a5f] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-600 disabled:opacity-50"
      >
        {isPending ? "Menyimpan..." : `Sahkan bayaran ${totalLabel}`}
      </button>
    </form>
  );
}
