"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import { emitActionToast } from "../action-toast";
import { IslamicCornerOrnament } from "../islamic-motifs";
import { ModernDatePicker } from "../modern-date-picker";
import { ModernSelect } from "../custom-select";
import {
  archiveCommitmentState,
  confirmBillState,
  createCommitmentState,
  parseBillPdfAction,
  recordPaymentState,
  updateCommitmentMetaState,
} from "./actions";

function newUuid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
}

export function ConfirmBillInlineForm({
  instanceId,
  initialAmount,
  onSuccess,
}: {
  instanceId: string;
  initialAmount: string;
  onSuccess?: () => void;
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
    if (state.ok) {
      onSuccess?.();
    }
  }, [state, onSuccess]);

  return (
    <form action={formAction} className="space-y-3.5 text-xs">
      <input type="hidden" name="instance" value={instanceId} />
      <p className="rounded-2xl border border-sky-200/80 bg-sky-50/75 px-3.5 py-2.5 leading-relaxed text-sky-950">
        Bil ini masih berstatus <strong>Anggaran</strong>. Sahkan amaun bil sebenar dahulu sebelum merekodkan bayaran.
      </p>
      <div className="space-y-1.5">
        <label htmlFor={`confirm-amt-${instanceId}`} className="block font-semibold text-slate-700">
          Amaun bil sebenar
        </label>
        <div className="flex items-center rounded-2xl border border-slate-200 bg-white px-3.5 py-2 shadow-2xs transition focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15">
          <span className="mr-2.5 shrink-0 whitespace-nowrap text-xs font-bold text-slate-400">RM</span>
          <input
            id={`confirm-amt-${instanceId}`}
            name="amount"
            inputMode="decimal"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="zaimu-money zaimu-bare-input w-full border-0 bg-transparent p-0 text-base font-bold text-slate-900 outline-none focus:ring-0"
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-2xl bg-gradient-to-r from-[#1e3a5f] to-[#1d4ed8] py-2.5 text-xs font-bold text-white shadow-sm transition hover:brightness-110 disabled:opacity-60"
      >
        {isPending ? "Menyimpan..." : "Sahkan amaun bil"}
      </button>
    </form>
  );
}

export function PayBillInlineForm({
  instanceId,
  outstandingLabel,
  outstandingSen,
  isEstimate = false,
  allowAdvance = false,
  selfName = "Duit Sendiri",
  onSuccess,
}: {
  instanceId: string;
  outstandingLabel: string;
  outstandingSen?: number;
  isEstimate?: boolean;
  allowAdvance?: boolean;
  selfName?: string;
  onSuccess?: () => void;
}) {
  const [requestId, setRequestId] = useState(() => newUuid());
  const [amount, setAmount] = useState("");
  const [advanceMonths, setAdvanceMonths] = useState<number>(1);
  const [fundingMode, setFundingMode] = useState<"joint" | "personal" | "split">("joint");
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
      setAdvanceMonths(1);
      setPersonal("0");
      setFundingMode("joint");
      setRequestId(newUuid());
      onSuccess?.();
    }
  }, [state, onSuccess]);

  const baseSen =
    typeof outstandingSen === "number" && Number.isFinite(outstandingSen)
      ? outstandingSen
      : Math.round((Number.parseFloat(outstandingLabel) || 0) * 100);
  const halfLabel = baseSen > 0 ? (Math.round(baseSen / 2) / 100).toFixed(2) : "";
  const draftSen = Math.round((Number.parseFloat(amount) || 0) * 100);
  const maxAllowedSen = advanceMonths > 1 ? baseSen * advanceMonths : baseSen;
  const exceedsBalance = !isEstimate && baseSen > 0 && advanceMonths === 1 && draftSen > maxAllowedSen;

  function selectMonths(months: number) {
    setAdvanceMonths(months);
    if (baseSen > 0) {
      setAmount(((baseSen * months) / 100).toFixed(2));
    }
  }

  const submittedPersonal =
    fundingMode === "personal" ? amount.trim() || "0" : fundingMode === "joint" ? "0" : personal;

  return (
    <form action={formAction} className="space-y-4 text-xs">
      <input type="hidden" name="instance" value={instanceId} />
      <input type="hidden" name="request" value={requestId} />
      <input type="hidden" name="advance_months" value={allowAdvance ? String(advanceMonths) : "1"} />

      {isEstimate && (
        <p className="rounded-2xl border border-sky-200/80 bg-sky-50/75 px-3.5 py-2.5 leading-relaxed text-sky-950">
          Bil ini berstatus <strong>Anggaran (~RM {outstandingLabel})</strong>. Masukkan amaun bil sebenar yang anda bayar di bawah — sistem akan mengemas kini nilai bil &amp; merekod bayaran serentak dalam 1 klik!
        </p>
      )}

      {/* Advance Prepayment (Bayaran Awal) Selector — monthly bills only */}
      {allowAdvance && baseSen > 0 && (
        <div className="space-y-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-700">Tempoh bayaran</span>
            <span className="text-[10.5px] text-slate-400">
              {advanceMonths === 1 ? "Bulan ini sahaja" : `Bayaran awal ${advanceMonths} bulan`}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 3, 6, 12].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => selectMonths(m)}
                className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                  advanceMonths === m
                    ? m > 1
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-xs"
                      : "border-[#1e3a5f] bg-[#1e3a5f] text-white shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50"
                }`}
              >
                {m === 1 ? "1 bln" : `${m} bln`}
              </button>
            ))}
          </div>
          {advanceMonths > 1 && (
            <p className="rounded-xl border border-emerald-200/80 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] leading-snug text-emerald-900">
              <strong>Bayaran Awal {advanceMonths} bulan:</strong> 1 transaksi tunai hari ini (RM{" "}
              {((baseSen * advanceMonths) / 100).toFixed(2)}), dan {advanceMonths} bulan bil terus bertanda <strong>Selesai</strong> tanpa kiraan berganda.
            </p>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`pay-amt-${instanceId}`} className="font-semibold text-slate-700">
            {advanceMonths > 1
              ? `Jumlah bayaran awal (${advanceMonths} bulan)`
              : isEstimate
                ? "Amaun bil sebenar & bayaran"
                : "Amaun bayaran"}
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setAdvanceMonths(1);
                setAmount(outstandingLabel);
              }}
              className="rounded-full border border-blue-200 bg-blue-50/80 px-2.5 py-1 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100"
            >
              {isEstimate
                ? `Ikut Anggaran (RM ${outstandingLabel})`
                : `Bayar Penuh (RM ${outstandingLabel})`}
            </button>
            {halfLabel && !isEstimate && advanceMonths === 1 && (
              <button
                type="button"
                onClick={() => setAmount(halfLabel)}
                className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-blue-300 hover:text-blue-700"
              >
                Separuh (50%)
              </button>
            )}
          </div>
        </div>

        <div
          className={`flex items-center rounded-2xl border bg-white px-3.5 py-2.5 shadow-2xs transition focus-within:ring-2 ${
            exceedsBalance
              ? "border-rose-300 focus-within:border-rose-500 focus-within:ring-rose-500/15"
              : "border-slate-200 focus-within:border-blue-500 focus-within:ring-blue-500/15"
          }`}
        >
          <span className="mr-2.5 shrink-0 whitespace-nowrap text-xs font-bold text-slate-400">RM</span>
          <input
            id={`pay-amt-${instanceId}`}
            name="amount"
            inputMode="decimal"
            required
            placeholder={outstandingLabel}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="zaimu-money zaimu-bare-input w-full border-0 bg-transparent p-0 text-base font-extrabold text-slate-900 placeholder:text-slate-300 outline-none focus:ring-0"
          />
        </div>
        {exceedsBalance && (
          <p className="text-[11px] font-semibold text-rose-600">
            Amaun melebihi baki perlu bayar (RM {(baseSen / 100).toFixed(2)}).
          </p>
        )}
      </div>

      <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3">
        <span className="block font-semibold text-slate-700">Bayar guna sumber dana mana?</span>
        <div
          className="grid grid-cols-1 gap-1.5 sm:grid-cols-3"
          role="radiogroup"
          aria-label="Sumber dana bayaran bil"
        >
          {(
            [
              ["personal", `${selfName} (100%)`],
              ["joint", "Akaun Bersama"],
              ["split", "Kongsi / Pecah"],
            ] as const
          ).map(([mode, label]) => {
            const active = fundingMode === mode;
            return (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setFundingMode(mode)}
                className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition ${
                  active
                    ? "border-[#1e3a5f] bg-[#1e3a5f] text-white shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {fundingMode === "split" ? (
          <div className="space-y-1 pt-1">
            <label htmlFor={`pay-personal-${instanceId}`} className="block font-medium text-slate-700">
              Bahagian {selfName} (RM) — baki automatik daripada Akaun Bersama
            </label>
            <div className="flex items-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 focus-within:border-blue-500">
              <span className="mr-2 shrink-0 whitespace-nowrap text-[11px] font-bold text-slate-400">RM</span>
              <input
                id={`pay-personal-${instanceId}`}
                name="personal"
                inputMode="decimal"
                required
                value={personal}
                onChange={(e) => setPersonal(e.target.value)}
                className="zaimu-money zaimu-bare-input w-full border-0 bg-transparent p-0 text-sm font-bold text-slate-900 outline-none focus:ring-0"
              />
            </div>
          </div>
        ) : (
          <input type="hidden" name="personal" value={submittedPersonal} />
        )}
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">
        Tarikh direkodkan: hari ini (MYT). Pasangan anda akan menerima makluman aktiviti keluarga secara automatik.
      </p>

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-2xl bg-gradient-to-r from-[#1e3a5f] to-[#1d4ed8] py-3 text-xs font-bold text-white shadow-md shadow-blue-900/15 transition hover:brightness-110 disabled:opacity-60"
      >
        {isPending
          ? "Menyimpan..."
          : isEstimate
            ? "Sahkan & Rekod Bayaran"
            : "Rekod bayaran bil"}
      </button>
    </form>
  );
}

export function CreateCommitmentInlineForm({
  today,
  onCreated,
}: {
  today: string;
  onCreated?: () => void;
}) {
  const [requestId, setRequestId] = useState(() => newUuid());
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState(today);
  const [frequency, setFrequency] = useState("monthly");
  const [priority, setPriority] = useState("3");
  const [provider, setProvider] = useState("");
  const [accountRef, setAccountRef] = useState("");
  const [notes, setNotes] = useState("");
  const [variable, setVariable] = useState(false);
  const [debit, setDebit] = useState(false);

  // 1-time PDF e-Bill onboarding auto-fill state
  const [pdfFillVersion, setPdfFillVersion] = useState(0);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfPassword, setPdfPassword] = useState("");
  const [pdfNeedsPassword, setPdfNeedsPassword] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<{
    kind: "ok" | "warn" | "err";
    text: string;
  } | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    createCommitmentState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  async function runPdfParse(selectedFile: File, passwordStr = "") {
    setPdfBusy(true);
    setPdfNotice(null);
    try {
      const fd = new FormData();
      fd.set("pdf_file", selectedFile);
      if (passwordStr.trim()) fd.set("pdf_password", passwordStr.trim());

      const res = await parseBillPdfAction(fd);
      if (!res.ok) {
        setPdfNeedsPassword(Boolean(res.needsPassword));
        setPdfNotice({ kind: "err", text: res.message });
        return;
      }

      setPdfNeedsPassword(false);
      setPdfPassword("");
      if (res.extracted) {
        if (res.extracted.suggestedName) setName(res.extracted.suggestedName);
        if (res.extracted.provider) setProvider(res.extracted.provider);
        if (res.extracted.accountRef) setAccountRef(res.extracted.accountRef);
        if (res.extracted.amountRm) setAmount(res.extracted.amountRm);
        if (res.extracted.dueOn) setDue(res.extracted.dueOn);
        if (res.extracted.frequency) setFrequency(res.extracted.frequency);
        if (res.extracted.priority) setPriority(res.extracted.priority);
        setVariable(Boolean(res.extracted.variable));
        setPdfFillVersion((v) => v + 1);
      }

      if (res.existingCommitmentName) {
        setPdfNotice({
          kind: "warn",
          text: `Perhatian: No. Akaun ini sudah berdaftar pada "${res.existingCommitmentName}". Jika mahu kemas kini bil bulan ini, tutup modal ini & klik fail bil tersebut (atau biar Gmail Apps Script kemas kini automatik).`,
        });
      } else {
        setPdfNotice({ kind: "ok", text: res.message });
      }
    } catch {
      setPdfNotice({
        kind: "err",
        text: "Gagal memproses fail PDF. Pastikan saiz di bawah 5 MB dan cuba lagi.",
      });
    } finally {
      setPdfBusy(false);
    }
  }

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
      setProvider("");
      setAccountRef("");
      setNotes("");
      setVariable(false);
      setDebit(false);
      setPdfFile(null);
      setPdfPassword("");
      setPdfNeedsPassword(false);
      setPdfNotice(null);
      setPdfFillVersion((v) => v + 1);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
      setRequestId(newUuid());
      onCreated?.();
    }
  }, [state, today, onCreated]);

  return (
    <form action={formAction} className="space-y-3.5 text-xs">
      <input type="hidden" name="request" value={requestId} />

      {/* 1-Time PDF e-Bill Auto-Fill Box */}
      <div className="space-y-2 rounded-2xl border border-dashed border-blue-300 bg-blue-50/55 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-bold text-[#1e3a5f]">
              Muat Naik PDF e-Bil (Auto-Isi Sekali Sahaja)
            </p>
            <p className="text-[11px] text-slate-600">
              Sistem tangkap Pembekal, No. Akaun, Amaun &amp; Due Date secara automatik. Bulan seterusnya skrip Gmail akan ambil alih!
            </p>
          </div>
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => pdfInputRef.current?.click()}
            className="shrink-0 rounded-xl bg-[#1e3a5f] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-blue-700 disabled:opacity-60"
          >
            {pdfBusy ? "Membaca PDF..." : pdfFile ? "Tukar PDF" : "Pilih PDF"}
          </button>
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setPdfFile(f);
              setPdfPassword("");
              setPdfNeedsPassword(false);
              void runPdfParse(f);
            }}
          />
        </div>

        {pdfNeedsPassword && pdfFile && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              type="password"
              value={pdfPassword}
              onChange={(e) => setPdfPassword(e.target.value)}
              placeholder="Kata laluan PDF (cth: 6 digit IC)"
              className="min-w-[170px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={pdfBusy || !pdfPassword.trim()}
              onClick={() => void runPdfParse(pdfFile, pdfPassword)}
              className="rounded-xl bg-blue-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              Buka PDF
            </button>
          </div>
        )}

        {pdfNotice && (
          <p
            role={pdfNotice.kind === "err" ? "alert" : "status"}
            className={`rounded-xl px-3 py-2 text-[11px] font-medium leading-relaxed ${
              pdfNotice.kind === "ok"
                ? "border border-emerald-200 bg-emerald-50 text-emerald-900"
                : pdfNotice.kind === "warn"
                  ? "border border-amber-200 bg-amber-50 text-amber-950"
                  : "border border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            {pdfNotice.text}
          </p>
        )}
      </div>

      <label className="block space-y-1 font-semibold text-slate-700">
        <span>Nama bil / komitmen</span>
        <input
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={120}
          placeholder="cth: TNB Rumah Kluang, Air Johor, Celcom Fibre"
          className="block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
        />
      </label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block space-y-1 font-semibold text-slate-700">
          <span>{variable ? "Amaun anggaran awal (RM)" : "Amaun tetap (RM)"}</span>
          <div className="flex items-center rounded-xl border border-slate-200 bg-white px-3 py-2 focus-within:border-blue-500">
            <span className="mr-2 shrink-0 whitespace-nowrap text-xs font-bold text-slate-400">RM</span>
            <input
              name="amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              placeholder="0.00"
              className="zaimu-money zaimu-bare-input w-full border-0 bg-transparent p-0 text-sm font-bold text-slate-900 outline-none focus:ring-0"
            />
          </div>
        </label>
        <div className="space-y-1 font-semibold text-slate-700">
          <span>Due Date</span>
          <ModernDatePicker
            key={`due-${pdfFillVersion}`}
            name="due"
            required
            defaultValue={due}
            onValueChange={setDue}
            ariaLabel="Due Date bil"
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1 font-semibold text-slate-700">
          <span>Kekerapan</span>
          <ModernSelect
            key={`freq-${pdfFillVersion}`}
            name="frequency"
            defaultValue={frequency}
            onValueChange={setFrequency}
            ariaLabel="Pilih kekerapan komitmen"
            options={[
              { value: "monthly", label: "Bulanan (Setiap bulan)" },
              { value: "half_yearly", label: "6 Bulan Sekali (cth: IWK)" },
              { value: "annual", label: "Tahunan (cth: Cukai / XOX)" },
              { value: "one_off", label: "Sekali sahaja (One-off)" },
            ]}
          />
        </div>
        <div className="space-y-1 font-semibold text-slate-700">
          <span>Keutamaan</span>
          <ModernSelect
            key={`prio-${pdfFillVersion}`}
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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block space-y-1 font-semibold text-slate-700">
          <span>Pembekal / Kaedah (pilihan)</span>
          <input
            name="provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            maxLength={120}
            placeholder="cth: TNB / Ranhill SAJ / Boost"
            className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </label>
        <label className="block space-y-1 font-semibold text-slate-700">
          <span>No. Rujukan Akaun (penting utk e-Bil)</span>
          <input
            name="account_ref"
            value={accountRef}
            onChange={(e) => setAccountRef(e.target.value)}
            maxLength={80}
            placeholder="cth: 210397611809 / 86445279-K6239180"
            className="zaimu-money block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </label>
      </div>
      <p className="-mt-1.5 text-[11px] leading-relaxed text-slate-500">
        Tip Fasa 3: Isi <strong>No. Rujukan Akaun / Telefon</strong> di atas (atau auto-isi dari PDF) supaya Automasi e-Bil Gmail mengemas kini bil bulan seterusnya secara automatik!
      </p>
      <label className="block space-y-1 font-semibold text-slate-700">
        <span>Nota ringkas (pilihan)</span>
        <input
          name="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={300}
          placeholder="cth: Bayar guna Boost sebelum 20HB"
          className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
        />
      </label>
      <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            name="variable"
            checked={variable}
            onChange={(e) => setVariable(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#1e3a5f]"
          />
          Bil berubah setiap bulan (cth: TNB / Air)
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            name="debit"
            checked={debit}
            onChange={(e) => setDebit(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#1e3a5f]"
          />
          Auto-debit dijangka
        </label>
      </div>
      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-2xl bg-gradient-to-r from-[#1e3a5f] to-[#1d4ed8] py-3 text-xs font-bold text-white shadow-md shadow-blue-900/15 transition hover:brightness-110 disabled:opacity-60"
      >
        {isPending ? "Menyimpan..." : "Simpan komitmen baharu"}
      </button>
    </form>
  );
}

export function EditCommitmentMetaForm({
  commitmentId,
  instanceId,
  initialName,
  initialDueOn,
  initialProvider,
  initialAccountRef,
  initialNotes,
  onSaved,
  onArchived,
}: {
  commitmentId: string;
  instanceId?: string;
  initialName?: string;
  initialDueOn?: string;
  initialProvider?: string | null;
  initialAccountRef?: string | null;
  initialNotes?: string | null;
  onSaved?: () => void;
  onArchived?: () => void;
}) {
  const [name, setName] = useState(initialName ?? "");
  const [dueOn, setDueOn] = useState(initialDueOn ?? "");
  const [provider, setProvider] = useState(initialProvider ?? "");
  const [accountRef, setAccountRef] = useState(initialAccountRef ?? "");
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [askingArchive, setAskingArchive] = useState(false);

  const [state, formAction, isPending] = useActionState<ActionState | null, FormData>(
    updateCommitmentMetaState,
    null,
  );
  const lastRef = useRef<ActionState | null>(null);

  const [archState, archFormAction, archPending] = useActionState<ActionState | null, FormData>(
    archiveCommitmentState,
    null,
  );
  const lastArchRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!state || state === lastRef.current) return;
    lastRef.current = state;
    emitActionToast(
      state.ok ? "success" : "error",
      state.ok ? "Maklumat dikemaskini" : "Semak maklumat fail",
      state.message,
    );
    if (state.ok) {
      onSaved?.();
    }
  }, [state, onSaved]);

  useEffect(() => {
    if (!archState || archState === lastArchRef.current) return;
    lastArchRef.current = archState;
    emitActionToast(
      archState.ok ? "success" : "error",
      archState.ok ? "Komitmen diarkibkan" : "Gagal mengarkibkan",
      archState.message,
    );
    if (archState.ok) {
      onArchived?.();
    }
  }, [archState, onArchived]);

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/75 p-3.5 text-xs">
      <form action={formAction} className="space-y-3">
        <input type="hidden" name="commitment" value={commitmentId} />
        {instanceId && <input type="hidden" name="instance" value={instanceId} />}
        <label className="block space-y-1 font-semibold text-slate-700">
          <span>Nama Bil / Komitmen</span>
          <input
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={120}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
          />
        </label>
        <div className="space-y-1 font-semibold text-slate-700">
          <span>Due Date (serta hari berulang bulan seterusnya)</span>
          <ModernDatePicker
            name="due_on"
            defaultValue={dueOn}
            onValueChange={setDueOn}
            ariaLabel="Sunting Due Date bil"
          />
        </div>
        <label className="block space-y-1 font-semibold text-slate-700">
          <span>Pembekal / Bank</span>
          <input
            name="provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            maxLength={120}
            placeholder="cth: TNB / Ranhill SAJ / Boost"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
          />
        </label>
        <label className="block space-y-1 font-semibold text-slate-700">
          <span>No. Rujukan Akaun (untuk Automasi e-Bil)</span>
          <input
            name="account_ref"
            value={accountRef}
            onChange={(e) => setAccountRef(e.target.value)}
            maxLength={80}
            placeholder="cth: 210397611809"
            className="zaimu-money w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
          />
        </label>
        <label className="block space-y-1 font-semibold text-slate-700">
          <span>Nota Fail</span>
          <input
            name="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={300}
            placeholder="cth: Kad perubatan keluarga · Akaun Bersama"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
          />
        </label>
        <button
          type="submit"
          disabled={isPending}
          className="w-full rounded-xl bg-[#1e3a5f] py-2 text-xs font-bold text-white transition hover:bg-blue-700 disabled:opacity-60"
        >
          {isPending ? "Menyimpan..." : "Simpan info fail"}
        </button>
      </form>

      <div className="border-t border-slate-200/80 pt-2.5">
        {!askingArchive ? (
          <button
            type="button"
            onClick={() => setAskingArchive(true)}
            className="text-[11px] font-semibold text-rose-600 hover:underline"
          >
            Hentikan / arkibkan komitmen ini…
          </button>
        ) : (
          <form action={archFormAction} className="flex flex-wrap items-center justify-between gap-2">
            <input type="hidden" name="commitment" value={commitmentId} />
            <span className="text-[11px] font-medium text-rose-800">
              Hentikan komitmen &amp; buang bil belum bayar?
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="submit"
                disabled={archPending}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
              >
                {archPending ? "Mengarkib..." : "Arkibkan"}
              </button>
              <button
                type="button"
                onClick={() => setAskingArchive(false)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600"
              >
                Batal
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function NewCommitmentModalButton({ today }: { today: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a5f] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
      >
        <svg
          viewBox="0 0 24 24"
          width={15}
          height={15}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M12 5v14 M5 12h14" />
        </svg>
        <span>Komitmen Baharu</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/35 p-2 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Tambah komitmen bil baharu"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-[28px] border border-white/60 bg-white shadow-2xl ring-1 ring-slate-900/10"
          >
            <div className="relative overflow-hidden bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] px-5 py-4 text-white">
              <IslamicCornerOrnament className="pointer-events-none absolute -top-10 -right-10 h-32 w-32 opacity-40" />
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-blue-200">
                    Bil &amp; Komitmen Keluarga
                  </p>
                  <h2 className="mt-0.5 text-base font-extrabold tracking-tight">
                    Komitmen Bulanan Baharu
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup modal komitmen baharu"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width={16}
                    height={16}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="max-h-[80dvh] overflow-y-auto p-5">
              <CreateCommitmentInlineForm today={today} onCreated={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
