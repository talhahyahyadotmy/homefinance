"use client";

import { useRef, useState } from "react";
import type { ActorProfile } from "../../../lib/household-actors";
import { emitActionToast } from "../action-toast";
import { ActorBadge } from "../actor-badge";
import { IslamicCornerOrnament } from "../islamic-motifs";
import { ModernDatePicker } from "../modern-date-picker";
import { parseServiceReceiptPdfAction } from "./actions";
import ServiceItems, { type ServiceItemPrefill } from "./service-items";

export type AssetRecord = {
  id: string;
  name: string;
  asset_type: string;
  odometer_km: number | null;
  road_tax_until: string | null;
  insurance_until: string | null;
  warranty_until: string | null;
  serial_no?: string | null;
  plate_no?: string | null;
  merchant?: string | null;
  purchase_price_sen?: number | string | null;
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
  is_historical?: boolean | null;
  created_by?: string | null;
};

export type ServiceItemRecord = {
  id: string;
  service_id: string;
  name: string;
  quantity: number;
  amount_sen: number | string;
};

const TYPE_META: Record<string, { label: string; icon: string }> = {
  car: { label: "Kenderaan", icon: "M3 15l2-7h14l2 7v5h-3v-3H6v3H3z M7 14h2 M15 14h2" },
  motorcycle: { label: "Motosikal", icon: "M5 17a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19 17a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M8 14h6l2-5h-3" },
  air_conditioner: { label: "Elektronik Rumah", icon: "M3 7h18v7H3z M6 17c0 1.5 1 2 1 3 M12 17c0 1.5 1 2 1 3 M18 17c0 1.5 1 2 1 3" },
  appliance: { label: "Elektronik Rumah", icon: "M5 3h14v18H5z M9 7h6 M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" },
  gadget: { label: "Gajet", icon: "M4 5h16v11H4z M2 19h20" },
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

function expiryMeta(dateStr: string | null, today: string, prefix = "Aktif") {
  if (!dateStr) {
    return {
      text: "Tiada rekod tarikh",
      badge: "bg-slate-100 text-slate-600 border-slate-200",
    };
  }
  const diff = daysBetween(today, dateStr);
  if (diff < 0) {
    return {
      text: `Tamat ${Math.abs(diff)} hari lalu`,
      badge: "bg-rose-50 text-rose-700 border-rose-200",
    };
  }
  if (diff <= 30) {
    return {
      text: `Hampir tamat · ${diff} hari lagi`,
      badge: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  return {
    text: `${prefix} · ${diff} hari lagi`,
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
}

function resolveActor(
  actors: readonly ActorProfile[],
  userId: string | null | undefined,
): { name: string; variant: "primary" | "partner" } | null {
  if (!userId) return null;
  const found = actors.find((a) => a.userId === userId);
  if (!found) return null;
  return { name: found.name, variant: found.isPrimary ? "primary" : "partner" };
}

export function AssetCardDeck({
  assets,
  dueList,
  services,
  items,
  actors = [],
  today,
  recordServiceAction,
  payServiceAction,
  updateServiceMetaAction,
  updateAssetMetaAction,
}: {
  assets: AssetRecord[];
  dueList: MaintenanceDueRecord[];
  services: ServiceRecord[];
  items: ServiceItemRecord[];
  actors?: ActorProfile[];
  today: string;
  recordServiceAction: (formData: FormData) => void | Promise<void>;
  payServiceAction: (formData: FormData) => void | Promise<void>;
  updateServiceMetaAction?: (formData: FormData) => void | Promise<void>;
  updateAssetMetaAction?: (formData: FormData) => void | Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<string>(assets[0]?.id ?? "");
  const [showServiceForm, setShowServiceForm] = useState(false);
  const [showEditAsset, setShowEditAsset] = useState(false);
  const [reqKey, setReqKey] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : "00000000-0000-4000-8000-000000000001",
  );
  const [serviceDate, setServiceDate] = useState(today);
  const [serviceMerchant, setServiceMerchant] = useState("");
  const [serviceKm, setServiceKm] = useState("");
  const [prefillItems, setPrefillItems] = useState<ServiceItemPrefill[] | undefined>(undefined);
  const [pdfFillVersion, setPdfFillVersion] = useState(0);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfNote, setPdfNote] = useState<string | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  async function handleServicePdfChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfBusy(true);
    setPdfNote(null);
    try {
      const fd = new FormData();
      fd.append("pdf", file);
      const res = await parseServiceReceiptPdfAction(fd);
      if (!res.ok) {
        setPdfNote(res.message);
        emitActionToast("error", "PDF servis tidak dapat dibaca", res.message);
        return;
      }
      if (res.serviceDate && res.serviceDate <= today) setServiceDate(res.serviceDate);
      if (res.merchant) setServiceMerchant(res.merchant);
      if (res.odometerKm !== null && res.odometerKm !== undefined) {
        setServiceKm(String(res.odometerKm));
      }
      if (res.items && res.items.length > 0) {
        setPrefillItems(res.items);
      }
      setPdfFillVersion((v) => v + 1);
      setPdfNote(res.message);
      emitActionToast("success", "PDF Servis Dibaca", res.message);
    } finally {
      setPdfBusy(false);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  }

  const active = assets.find((a) => a.id === selectedId) ?? assets[0] ?? null;

  if (!active) {
    return (
      <div className="zaimu-card space-y-2 p-8 text-center">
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

  const activePrice =
    active.purchase_price_sen !== null &&
    active.purchase_price_sen !== undefined &&
    Number(active.purchase_price_sen) > 0
      ? money(active.purchase_price_sen)
      : null;

  const purchaseSubtitle = active.merchant
    ? `${active.merchant}${activePrice ? ` · ${activePrice}` : ""}`
    : isVehicle
      ? active.odometer_km !== null
        ? `Odometer terkini: ${active.odometer_km.toLocaleString("ms-MY")} km`
        : "Kenderaan berdaftar"
      : activePrice
        ? `Harga belian: ${activePrice}`
        : "Inventori rumah & waranti keluarga";

  const refSummary = isVehicle
    ? [
        active.plate_no || null,
        active.odometer_km !== null ? `${active.odometer_km.toLocaleString("ms-MY")} km` : null,
      ]
        .filter(Boolean)
        .join(" · ") || "Tiada rekod plat / km"
    : active.serial_no
      ? `No. Siri: ${active.serial_no}`
      : active.merchant
        ? `${active.merchant}${activePrice ? ` · ${activePrice}` : ""}`
        : "Resit & waranti digital";

  const statusHeading = isVehicle ? "Roadtax & Takaful" : "Status Waranti";
  const vehicleDocSummary = (() => {
    const parts: string[] = [];
    if (active.road_tax_until) parts.push(`Roadtax: ${active.road_tax_until}`);
    if (active.insurance_until) parts.push(`Takaful: ${active.insurance_until}`);
    if (active.warranty_until) parts.push(`Waranti: ${active.warranty_until}`);
    return parts.length > 0 ? parts.join(" · ") : "Belum direkodkan";
  })();
  const docPrimaryDate = isVehicle
    ? [active.road_tax_until, active.insurance_until, active.warranty_until]
        .filter((d): d is string => Boolean(d))
        .sort()[0] ?? null
    : active.warranty_until;
  const docMeta = expiryMeta(docPrimaryDate, today, isVehicle ? "Sah" : "Waranti aktif");

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left 5 cols: Asset Selector Cards (horizontal snap carousel on mobile; KEEPS deep-navy gradient + Islamic motif) */}
      <div
        className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1 lg:block lg:space-y-3 lg:overflow-visible lg:col-span-5"
        role="tablist"
        aria-label="Senarai aset keluarga"
      >
        {assets.map((asset) => {
          const selected = asset.id === active.id;
          const meta = TYPE_META[asset.asset_type] ?? TYPE_META.other;
          const isAssetVehicle = asset.asset_type === "car" || asset.asset_type === "motorcycle";
          const assetServices = services.filter((s) => s.asset_id === asset.id);
          const unpaidCount = assetServices.filter(
            (s) => !s.transaction_id && !s.is_historical && Number(s.invoice_total_sen) > 0,
          ).length;
          const soonestExpiry =
            [asset.road_tax_until, asset.insurance_until, asset.warranty_until]
              .filter((d): d is string => Boolean(d))
              .sort()[0] ?? null;
          const exp = expiryMeta(soonestExpiry, today, isAssetVehicle ? "Aktif" : "Waranti aktif");

          const cardSubline = isAssetVehicle
            ? [
                asset.plate_no || null,
                asset.odometer_km !== null ? `${asset.odometer_km.toLocaleString("ms-MY")} km` : null,
              ]
                .filter(Boolean)
                .join(" · ") || "Kenderaan berdaftar"
            : asset.serial_no
              ? `No. Siri: ${asset.serial_no}`
              : asset.merchant || "Peralatan berdaftar";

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
              className={`relative w-64 shrink-0 snap-start lg:w-full overflow-hidden rounded-2xl border p-3.5 sm:p-4 text-left transition-all duration-200 ${
                selected
                  ? "border-[#1e3a5f] bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] text-white shadow-md lg:shadow-lg lg:-translate-y-0.5"
                  : "border-slate-200/80 bg-white text-slate-900 hover:border-blue-300 hover:bg-slate-50/70 hover:shadow-sm"
              }`}
            >
              {selected && (
                <IslamicCornerOrnament className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 opacity-80" />
              )}

              <div className="relative z-10 flex items-start justify-between gap-2.5">
                <div className="flex min-w-0 items-start gap-3">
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
                      className={`mt-0.5 truncate text-xs ${
                        selected ? "text-blue-100/90" : "text-slate-500"
                      }`}
                    >
                      {cardSubline}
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
                className={`relative z-10 mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 ${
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

      {/* Right 7 cols: Asset Detail + "+ Rekod Servis" Button + 2 Info Boxes + Timeline */}
      <article key={active.id} className="zaimu-slot-panel zaimu-card space-y-5 p-4 sm:p-6 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="min-w-0">
            <span className="inline-flex rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
              {activeMeta.label}
            </span>
            <h2 className="mt-1.5 text-lg font-extrabold tracking-tight text-slate-900">
              {active.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">{purchaseSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {updateAssetMetaAction && (
              <button
                type="button"
                onClick={() => {
                  setShowEditAsset((v) => !v);
                  setShowServiceForm(false);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-800"
              >
                <span>{showEditAsset ? "Tutup Sunting" : "Sunting Aset"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowServiceForm((v) => !v);
                setShowEditAsset(false);
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1e3a5f] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-600"
            >
              <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                {showServiceForm ? <path d="M5 10h10" /> : <path d="M10 4v12M4 10h12" />}
              </svg>
              <span>{showServiceForm ? "Tutup Borang" : "Rekod Servis"}</span>
            </button>
          </div>
        </div>

        {/* Inline Edit Asset Metadata Form (Roadtax, Takaful, Waranti, Plat, Mileage) */}
        {showEditAsset && updateAssetMetaAction && (
          <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900">
                Sunting Maklumat Aset
              </p>
              <span className="text-[11px] text-slate-500">
                Kemas kini tarikh Roadtax, Takaful, Waranti atau mileage
              </span>
            </div>
            <form
              key={`edit-asset-${active.id}`}
              action={updateAssetMetaAction}
              className="space-y-3 text-xs"
            >
              <input type="hidden" name="asset" value={active.id} />
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="block space-y-1 font-semibold text-slate-700">
                  <span>Nama Aset</span>
                  <input
                    name="name"
                    defaultValue={active.name}
                    required
                    maxLength={120}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                  />
                </label>
                <label className="block space-y-1 font-semibold text-slate-700">
                  <span>Penjual / Pusat Servis</span>
                  <input
                    name="merchant"
                    defaultValue={active.merchant ?? ""}
                    maxLength={120}
                    placeholder="cth: Perodua Sale Kluang"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                  />
                </label>
              </div>

              {isVehicle ? (
                <>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="block space-y-1 font-semibold text-slate-700">
                      <span>No. Plat</span>
                      <input
                        name="plate_no"
                        defaultValue={active.plate_no ?? ""}
                        maxLength={40}
                        placeholder="cth: JUK 7156"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                      />
                    </label>
                    <label className="block space-y-1 font-semibold text-slate-700">
                      <span>Mileage Semasa (km)</span>
                      <input
                        type="number"
                        name="km"
                        defaultValue={active.odometer_km !== null ? String(active.odometer_km) : ""}
                        min={0}
                        max={10000000}
                        placeholder="cth: 114540"
                        className="zaimu-money w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1 font-semibold text-slate-700">
                      <span>Due Date Roadtax</span>
                      <ModernDatePicker
                        name="road"
                        defaultValue={active.road_tax_until ?? ""}
                        placeholder="Pilih tarikh"
                        ariaLabel="Due Date roadtax"
                      />
                    </div>
                    <div className="space-y-1 font-semibold text-slate-700">
                      <span>Due Date Takaful</span>
                      <ModernDatePicker
                        name="insurance"
                        defaultValue={active.insurance_until ?? ""}
                        placeholder="Pilih tarikh"
                        ariaLabel="Due Date takaful"
                      />
                    </div>
                  </div>
                  <input type="hidden" name="warranty" value={active.warranty_until ?? ""} />
                  <input type="hidden" name="serial_no" value={active.serial_no ?? ""} />
                </>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block space-y-1 font-semibold text-slate-700">
                    <span>No. Siri / Model</span>
                    <input
                      name="serial_no"
                      defaultValue={active.serial_no ?? ""}
                      maxLength={120}
                      placeholder="cth: SM-510RT-8821"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                    />
                  </label>
                  <div className="space-y-1 font-semibold text-slate-700">
                    <span>Due Date Waranti</span>
                    <ModernDatePicker
                      name="warranty"
                      defaultValue={active.warranty_until ?? ""}
                      placeholder="Pilih tarikh"
                      ariaLabel="Due Date waranti"
                    />
                  </div>
                  <input type="hidden" name="road" value={active.road_tax_until ?? ""} />
                  <input type="hidden" name="insurance" value={active.insurance_until ?? ""} />
                  <input type="hidden" name="plate_no" value={active.plate_no ?? ""} />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowEditAsset(false)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#1e3a5f] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-600"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Inline Quick Record Service Form (Compact Preview Layout) */}
        {showServiceForm && (
          <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-3">
            {/* One-time PDF Invoice/Receipt Auto-Fill Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200/80 bg-white/90 px-3 py-2.5 text-xs">
              <div className="min-w-0">
                <p className="font-bold text-slate-800">Auto-Isi daripada PDF Invois / Resit Servis</p>
                <p className="text-[11px] text-slate-500">
                  Muat naik PDF bengkel (Perodua, Proton, Honda, aircond dll.) — Zaimu baca tarikh, bengkel, km &amp; item secara automatik (RM0).
                </p>
                {pdfNote && (
                  <p className="mt-1 text-[11px] font-semibold text-blue-700">{pdfNote}</p>
                )}
              </div>
              <div className="shrink-0">
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleServicePdfChange}
                  className="hidden"
                  aria-label="Muat naik PDF invois servis"
                />
                <button
                  type="button"
                  disabled={pdfBusy}
                  onClick={() => pdfInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-blue-800 transition hover:bg-blue-100 disabled:opacity-50"
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" strokeLinecap="round" strokeLinejoin="round" />
                    <polyline points="17 8 12 3 7 8" strokeLinecap="round" strokeLinejoin="round" />
                    <line x1="12" y1="3" x2="12" y2="15" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>{pdfBusy ? "Membaca PDF..." : "Muat Naik PDF"}</span>
                </button>
              </div>
            </div>

            <form action={recordServiceAction} className="space-y-3 text-xs">
              <input type="hidden" name="request" value={reqKey} />
              <input type="hidden" name="asset" value={active.id} />

              <div className="space-y-2.5">
                <label className="block space-y-1 font-semibold text-slate-700">
                  <span>Bengkel / Pusat Servis</span>
                  <input
                    name="merchant"
                    value={serviceMerchant}
                    onChange={(e) => setServiceMerchant(e.target.value)}
                    maxLength={120}
                    placeholder={isVehicle ? "cth: Perodua Subang Jaya / ServAuto" : "cth: Samsung Malaysia"}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                  />
                </label>

                <div className={`grid gap-2.5 ${isVehicle ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                  <div className="space-y-1 font-semibold text-slate-700">
                    <span>Tarikh Servis</span>
                    <ModernDatePicker
                      key={`svc-date-${pdfFillVersion}`}
                      name="date"
                      defaultValue={serviceDate}
                      onValueChange={setServiceDate}
                      max={today}
                      required
                      ariaLabel="Tarikh servis"
                    />
                  </div>
                  {isVehicle && (
                    <label className="block space-y-1 font-semibold text-slate-700">
                      <span>Mileage Semasa (km)</span>
                      <input
                        type="number"
                        name="km"
                        value={serviceKm}
                        onChange={(e) => setServiceKm(e.target.value)}
                        min={0}
                        max={10000000}
                        placeholder="cth: 114540 (pilihan)"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs zaimu-money"
                      />
                    </label>
                  )}
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200/90 bg-white px-3 py-2.5 text-xs">
                <input
                  type="checkbox"
                  name="is_historical"
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#1e3a5f]"
                />
                <span className="leading-snug text-slate-700">
                  <strong className="font-semibold text-slate-900">Rekod sejarah lama sahaja</strong>{" "}
                  <span className="text-slate-500">
                    — simpan dalam garis masa &amp; jumlah kos selenggara tanpa jadi status Belum Bayar atau masuk Perbelanjaan.
                  </span>
                </span>
              </label>

              <ServiceItems
                key={`svc-items-${pdfFillVersion}`}
                isVehicle={isVehicle}
                prefillItems={prefillItems}
                prefillKey={pdfFillVersion}
              />

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowServiceForm(false)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#1e3a5f] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-600"
                >
                  Simpan Rekod
                </button>
              </div>
            </form>
          </section>
        )}

        {/* 2 Summary Boxes (Matches Preview 1:1) */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {statusHeading}
            </p>
            <p className="mt-1 text-xs font-bold text-slate-800">
              {isVehicle ? vehicleDocSummary : active.warranty_until ? `Waranti sah hingga ${active.warranty_until}` : "Tiada rekod tarikh"}
            </p>
            <span className={`mt-1.5 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${docMeta.badge}`}>
              {docMeta.text}
            </span>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Rujukan Aset
            </p>
            <p className="mt-1 text-xs font-bold text-slate-800">{refSummary}</p>
            {active.merchant && active.serial_no && !isVehicle && (
              <p className="mt-0.5 text-[11px] text-slate-500">{active.merchant}</p>
            )}
          </div>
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

        {/* Vertical Service Timeline (1:1 Preview) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Garis Masa Servis &amp; Penyelenggaraan
            </h3>
            {activeServices.length > 0 && (
              <span className="zaimu-money rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                Jumlah selenggara:{" "}
                {money(
                  activeServices.reduce((sum, s) => sum + Number(s.invoice_total_sen || 0), 0),
                )}{" "}
                · {activeServices.length} rekod
              </span>
            )}
          </div>
          {activeServices.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
              Belum ada sejarah servis bagi aset ini.
            </p>
          ) : (
            <div className="max-h-[460px] overflow-y-auto pr-1.5">
              <div className="relative space-y-3 pl-5 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-blue-100">
                {activeServices.map((s) => {
                  const serviceItems = items.filter((i) => i.service_id === s.id);
                  const isHistorical = Boolean(s.is_historical);
                  const unpaid = !s.transaction_id && !isHistorical && Number(s.invoice_total_sen) > 0;
                  const totalNum = Number(s.invoice_total_sen);
                  const actor = resolveActor(actors, s.created_by);
                  const headline =
                    serviceItems.length > 2
                      ? `${serviceItems[0].name} (+${serviceItems.length - 1} item lain)`
                      : serviceItems.length > 0
                        ? serviceItems.map((i) => i.name).join(" · ")
                        : s.merchant || "Servis berkala";

                  return (
                    <div
                      key={s.id}
                      className="relative rounded-xl border border-slate-100 bg-white p-3.5 shadow-2xs transition hover:border-blue-200 hover:bg-slate-50/60"
                    >
                      <span
                        className={`absolute -left-[21px] top-4 h-3 w-3 rounded-full border-2 border-white shadow-xs ${
                          isHistorical ? "bg-slate-400" : "bg-blue-600"
                        }`}
                      />
                      <div className="space-y-1.5">
                        {/* Row 1: Date & Mileage pills + Price */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center whitespace-nowrap rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-bold text-blue-700 ring-1 ring-blue-100">
                              {s.serviced_on}
                            </span>
                            {isVehicle &&
                              (s.odometer_km !== null ? (
                                <span className="zaimu-money inline-flex items-center whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-700">
                                  {s.odometer_km.toLocaleString("ms-MY")} km
                                </span>
                              ) : (
                                <span className="inline-flex items-center whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700 ring-1 ring-amber-200/80">
                                  Kemas kini mileage
                                </span>
                              ))}
                          </div>
                          <span className="zaimu-money shrink-0 whitespace-nowrap pt-0.5 text-sm font-extrabold text-slate-900">
                            {totalNum > 0 ? money(totalNum) : "Percuma / Waranti"}
                          </span>
                        </div>

                        {/* Row 2: Full-width concise headline */}
                        <p className="line-clamp-2 text-[13px] font-bold leading-snug text-slate-900">
                          {headline}
                        </p>

                        {/* Row 3: Workshop + Actor & Status badges */}
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                          <p className="min-w-0 text-[11.5px] font-medium text-slate-500">
                            {s.merchant || "Pusat Servis"}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {actor && <ActorBadge name={actor.name} variant={actor.variant} />}
                            {isHistorical && (
                              <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                Sejarah Lama
                              </span>
                            )}
                            {unpaid && (
                              <span className="whitespace-nowrap rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                                Belum bayar
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {serviceItems.length > 1 && (
                        <details className="mt-2.5 border-t border-slate-100 pt-2 text-xs text-slate-600">
                          <summary className="cursor-pointer font-semibold text-slate-600">
                            Perincian {serviceItems.length} item servis
                          </summary>
                          <ul className="mt-1.5 space-y-1">
                            {serviceItems.map((i) => (
                              <li key={i.id} className="flex justify-between gap-2">
                                <span>
                                  {i.name} × {i.quantity}
                                </span>
                                <span className="zaimu-money shrink-0 font-medium text-slate-800">
                                  {money(i.amount_sen)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}

                      {updateServiceMetaAction && (
                        <details className="mt-2 border-t border-slate-100 pt-2 text-xs">
                          <summary className="cursor-pointer font-semibold text-slate-500 hover:text-blue-700">
                            Sunting tarikh / mileage / bengkel
                          </summary>
                          <form action={updateServiceMetaAction} className="mt-2.5 space-y-2.5">
                            <input type="hidden" name="service" value={s.id} />
                            <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
                              <span>Bengkel / Pusat Servis</span>
                              <input
                                name="merchant"
                                maxLength={120}
                                defaultValue={s.merchant ?? ""}
                                placeholder="Nama bengkel"
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                              />
                            </label>
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                              <div className="space-y-1 text-[11px] font-semibold text-slate-600">
                                <span>Tarikh Servis</span>
                                <ModernDatePicker
                                  name="date"
                                  defaultValue={s.serviced_on}
                                  max={today}
                                  required
                                  ariaLabel="Sunting tarikh servis"
                                />
                              </div>
                              <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
                                <span>Mileage (km)</span>
                                <input
                                  type="number"
                                  name="km"
                                  min={0}
                                  max={10000000}
                                  defaultValue={s.odometer_km ?? ""}
                                  placeholder="cth: 120500"
                                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs zaimu-money"
                                />
                              </label>
                            </div>
                            <button
                              type="submit"
                              className="rounded-lg bg-[#1e3a5f] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-600"
                            >
                              Simpan perubahan
                            </button>
                          </form>
                        </details>
                      )}

                      {unpaid && (
                        <details className="mt-2 border-t border-slate-100 pt-2">
                          <summary className="cursor-pointer text-xs font-semibold text-blue-700">
                            Rekod bayaran penuh invois ini
                          </summary>
                          <form action={payServiceAction} className="mt-2.5 max-w-md space-y-2.5 text-xs">
                            <input type="hidden" name="request" value={reqKey} />
                            <input type="hidden" name="service" value={s.id} />
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              <div className="space-y-1">
                                <span>Tarikh bayar</span>
                                <ModernDatePicker
                                  name="date"
                                  min={s.serviced_on}
                                  max={today}
                                  defaultValue={today}
                                  required
                                  ariaLabel="Tarikh bayar invois"
                                />
                              </div>
                              <label className="block space-y-1">
                                Dana peribadi (RM)
                                <input
                                  name="personal"
                                  inputMode="decimal"
                                  defaultValue="0"
                                  required
                                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs zaimu-money"
                                />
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
            </div>
          )}
        </div>
      </article>
    </section>
  );
}
