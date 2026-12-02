import { randomUUID } from "node:crypto";
import { uatContext } from "../../../lib/uat-context";
import { openSandbox, confirmBill, recordPayment } from "./actions";

export const dynamic="force-dynamic";
export const revalidate=0;
const money=(n:number)=>new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(n/100);
const messages:Record<string,string>={opened:"Sandbox tersedia. Membuka semula tidak menggandakan bil.",confirmed:"Amaun sebenar bil UAT disimpan.",paid:"Bayaran UAT disimpan.",invalid:"Semak amaun dan pecahan dana.",error:"Operasi tidak berjaya. Semak baki atau muat semula sebelum mencuba lagi.",sync:"Sila tekan Sync sandbox dahulu."};
const btn="rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white";
const input="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5";
export default async function UatPage({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {db,user,sandbox}=await uatContext();
 const params=await searchParams;
 const status=typeof params.status==="string"?messages[params.status]:undefined;
 const [bills,masters,transactions,audit,sources]=sandbox?await Promise.all([
 db.from("commitment_balances").select("id,commitment_id,due_on,amount_sen,paid_sen,outstanding_sen,is_estimate,expected_debit").eq("household_id",sandbox.id).order("due_on"),
 db.from("commitments").select("id,name").eq("household_id",sandbox.id),
 db.from("transactions").select("id,description,amount_sen,occurred_on,paid_by").eq("household_id",sandbox.id).is("deleted_at",null).order("created_at",{ascending:false}),
 db.from("audit_logs").select("id",{count:"exact",head:true}).eq("household_id",sandbox.id),
 db.from("funding_sources").select("id,owner_kind,owner_user_id").eq("household_id",sandbox.id).is("archived_at",null)
 ]):[null,null,null,null,null];
 const failed=bills?.error||masters?.error||transactions?.error||audit?.error||sources?.error;
 const rows=bills?.data??[];
 const ready=sources?.data?.some(s=>s.owner_kind==="member"&&s.owner_user_id===user.id)&&sources?.data?.some(s=>s.owner_kind==="joint");
 const total=rows.reduce((a,b)=>a+Number(b.amount_sen),0);
 const paid=rows.reduce((a,b)=>a+Number(b.paid_sen),0);
 const outstanding=rows.reduce((a,b)=>a+Number(b.outstanding_sen),0);
 return <main className="mx-auto min-h-screen max-w-3xl space-y-5 px-5 py-8">
 <header className="flex items-center justify-between"><div><h1 className="text-2xl font-bold">zaimu.</h1><p className="text-xs text-slate-600">Database UAT · Bills</p></div><a href="/dashboard" className="text-sm font-semibold text-blue-700 underline">Back to Home</a></header>
 <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h2 className="font-bold text-amber-900">UAT SANDBOX · SIMULATED DATA ONLY</h2><p className="mt-2 text-sm text-amber-900">Rekod ujian ini disimpan dalam database tetapi terasing daripada household sebenar. Jangan masukkan butiran kewangan sebenar. Refresh tidak memadam rekod.</p><form action={openSandbox}><button className={btn+" mt-4"}>{sandbox?"Sync sandbox":"Initialize sandbox"}</button></form></section>
 {status&&<p role="status" className="rounded-xl border border-slate-200 bg-white p-3 text-sm">{status}</p>}
 {failed?<p role="alert">Data UAT tidak dapat dimuatkan.</p>:sandbox&&<>
 <section className="grid grid-cols-3 gap-2">{[["Total",total],["Paid",paid],["Outstanding",outstanding]].map(([k,v])=><div key={k} className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-600">{k}</p><p className="mt-2 text-base font-bold sm:text-xl">{money(Number(v))}</p></div>)}</section>
 <section className="space-y-3">{rows.map(b=><article key={b.id} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex justify-between gap-3"><div><h3 className="font-bold">{masters?.data?.find(m=>m.id===b.commitment_id)?.name??"UAT bill"}</h3><p className="text-xs text-slate-600">Due {b.due_on} · {b.is_estimate?"Estimate":Number(b.outstanding_sen)===0?"Paid":Number(b.paid_sen)>0?"Partial":"Unpaid"}{b.expected_debit?" · Expected debit":""}</p></div><div className="text-right"><p className="font-bold">{money(Number(b.outstanding_sen))}</p><p className="text-xs text-slate-600">of {money(Number(b.amount_sen))}</p></div></div>
 {b.is_estimate?<form action={confirmBill} className="mt-4 space-y-3"><input type="hidden" name="instance" value={b.id}/><label className="block text-sm">Actual bill (RM)<input name="amount" className={input} inputMode="decimal" required defaultValue={(Number(b.amount_sen)/100).toFixed(2)}/></label><button className={btn}>Confirm actual bill</button></form>:Number(b.outstanding_sen)>0&&ready?<form action={recordPayment} className="mt-4 space-y-3"><input type="hidden" name="instance" value={b.id}/><input type="hidden" name="request" value={randomUUID()}/><label className="block text-sm">Payment amount (RM)<input name="amount" className={input} inputMode="decimal" required defaultValue=""/></label><label className="block text-sm">Personal funds (RM) — baki dari joint funds<input name="personal" className={input} inputMode="decimal" required defaultValue="0"/></label><p className="text-xs text-slate-600">Payer: akaun yang sedang login. Tarikh: hari ini (MYT). UAT only.</p><button className={btn}>Record UAT payment</button></form>:Number(b.outstanding_sen)>0?<p className="mt-3 text-xs">Tekan Sync sandbox untuk menyediakan sumber dana.</p>:null}
 </article>)}</section>
 <section className="rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold">Payment history</h3><p className="text-xs text-slate-600">Audit entries: {audit?.count??"—"}</p>{transactions?.data?.length?transactions.data.map(t=><div key={t.id} className="mt-3 flex justify-between border-t border-slate-100 pt-3 text-sm"><div>{t.description}<p className="text-xs text-slate-500">{t.occurred_on} · {t.paid_by===user.id?"You":"Other household member"}</p></div><b>{money(Number(t.amount_sen))}</b></div>):<p className="mt-3 text-sm text-slate-500">Belum ada pembayaran UAT.</p>}</section>
 </>}
 </main>;
}
