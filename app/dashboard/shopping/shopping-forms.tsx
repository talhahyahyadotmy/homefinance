"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import { emitActionToast } from "../action-toast";
import { ModernDatePicker } from "../modern-date-picker";
import { ModernSelect } from "../custom-select";
import { shoppingActionState } from "./actions";

const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5";
const btn = "zaimu-action";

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
      state.ok ? "Belian dikemas kini" : "Semak maklumat belian",
      state.message,
    );
    if (state.ok) onSuccess?.();
  }, [state, onSuccess]);
  return { state, formAction, isPending };
}

export function CreateShoppingListForm({ today }: { today: string }) {
  const [listId, setListId] = useState(() => newUuid());
  const [name, setName] = useState("");
  const [plannedDate, setPlannedDate] = useState(today);
  const { formAction, isPending } = useToastActionState(shoppingActionState, () => {
    setName("");
    setPlannedDate(today);
    setListId(newUuid());
  });

  return (
    <form action={formAction} className="mt-3 max-w-lg space-y-3">
      <input type="hidden" name="operation" value="create_list" />
      <input type="hidden" name="list" value={listId} />
      <label className="block text-sm">
        Nama senarai
        <input
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={120}
          className={input}
        />
      </label>
      <div className="space-y-1 text-sm">
        <span>Tarikh dirancang</span>
        <ModernDatePicker
          name="date"
          required
          defaultValue={plannedDate}
          onValueChange={setPlannedDate}
          ariaLabel="Tarikh belian dirancang"
        />
      </div>
      <button type="submit" disabled={isPending} className={btn}>
        {isPending ? "Menyimpan..." : "Cipta senarai"}
      </button>
    </form>
  );
}

export function CheckShoppingItemForm({
  listId,
  itemId,
  initialChecked,
  initialActual,
}: {
  listId: string;
  itemId: string;
  initialChecked: boolean;
  initialActual: string;
}) {
  const [checked, setChecked] = useState(initialChecked);
  const [actual, setActual] = useState(initialActual);
  const { formAction, isPending } = useToastActionState(shoppingActionState);

  return (
    <form action={formAction} className="mt-2 flex flex-wrap items-end gap-2">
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
          value={actual}
          onChange={(e) => setActual(e.target.value)}
          className={input}
        />
      </label>
      <button type="submit" disabled={isPending} className="zaimu-secondary">
        {isPending ? "Menyimpan..." : "Simpan item"}
      </button>
    </form>
  );
}

export function AddShoppingItemForm({ listId }: { listId: string }) {
  const [itemId, setItemId] = useState(() => newUuid());
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState("unit");
  const [estimate, setEstimate] = useState("");
  const { formAction, isPending } = useToastActionState(shoppingActionState, () => {
    setName("");
    setQuantity("1");
    setUnit("unit");
    setEstimate("");
    setItemId(newUuid());
  });

  return (
    <form action={formAction} className="mt-3 max-w-lg space-y-3">
      <input type="hidden" name="operation" value="add_item" />
      <input type="hidden" name="list" value={listId} />
      <input type="hidden" name="item" value={itemId} />
      <label className="block text-sm">
        Nama barang
        <input
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={120}
          className={input}
        />
      </label>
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
      <label className="block text-sm">
        Anggaran harga RM (pilihan)
        <input
          name="estimate"
          inputMode="decimal"
          value={estimate}
          onChange={(e) => setEstimate(e.target.value)}
          className={input}
        />
      </label>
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
  totalLabel,
}: {
  listId: string;
  revision: number | string;
  today: string;
  totalLabel: string;
}) {
  const [requestId, setRequestId] = useState(() => newUuid());
  const [merchant, setMerchant] = useState("");
  const [buyDate, setBuyDate] = useState(today);
  const [personal, setPersonal] = useState("0");
  const { formAction, isPending } = useToastActionState(shoppingActionState, () => {
    setRequestId(newUuid());
  });

  return (
    <form action={formAction} className="mt-3 max-w-lg space-y-3">
      <input type="hidden" name="operation" value="checkout" />
      <input type="hidden" name="list" value={listId} />
      <input type="hidden" name="request" value={requestId} />
      <input type="hidden" name="revision" value={String(revision)} />
      <label className="block text-sm">
        Kedai
        <input
          name="merchant"
          value={merchant}
          onChange={(e) => setMerchant(e.target.value)}
          required
          maxLength={120}
          className={input}
        />
      </label>
      <div className="space-y-1 text-sm">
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
      <label className="block text-sm">
        Dana peribadi RM (baki dana bersama)
        <input
          name="personal"
          inputMode="decimal"
          value={personal}
          onChange={(e) => setPersonal(e.target.value)}
          required
          className={input}
        />
      </label>
      <button type="submit" disabled={isPending} className={btn}>
        {isPending ? "Menyimpan..." : `Sahkan bayaran ${totalLabel}`}
      </button>
    </form>
  );
}
