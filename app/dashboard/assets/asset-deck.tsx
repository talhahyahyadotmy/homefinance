"use client";

import { useState } from "react";
import { IslamicCornerOrnament } from "../islamic-motifs";
import { ModernDatePicker } from "../modern-date-picker";
import ServiceItems from "./service-items";

export type AssetRecord = {
  id: string;
  name: string;
  asset_type: string;
  odometer_km: number | null;
  road_tax_until: string | null;
  insurance_until: string | null;
  warranty_until: string | null;
};

export type MaintenanceDueRecord = {
  asset_id: string;
  name: string;
  next_due_on: string | null;
  next_due_km: number | null;
};

export type ServiceRecord = {
  id: string;
  asset_id: string;
  serviced_on: string;
  odometer_km: number | null;
  merchant: string | null;
  invoice_total_sen: number | string;
  transaction_id: string | null;
};

export type ServiceItemRecord = {
  id: string;
  service_id: string;
  name: string;
  quantity: number;
  amount_sen: number | string;
};

const TYPE_META: Record<string, { label: string; icon: string }> = {
  car: { label: "Kereta", icon: "M3 15l2-7h14l2 7v5h-3v-3H6v3H3z M7 14h2 M15 14h2" },
  motorcycle: { label: "Motosikal", icon: "M5 17a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19 17a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M8 14h6l2-5h-3" },
  air_conditioner: { label: "Penyaman Udara", icon: "M3 7h18v7H3z M6 17c0 1.5 1 2 1 3 M12 17c0 1.5 1 2 1 3 M18 17c0 1.5 1 2 1 3" },
  appliance: { label: "Peralatan Rumah", icon: "M5 3h14v18H5z M9 7h6 M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" },
  property: { label: "Hartanah", icon: "M3 10l9-7 9 7v10H3z M9 20v-7h6v7" },
  other: { label: "Aset Lain", icon: "M4 6h16v12H4z M8 10h8 M8 14h5" },
};

function money(v: unknown): string {
  return new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(Number(v) / 100);
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T00:00:00Z`).getTime();
  const b = new Date(`${toIso}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}

function expiryMeta(dateStr: string | null, today: string) {
  if (!dateStr) return { text: "Tiada rekod", badge: "bg-slate-100 text-slate-600 border-slate-200" };
  const diff = daysBetween(today, dateStr);
  if (diff < 0) return { text: `Tamat ${Math.abs(diff)} hari lalu`, badge: "bg-rose-50 text-rose-700 border-rose-200" };
  if (diff <= 30) return { text: `${diff} hari lagi`, badge: "bg-amber-50 text-amber-800 border-amber-200" };
  return { text: `Aktif (${diff} hari lagi)`, badge: "bg-emerald-50 text-emerald-700 border-emerald-200" };
}

export function AssetCardDeck({
  assets,
  dueList,
  services,
  items,
  today,
  recordServiceAction,
  payServiceAction,
}: {
  assets: AssetRecord[];
  dueList: MaintenanceDueRecord[];
  services: ServiceRecord[];
  items: ServiceItemRecord[];
  today: string;
  recordServiceAction: (formData: FormData) => void | Promise<void>;
  payServiceAction: (formData: FormData) => void | Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<string>(assets[0]?.id ?? "");
  const [showServiceForm, setShowServiceForm] = useState(false);
  const [reqKey, setReqKey] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : "00000000-0000-4000-8000-000000000001",
  );

  const active = assets.find((a) => a.id === selectedId) ?? assets[0] ?? null;

  if (!active) {
    return (
      <div className="zaimu-card p-8 text-center space-y-2">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="m9 12 2 2 4-4" />
          </svg>
        </div>
        <p className="text-sm font-bold text-slate-800">Belum ada aset keluarga didaftarkan.</p>
        <p className="text-xs text-slate-500">
          Klik <strong>+ Daftar Aset</strong> di penjuru atas untuk menambah kereta, peti sejuk, penyaman udara atau gajet.
        </p>
      </div>
    );
  }

  const activeDue = dueList.filter(
    (d) => d.asset_id === active.id && (d.next_due_on || d.next_due_km !== null),
  );
  const activeServices = services.filter((s) => s.asset_id === active.id);
  const activeMeta = TYPE_META[active.asset_type] ?? TYPE_META.other;
  const isVehicle = active.asset_type === "car" || active.asset_type === "motorcycle";

  const renewalCards = isVehicle
    ? ([
        ["Cukai Jalan (Road Tax)", active.road_tax_until],
        ["Insurans / Takaful", active.insurance_until],
        ["Waranti Pengeluar", active.warranty_until],
      ] as const)
    : ([["Waranti Pengeluar", active.warranty_until]] as const);

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left 5 cols: Master Selectable Asset Cards with signature deep-navy active highlight */}
      <div className="space-y-3 lg:col-span-5" role="tablist" aria-label="Senarai aset keluarga">
        {assets.map((asset) => {
          const selected = asset.id === active.id;
          const meta = TYPE_META[asset.asset_type] ?? TYPE_META.other;
          const assetServices = services.filter((s) => s.asset_id === asset.id);
          const unpaidCount = assetServices.filter(
            (s) => !s.transaction_id && Number(s.invoice_total_sen) > 0,
          ).length;
          const soonestExpiry =
            [asset.road_tax_until, asset.insurance_until, asset.warranty_until]
              .filter((d): d is string => Boolean(d))
              .sort()[0] ?? null;
          const exp = expiryMeta(soonestExpiry, today);

          return (
            <button
              key={asset.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setSelectedId(asset.id);
                setShowServiceForm(false);
                if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
                  setReqKey(crypto.randomUUID());
                }
              }}
              className={`relative w-full overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 ${
                selected
                  ? "border-[#1e3a5f] bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] text-white shadow-lg -translate-y-0.5"
                  : "border-slate-200/80 bg-white text-slate-900 hover:border-blue-300 hover:bg-slate-50/70 hover:shadow-sm"
              }`}
            >
              {selected && (
                <IslamicCornerOrnament className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 opacity-80" />
              )}

              <div className="relative z-10 flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      selected ? "bg-white/15 text-white" : "bg-blue-50 text-blue-700"
                    }`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="18"
                      height="18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d={meta.icon} />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wide ${
                        selected ? "text-blue-200" : "text-blue-700"
                      }`}
                    >
                      {meta.label}
                    </span>
                    <h3
                      className={`mt-0.5 truncate text-sm font-bold ${
                        selected ? "text-white" : "text-slate-900"
                      }`}
                    >
                      {asset.name}
                    </h3>
                    <p
                      className={`mt-0.5 text-xs ${
                        selected ? "text-blue-100/90" : "text-slate-500"
                      }`}
                    >
                      {asset.odometer_km !== null
                        ? `${asset.odometer_km.toLocaleString("ms-MY")} km`
                        : `${assetServices.length} rekod servis`}
                    </p>
                  </div>
                </div>
                <svg
                  viewBox="0 0 20 20"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className={`mt-1 shrink-0 ${selected ? "text-white" : "text-slate-300"}`}
                  aria-hidden="true"
                >
                  <path d="m7 4 6 6-6 6" />
                </svg>
              </div>

              <div
                className={`relative z-10 mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 ${
                  selected ? "border-white/15" : "border-slate-100"
                }`}
              >
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    unpaidCount > 0
                      ? "border-rose-400/50 bg-rose-500 text-white"
                      : selected
                        ? "border-white/20 bg-white/15 text-white"
                        : exp.badge
                  }`}
                >
                  {unpaidCount > 0 ? `${unpaidCount} invois belum bayar` : exp.text}
                </span>
                <span className={`text-[11px] font-medium ${selected ? "text-blue-100" : "text-slate-400"}`}>
                  {assetServices.length} rekod
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Right 7 cols: Asset Detail + Top-Right Navy "+ Rekod Servis" Button + Vertical Service Timeline */}
      <article key={active.id} className="zaimu-slot-panel zaimu-card space-y-5 p-4 sm:p-6 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <span className="inline-flex rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
              {activeMeta.label}
            </span>
            <h2 className="mt-1.5 text-lg font-extrabold tracking-tight text-slate-900">
              {active.name}
            </h2>
            {isVehicle && (
              <p className="mt-0.5 text-xs text-slate-500">
                Odometer terkini:{" "}
                <strong className="text-slate-800">
                  {active.odometer_km !== null
                    ? `${active.odometer_km.toLocaleString("ms-MY")} km`
                    : "Tiada rekod km"}
                </strong>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowServiceForm((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1e3a5f] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-600"
          >
            <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              {showServiceForm ? <path d="M5 10h10" /> : <path d="M10 4v12M4 10h12" />}
            </svg>
            <span>{showServiceForm ? "Tutup Borang" : "Rekod Servis"}</span>
          </button>
        </div>

        {/* Inline Slide-Down Record Service Form */}
        {showServiceForm && (
          <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#1e3a5f]">
                Rekod servis baharu untuk {active.name}
              </p>
              <button
                type="button"
                onClick={() => setShowServiceForm(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Tutup
              </button>
            </div>
            <form action={recordServiceAction} className="max-w-xl space-y-3 text-xs">
              <input type="hidden" name="request" value={reqKey} />
              <input type="hidden" name="asset" value={active.id} />
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <span>Tarikh servis</span>
                  <ModernDatePicker name="date" defaultValue={today} max={today} required ariaLabel="Tarikh servis" />
                </div>
                {isVehicle && (
                  <label className="block space-y-1">
                    Mileage semasa servis (km)
                    <input type="number" name="km" min={0} max={10000000} placeholder="Contoh: 65000" className="w-full" />
                  </label>
                )}
              </div>
              <label className="block space-y-1">
                Bengkel / pusat servis / pembekal
                <input name="merchant" maxLength={120} placeholder="Contoh: Perodua Service / Samsung Malaysia" className="w-full" />
              </label>
              <ServiceItems />
              <button type="submit" className="zaimu-action">
                Simpan rekod servis
              </button>
            </form>
          </section>
        )}

        {/* Renewal / Warranty Countdown Cards */}
        <div className={`grid gap-3 ${isVehicle ? "sm:grid-cols-3" : "sm:grid-cols-1"}`}>
          {renewalCards.map(([label, dt]) => {
            const st = expiryMeta(dt, today);
            return (
              <div
                key={label}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {label}
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">{dt ?? "—"}</p>
                <span className={`mt-1.5 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${st.badge}`}>
                  {st.text}
                </span>
              </div>
            );
          })}
        </div>

        {/* Next Scheduled Maintenance */}
        {activeDue.length > 0 && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Jadual Servis Seterusnya
            </h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {activeDue.map((d) => (
                <div
                  key={d.name}
                  className="flex items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/45 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-semibold text-slate-900">{d.name}</span>
                  <span className="shrink-0 font-semibold text-blue-800">
                    {d.next_due_on ?? "—"}
                    {d.next_due_km !== null ? ` · ${d.next_due_km.toLocaleString("ms-MY")} km` : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Vertical Service Timeline */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Garis Masa Servis &amp; Invois
          </h3>
          {activeServices.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
              Belum ada sejarah servis bagi aset ini.
            </p>
          ) : (
            <div className="relative pl-5 space-y-3 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-blue-100">
              {activeServices.map((s) => {
                const serviceItems = items.filter((i) => i.service_id === s.id);
                const unpaid = !s.transaction_id && Number(s.invoice_total_sen) > 0;
                return (
                  <div
                    key={s.id}
                    className="relative rounded-xl border border-slate-200/80 bg-white p-3.5 transition hover:border-blue-200 hover:bg-slate-50/50"
                  >
                    <span className="absolute -left-[21px] top-4 h-3 w-3 rounded-full border-2 border-white bg-blue-600 shadow-2xs" />
                    <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
                      <div>
                        <p className="text-[11px] font-semibold text-blue-700">
                          {s.serviced_on}
                          {s.odometer_km !== null ? ` · ${s.odometer_km.toLocaleString("ms-MY")} km` : ""}
                        </p>
                        <p className="mt-0.5 font-bold text-slate-900">
                          {s.merchant || "Servis berkala"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="zaimu-money font-bold text-slate-900">
                          {money(s.invoice_total_sen)}
                        </p>
                        <span
                          className="zaimu-status mt-1"
                          data-kind={s.transaction_id ? "paid" : unpaid ? "unpaid" : "neutral"}
                        >
                          {s.transaction_id
                            ? "Sudah dibayar"
                            : unpaid
                              ? "Belum dibayar"
                              : "Tanpa kos"}
                        </span>
                      </div>
                    </div>

                    {serviceItems.length > 0 && (
                      <ul className="mt-2.5 space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-600">
                        {serviceItems.map((i) => (
                          <li key={i.id} className="flex justify-between gap-2">
                            <span>{i.name} × {i.quantity}</span>
                            <span className="zaimu-money font-medium text-slate-800">{money(i.amount_sen)}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {unpaid && (
                      <details className="mt-3 border-t border-slate-100 pt-2.5">
                        <summary className="cursor-pointer text-xs font-semibold text-blue-700">
                          Rekod bayaran penuh invois ini
                        </summary>
                        <form action={payServiceAction} className="mt-2.5 max-w-md space-y-2.5 text-xs">
                          <input type="hidden" name="request" value={reqKey} />
                          <input type="hidden" name="service" value={s.id} />
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <div className="space-y-1">
                              <span>Tarikh bayar</span>
                              <ModernDatePicker name="date" min={s.serviced_on} max={today} defaultValue={today} required ariaLabel="Tarikh bayar invois" />
                            </div>
                            <label className="block space-y-1">
                              Dana peribadi RM (baki dana bersama)
                              <input name="personal" inputMode="decimal" defaultValue="0" required className="w-full" />
                            </label>
                          </div>
                          <button type="submit" className="zaimu-action">
                            Sahkan bayaran invois
                          </button>
                        </form>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </article>
    </section>
  );
}
