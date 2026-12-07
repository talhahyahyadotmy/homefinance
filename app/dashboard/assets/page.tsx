import { randomUUID } from "node:crypto";
import { HeaderActionDrawer } from "../header-action-drawer";
import { SandboxEmpty } from "../module-ui";
import { fetchHouseholdActors } from "../../../lib/household-actors";
import { uatContext } from "../../../lib/uat-context";
import { createAsset, updateAssetMeta, recordService, payService, updateServiceMeta } from "./actions";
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
  asset_updated: "Maklumat aset berjaya dikemas kini.",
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
  const { db, sandbox, user } = await uatContext();
  const p = await searchParams;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const [assets, services, items, due, actors] = sandbox
    ? await Promise.all([
        db
          .from("assets")
          .select("*", { count: "exact" })
          .eq("household_id", sandbox.id)
          .order("name")
          .limit(1000),
        db
          .from("maintenance_services")
          .select("*", { count: "exact" })
          .eq("household_id", sandbox.id)
          .order("serviced_on", { ascending: false })
          .limit(1000),
        db
          .from("maintenance_items")
          .select("*", { count: "exact" })
          .eq("household_id", sandbox.id)
          .limit(1000),
        db
          .from("maintenance_due")
          .select("*", { count: "exact" })
          .eq("household_id", sandbox.id)
          .limit(1000),
        fetchHouseholdActors(db, user.id),
      ])
    : [null, null, null, null, []];

  const rows = (assets?.data ?? []) as AssetRecord[];
  const serviceRows = (services?.data ?? []) as ServiceRecord[];
  const dueRows = (due?.data ?? []) as MaintenanceDueRecord[];
  const failed = [assets, services, items, due].some(
    (r) => r && (r.error || r.count !== r.data?.length),
  );

  const vehicleCount = rows.filter(
    (a) => a.asset_type === "car" || a.asset_type === "motorcycle",
  ).length;
  const activeWarrantyOrDocCount = rows.filter((a) =>
    [a.warranty_until, a.road_tax_until, a.insurance_until].some(
      (dt) => dt !== null && daysBetween(today, dt) >= 0,
    ),
  ).length;

  // Compute specific top attention item for the 3rd amber KPI card (matching preview)
  type UrgentItem = { title: string; subtitle: string; days: number };
  const urgents: UrgentItem[] = [];
  const assetById = new Map(rows.map((a) => [a.id, a]));

  for (const s of serviceRows) {
    if (!s.transaction_id && !s.is_historical && Number(s.invoice_total_sen) > 0) {
      const a = assetById.get(s.asset_id);
      urgents.push({
        title: "Invois Servis Belum Bayar",
        subtitle: `${a?.name ?? "Aset"} · ${s.merchant || s.serviced_on}`,
        days: -999,
      });
    }
  }
  for (const d of dueRows) {
    if (d.next_due_on) {
      const diff = daysBetween(today, d.next_due_on);
      if (diff <= 30) {
        const a = assetById.get(d.asset_id);
        urgents.push({
          title: d.next_due_km ? `${d.name} (${d.next_due_km.toLocaleString("ms-MY")} km)` : d.name,
          subtitle: `${a?.name ?? "Aset"} · ${diff < 0 ? `lewat ${Math.abs(diff)} hari` : `${diff} hari lagi`}`,
          days: diff,
        });
      }
    }
  }
  for (const a of rows) {
    const checks: Array<[string, string | null]> = [
      ["Roadtax Tamat", a.road_tax_until],
      ["Takaful Tamat", a.insurance_until],
      ["Waranti Tamat", a.warranty_until],
    ];
    for (const [label, dt] of checks) {
      if (!dt) continue;
      const diff = daysBetween(today, dt);
      if (diff <= 30) {
        urgents.push({
          title: label,
          subtitle: `${a.name} · ${diff < 0 ? `lewat ${Math.abs(diff)} hari` : `${diff} hari lagi`}`,
          days: diff,
        });
      }
    }
  }
  urgents.sort((a, b) => a.days - b.days);
  const topUrgent = urgents[0] ?? null;

  return (
    <main className="zaimu-module">
      <HeaderActionDrawer
        eyebrow="Inventori & Penyelenggaraan"
        title="Aset & Servis"
        subtitle="Pantau servis kenderaan, roadtax, takaful serta tempoh waranti peralatan elektronik rumah."
        actionLabel="Daftar Aset"
        drawerTitle="Daftar Aset Keluarga Baharu"
        drawerHint="Medan borang bertukar pintar mengikut jenis aset (Kenderaan vs Elektronik/Waranti)."
      >
        <AssetCreateForm requestId={randomUUID()} createAction={createAsset} />
      </HeaderActionDrawer>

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
          {/* 3 Asset Status KPIs */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="zaimu-card flex items-center justify-between gap-3 p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Aset Berdaftar
                </p>
                <p className="zaimu-money mt-1 text-xl font-extrabold text-slate-900">
                  {rows.length} aset
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {vehicleCount} kenderaan · {rows.length - vehicleCount} elektronik/gajet
                </p>
              </div>
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="14" rx="2" />
                  <path d="M8 21h8M12 18v3" />
                </svg>
              </span>
            </div>

            <div className="zaimu-card flex items-center justify-between gap-3 p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Waranti Aktif
                </p>
                <p className="zaimu-money mt-1 text-xl font-extrabold text-emerald-700">
                  {activeWarrantyOrDocCount} aktif
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Resit, roadtax &amp; waranti sah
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
              className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${
                topUrgent
                  ? "border-amber-200/80 bg-amber-50/55"
                  : "border-blue-200/70 bg-gradient-to-br from-[#f0f6ff] to-[#e6f0ff]"
              }`}
            >
              <div className="min-w-0">
                <p
                  className={`text-[11px] font-semibold uppercase tracking-wide ${
                    topUrgent ? "text-amber-800" : "text-blue-900/70"
                  }`}
                >
                  Perlu Perhatian
                </p>
                <p
                  className={`mt-1 truncate text-base font-extrabold ${
                    topUrgent ? "text-amber-950" : "text-blue-950"
                  }`}
                >
                  {topUrgent ? topUrgent.title : "Semua terkawal"}
                </p>
                <p
                  className={`mt-0.5 truncate text-xs ${
                    topUrgent ? "text-amber-800" : "text-blue-800/80"
                  }`}
                >
                  {topUrgent ? topUrgent.subtitle : "Tiada servis atau tamat tempoh terdekat"}
                </p>
              </div>
              <span
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  topUrgent ? "bg-amber-100 text-amber-700" : "bg-white/80 text-blue-700"
                }`}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
              </span>
            </div>
          </section>

          <AssetCardDeck
            assets={rows}
            dueList={dueRows}
            services={serviceRows}
            items={(items?.data ?? []) as ServiceItemRecord[]}
            actors={actors}
            today={today}
            recordServiceAction={recordService}
            payServiceAction={payService}
            updateServiceMetaAction={updateServiceMeta}
            updateAssetMetaAction={updateAssetMeta}
          />
        </>
      )}
    </main>
  );
}
