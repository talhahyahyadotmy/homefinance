"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import { emitActionToast } from "../action-toast";
import { ModernDatePicker } from "../modern-date-picker";
import { ModernSelect } from "../custom-select";
import { confirmBillState, createCommitmentState, recordPaymentState } from "./actions";

function newUuid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
}

export function ConfirmBillInlineForm({
  instanceId,
  initialAmount,
}: {
  instanceId: string;
  initialAmount: string;
}) {
  const [amount, setAmount] = useState(initialAmount);
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    confirmBillState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? "Amaun disahkan" : "Semak amaun bil",
      state.message,
    );
  }, [state]);

  return (
    <form action={formAction} className="max-w-lg space-y-3 text-xs">
      <input type="hidden" name="instance" value={instanceId} />
      <p className="rounded-xl border border-sky-100 bg-sky-50/70 px-3 py-2 text-sky-900">
        Bil ini masih berstatus <strong>Anggaran</strong>. Sahkan amaun bil sebenar dahulu sebelum merekodkan bayaran.
      </p>
      <label className="block space-y-1 font-medium text-slate-700">
        Amaun bil sebenar (RM)
        <input
          name="amount"
          inputMode="decimal"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-full"
        />
      </label>
      <button type="submit" disabled={isPending} className="zaimu-action">
        {isPending ? "Menyimpan..." : "Sahkan amaun bil"}
      </button>
    </form>
  );
}

export function PayBillInlineForm({
  instanceId,
  outstandingLabel,
}: {
  instanceId: string;
  outstandingLabel: string;
}) {
  const [requestId, setRequestId] = useState(() => newUuid());
  const [amount, setAmount] = useState("");
  const [personal, setPersonal] = useState("0");
  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    recordPaymentState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? "Bayaran direkodkan" : "Semak bayaran bil",
      state.message,
    );
    if (state.ok) {
      setAmount("");
      setPersonal("0");
      setRequestId(newUuid());
    }
  }, [state]);

  return (
    <form action={formAction} className="max-w-lg space-y-3 text-xs">
      <input type="hidden" name="instance" value={instanceId} />
      <input type="hidden" name="request" value={requestId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 font-medium text-slate-700">
          <span className="flex items-center justify-between gap-2">
            <span>Amaun bayaran (RM)</span>
            <button
              type="button"
              onClick={() => setAmount(outstandingLabel)}
              className="text-[11px] font-semibold text-blue-700 hover:underline"
            >
              Isi baki penuh
            </button>
          </span>
          <input
            name="amount"
            inputMode="decimal"
            required
            placeholder={outstandingLabel}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full"
          />
        </label>
        <label className="block space-y-1 font-medium text-slate-700">
          Dana peribadi RM (baki dana bersama)
          <input
            name="personal"
            inputMode="decimal"
            required
            value={personal}
            onChange={(e) => setPersonal(e.target.value)}
            className="w-full"
          />
        </label>
      </div>
      <p className="text-[11px] text-slate-500">
        Pembayar: akaun aktif semasa · Tarikh: hari ini (MYT). Pasangan anda akan dimaklumkan secara automatik.
      </p>
      <button type="submit" disabled={isPending} className="zaimu-action">
        {isPending ? "Menyimpan..." : "Rekod bayaran bil"}
      </button>
    </form>
  );
}

export function CreateCommitmentInlineForm({ today }: { today: string }) {
  const [requestId, setRequestId] = useState(() => newUuid());
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState(today);
  const [frequency, setFrequency] = useState("monthly");
  const [priority, setPriority] = useState("3");
  const [variable, setVariable] = useState(false);
  const [debit, setDebit] = useState(false);

  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    createCommitmentState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? "Komitmen dicipta" : "Semak maklumat komitmen",
      state.message,
    );
    if (state.ok) {
      setName("");
      setAmount("");
      setDue(today);
      setFrequency("monthly");
      setPriority("3");
      setVariable(false);
      setDebit(false);
      setRequestId(newUuid());
    }
  }, [state, today]);

  return (
    <form action={formAction} className="mt-3 max-w-lg space-y-3">
      <input type="hidden" name="request" value={requestId} />
      <label className="block text-sm">
        Nama bil / komitmen
        <input
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={120}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2"
        />
      </label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Amaun RM
          <input
            name="amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2"
          />
        </label>
        <div className="space-y-1 text-sm">
          <span>Tarikh matang</span>
          <ModernDatePicker
            name="due"
            required
            defaultValue={due}
            onValueChange={setDue}
            ariaLabel="Tarikh matang bil"
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1 text-sm">
          <span>Kekerapan</span>
          <ModernSelect
            name="frequency"
            defaultValue={frequency}
            onValueChange={setFrequency}
            ariaLabel="Pilih kekerapan komitmen"
            options={[
              { value: "monthly", label: "Bulanan (Monthly)" },
              { value: "one_off", label: "Sekali sahaja (One-off)" },
            ]}
          />
        </div>
        <div className="space-y-1 text-sm">
          <span>Keutamaan</span>
          <ModernSelect
            name="priority"
            defaultValue={priority}
            onValueChange={setPriority}
            ariaLabel="Pilih keutamaan bil"
            options={[
              { value: "1", label: "P1 · Kritikal" },
              { value: "2", label: "P2 · Penting" },
              { value: "3", label: "P3 · Biasa" },
              { value: "4", label: "P4 · Rendah" },
            ]}
          />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="variable"
          checked={variable}
          onChange={(e) => setVariable(e.target.checked)}
        />{" "}
        Bil anggaran (variable)
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="debit"
          checked={debit}
          onChange={(e) => setDebit(e.target.checked)}
        />{" "}
        Auto-debit dijangka
      </label>
      <button type="submit" disabled={isPending} className="zaimu-action">
        {isPending ? "Menyimpan..." : "Simpan komitmen"}
      </button>
    </form>
  );
}
