"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { emitActionToast } from "../action-toast";
import { IslamicCornerOrnament } from "../islamic-motifs";
import { manageEbillWebhookAction, type EbillKeyActionResult } from "../uat/actions";
import type { EbillWebhookStatus } from "../uat/ebill-automation-modal";

type SetupTab = "iphone" | "android" | "gmail";

function buildGmailExpenseScript(webhookUrl: string, tokenPlaceholder: string): string {
  return `/**
 * ZAIMU — Skrip Automasi Alert Transaksi Bank Gmail (RM0)
 * Menangkap e-mel alert transaksi online / FPX / kad debit / DuitNow daripada:
 * Maybank, CIMB, Affin, AEON Bank & Touch 'n Go eWallet.
 * Semua transaksi masuk sebagai Draf (Pending Review) dalam Zaimu.
 */
const ZAIMU_EXPENSE_URL = "${webhookUrl}";
const ZAIMU_WEBHOOK_KEY = "${tokenPlaceholder}";
const ZAIMU_EXPENSE_LABEL = "Zaimu-Belanja-Diproses";

function syncZaimuExpenseAlerts() {
  let label = GmailApp.getUserLabelByName(ZAIMU_EXPENSE_LABEL);
  if (!label) label = GmailApp.createLabel(ZAIMU_EXPENSE_LABEL);

  const query = 'newer_than:7d -label:' + ZAIMU_EXPENSE_LABEL +
    ' (from:(maybank OR cimb OR affin OR aeonbank OR touchngo OR tngdigital OR apple.com)' +
    ' (subject:(alert OR transaction OR payment OR purchase OR debit OR duitnow OR fpx OR receipt OR bayaran)))';

  const threads = GmailApp.search(query, 0, 20);
  if (!threads.length) return;

  const emails = [];
  for (const thread of threads) {
    const msgs = thread.getMessages();
    const lastMsg = msgs[msgs.length - 1];
    emails.push({
      from: lastMsg.getFrom(),
      subject: lastMsg.getSubject(),
      body: lastMsg.getPlainBody().slice(0, 3000),
    });
  }

  const res = UrlFetchApp.fetch(ZAIMU_EXPENSE_URL, {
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

export function ExpenseAutomationModalButton({
  status,
  isAdmin,
  originUrl,
  pendingDraftCount,
}: {
  status: EbillWebhookStatus;
  isAdmin: boolean;
  originUrl: string;
  pendingDraftCount: number;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SetupTab>("iphone");
  const [copiedItem, setCopiedItem] = useState<string | null>(null);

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
      keyState.ok ? "Kunci Automasi Dikemas Kini" : "Ralat Kunci Automasi",
      keyState.message,
    );
  }, [keyState]);

  const effectiveConfigured = keyState?.ok && keyState.plaintextToken ? true : status.configured;
  const effectiveEnabled = keyState?.ok && keyState.plaintextToken ? true : status.enabled;
  const latestToken = keyState?.ok ? keyState.plaintextToken ?? null : null;

  const webhookUrl = `${originUrl.replace(/\/$/, "")}/api/webhooks/expense`;
  const tokenPlaceholder = latestToken || "TAMPAL_KUNCI_RAHSIA_ZAIMU_DI_SINI";
  const gmailScript = buildGmailExpenseScript(webhookUrl, tokenPlaceholder);

  const appleJsonBody = `{
  "source": "apple_pay",
  "merchant": "[Shortcut Input: Merchant]",
  "amount_rm": "[Shortcut Input: Amount]",
  "card": "[Shortcut Input: Card or Pass]",
  "channel": "PayWave"
}`;

  const androidJsonBody = `{
  "source": "android_notification",
  "app": "{not_app_name}",
  "title": "{not_title}",
  "text": "{not_text}"
}`;

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedItem(id);
      setTimeout(() => setCopiedItem((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      emitActionToast(
        "error",
        "Gagal salin",
        "Sila salin secara manual daripada kotak kod.",
      );
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
      >
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-blue-600" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>Auto-Detect</span>
        {pendingDraftCount > 0 && (
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
            {pendingDraftCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-3 sm:p-4 backdrop-blur-xs"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Automasi Perbelanjaan Online, Debit dan PayWave"
            className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <IslamicCornerOrnament className="pointer-events-none absolute top-0 right-0 h-28 w-28 text-blue-600/10" />

            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Auto-Detect Perbelanjaan (PayWave, Debit &amp; Online)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Ditala untuk <strong>Maybank MAE, CIMB OCTO, Affin, AEON Bank, TnG eWallet</strong> &amp; <strong>Apple Pay</strong>. Semua transaksi masuk sebagai Draf untuk 1-klik Sahkan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup modal"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4 text-xs">
              {/* Webhook Key status banner (reuses single household key) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800">Kunci Webhook Zaimu</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {effectiveConfigured && effectiveEnabled
                        ? `Aktif (${status.token_prefix ?? "kunci baharu"}) · Kongsi kunci sama dengan e-Bil`
                        : "Belum diaktifkan — jana kunci sekali sahaja di sini."}
                    </p>
                  </div>
                  {isAdmin && (
                    <form action={keyFormAction} className="shrink-0">
                      <input type="hidden" name="operation" value="generate" />
                      <button
                        type="submit"
                        disabled={keyPending}
                        className="rounded-xl bg-[#1e3a5f] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {keyPending
                          ? "Menjana..."
                          : effectiveConfigured
                            ? "Jana Kunci Baharu"
                            : "Aktifkan & Jana Kunci"}
                      </button>
                    </form>
                  )}
                </div>

                {latestToken && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-800">
                        Kunci Rahsia Baharu (simpan sekarang):
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText("key", latestToken)}
                        className="shrink-0 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                      >
                        {copiedItem === "key" ? "Disalin" : "Salin Kunci"}
                      </button>
                    </div>
                    <code className="mt-1.5 block break-all rounded bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800">
                      {latestToken}
                    </code>
                  </div>
                )}

                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                  <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-700">
                    {webhookUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText("url", webhookUrl)}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedItem === "url" ? "Disalin" : "Salin URL"}
                  </button>
                </div>
              </div>

              {/* 3 Crisp Single-Line Device / Channel Tabs */}
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                {(
                  [
                    ["iphone", "iPhone", "Apple Pay"],
                    ["android", "Android", "MacroDroid"],
                    ["gmail", "Gmail", "Alert Bank"],
                  ] as const
                ).map(([id, title, sub]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`flex flex-col items-center justify-center rounded-lg px-2 py-2 text-center transition ${
                      tab === id
                        ? "bg-white text-blue-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span className="text-xs font-bold leading-tight whitespace-nowrap">{title}</span>
                    <span className="mt-0.5 text-[10px] font-medium text-slate-400 whitespace-nowrap">
                      {sub}
                    </span>
                  </button>
                ))}
              </div>

              {tab === "iphone" && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-3.5 sm:p-4">
                  <h3 className="font-bold text-slate-900">
                    iPhone — Apple Shortcuts (PayWave / Apple Pay)
                  </h3>
                  <ol className="list-decimal space-y-1.5 pl-4 text-slate-600">
                    <li>
                      Buka app <strong>Shortcuts</strong> → tab <strong>Automation</strong> → tekan <strong>+</strong>.
                    </li>
                    <li>
                      Pilih trigger <strong>Transaction</strong> (Wallet) → pilih semua kad PayWave anda → pilih <strong>Run Immediately</strong>.
                    </li>
                    <li>
                      Tambah tindakan <strong>Get Contents of URL</strong> dengan URL webhook di atas, kaedah <strong>POST</strong>, dan header{" "}
                      <code className="break-all rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
                        Authorization: Bearer &lt;KUNCI_ZAIMU&gt;
                      </code>
                    </li>
                    <li>
                      Tetapkan Request Body sebagai <strong>JSON</strong> menggunakan pemboleh ubah <em>Shortcut Input</em> (Merchant, Amount, Card or Pass):
                    </li>
                  </ol>
                  <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/70 px-3 py-2">
                      <span className="text-[11px] font-semibold text-slate-300">Templat JSON iPhone</span>
                      <button
                        type="button"
                        onClick={() => copyText("apple", appleJsonBody)}
                        className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
                      >
                        {copiedItem === "apple" ? "Disalin" : "Salin JSON"}
                      </button>
                    </div>
                    <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                      {appleJsonBody}
                    </pre>
                  </div>
                </div>
              )}

              {tab === "android" && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-3.5 sm:p-4">
                  <h3 className="font-bold text-slate-900">
                    Android — MacroDroid (MAE, CIMB, Affin, AEON &amp; TnG)
                  </h3>
                  <ol className="list-decimal space-y-1.5 pl-4 text-slate-600">
                    <li>
                      Pasang app percuma <strong>MacroDroid</strong> di Play Store &amp; benarkan akses <em>Notification Access</em>.
                    </li>
                    <li>
                      Cipta Macro → <strong>Trigger</strong>: <em>Device Events → Notification Received</em> → pilih: <strong>MAE, CIMB OCTO, AffinAlways, AEON Bank, Touch &apos;n Go eWallet</strong>.
                    </li>
                    <li>
                      <strong>Action</strong>: <em>Web Interactions → HTTP Request</em> → Method <strong>POST</strong> → URL webhook Zaimu di atas.
                    </li>
                    <li>
                      Di tab <strong>Headers</strong>, tambah{" "}
                      <code className="break-all rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                        Authorization: Bearer &lt;KUNCI_ZAIMU&gt;
                      </code>{" "}
                      &amp; <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">Content-Type: application/json</code>.
                    </li>
                    <li>
                      Di tab <strong>Content Body</strong>, tampal JSON di bawah (OTP/TAC &amp; duit masuk ditapis automatik):
                    </li>
                  </ol>
                  <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/70 px-3 py-2">
                      <span className="text-[11px] font-semibold text-slate-300">Templat JSON MacroDroid</span>
                      <button
                        type="button"
                        onClick={() => copyText("android", androidJsonBody)}
                        className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
                      >
                        {copiedItem === "android" ? "Disalin" : "Salin JSON"}
                      </button>
                    </div>
                    <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                      {androidJsonBody}
                    </pre>
                  </div>
                </div>
              )}

              {tab === "gmail" && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-3.5 sm:p-4">
                  <h3 className="font-bold text-slate-900">
                    Gmail — Alert Transaksi Online / FPX / Kad Debit
                  </h3>
                  <p className="text-slate-600">
                    Pasang di <strong>script.google.com</strong> (Trigger setiap 1 jam) untuk menangkap e-mel alert transaksi Maybank, CIMB, Affin, AEON Bank, TnG &amp; Apple Receipt:
                  </p>
                  <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/70 px-3 py-2">
                      <span className="text-[11px] font-semibold text-slate-300">Google Apps Script</span>
                      <button
                        type="button"
                        onClick={() => copyText("gmail", gmailScript)}
                        className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
                      >
                        {copiedItem === "gmail" ? "Disalin" : "Salin Skrip"}
                      </button>
                    </div>
                    <pre className="max-h-56 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                      {gmailScript}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
