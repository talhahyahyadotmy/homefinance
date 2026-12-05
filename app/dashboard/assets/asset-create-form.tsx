"use client";

import { useState } from "react";
import { ModernSelect } from "../custom-select";
import { ModernDatePicker } from "../modern-date-picker";

const compactInput =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900";

/**
 * Smart Asset Registration Form (1:1 Preview 4-Column Horizontal Layout):
 * Dynamically swaps between Vehicle fields (No. Plat, Odometer, Roadtax, Insurans)
 * and Electronics/Gadget fields (Tamat Waranti, No. Siri, Kedai & Harga Belian).
 */
export function AssetCreateForm({
  requestId,
  createAction,
}: {
  requestId: string;
  createAction: (formData: FormData) => void | Promise<void>;
}) {
  const [assetType, setAssetType] = useState("appliance");
  const isVehicle = assetType === "car" || assetType === "motorcycle";

  return (
    <form action={createAction} className="space-y-3 text-xs">
      <input type="hidden" name="request" value={requestId} />

      {/* Row 1: Matches 1:1 Preview 4 Columns */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1 font-medium text-slate-700">
          <span>Jenis Aset</span>
          <ModernSelect
            name="type"
            defaultValue={assetType}
            onValueChange={setAssetType}
            ariaLabel="Pilih jenis aset"
            options={[
              { value: "appliance", label: "Elektronik / Peralatan Rumah" },
              { value: "air_conditioner", label: "Penyaman Udara" },
              { value: "car", label: "Kenderaan (Kereta)" },
              { value: "motorcycle", label: "Motosikal" },
              { value: "gadget", label: "Gajet & Komputer" },
              { value: "property", label: "Hartanah" },
              { value: "other", label: "Lain-lain" },
            ]}
          />
        </div>

        <label className="block space-y-1 font-medium text-slate-700">
          <span>Nama Aset</span>
          <input
            name="name"
            required
            maxLength={120}
            placeholder={
              isVehicle ? "cth: Honda HR-V 1.5L V" : "cth: Mesin Basuh LG 12kg"
            }
            className={compactInput}
          />
        </label>

        {isVehicle ? (
          <label className="block space-y-1 font-medium text-slate-700">
            <span>No. Plat</span>
            <input
              name="plate_no"
              maxLength={40}
              placeholder="cth: VKL 8421"
              className={compactInput}
            />
          </label>
        ) : (
          <div className="space-y-1 font-medium text-slate-700">
            <span>Tamat Waranti</span>
            <ModernDatePicker
              name="warranty"
              placeholder="Pilih tarikh tamat waranti"
              ariaLabel="Tarikh tamat waranti"
            />
          </div>
        )}

        <label className="block space-y-1 font-medium text-slate-700">
          <span>Kedai / Pembekal</span>
          <input
            name="merchant"
            maxLength={120}
            placeholder={isVehicle ? "cth: Honda Setia Alam" : "cth: Senheng / Harvey Norman"}
            className={compactInput}
          />
        </label>
      </div>

      {/* Row 2: Contextual Smart Details */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {isVehicle ? (
          <>
            <label className="block space-y-1 font-medium text-slate-700">
              <span>Odometer (km)</span>
              <input
                name="km"
                type="number"
                min={0}
                max={10000000}
                placeholder="cth: 58400"
                className={`${compactInput} zaimu-money`}
              />
            </label>
            <div className="space-y-1 font-medium text-slate-700">
              <span>Tamat Cukai Jalan</span>
              <ModernDatePicker
                name="road"
                placeholder="Pilih tarikh"
                ariaLabel="Tarikh tamat cukai jalan"
              />
            </div>
            <div className="space-y-1 font-medium text-slate-700">
              <span>Tamat Insurans</span>
              <ModernDatePicker
                name="insurance"
                placeholder="Pilih tarikh"
                ariaLabel="Tarikh tamat insurans"
              />
            </div>
          </>
        ) : (
          <label className="block space-y-1 font-medium text-slate-700">
            <span>No. Siri (pilihan)</span>
            <input
              name="serial_no"
              maxLength={120}
              placeholder="cth: SM-510RT-8821"
              className={compactInput}
            />
          </label>
        )}

        <label className="block space-y-1 font-medium text-slate-700">
          <span>Harga Belian RM (pilihan)</span>
          <input
            name="purchase_price"
            inputMode="decimal"
            placeholder={isVehicle ? "cth: 98000" : "cth: 2199"}
            className={`${compactInput} zaimu-money`}
          />
        </label>
      </div>

      <div className="flex justify-end pt-1">
        <button
          type="submit"
          className="inline-flex min-h-[38px] items-center rounded-xl bg-[#1e3a5f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-600"
        >
          Simpan Aset
        </button>
      </div>
    </form>
  );
}
