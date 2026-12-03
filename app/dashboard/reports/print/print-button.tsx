"use client";

export function PrintReportBar({ backHref }: { backHref: string }) {
  return (
    <div className="zaimu-no-print mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-white/95 p-4 shadow-xs">
      <div className="min-w-0">
        <p className="text-sm font-bold text-slate-900">Paparan Cetak &amp; Simpan PDF (A4)</p>
        <p className="text-xs text-slate-500">
          Klik butang di kanan dan pilih <strong>Save as PDF</strong> untuk menyimpan penyata rasmi keluarga.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a href={backHref} className="zaimu-secondary text-xs">
          ← Kembali ke Laporan
        </a>
        <button
          type="button"
          onClick={() => window.print()}
          className="zaimu-action text-xs"
        >
          Cetak / Simpan PDF
        </button>
      </div>
    </div>
  );
}
