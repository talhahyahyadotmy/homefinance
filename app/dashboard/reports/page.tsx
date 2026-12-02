import Link from "next/link";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import { period, type FinanceReport } from "../../../lib/finance-report";
export const dynamic="force-dynamic";
export const revalidate=0;
const money=(v:number|null|undefined)=>v===null||v===undefined||!Number.isSafeInteger(Number(v))?"—":new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(Number(v)/100);
export default async function Reports({searchParams}:{searchParams:Promise<{period?:string}>}){
 const {db,sandbox,user}=await uatContext();const p=period((await searchParams).period);
 const response=sandbox?await db.rpc("uat_finance_report",{p_household:sandbox.id,p_from:p.from,p_to:p.to}):null;
 const report=response?.data as FinanceReport|null;
 const summary=report?.summary;
 const current=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const sources=new Map<string,{label:string;total:number}>();
 for(const c of report?.contributions??[]){const key=c.owner_kind+":"+(c.owner_user_id??"");const label=c.owner_kind==="member"?(c.owner_user_id===user.id?"Dana peribadi anda":"Dana peribadi pasangan"):c.owner_kind==="joint"?"Dana bersama":c.owner_kind==="external"?"Dana luar":"Belum diperuntukkan";const old=sources.get(key);sources.set(key,{label,total:(old?.total??0)+Number(c.amount_sen)});}
 const totals=[...sources.values()];const denominator=totals.reduce((a,x)=>a+x.total,0);
 return <main className="zaimu-module"><ModuleHeader title="Reports & Family Contribution"/><p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">UAT SANDBOX ONLY · Laporan rekod ujian; bukan baki bank. Pindahan dan simpanan dalaman dipaparkan berasingan.</p>
 <nav aria-label="Report period" className="flex flex-wrap gap-2">{[[current.slice(0,7),"This month"],[current.slice(0,4),"This year"],["all","All time"]].map(([v,label])=><Link key={v} href={"?period="+v} prefetch={false} aria-current={p.period===v?"page":undefined} className={"rounded-xl px-3 py-2 text-sm "+(p.period===v?"bg-blue-600 text-white":"bg-white border")}>{label}</Link>)}</nav>
 <form className="flex flex-wrap items-end gap-2"><label className="text-sm">Bulan<input type="month" name="period" defaultValue={p.period.length===7?p.period:current.slice(0,7)} className="mt-1 block rounded-lg border bg-white p-2"/></label><button className="zaimu-secondary">View month</button></form>
 <p className="text-xs text-slate-600">Tempoh: {p.period}</p>
 {!sandbox?<SandboxEmpty/>:response?.error||!summary?<p role="alert">Laporan gagal dimuatkan. Cuba tempoh lebih kecil (maksimum 10,000 transaksi).</p>:<>
 <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">{[["Aliran keluar",summary.cash_out_sen],["Perbelanjaan diketahui",summary.known_expense_sen],["Prinsipal hutang dibayar",summary.principal_repaid_sen],["Pendapatan",summary.income_sen],["Pinjaman diterima",summary.borrowed_sen],["Kutipan hutang",summary.collected_sen],["Aliran masuk",summary.cash_in_sen],["Pindahan/simpanan dalaman",summary.internal_movement_sen]].map(([k,v])=><div key={k} className="zaimu-card p-4"><p className="text-xs text-slate-600">{k}</p><p className="mt-2 zaimu-money text-xl font-bold">{money(Number(v))}</p></div>)}</section>
 {(summary.unknown_debt_split>0||summary.funding_mismatch>0)&&<p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{summary.unknown_debt_split} transaksi hutang tanpa pecahan lengkap; {summary.funding_mismatch} transaksi dengan dana tidak sepadan. Semak sebelum menggunakan laporan.</p>}
 <section className="zaimu-card p-5"><h2 className="font-bold">Family Contribution</h2><p className="text-xs text-slate-600">Sumber dana bagi aliran keluar sebenar; dana bersama tidak diagih 50:50.</p>{totals.map((s,i)=><div key={i} className="mt-3"><div className="zaimu-row text-sm"><b>{s.label}</b><span>{money(s.total)} · {denominator?(100*s.total/denominator).toFixed(1):"0"}%</span></div><div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-blue-600" style={{width:(denominator?100*s.total/denominator:0)+"%"}}/></div></div>)}
 <h3 className="mt-5 font-semibold text-sm">By category</h3>{report.contributions.map((c,i)=><div key={i} className="mt-2 flex justify-between text-xs"><span>{c.category} · {sources.get(c.owner_kind+":"+(c.owner_user_id??""))?.label}</span><b>{money(c.amount_sen)}</b></div>)}</section>
 <section className="zaimu-card p-5"><h2 className="font-bold">Category report</h2>{report.categories.map(c=><div key={c.category} className="mt-3 border-t pt-3 flex justify-between text-sm"><span>{c.category}</span><div className="text-right"><b>{money(c.cash_out_sen)}</b><p className="text-xs text-slate-600">Expense {money(c.known_expense_sen)}</p></div></div>)}</section>
 <section className="zaimu-card p-5"><h2 className="font-bold">Export report</h2><p className="text-xs text-slate-600">Fail mengandungi data kewangan ujian. CSV, JSON, Excel dan ZIP laporan; bukan backup pemulihan.</p><div className="mt-3 flex flex-wrap gap-2">{["csv","json","xlsx","zip"].map(f=><a key={f} href={"/dashboard/reports/export?format="+f+"&period="+p.period} className="zaimu-secondary">{f.toUpperCase()}</a>)}</div><p className="mt-3 text-xs text-slate-600">{summary.count} transaksi · Amaun export dalam sen.</p></section>
 </>}
 </main>;
}
