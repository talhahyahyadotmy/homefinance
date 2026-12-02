import { randomUUID } from "node:crypto";
import { uatContext } from "../../../lib/uat-context";
import { createDebt, settleDebt } from "./actions";

export const dynamic="force-dynamic";
export const revalidate=0;
const money=(v:unknown)=>new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(Number(v)/100);
const input="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2.5";
const btn="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white";
const message:Record<string,string>={invalid:"Semak amaun dan tarikh.",error:"Operasi ditolak. Semak baki, tarikh atau sumber dana.",created:"Baki pembukaan hutang disimpan. Tiada aliran tunai dicipta.",settled:"Bayaran atau kutipan hutang disimpan."};
export default async function Debts({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {db,sandbox}=await uatContext();const params=await searchParams;
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const [balances,settlements]=sandbox?await Promise.all([
 db.from("debt_balances").select("*",{count:"exact"}).eq("household_id",sandbox.id).order("name").limit(1000),
 db.from("debt_settlements").select("debt_id,principal_sen,interest_sen,transactions!inner(id,occurred_on,deleted_at,amount_sen)").eq("household_id",sandbox.id).is("transactions.deleted_at",null).limit(100)
 ]):[null,null];
 const rows=balances?.data??[];const complete=balances?.count===rows.length&&!balances?.error;
 const sum=(kind:string)=>rows.filter(x=>x.direction===kind).reduce((a,x)=>a+Number(x.remaining_principal_sen),0);
 return <main className="mx-auto min-h-screen max-w-3xl space-y-5 px-5 py-8">
 <header className="flex items-center justify-between gap-2"><div><h1 className="text-2xl font-bold">Debt &amp; Loans</h1><p className="text-xs text-slate-600">zaimu. · Internal development</p></div><a href="/dashboard/uat" className="text-sm font-semibold text-blue-700 underline">Back to Bills</a></header>
 <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><b>UAT SANDBOX ONLY</b><p className="mt-1">Rekod ujian rekaan sahaja. Baki pembukaan bukan pendapatan atau pengeluaran tunai. Jangan masukkan data sebenar.</p></section>
 {params.status&&message[params.status]&&<p role="status" className="rounded-xl border border-slate-200 bg-white p-3 text-sm">{message[params.status]}</p>}
 {!sandbox?<p>Initialize sandbox di halaman Bills dahulu.</p>:balances?.error||settlements?.error?<p role="alert">Data hutang tidak dapat dimuatkan.</p>:<>
 <div className="grid grid-cols-2 gap-3">{[["Hutang perlu bayar","payable"],["Hutang perlu terima","receivable"]].map(([label,key])=><section key={key} className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-600">{label}</p><p className="mt-2 text-xl font-bold">{complete&&Number.isSafeInteger(sum(key))?money(sum(key)):"—"}</p></section>)}</div>
 <details className="rounded-2xl border border-slate-200 bg-white p-5"><summary className="cursor-pointer font-bold">+ Add opening debt</summary><form action={createDebt} className="mt-4 space-y-3"><input type="hidden" name="request" value={randomUUID()}/><label className="block text-sm">Nama hutang ujian<input name="name" required maxLength={120} className={input}/></label><label className="block text-sm">Jenis<select name="direction" className={input}><option value="payable">Payable — perlu bayar</option><option value="receivable">Receivable — perlu terima</option></select></label><label className="block text-sm">Baki prinsipal pembukaan (RM)<input name="principal" inputMode="decimal" required className={input}/></label><label className="block text-sm">Tarikh baki pembukaan<input type="date" name="opening" defaultValue={today} max={today} required className={input}/></label><button className={btn}>Save opening balance</button></form></details>
 {rows.map(d=><article key={d.id} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex justify-between gap-3"><div><h2 className="font-bold">{d.name}</h2><p className="text-xs text-slate-600">{d.direction==="payable"?"Payable":"Receivable"} · Opening {d.opening_on}</p></div><div className="text-right"><p className="font-bold">{money(d.remaining_principal_sen)}</p><p className="text-xs text-slate-600">of {money(d.opening_principal_sen)}</p></div></div><p className="mt-2 text-sm text-slate-600">Prinsipal diselesaikan: {money(d.settled_principal_sen)} · Faedah: {money(d.interest_sen)}</p>
 {Number(d.remaining_principal_sen)>0&&<details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-blue-700">{d.direction==="payable"?"Record repayment":"Record collection"}</summary><form action={settleDebt} className="mt-3 space-y-3"><input type="hidden" name="request" value={randomUUID()}/><input type="hidden" name="debt" value={d.id}/><label className="block text-sm">Prinsipal (RM)<input name="principal" inputMode="decimal" defaultValue="0" required className={input}/></label>{d.direction==="payable"?<><label className="block text-sm">Faedah (RM)<input name="interest" inputMode="decimal" required defaultValue="0" className={input}/></label><label className="block text-sm">Dana peribadi (RM) — baki dari dana bersama<input name="personal" inputMode="decimal" required defaultValue="0" className={input}/></label></>:<><input type="hidden" name="interest" value="0"/><input type="hidden" name="personal" value="0"/></>}<label className="block text-sm">Tarikh<input type="date" name="date" defaultValue={today} min={d.opening_on} max={today} required className={input}/></label><button className={btn}>Confirm UAT settlement</button></form></details>}
 <div className="mt-4 border-t border-slate-100 pt-3"><p className="text-xs font-semibold">Settlement history (up to 100 across accounts)</p>{(settlements?.data??[]).filter(s=>s.debt_id===d.id).map((s,i)=><p key={i} className="mt-1 text-xs text-slate-600">Prinsipal {money(s.principal_sen)} · Faedah {money(s.interest_sen)}</p>)}</div></article>)}
 {!rows.length&&<p className="text-sm text-slate-600">Tiada akaun hutang ujian.</p>}
 <p className="text-xs text-slate-500">Automatic balance from opening principal and settlements. Statement reconciliation, new borrowing, credit card purchases, linked Bills and deletion/recovery for debt transactions are not enabled yet.</p></>}
 </main>;
}
