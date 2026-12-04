"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import type { HistoryPageRow } from "../../../lib/history-page.mjs";
import { emitActionToast } from "../action-toast";
import { ModernDatePicker } from "../modern-date-picker";
import { ModernSelect } from "../custom-select";
import { manageTransactionState, recordTransferState } from "./actions";

const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2";
const button = "zaimu-action";

function newUuid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
}

export function TransactionInlineForm({
  row,
  today,
  externalSen = 0,
}: {
  row?: HistoryPageRow;
  today: string;
  externalSen?: number;
}) {
  const [txId, setTxId] = useState(() => row?.id ?? newUuid());
  const [kind, setKind] = useState<string>(row?.kind ?? "expense");
  const [description, setDescription] = useState(row?.description ?? "");
  const [amount, setAmount] = useState(row ? (row.amount / 100).toFixed(2) : "");
  const [date, setDate] = useState(row?.occurred_on ?? today);
  const [personal, setPersonal] = useState(row ? (row.personal / 100).toFixed(2) : "0");
  const [external, setExternal] = useState(row ? (externalSen / 100).toFixed(2) : "0");

  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    manageTransactionState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? (row ? "Perubahan disimpan" : "Transaksi direkodkan") : "Semak transaksi",
      state.message,
    );
    if (state.ok && !row) {
      setDescription("");
      setAmount("");
      setPersonal("0");
      setExternal("0");
      setDate(today);
      setTxId(newUuid());
    }
  }, [state, row, today]);

  return (
    <form action={formAction} className="mt-3 space-y-3">
      <input type="hidden" name="id" value={row?.id ?? txId} />
      <input type="hidden" name="operation" value={row ? "edit" : "create"} />
      {row && <input type="hidden" name="revision" value={row.revision} />}
      {row ? (
        <input type="hidden" name="kind" value={row.kind} />
      ) : (
        <div className="space-y-1 text-sm">
          <span>Jenis</span>
          <ModernSelect
            name="kind"
            defaultValue={kind}
            onValueChange={setKind}
            ariaLabel="Jenis transaksi"
            options={[
              { value: "expense", label: "Perbelanjaan (Expense)" },
              { value: "income", label: "Pendapatan (Income · bukan pinjaman)" },
            ]}
          />
        </div>
      )}
      <label className="block text-sm">
        Butiran
        <input
          name="description"
          required
          maxLength={240}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={input}
        />
      </label>
      <label className="block text-sm">
        Amaun RM
        <input
          name="amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
          className={input}
        />
      </label>
      <div className="space-y-1 text-sm">
        <span>Tarikh</span>
        <ModernDatePicker
          name="date"
          required
          max={today}
          defaultValue={date}
          onValueChange={setDate}
          ariaLabel="Tarikh transaksi"
        />
      </div>
      <label className="block text-sm">
        Dana peribadi RM (baki dana bersama; pendapatan mesti 0)
        <input
          name="personal"
          inputMode="decimal"
          required
          value={personal}
          onChange={(e) => setPersonal(e.target.value)}
          className={input}
        />
      </label>
      <label className="block text-sm">
        Dana luar RM (opsyenal; sumber luaran berasingan; pendapatan mesti 0)
        <input
          name="external"
          inputMode="decimal"
          value={external}
          onChange={(e) => setExternal(e.target.value)}
          className={input}
        />
      </label>
      <button type="submit" disabled={isPending} className={button}>
        {isPending ? "Menyimpan..." : row ? "Simpan perubahan" : "Rekod transaksi"}
      </button>
    </form>
  );
}

export function TransferInlineForm({ today }: { today: string }) {
  const [requestId, setRequestId] = useState(() => newUuid());
  const [kind, setKind] = useState("transfer");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);

  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    recordTransferState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? "Pindahan direkodkan" : "Semak pindahan",
      state.message,
    );
    if (state.ok) {
      setDescription("");
      setAmount("");
      setDate(today);
      setRequestId(newUuid());
    }
  }, [state, today]);

  return (
    <form action={formAction} className="mt-3 max-w-lg space-y-3">
      <input type="hidden" name="request" value={requestId} />
      <p className="text-xs text-slate-600">
        Pindahan dalaman dan simpanan direkod berasingan dan dikecualikan daripada jumlah perbelanjaan serta pendapatan isi rumah (BR-011).
      </p>
      <div className="space-y-1 text-sm">
        <span>Jenis pergerakan</span>
        <ModernSelect
          name="kind"
          defaultValue={kind}
          onValueChange={setKind}
          ariaLabel="Jenis pergerakan dana"
          options={[
            { value: "transfer", label: "Pindahan dalaman (Internal transfer)" },
            { value: "savings", label: "Simpanan (Savings)" },
          ]}
        />
      </div>
      <label className="block text-sm">
        Butiran
        <input
          name="description"
          required
          maxLength={240}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={input}
        />
      </label>
      <label className="block text-sm">
        Amaun RM
        <input
          name="amount"
          inputMode="decimal"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={input}
        />
      </label>
      <div className="space-y-1 text-sm">
        <span>Tarikh</span>
        <ModernDatePicker
          name="date"
          required
          max={today}
          defaultValue={date}
          onValueChange={setDate}
          ariaLabel="Tarikh pindahan"
        />
      </div>
      <button type="submit" disabled={isPending} className={button}>
        {isPending ? "Menyimpan..." : "Rekod pindahan / simpanan"}
      </button>
    </form>
  );
}
