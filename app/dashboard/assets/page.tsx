import { randomUUID } from "node:crypto";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import { createAsset, recordService, payService } from "./actions";
import { AssetCreateForm } from "./asset-create-form";
import {
  AssetCardDeck,
  type AssetRecord,
  type MaintenanceDueRecord,
  type ServiceItemRecord,
  type ServiceRecord,
} from "./asset-deck";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const msgs: Record<string, string> = {
  invalid: "Semak input, amaun dan tarikh.",
  error: "Operasi tidak berjaya. Semak butiran, sumber dana atau rekod sedia ada.",
  asset: "Aset baharu berjaya disimpan.",
  service: "Rekod servis disimpan tanpa mencipta pembayaran.",
  paid: "Invois servis berjaya dibayar dalam satu transaksi.",
};

function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T00:00:00Z`).getTime();
  const b = new Date(`${toIso}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}

export default async function Assets({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { db, sandbox } = await uatContext();
  const p = await searchParams;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const [assets, services, items, due] = sandbox
    ? await Promise.all([
        db.from("assets").select("*", { count: "exact" }).eq("household_id", sandbox.id).order("name").limit(1000),
        db.from("maintenance_services").select("*", { count: "exact" }).eq("household_id", sandbox.id).order("serviced_on", { ascending: false }).limit(1000),
        db.from("maintenance_items").select("*", { count: "exact" }).eq("household_id", sandbox.id).limit(1000),
        db.from("maintenance_due").select("*", { count: "exact" }).eq("household_id", sandbox.id).limit(1000),
      ])
    : [null, null, null, null];

  const rows = (assets?.data ?? []) as AssetRecord[];
  const serviceRows = (services?.data ?? []) as ServiceRecord[];
  const dueRows = (due?.data ?? []) as MaintenanceDueRecord[];
  const failed = [assets, services, items, due].some(
    (r) => r && (r.error || r.count !== r.data?.length),
  );

  const vehicleCount = rows.filter((a) => a.asset_type === "car" || a.asset_type === "motorcycle").length;
  const activeWarrantyOrDocCount = rows.filter((a) =>
    [a.warranty_until, a.road_tax_until, a.insurance_until].some(
      (dt) => dt !== null && daysBetween(today, dt) >= 0,
    ),
  ).length;
  const unpaidInvoicesCount = serviceRows.filter(
    (s) => !s.transaction_id && Number(s.invoice_total_sen) > 0,
  ).length;
  const expiringSoonCount = rows.filter((a) =>
    [a.warranty_until, a.road_tax_until, a.insurance_until].some((dt) => {
      if (!dt) return false;
      const d = daysBetween(today, dt);
      return d <= 30;
    }),
  ).length;
  const attentionTotal = unpaidInvoicesCount + expiringSoonCount;

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Aset & Servis Keluarga"
        subtitle="Pantau servis kenderaan, cukai jalan serta tempoh waranti peralatan elektronik rumah"
      />

      {p.status && msgs[p.status] && (
        <p role="status" className="zaimu-card px-4 py-2.5 text-xs font-medium text-slate-700">
          {msgs[p.status]}
        </p>
      )}

      {!sandbox ? (
        <SandboxEmpty />
      ) : failed ? (
        <p role="alert">Data aset tidak lengkap atau tidak dapat dimuatkan.</p>
      ) : (
        <>
          {/* 3 Asset Status Anchor KPIs */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="zaimu-card p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Aset Berdaftar
                </p>
                <p className="mt-1 text-xl font-extrabold text-slate-900 zaimu-money">
                  {rows.length} aset
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {vehicleCount} kenderaan · {rows.length - vehicleCount} elektronik &amp; lain
                </p>
              </div>
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="14" rx="2" />
                  <path d="M8 21h8M12 18v3" />
                </svg>
              </span>
            </div>

            <div className="zaimu-card p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Waranti / Dokumen Aktif
                </p>
                <p className="mt-1 text-xl font-extrabold text-emerald-700 zaimu-money">
                  {activeWarrantyOrDocCount} aktif
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Waranti, roadtax &amp; insurans sah
                </p>
              </div>
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </span>
            </div>

            <div
              className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
                attentionTotal > 0
                  ? "border-amber-200/80 bg-amber-50/55"
                  : "border-blue-200/70 bg-gradient-to-br from-[#f0f6ff] to-[#e6f0ff]"
              }`}
            >
              <div>
                <p
                  className={`text-[11px] font-semibold uppercase tracking-wide ${
                    attentionTotal > 0 ? "text-amber-800" : "text-blue-900/70"
                  }`}
                >
                  Perlu Perhatian
                </p>
                <p
                  className={`mt-1 text-xl font-extrabold zaimu-money ${
                    attentionTotal > 0 ? "text-amber-950" : "text-blue-950"
                  }`}
                >
                  {attentionTotal > 0 ? `${attentionTotal} perkara` : "Semua terkawal"}
                </p>
                <p
                  className={`mt-0.5 text-xs ${
                    attentionTotal > 0 ? "text-amber-800" : "text-blue-800/80"
                  }`}
                >
                  {unpaidInvoicesCount} invois belum bayar · {expiringSoonCount} hampir tamat
                </p>
              </div>
              <span
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  attentionTotal > 0 ? "bg-amber-100 text-amber-700" : "bg-white/80 text-blue-700"
                }`}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
              </span>
            </div>
          </section>

          {/* Compact Smart Add Asset Drawer */}
          <details className="zaimu-card p-4 sm:p-5">
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-sm font-bold text-slate-900">
              <span className="inline-flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#1e3a5f] text-white">
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <path d="M10 4v12M4 10h12" />
                  </svg>
                </span>
                Daftar Aset / Peralatan Baharu
              </span>
              <span className="text-xs font-medium text-blue-700">Buka borang</span>
            </summary>
            <AssetCreateForm requestId={randomUUID()} createAction={createAsset} />
          </details>

          <AssetCardDeck
            assets={rows}
            dueList={dueRows}
            services={serviceRows}
            items={(items?.data ?? []) as ServiceItemRecord[]}
            today={today}
            recordServiceAction={recordService}
            payServiceAction={payService}
          />
        </>
      )}
    </main>
  );
}
