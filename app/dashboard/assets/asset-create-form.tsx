"use client";

import { useState } from "react";
import { ModernSelect } from "../custom-select";
import { ModernDatePicker } from "../modern-date-picker";

/**
 * Smart Asset Registration Form:
 * Automatically hides vehicle-only fields (Odometer, Road Tax, Insurance) when registering
 * home appliances / electronics (peti ais, vakum, aircond) so it focuses cleanly on Name & Warranty!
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
    <form action={createAction} className="mt-3 max-w-2xl space-y-3 text-xs">
      <input type="hidden" name="request" value={requestId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 font-medium text-slate-700">
          Nama aset / peralatan
          <input
            name="name"
            required
            maxLength={120}
            placeholder={
              isVehicle
                ? "Contoh: Perodua Myvi 1.5 AV"
                : "Contoh: Peti Ais Samsung / Vakum Dyson / Aircond Daikin"
            }
            className="w-full"
          />
        </label>
        <div className="space-y-1 font-medium text-slate-700">
          <span>Jenis aset</span>
          <ModernSelect
            name="type"
            defaultValue={assetType}
            onValueChange={setAssetType}
            ariaLabel="Pilih jenis aset"
            options={[
              { value: "appliance", label: "Peralatan rumah & elektronik" },
              { value: "air_conditioner", label: "Penyaman udara" },
              { value: "car", label: "Kereta" },
              { value: "motorcycle", label: "Motosikal" },
              { value: "property", label: "Hartanah" },
              { value: "other", label: "Lain-lain" },
            ]}
          />
        </div>
      </div>

      <div className={`grid gap-3 ${isVehicle ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2"}`}>
        {isVehicle && (
          <>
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
          </>
        )}
        <div className="space-y-1 font-medium text-slate-700">
          <span>Tamat waranti (pilihan)</span>
          <ModernDatePicker name="warranty" placeholder="Pilih tarikh tamat waranti" ariaLabel="Tarikh tamat waranti" />
        </div>
      </div>

      <button type="submit" className="zaimu-action">
        Simpan aset
      </button>
    </form>
  );
}
