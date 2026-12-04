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
  const failed = [assets, services, items, due].some(
    (r) => r && (r.error || r.count !== r.data?.length),
  );

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Aset & Servis Keluarga"
        subtitle="Pantau peralatan elektronik, waranti, cukai jalan, insurans & rekod servis dalam satu tempat"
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
          <details className="zaimu-card p-4">
            <summary className="text-sm font-bold text-slate-900">+ Daftar aset / peralatan baharu</summary>
            <AssetCreateForm requestId={randomUUID()} createAction={createAsset} />
          </details>

          <AssetCardDeck
            assets={rows}
            dueList={(due?.data ?? []) as MaintenanceDueRecord[]}
            services={(services?.data ?? []) as ServiceRecord[]}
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
