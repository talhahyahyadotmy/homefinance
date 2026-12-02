import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { randomUUID } from "node:crypto";
import { uatContext } from "../../../lib/uat-context";
import { manageTransaction } from "./actions";
export const dynamic="force-dynamic";
export const revalidate=0;
const money=(v:unknown)=>new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(Number(v)/100);
const box="zaimu-card p-4";
const input="mt-1 block w-full rounded-lg border border-slate-300 p-2";
const button="zaimu-action";
type Row={id:string;kind:string;description:string;occurred_on:string;amount_sen:number;personal_sen:number;revision:number;recorded_by:string;deleted_at:string|null;protected_link:boolean};
function Entry({row,today}:{row?:Row;today:string}){
 return <form action={manageTransaction} className="mt-3 space-y-3"><input type="hidden" name="id" value={row?.id??randomUUID()}/><input type="hidden" name="operation" value={row?"edit":"create"}/>{row&&<input type="hidden" name="revision" value={row.revision}/>}
 {row?<input type="hidden" name="kind" value={row.kind}/>:<label className="block text-sm">Jenis<select name="kind" className={input}><option value="expense">Expense</option><option value="income">Income (bukan pinjaman)</option></select></label>}
 <label className="block text-sm">Butiran<input name="description" required maxLength={240} defaultValue={row?.description??""} className={input}/></label><label className="block text-sm">Amaun RM<input name="amount" inputMode="decimal" defaultValue={row?(Number(row.amount_sen)/100).toFixed(2):""} required className={input}/></label><label className="block text-sm">Tarikh<input name="date" type="date" required max={today} defaultValue={row?.occurred_on??today} className={input}/></label><label className="block text-sm">Dana peribadi RM (baki dana bersama; income mesti 0)<input name="personal" inputMode="decimal" required defaultValue={row?(Number(row.personal_sen)/100).toFixed(2):"0"} className={input}/></label><button className={button}>{row?"Save changes":"Record UAT transaction"}</button></form>;
}
export default async function Transactions({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {db,sandbox,user,member}=await uatContext();const p=await searchParams;const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const result=sandbox?await db.from("uat_transaction_manager").select("*",{count:"exact"}).eq("household_id",sandbox.id).order("occurred_on",{ascending:false}).order("created_at",{ascending:false}).limit(1000):null;
 const rows=(result?.data??[]) as Row[];
 return <main className="zaimu-module"><ModuleHeader title="Transactions & Recycle Bin"/><p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">UAT ONLY. Edit transaksi manual sendiri; rekod bil dan hutang boleh dipadam/pulih dengan semakan baki. Invois shopping dan servis belum boleh diubah. Restore Admin dalam 14 hari sahaja; purge belum aktif.</p>
 {p.status&&<p role="status" className={box}>{p.status==="saved"?"Rekod disimpan.":p.status==="invalid"?"Semak input.":"Operasi ditolak. Semak akses, baki, tempoh atau versi rekod."}</p>}
 {!sandbox?<SandboxEmpty/>:result?.error||result?.count!==rows.length?<p role="alert">Data tidak lengkap atau tidak dapat dimuatkan.</p>:<>
 <details className={box}><summary className="cursor-pointer font-semibold">+ Manual entry</summary><Entry today={today}/></details>
 {["active","deleted"].map(group=><section key={group} className={box+" space-y-3"}><h2 className="font-bold">{group==="active"?"Active transactions":"Recycle Bin · 14 days"}</h2>{rows.filter(r=>group==="active"?!r.deleted_at:!!r.deleted_at).map(r=>{const editable=!r.protected_link&&["expense","income"].includes(r.kind)&&r.recorded_by===user.id&&!r.deleted_at;const supported=!r.protected_link&&["expense","income","commitment_payment","debt_repayment","receivable_collection"].includes(r.kind);const expired=!!r.deleted_at&&new Date(r.deleted_at).getTime()+14*86400000<=Date.now();return <article key={r.id} className="border-t border-slate-100 pt-3"><div className="zaimu-row text-sm"><div><b>{r.description}</b><p className="text-xs text-slate-500">{r.occurred_on} · {r.kind}</p></div><b>{money(r.amount_sen)}</b></div>{editable&&<details className="mt-2"><summary className="cursor-pointer text-sm text-blue-700">Edit</summary><Entry row={r} today={today}/></details>}{supported&&(!r.deleted_at||(!expired&&member.role==="admin"))&&<details className="mt-2"><summary className="cursor-pointer text-sm text-blue-700">{r.deleted_at?"Restore":"Remove"}</summary><form action={manageTransaction} className="mt-2"><input type="hidden" name="id" value={r.id}/><input type="hidden" name="operation" value={r.deleted_at?"restore":"soft_delete"}/><button className="zaimu-secondary">{r.deleted_at?"Confirm restore":"Confirm remove"}</button></form></details>}{r.protected_link&&<p className="mt-1 text-xs text-slate-500">Linked invoice · protected</p>}{expired&&<p className="text-xs text-slate-500">Restore expired</p>}</article>})}</section>)}</>}
 </main>;
}
