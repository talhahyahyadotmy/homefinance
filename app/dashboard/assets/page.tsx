import { randomUUID } from "node:crypto";
import { uatContext } from "../../../lib/uat-context";
import { createAsset,recordService,payService } from "./actions";
import ServiceItems from "./service-items";

export const dynamic="force-dynamic";
export const revalidate=0;
const money=(v:unknown)=>new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(Number(v)/100);
const input="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2.5";
const btn="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white";
const msgs:Record<string,string>={invalid:"Semak input, amaun dan tarikh.",error:"Operasi tidak berjaya. Semak butiran, sumber dana atau rekod sedia ada.",asset:"Aset disimpan.",service:"Servis disimpan tanpa mencipta pembayaran.",paid:"Invois telah dibayar dalam satu transaksi."};
export default async function Assets({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {db,sandbox}=await uatContext();const p=await searchParams;
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const [assets,services,items,due]=sandbox?await Promise.all([
 db.from("assets").select("*",{count:"exact"}).eq("household_id",sandbox.id).order("name").limit(1000),
 db.from("maintenance_services").select("*",{count:"exact"}).eq("household_id",sandbox.id).order("serviced_on",{ascending:false}).limit(1000),
 db.from("maintenance_items").select("*",{count:"exact"}).eq("household_id",sandbox.id).limit(1000),
 db.from("maintenance_due").select("*",{count:"exact"}).eq("household_id",sandbox.id).limit(1000)
 ]):[null,null,null,null];
 const rows=assets?.data??[];
 const failed=[assets,services,items,due].some(r=>r&&(r.error||r.count!==r.data?.length));
 return <main className="mx-auto min-h-screen max-w-3xl space-y-5 px-5 py-8">
 <header className="flex items-center justify-between"><div><h1 className="text-2xl font-bold">Assets &amp; Maintenance</h1><p className="text-xs text-slate-600">zaimu. · Development</p></div><a href="/dashboard" className="text-sm font-semibold text-blue-700 underline">Home</a></header>
 <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><b>UAT SANDBOX ONLY</b><p className="mt-1">Gunakan aset dan invois rekaan sahaja. Tarikh servis tidak bermaksud invois sudah dibayar.</p></section>
 {p.status&&msgs[p.status]&&<p role="status" className="rounded-xl border border-slate-200 bg-white p-3 text-sm">{msgs[p.status]}</p>}
 {!sandbox?<p>Initialize sandbox pada halaman Bills dahulu.</p>:failed?<p role="alert">Data tidak lengkap atau tidak dapat dimuatkan. Tiada jumlah dipaparkan.</p>:<>
 <details className="rounded-2xl border border-slate-200 bg-white p-5"><summary className="cursor-pointer font-bold">+ Register asset</summary><form action={createAsset} className="mt-4 space-y-3"><input type="hidden" name="request" value={randomUUID()}/><label className="block text-sm">Nama aset ujian<input name="name" required maxLength={120} className={input}/></label><label className="block text-sm">Jenis<select name="type" className={input}>{[["car","Car"],["motorcycle","Motorcycle"],["air_conditioner","Air conditioner"],["appliance","Appliance"],["property","Property"],["other","Other"]].map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label><label className="block text-sm">Mileage semasa (km, optional)<input name="km" type="number" min={0} max={10000000} className={input}/></label>{[["road","Road tax expiry"],["insurance","Insurance expiry"],["warranty","Warranty expiry"]].map(([k,n])=><label key={k} className="block text-sm">{n}<input name={k} type="date" className={input}/></label>)}<button className={btn}>Save asset</button></form></details>
 {rows.map(a=><article key={a.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"><div><h2 className="text-lg font-bold">{a.name}</h2><p className="text-xs text-slate-600">{a.asset_type} · Mileage register: {a.odometer_km??"—"} km</p></div>
 <div className="grid grid-cols-3 gap-2 text-xs">{[["Road tax",a.road_tax_until],["Insurance",a.insurance_until],["Warranty",a.warranty_until]].map(([label,d])=><div key={label} className="rounded-lg bg-slate-50 p-2"><p>{label}</p><p className="font-semibold">{d??"—"}</p>{d&&d<today&&<p className="text-red-700">Expired</p>}</div>)}</div>
 <div><h3 className="font-semibold">Next maintenance</h3>{(due?.data??[]).filter(d=>d.asset_id===a.id&&(d.next_due_on||d.next_due_km!==null)).map(d=><div key={d.name} className="mt-2 border-t border-slate-100 pt-2 text-sm"><p className="font-medium">{d.name}</p><p className="text-xs text-slate-600">Next: {d.next_due_on??"—"} · {d.next_due_km===null?"—":d.next_due_km+" km"}</p></div>)}</div>
 <details><summary className="cursor-pointer font-semibold text-blue-700">+ Record maintenance</summary><form action={recordService} className="mt-3 space-y-3"><input type="hidden" name="request" value={randomUUID()}/><input type="hidden" name="asset" value={a.id}/><label className="block text-sm">Tarikh servis<input type="date" name="date" defaultValue={today} max={today} required className={input}/></label><label className="block text-sm">Mileage semasa servis<input type="number" name="km" min={0} max={10000000} className={input}/></label><label className="block text-sm">Bengkel / pembekal<input name="merchant" maxLength={120} className={input}/></label><ServiceItems/><button className={btn}>Save service history</button></form></details>
 <h3 className="font-semibold">Service history</h3>{(services?.data??[]).filter(s=>s.asset_id===a.id).map(s=><div key={s.id} className="rounded-xl border border-slate-200 p-3"><div className="flex justify-between gap-2 text-sm"><div><b>{s.serviced_on}</b><p className="text-xs text-slate-600">{s.merchant||"—"} · {s.odometer_km??"—"} km</p></div><div className="text-right"><b>{money(s.invoice_total_sen)}</b><p className="text-xs">{s.transaction_id?"Payment linked":Number(s.invoice_total_sen)===0?"No cost":"Unpaid"}</p></div></div>{(items?.data??[]).filter(i=>i.service_id===s.id).map(i=><div key={i.id} className="mt-2 flex justify-between text-xs text-slate-600"><span>{i.name} × {i.quantity}</span><span>{money(i.amount_sen)}</span></div>)}
 {!s.transaction_id&&Number(s.invoice_total_sen)>0&&<details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-blue-700">Record full payment</summary><form action={payService} className="mt-3 space-y-3"><input type="hidden" name="request" value={randomUUID()}/><input type="hidden" name="service" value={s.id}/><label className="block text-sm">Tarikh bayar<input name="date" type="date" min={s.serviced_on} max={today} defaultValue={today} required className={input}/></label><label className="block text-sm">Dana peribadi RM (baki dana bersama)<input name="personal" inputMode="decimal" defaultValue="0" required className={input}/></label><button className={btn}>Confirm UAT payment</button></form></details>}</div>)}
 </article>)}
 {!rows.length&&<p className="text-sm text-slate-600">Tiada aset ujian.</p>}<p className="text-xs text-slate-500">Mileage register belum boleh dikemas kini. Jadual servis berdasarkan item bernama sama; tiada reminder push. Partial payments, receipt images, edit/restore dan calendar integration belum aktif.</p></>}
 </main>;
}
