"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

type ToastItem = {
  id: number;
  kind: "success" | "error";
  title: string;
  message: string;
};

const STATUS_MAP: Record<string, { kind: "success" | "error"; title: string; message: string }> = {
  paid: { kind: "success", title: "Bayaran direkodkan", message: "Rekod pembayaran berjaya disimpan & pasangan dimaklumkan." },
  confirmed: { kind: "success", title: "Amaun disahkan", message: "Amaun bil sebenar telah dikemas kini." },
  created: { kind: "success", title: "Berjaya dicipta", message: "Rekod baharu telah disimpan ke dalam sistem." },
  saved: { kind: "success", title: "Perubahan disimpan", message: "Rekod anda berjaya dikemas kini." },
  deleted: { kind: "success", title: "Rekod dipadam", message: "Dipindahkan ke Tong Kitar Semula (boleh dipulihkan 14 hari)." },
  restored: { kind: "success", title: "Rekod dipulihkan", message: "Rekod berjaya dipulihkan semula." },
  asset: { kind: "success", title: "Aset didaftarkan", message: "Aset baharu keluarga berjaya disimpan." },
  service: { kind: "success", title: "Servis direkodkan", message: "Sejarah servis aset berjaya disimpan." },
  reconciled: { kind: "success", title: "Penyata disahkan", message: "Pengesahan baki penyata hutang berjaya direkodkan." },
  recorded: { kind: "success", title: "Sandaran direkodkan", message: "Catatan larian sandaran telah disimpan." },
  invited: { kind: "success", title: "Jemputan diaktifkan", message: "Pasangan anda kini boleh log masuk menggunakan Google." },
  revoked: { kind: "success", title: "Jemputan dibatalkan", message: "Jemputan menunggu telah dipadam." },
  read: { kind: "success", title: "Ditanda dibaca", message: "Notifikasi telah dikemas kini." },
  read_all: { kind: "success", title: "Semua ditanda dibaca", message: "Semua notifikasi pasangan telah dikemas kini." },
  opened: { kind: "success", title: "Ruang kerja disegerakkan", message: "Data & sumber dana keluarga berjaya disegerakkan." },
  reset: { kind: "success", title: "Data contoh dikosongkan", message: "Semua rekod contoh telah dipadam (log audit & arkib dikekalkan). Anda kini sedia untuk data sebenar!" },
  locked: { kind: "success", title: "Reset dikunci kekal", message: "Fungsi padam data contoh telah dimatikan selama-lamanya untuk melindungi data sebenar keluarga." },
  flagged: { kind: "success", title: "Ditandakan belum lengkap", message: "Nota audit rekod belum lengkap telah disimpan." },
  cleared: { kind: "success", title: "Tanda dibersihkan", message: "Rekod kini ditandakan lengkap dalam log audit." },
  archived: { kind: "success", title: "Arkib didaftarkan", message: "Arkib legasi pra-2027 berjaya didaftarkan." },
  duplicate: { kind: "error", title: "Rekod bertindih", message: "Checksum SHA-256 ini telah pun didaftarkan." },
  invalid: { kind: "error", title: "Semak maklumat", message: "Sila semak input amaun atau tarikh dan cuba lagi." },
  invalid_email: { kind: "error", title: "Emel tidak sah", message: "Sila masukkan alamat emel Google yang betul." },
  invalid_name: { kind: "error", title: "Nama tidak sah", message: "Sila masukkan nama panggilan yang sah." },
  already_used: { kind: "error", title: "Emel sudah digunakan", message: "Emel ini sudah berdaftar dalam ruang keluarga." },
  limit: { kind: "error", title: "Had ahli dicapai", message: "Ruang keluarga terhad kepada maksimum 2 ahli." },
  denied: { kind: "error", title: "Akses ditolak", message: "Tindakan ini hanya dibenarkan untuk Admin keluarga." },
  sync: { kind: "error", title: "Perlu segerak", message: "Sila tekan Segerak data dahulu untuk menyediakan sumber dana." },
  recovery_error: { kind: "error", title: "Gagal memulihkan", message: "Operasi padam atau pulih tidak dapat diselesaikan." },
  error: { kind: "error", title: "Operasi tidak berjaya", message: "Semak baki, tarikh atau muat semula halaman sebelum mencuba lagi." },
};

export function emitActionToast(kind: "success" | "error", title: string, message: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("zaimu:toast", { detail: { kind, title, message } }));
}

/**
 * Global CRUD action feedback toast.
 * Detects ?status=... across all dashboard modules AND listens to zaimu:toast events from
 * inline React useActionState forms so users always get unmistakable, instant visual confirmation.
 */
export function ActionToastWatcher() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const statusParam = searchParams.get("status");
  const [toast, setToast] = useState<ToastItem | null>(null);

  useEffect(() => {
    function onCustomToast(ev: Event) {
      const detail = (ev as CustomEvent<{ kind?: "success" | "error"; title?: string; message?: string }>).detail;
      if (!detail?.message) return;
      setToast({
        id: Date.now(),
        kind: detail.kind === "error" ? "error" : "success",
        title: detail.title ?? (detail.kind === "error" ? "Operasi tidak berjaya" : "Berjaya disimpan"),
        message: detail.message,
      });
    }
    window.addEventListener("zaimu:toast", onCustomToast);
    return () => window.removeEventListener("zaimu:toast", onCustomToast);
  }, []);

  useEffect(() => {
    if (!statusParam) return;
    const mapped = STATUS_MAP[statusParam];
    if (!mapped) return;

    setToast({
      id: Date.now(),
      kind: mapped.kind,
      title: mapped.title,
      message: mapped.message,
    });

    // Clean only ?status=... from URL so refreshing the page doesn't replay the toast
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete("status");
    const qs = nextParams.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [statusParam, pathname, router, searchParams]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4600);
    return () => window.clearTimeout(t);
  }, [toast]);

  if (!toast) return null;

  const isSuccess = toast.kind === "success";

  return (
    <div
      role={isSuccess ? "status" : "alert"}
      aria-live={isSuccess ? "polite" : "assertive"}
      className={isSuccess ? "zaimu-toast zaimu-toast-success" : "zaimu-toast"}
    >
      <span
        className={isSuccess ? "zaimu-toast-icon zaimu-toast-icon-success" : "zaimu-toast-icon"}
        aria-hidden="true"
      >
        {isSuccess ? (
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4.5 10.5l3.5 3.5 7.5-8" />
          </svg>
        ) : (
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="10" cy="10" r="8" />
            <path d="M10 6.5v4M10 13.5h.01" />
          </svg>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-slate-900">{toast.title}</p>
        <p className="mt-0.5 text-xs text-slate-600">{toast.message}</p>
      </div>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label="Tutup notifikasi"
        className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
      >
        <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M5 5l10 10M15 5L5 15" />
        </svg>
      </button>
    </div>
  );
}
