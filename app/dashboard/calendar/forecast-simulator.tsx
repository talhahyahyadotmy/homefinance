"use client";
import { useState } from "react";
type Event={id:string;title:string;due:string;amount:number|null;estimate:boolean};
const money=(n:number)=>new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(n/100);
export default function ForecastSimulator({events}:{events:Event[]}){
 const [selected,setSelected]=useState<string[]>([]);
 const [funds,setFunds]=useState("");
 const chosen=events.filter(e=>selected.includes(e.id));
 const known=chosen.reduce((n,e)=>n+(e.amount??0),0);
 const unknown=chosen.filter(e=>e.amount===null).length;
 const estimated=chosen.some(e=>e.estimate);
 const valid=/^\d{1,10}(\.\d{1,2})?$/.test(funds);
 const [w,f=""]=funds.split(".");
 const available=valid?Number(w)*100+Number(f.padEnd(2,"0")):null;
 return <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
 <h2 className="font-bold">Payment Simulator</h2><p className="text-sm text-slate-600">Pilih acara untuk merancang dana. Tiada transaksi, pembayaran atau perubahan rekod dilakukan.</p>
 <label className="block text-sm">Available funds RM (optional)<input value={funds} onChange={e=>setFunds(e.target.value)} inputMode="decimal" className="mt-1 block w-full rounded-lg border border-slate-300 p-2"/></label>
 {funds&&!valid&&<p role="alert" className="text-xs text-red-700">Masukkan amaun RM yang sah.</p>}
 <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>setSelected(events.map(e=>e.id))} className="rounded-lg border px-3 py-2 text-xs">Select all</button><button type="button" onClick={()=>setSelected([])} className="rounded-lg border px-3 py-2 text-xs">Clear</button></div>
 <div className="max-h-80 overflow-y-auto">{events.map(e=><label key={e.id} className="flex items-center gap-3 border-t border-slate-100 py-3 text-sm"><input type="checkbox" checked={selected.includes(e.id)} onChange={v=>setSelected(old=>v.target.checked?[...new Set([...old,e.id])]:old.filter(id=>id!==e.id))}/><span className="flex-1">{e.title}<span className="block text-xs text-slate-500">{e.due}{e.estimate?" · Estimate":""}</span></span><b>{e.amount===null?"Unknown":money(e.amount)}</b></label>)}</div>
 <p className="text-sm">Selected known amount: <b>{money(known)}</b></p><p className="font-semibold">{available===null?"Dana tidak ditetapkan":available>=known?"Baki berdasarkan amaun diketahui: "+money(available-known):"Kekurangan berdasarkan amaun diketahui: "+money(known-available)}</p>
 {(unknown>0||estimated)&&<p className="text-xs text-amber-800">{unknown} acara tanpa amaun diketahui. {estimated?"Pilihan termasuk unjuran / anggaran. ":""}Jumlah akhir mungkin berbeza; bukan jaminan dana mencukupi.</p>}
 </section>;
}
