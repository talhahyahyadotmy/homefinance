import { randomUUID } from "node:crypto";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { ModernSelect } from "../custom-select";
import { ModernDatePicker } from "../modern-date-picker";
import { uatContext } from "../../../lib/uat-context";
import { createAsset, recordService, payService } from "./actions";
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
        subtitle="Pantau cukai jalan, insurans, waranti & rekod penyelenggaraan dalam satu tempat"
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
            <summary className="text-sm font-bold text-slate-900">+ Daftar aset baharu</summary>
            <form action={createAsset} className="mt-3 max-w-2xl space-y-3 text-xs">
              <input type="hidden" name="request" value={randomUUID()} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 font-medium text-slate-700">
                  Nama aset
                  <input name="name" required maxLength={120} placeholder="Contoh: Perodua Myvi 1.5 AV" className="w-full" />
                </label>
                <div className="space-y-1 font-medium text-slate-700">
                  <span>Jenis aset</span>
                  <ModernSelect
                    name="type"
                    defaultValue="car"
                    ariaLabel="Pilih jenis aset"
                    options={[
                      { value: "car", label: "Kereta" },
                      { value: "motorcycle", label: "Motosikal" },
                      { value: "air_conditioner", label: "Penyaman udara" },
                      { value: "appliance", label: "Peralatan rumah" },
                      { value: "property", label: "Hartanah" },
                      { value: "other", label: "Lain-lain" },
                    ]}
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block space-y-1 font-medium text-slate-700">
                  Odometer (km)
                  <input name="km" type="number" min={0} max={10000000} placeholder="Pilihan" className="w-full" />
                </label>
                <div className="space-y-1 font-medium text-slate-700">
                  <span>Tamat cukai jalan</span>
                  <ModernDatePicker name="road" placeholder="Pilih tarikh" ariaLabel="Tarikh tamat cukai jalan" />
                </div>
                <div className="space-y-1 font-medium text-slate-700">
                  <span>Tamat insurans</span>
                  <ModernDatePicker name="insurance" placeholder="Pilih tarikh" ariaLabel="Tarikh tamat insurans" />
                </div>
                <div className="space-y-1 font-medium text-slate-700">
                  <span>Tamat waranti</span>
                  <ModernDatePicker name="warranty" placeholder="Pilih tarikh" ariaLabel="Tarikh tamat waranti" />
                </div>
              </div>
              <button type="submit" className="zaimu-action">
                Simpan aset
              </button>
            </form>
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
