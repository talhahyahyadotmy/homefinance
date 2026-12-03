import { ModuleHeader, SandboxEmpty, StatusLabel } from "../module-ui";
import { ModernDatePicker } from "../modern-date-picker";
import { randomUUID } from "node:crypto";
import { add, sen } from "../../../lib/dashboard-present.mjs";
import { uatContext } from "../../../lib/uat-context";
import { CreateDebtForm, SettleDebtForm } from "./debt-forms";
import { reconcileDebtStatement } from "./actions";

export const dynamic="force-dynamic";
export const revalidate=0;
const money=(v:unknown)=>{const n=sen(v);return n===null?"—":new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(n/100);};
const message:Record<string,string>={invalid:"Semak amaun dan tarikh.",error:"Operasi ditolak. Semak baki, tarikh atau sumber dana.",created:"Baki pembukaan hutang disimpan. Tiada aliran tunai dicipta.",settled:"Bayaran atau kutipan hutang disimpan.",reconciled:"Pengesahan baki penyata hutang berjaya direkodkan."};
export default async function Debts({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {db,sandbox}=await uatContext();const params=await searchParams;
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const [balances,settlements]=sandbox?await Promise.all([
 db.from("debt_balances").select("*",{count:"exact"}).eq("household_id",sandbox.id).order("name").limit(1000),
 db.from("debt_settlements").select("debt_id,principal_sen,interest_sen,transactions!inner(id,occurred_on,deleted_at,amount_sen)").eq("household_id",sandbox.id).is("transactions.deleted_at",null).limit(100)
 ]):[null,null];
 const rows=balances?.data??[];const complete=balances?.count===rows.length&&!balances?.error;
 const sum=(kind:string)=>add(rows.filter(x=>x.direction===kind).map(x=>x.remaining_principal_sen));
 return <main className="zaimu-module">
 <ModuleHeader title="Hutang & Pinjaman" back="/dashboard" backLabel="Ringkasan"/>
 <p className="rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-xs leading-relaxed text-slate-700">Baki pembukaan hutang direkodkan sebagai rujukan prinsipal dan bukan pendapatan atau aliran tunai keluar.</p>
 {params.status&&message[params.status]&&<p role="status" className="zaimu-card p-3 text-sm">{message[params.status]}</p>}
 {!sandbox?<SandboxEmpty/>:balances?.error||settlements?.error?<p role="alert">Data hutang tidak dapat dimuatkan.</p>:<>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{[["Hutang perlu bayar","payable"],["Hutang perlu terima","receivable"]].map(([label,key])=>{const total=complete?sum(key):null;return <section key={key} className="zaimu-card p-4"><p className="text-xs text-slate-600">{label}</p><p className="mt-2 zaimu-money text-xl font-bold">{money(total)}</p></section>;})}</div>
 <details className="zaimu-card p-5"><summary className="cursor-pointer font-bold">+ Tambah akaun hutang</summary><CreateDebtForm today={today} initialRequestId={randomUUID()}/></details>
 {rows.map(d=>{const remaining=sen(d.remaining_principal_sen);return <article key={d.id} className="zaimu-card p-5"><div className="zaimu-row"><div><h2 className="font-bold">{d.name}</h2><p className="text-xs text-slate-600">{d.direction==="payable"?"Perlu dibayar":"Perlu diterima"} · Pembukaan {d.opening_on}</p>{remaining===0&&<div className="mt-1"><StatusLabel kind="paid">Selesai sepenuhnya</StatusLabel></div>}</div><div className="text-right"><p className="zaimu-money font-bold">{money(d.remaining_principal_sen)}</p><p className="zaimu-money text-xs text-slate-600">daripada {money(d.opening_principal_sen)}</p></div></div><p className="mt-2 text-sm text-slate-600">Prinsipal diselesaikan: {money(d.settled_principal_sen)} · Faedah: {money(d.interest_sen)}</p>
 {remaining!==null&&remaining>0&&<details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-blue-700">{d.direction==="payable"?"Rekod bayaran hutang":"Rekod kutipan hutang"}</summary><SettleDebtForm debtId={d.id} direction={d.direction==="payable"?"payable":"receivable"} openingOn={d.opening_on} today={today} initialRequestId={randomUUID()}/></details>}
 <details className="mt-2 border-t border-slate-100 pt-2"><summary className="cursor-pointer text-xs font-semibold text-slate-600">Sahkan baki penyata bank / pemiutang</summary><form action={reconcileDebtStatement} className="mt-2.5 max-w-lg space-y-2.5 text-xs"><input type="hidden" name="debt" value={d.id}/><div className="grid gap-2.5 sm:grid-cols-2"><div className="space-y-1"><span>Tarikh penyata</span><ModernDatePicker name="statement_on" required defaultValue={today} max={today} ariaLabel="Tarikh penyata hutang"/></div><label className="block space-y-1">Baki dalam penyata (RM)<input name="statement_balance" inputMode="decimal" required placeholder="0.00" className="w-full"/></label></div><label className="block space-y-1">Catatan (pilihan)<input name="note" maxLength={240} placeholder="Contoh: Penyata PTPTN Disember" className="w-full"/></label><button type="submit" className="zaimu-secondary">Simpan pengesahan penyata</button></form></details>
 <div className="mt-4 border-t border-slate-100 pt-3"><p className="text-xs font-semibold">Sejarah penyelesaian</p>{(settlements?.data??[]).filter(s=>s.debt_id===d.id).map((s,i)=><p key={i} className="mt-1 text-xs text-slate-600">Prinsipal {money(s.principal_sen)} · Faedah {money(s.interest_sen)}</p>)}</div></article>;})}
 {!rows.length&&<p className="text-sm text-slate-600">Tiada akaun hutang direkodkan.</p>}
 </>}
 </main>;
}
