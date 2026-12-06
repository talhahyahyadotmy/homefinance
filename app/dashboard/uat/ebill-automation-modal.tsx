"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { emitActionToast } from "../action-toast";
import { IslamicCornerOrnament } from "../islamic-motifs";
import { manageEbillWebhookAction, type EbillKeyActionResult } from "./actions";

export type EbillWebhookStatus = {
  configured: boolean;
  enabled: boolean;
  token_prefix: string | null;
  updated_at: string | null;
  last_received_at: string | null;
  last_matched_name: string | null;
  total_matched_count: number;
  tracked_commitments_count: number;
};

export type TrackedCommitmentSummary = {
  id: string;
  name: string;
  account_ref: string | null;
};

function buildAppsScriptCode(webhookUrl: string, tokenPlaceholder: string): string {
  return `/**
 * ZAIMU — Skrip Automasi e-Bil Gmail (Pasang SEKALI sahaja, RM0)
 * Menyokong teks badan e-mel & lampiran PDF e-Bil (<= 3 MB).
 * Apabila anda daftar komitmen baharu dalam Zaimu (guna Muat Naik PDF atau manual),
 * TIDAK PERLU ubah skrip ini lagi!
 */
const ZAIMU_WEBHOOK_URL = "${webhookUrl}";
const ZAIMU_WEBHOOK_KEY = "${tokenPlaceholder}";
const ZAIMU_DONE_LABEL = "Zaimu-Diproses";

function syncZaimuEbills() {
  let label = GmailApp.getUserLabelByName(ZAIMU_DONE_LABEL);
  if (!label) label = GmailApp.createLabel(ZAIMU_DONE_LABEL);

  const query = 'newer_than:14d -label:' + ZAIMU_DONE_LABEL +
    ' (subject:(bil OR bill OR penyata OR statement OR invoice OR e-bill OR mytnb OR ranhill OR celcom OR xox OR unifi OR iwk OR takaful))';

  const threads = GmailApp.search(query, 0, 15);
  if (!threads.length) return;

  const emails = [];
  for (const thread of threads) {
    const msgs = thread.getMessages();
    const lastMsg = msgs[msgs.length - 1];
    let pdfBase64 = "";

    const attachments = lastMsg.getAttachments();
    for (const att of attachments) {
      const name = String(att.getName() || "").toLowerCase();
      const type = String(att.getContentType() || "").toLowerCase();
      if ((type.indexOf("pdf") !== -1 || name.endsWith(".pdf")) && att.getSize() <= 3 * 1024 * 1024) {
        pdfBase64 = Utilities.base64Encode(att.getBytes());
        break;
      }
    }

    const item = {
      from: lastMsg.getFrom(),
      subject: lastMsg.getSubject(),
      body: lastMsg.getPlainBody().slice(0, 6000),
    };
    if (pdfBase64) item.pdf_base64 = pdfBase64;
    emails.push(item);
  }

  const res = UrlFetchApp.fetch(ZAIMU_WEBHOOK_URL, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + ZAIMU_WEBHOOK_KEY },
    payload: JSON.stringify({ emails: emails }),
    muteHttpExceptions: true,
  });

  if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
    for (const thread of threads) {
      thread.addLabel(label);
    }
    Logger.log("Berjaya dihantar ke Zaimu: " + res.getContentText());
  } else {
    Logger.log("Ralat Zaimu (" + res.getResponseCode() + "): " + res.getContentText());
  }
}`;
}

export function EbillAutomationModalButton({
  status,
  isAdmin,
  commitments,
  originUrl,
}: {
  status: EbillWebhookStatus;
  isAdmin: boolean;
  commitments: TrackedCommitmentSummary[];
  originUrl: string;
}) {
  const [open, setOpen] = useState(false);
  const [copiedItem, setCopiedItem] = useState<"key" | "script" | null>(null);

  const [keyState, keyFormAction, keyPending] = useActionState<
    EbillKeyActionResult | null,
    FormData
  >(manageEbillWebhookAction, null);
  const lastKeyRef = useRef<EbillKeyActionResult | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!keyState || keyState === lastKeyRef.current) return;
    lastKeyRef.current = keyState;
    emitActionToast(
      keyState.ok ? "success" : "error",
      keyState.ok ? "Automasi e-Bil" : "Semak tetapan e-Bil",
      keyState.message,
    );
  }, [keyState]);

  const webhookEndpoint = `${originUrl.replace(/\/$/, "")}/api/webhooks/ebill`;
  const freshToken = keyState?.plaintextToken ?? "";
  const effectiveEnabled = keyState?.enabled ?? status.enabled;
  const effectivePrefix = keyState?.tokenPrefix ?? status.token_prefix;
  const isConfigured = Boolean(freshToken || status.configured);

  const withRef = commitments.filter((c) => c.account_ref && c.account_ref.trim().length > 0);
  const withoutRef = commitments.filter((c) => !c.account_ref || !c.account_ref.trim());

  async function copyText(text: string, which: "key" | "script") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedItem(which);
      setTimeout(() => setCopiedItem(null), 2500);
    } catch {
      emitActionToast("error", "Salin manual diperlukan", "Pelayar menghalang salinan automatik.");
    }
  }

  const scriptText = buildAppsScriptCode(
    webhookEndpoint,
    freshToken || "TAMPAL_KUNCI_RAHSIA_ZAIMU_DI_SINI",
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-2 text-xs font-semibold text-[#1e3a5f] transition hover:border-blue-300 hover:bg-blue-100/80"
      >
        <svg
          viewBox="0 0 24 24"
          width={15}
          height={15}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 6h16v12H4z M4 7l8 6 8-6" />
        </svg>
        <span>Automasi e-Bil</span>
        {effectiveEnabled && (
          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
            Aktif
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-2 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Tetapan Automasi e-Bil Gmail"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border border-white/60 bg-white shadow-2xl ring-1 ring-slate-900/10"
          >
            {/* Header */}
            <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] px-5 py-4 text-white">
              <IslamicCornerOrnament className="pointer-events-none absolute -top-10 -right-10 h-32 w-32 opacity-40" />
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-blue-200">
                    Fasa 3 · Automasi Tanpa Kod Tambahan (RM0)
                  </p>
                  <h2 className="mt-0.5 text-base font-extrabold tracking-tight">
                    Automasi e-Bil Gmail (TNB, Air, Telco &amp; Utiliti)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup modal automasi e-Bil"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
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

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {/* Status Overview */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                  <span className="block text-[10px] font-semibold uppercase text-slate-400">
                    Status Webhook
                  </span>
                  <strong className="mt-0.5 block text-sm font-extrabold text-slate-900">
                    {effectiveEnabled ? "Aktif" : isConfigured ? "Dijeda" : "Belum Dijana"}
                  </strong>
                  {effectivePrefix && (
                    <span className="zaimu-money text-[10px] text-slate-500">
                      Kunci: {effectivePrefix}
                    </span>
                  )}
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                  <span className="block text-[10px] font-semibold uppercase text-slate-400">
                    Bil Dipantau Auto
                  </span>
                  <strong className="mt-0.5 block text-sm font-extrabold text-[#1e3a5f]">
                    {withRef.length} komitmen
                  </strong>
                  <span className="text-[10px] text-slate-500">
                    Ada No. Rujukan Akaun
                  </span>
                </div>
                <div className="col-span-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:col-span-1">
                  <span className="block text-[10px] font-semibold uppercase text-slate-400">
                    e-Bil Terakhir Diterima
                  </span>
                  <strong className="mt-0.5 block truncate text-sm font-extrabold text-slate-900">
                    {status.last_matched_name || "Belum ada"}
                  </strong>
                  <span className="text-[10px] text-slate-500">
                    {status.total_matched_count} dikemas kini automatik
                  </span>
                </div>
              </div>

              {/* Self-Service Workflow */}
              <div className="rounded-2xl border border-blue-200/80 bg-blue-50/60 p-3.5 leading-relaxed text-slate-700">
                <p className="font-bold text-[#1e3a5f]">
                  Cara Guna Tanpa Bergantung Pada Developer:
                </p>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                  <li>
                    <strong>Pasang skrip Gmail SEKALI sahaja</strong> di bawah (menyokong badan e-mel &amp; lampiran PDF e-Bil).
                  </li>
                  <li>
                    Untuk daftar bil baharu, klik <strong>+ Komitmen Baharu</strong> →{" "}
                    <strong>Muat Naik PDF e-Bil</strong> (sekali sahaja). Zaimu automatik menangkap nama, pembekal, amaun &amp;{" "}
                    <strong>No. Rujukan Akaun</strong>.
                  </li>
                  <li>
                    Pada bulan-bulan seterusnya, anda <strong>tidak perlu muat naik PDF lagi</strong> — skrip Gmail akan mengemas kini nilai bil semasa secara automatik sebaik e-Bil masuk!
                  </li>
                </ol>
              </div>

              {/* Tracked vs Untracked Commitments */}
              <div className="space-y-2 rounded-2xl border border-slate-200 p-3.5">
                <p className="font-bold text-slate-900">
                  Senarai Padanan No. Rujukan Akaun Semasa ({withRef.length} sedia):
                </p>
                {withRef.length === 0 ? (
                  <p className="text-slate-500">
                    Tiada komitmen mempunyai No. Rujukan Akaun lagi. Muat naik PDF e-Bil di{" "}
                    <strong>+ Komitmen Baharu</strong> atau klik &ldquo;Kemaskini info fail&rdquo; pada mana-mana bil.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {withRef.map((c) => (
                      <span
                        key={c.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[11px] font-semibold text-emerald-900"
                      >
                        <span>{c.name}:</span>
                        <code className="zaimu-money font-bold">{c.account_ref}</code>
                      </span>
                    ))}
                  </div>
                )}
                {withoutRef.length > 0 && (
                  <p className="text-[11px] text-amber-800">
                    <strong>Belum ada No. Rujukan ({withoutRef.length}):</strong>{" "}
                    {withoutRef.map((c) => c.name).join(", ")} — buka fail bil berkaitan &amp; isi No. Rujukan jika mahu automasi e-Bil.
                  </p>
                )}
              </div>

              {/* Admin Key & Apps Script Setup */}
              {isAdmin && (
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">
                        Setup Sekali: Kunci Webhook &amp; Google Apps Script
                      </p>
                      <p className="text-[11px] text-slate-500">
                        URL Webhook: <code className="zaimu-money">{webhookEndpoint}</code>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <form action={keyFormAction}>
                        <input type="hidden" name="op" value="rotate" />
                        <button
                          type="submit"
                          disabled={keyPending}
                          className="rounded-xl bg-[#1e3a5f] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-blue-700 disabled:opacity-60"
                        >
                          {isConfigured ? "Jana Semula Kunci" : "1. Jana Kunci Rahsia"}
                        </button>
                      </form>
                      {isConfigured && (
                        <form action={keyFormAction}>
                          <input
                            type="hidden"
                            name="op"
                            value={effectiveEnabled ? "disable" : "enable"}
                          />
                          <button
                            type="submit"
                            disabled={keyPending}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-blue-300"
                          >
                            {effectiveEnabled ? "Jeda Webhook" : "Aktifkan Semula"}
                          </button>
                        </form>
                      )}
                    </div>
                  </div>

                  {freshToken && (
                    <div className="space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-950">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">
                          Kunci Rahsia Baharu (dipapar sekali sahaja — telah dimasukkan ke dalam skrip di bawah!):
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(freshToken, "key")}
                          className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                        >
                          {copiedItem === "key" ? "Disalin!" : "Salin Kunci"}
                        </button>
                      </div>
                      <code className="zaimu-money block break-all rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-900">
                        {freshToken}
                      </code>
                    </div>
                  )}

                  <details className="rounded-xl border border-slate-200 bg-white p-3">
                    <summary className="cursor-pointer font-bold text-[#1e3a5f]">
                      2. Buka Skrip Google Apps Script &amp; Cara Pasang (3 Minit)
                    </summary>
                    <div className="mt-3 space-y-2.5">
                      <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-slate-600">
                        <li>
                          Klik <strong>&ldquo;1. Jana Kunci Rahsia&rdquo;</strong> di atas dahulu supaya kunci dimasukkan automatik ke dalam kod skrip di bawah.
                        </li>
                        <li>
                          Buka <strong>script.google.com</strong> (guna akaun Gmail yang menerima e-Bil) → klik{" "}
                          <strong>New project</strong> → padam kod asal dan tampal skrip di bawah → tekan{" "}
                          <strong>Save</strong>.
                        </li>
                        <li>
                          Klik ikon jam <strong>Triggers</strong> (di menu kiri) → <strong>+ Add Trigger</strong> → pilih fungsi{" "}
                          <code>syncZaimuEbills</code>, event source <strong>Time-driven</strong>, jenis{" "}
                          <strong>Hours timer (Every 6 hours)</strong> atau <strong>Day timer</strong> → klik{" "}
                          <strong>Save</strong> &amp; benarkan akses Gmail. Siap!
                        </li>
                      </ol>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => copyText(scriptText, "script")}
                          className="rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-700"
                        >
                          {copiedItem === "script" ? "Skrip Disalin!" : "Salin Skrip Google Apps Script"}
                        </button>
                      </div>
                      <pre className="max-h-52 overflow-auto rounded-xl bg-slate-900 p-3 text-[10px] leading-relaxed text-slate-100">
                        <code>{scriptText}</code>
                      </pre>
                    </div>
                  </details>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
