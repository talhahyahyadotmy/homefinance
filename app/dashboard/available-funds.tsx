"use client";
import { useState } from "react";
import { funds } from "../../lib/dashboard-present.mjs";
const money=(n:number)=>new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(n/100);
export default function AvailableFunds({known,estimate,unknown}:{known:number;estimate:number;unknown:number}){
 const [value,setValue]=useState("");
 const delta=funds(value,known);
 return <div className="mt-4 space-y-3">
 <label className="block text-sm font-semibold" htmlFor="available-funds">Dana tersedia (RM)</label>
 <input id="available-funds" className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3" type="text" inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} maxLength={13} placeholder="0.00" aria-invalid={value!==""&&delta===null}/>
 {value!==""&&delta===null?<p role="alert" className="text-xs text-red-700">Masukkan amaun RM yang sah (maksimum dua tempat perpuluhan).</p>:null}
 <p className="text-sm">Forecast diketahui: <strong className="zaimu-money">{money(known)}</strong></p>
 <p aria-live="polite" className="zaimu-money text-lg font-semibold">{delta===null?"Masukkan dana untuk simulasi":delta>=0?"Baki berdasarkan amaun diketahui: "+money(delta):"Kekurangan berdasarkan amaun diketahui: "+money(-delta)}</p>
 <p className="text-xs text-amber-800">{unknown} acara tanpa amaun diketahui; termasuk anggaran {money(estimate)}. Jumlah akhir boleh berbeza. Bukan jaminan dana mencukupi.</p></div>;
}
