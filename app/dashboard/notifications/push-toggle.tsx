"use client";

import { useEffect, useState } from "react";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export function PushSubscriptionCard({
  vapidPublicKey,
  hasPublicKey,
  hasPrivateKey,
  initialDeviceCount,
}: {
  vapidPublicKey: string;
  hasPublicKey: boolean;
  hasPrivateKey: boolean;
  initialDeviceCount: number;
}) {
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deviceCount, setDeviceCount] = useState(initialDeviceCount);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    const ok =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setSupported(ok);
    if (!ok) return;

    navigator.serviceWorker
      .getRegistration("/sw.js")
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => setSubscribed(Boolean(sub)))
      .catch(() => {});
  }, []);

  async function handleEnable() {
    if (!vapidPublicKey) {
      setFeedback({
        kind: "err",
        text: "Kunci VAPID belum ditetapkan pada Vercel. Inboks dalam aplikasi & lencana loceng tetap aktif.",
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setFeedback({
          kind: "err",
          text: "Kebenaran notifikasi ditolak pada pelayar ini. Benarkan di tetapan pelayar untuk terima makluman telefon.",
        });
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;

      let sub = await registration.pushManager.getSubscription();
      if (!sub) {
        const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey.buffer as ArrayBuffer,
        });
      }

      const json = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setFeedback({ kind: "err", text: data?.error ?? "Gagal mengaktifkan notifikasi peranti." });
        return;
      }

      setSubscribed(true);
      setDeviceCount((c) => Math.max(1, c));
      setFeedback({
        kind: "ok",
        text: "Notifikasi telefon diaktifkan! Anda akan menerima makluman segera bila pasangan merekodkan bayaran.",
      });
    } catch {
      setFeedback({
        kind: "err",
        text: "Tidak dapat mendaftar Web Push pada pelayar ini. Pastikan anda menggunakan HTTPS atau mod Home Screen (iOS).",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setBusy(true);
    setFeedback(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      const endpoint = sub?.endpoint ?? "";
      if (sub) await sub.unsubscribe();

      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });

      setSubscribed(false);
      setDeviceCount((c) => Math.max(0, c - 1));
      setFeedback({ kind: "ok", text: "Notifikasi telefon dinyahaktifkan untuk peranti ini." });
    } catch {
      setFeedback({ kind: "err", text: "Gagal menyahaktifkan notifikasi buat masa ini." });
    } finally {
      setBusy(false);
    }
  }

  async function handleTest() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        delivered?: number;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setFeedback({
          kind: "err",
          text: data?.error ?? "Ujian notifikasi tidak dihantar. Cuba aktifkan semula peranti.",
        });
        return;
      }
      setFeedback({
        kind: "ok",
        text: `Notifikasi ujian berjaya dihantar ke ${data.delivered} peranti berdaftar!`,
      });
    } catch {
      setFeedback({ kind: "err", text: "Ralat rangkaian semasa menghantar notifikasi ujian." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="zaimu-card-tint p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">
              Notifikasi Telefon (Web Push · RM0)
            </h2>
            <span
              className="zaimu-status"
              data-kind={subscribed ? "paid" : vapidPublicKey ? "neutral" : "estimate"}
            >
              {subscribed
                ? "Aktif di peranti ini"
                : vapidPublicKey
                  ? "Belum diaktifkan"
                  : "Menunggu kunci VAPID"}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Terima makluman terus di skrin telefon/komputer sebaik sahaja pasangan anda merekodkan bayaran bil, belanja harian, checkout belian, hutang atau servis aset.
            {deviceCount > 0 ? ` (${deviceCount} peranti anda berdaftar)` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!supported ? (
            <span className="text-xs font-medium text-slate-500">
              Pelayar ini tidak menyokong Web Push (pada iPhone: kongsi → Add to Home Screen dahulu).
            </span>
          ) : subscribed ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleTest}
                className="zaimu-action text-xs"
              >
                {busy ? "Menghantar..." : "Hantar uji cuba"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDisable}
                className="zaimu-secondary text-xs"
              >
                Nyahaktifkan
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy || !vapidPublicKey}
              onClick={handleEnable}
              className="zaimu-action text-xs"
            >
              {busy ? "Mengaktifkan..." : "Aktifkan notifikasi telefon"}
            </button>
          )}
        </div>
      </div>

      {!vapidPublicKey && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
          <p className="font-semibold">Semakan pemboleh ubah Vercel (Environment: Preview):</p>
          <ul className="mt-1 space-y-0.5">
            <li>{hasPublicKey ? "✅" : "❌"} <code>NEXT_PUBLIC_VAPID_PUBLIC_KEY</code></li>
            <li>{hasPrivateKey ? "✅" : "❌"} <code>VAPID_PRIVATE_KEY</code></li>
          </ul>
          <p className="mt-1 text-[11px] text-amber-900">
            Pastikan kedua-duanya ditetapkan untuk environment <strong>Preview</strong> di Vercel, kemudian tekan <strong>Redeploy</strong>.
          </p>
        </div>
      )}

      {feedback && (
        <p
          role={feedback.kind === "err" ? "alert" : "status"}
          className={`mt-3 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
            feedback.kind === "ok"
              ? "border border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {feedback.text}
        </p>
      )}
    </section>
  );
}
