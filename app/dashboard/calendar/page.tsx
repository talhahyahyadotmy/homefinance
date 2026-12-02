import ForecastSimulator from "./forecast-simulator";
import { uatContext } from "../../../lib/uat-context";
export const dynamic="force-dynamic";
export const revalidate=0;
const money=(v:number)=>new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(v/100);
const labels:Record<string,string>={bill:"Bill",unpaid_service:"Unpaid service",maintenance:"Maintenance due",road_tax:"Road tax",insurance:"Insurance",warranty:"Warranty",shopping:"Shopping",projected_bill:"Projected bill"};
export default async function Calendar({searchParams}:{searchParams:Promise<{days?:string}>}){
 const {db,sandbox}=await uatContext();const p=await searchParams;
 const days=[7,14,30,90].includes(Number(p.days))?Number(p.days):30;
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const end=new Date(today+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+days);const until=end.toISOString().slice(0,10);
 const result=sandbox?await db.from("financial_forecast").select("*",{count:"exact"}).eq("household_id",sandbox.id).lte("due_on",until).order("due_on").limit(1000):null;
 const rows=result?.data??[];const complete=!!result&&!result.error&&result.count===rows.length;
 const known=rows.reduce((a,r)=>a+Number(r.amount_sen??0),0);const arrears=rows.filter(r=>r.due_on<today).reduce((a,r)=>a+Number(r.amount_sen??0),0);
 const unknown=rows.filter(r=>r.amount_sen===null).length;const estimate=rows.filter(r=>r.is_estimate&&r.amount_sen!==null).reduce((a,r)=>a+Number(r.amount_sen),0);
 return <main className="mx-auto min-h-screen max-w-3xl space-y-5 px-5 py-8"><header className="flex justify-between"><div><h1 className="text-2xl font-bold">Financial Calendar</h1><p className="text-xs text-slate-600">zaimu. · Development</p></div><a href="/dashboard" className="text-sm font-semibold text-blue-700 underline">Home</a></header><section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><b>UAT SANDBOX ONLY</b><p>Forecast merangkumi bil dijana, unjuran komitmen berulang dan acara kewangan lain. Unjuran bukan bil yang telah dijana. Amaun belum diketahui tidak dikira sebagai RM0.</p></section>
 <nav className="flex flex-wrap gap-2">{[7,14,30,90].map(d=><a key={d} href={"?days="+d} className={"rounded-xl px-4 py-2 text-sm font-semibold "+(d===days?"bg-blue-600 text-white":"bg-white border border-slate-200")}>{d} hari</a>)}</nav>
 {!sandbox?<p>Initialize sandbox pada halaman Bills dahulu.</p>:!complete?<p role="alert">Data kalender tidak lengkap. Jumlah tidak dipaparkan.</p>:<>
 <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5"><p className="text-sm text-blue-900">Known forecast hingga {until} (termasuk tunggakan)</p><p className="text-3xl font-bold text-blue-900">{Number.isSafeInteger(known)?money(known):"—"}</p><p className="mt-2 text-sm">Amaun diketahui sebelum hari ini {money(arrears)} · termasuk anggaran {money(estimate)}</p><p className="mt-2 text-sm font-semibold">{unknown} acara tanpa jumlah diketahui</p></section>
 <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Upcoming &amp; overdue</h2>{rows.map(r=><div key={r.event_id} className="mt-3 flex justify-between gap-3 border-t border-slate-100 pt-3 text-sm"><div><b>{r.title}</b><p className="text-xs text-slate-600">{r.due_on} · {labels[r.event_type]??r.event_type}{r.due_on<today?(r.event_type==="projected_bill"?" · Unissued projection":" · Overdue"):""}</p></div><div className="text-right"><b>{r.amount_sen===null?"Unknown":money(Number(r.amount_sen))}</b>{r.is_estimate&&<p className="text-xs text-slate-500">Estimate</p>}</div></div>)}{!rows.length&&<p className="mt-3 text-sm text-slate-600">Tiada acara.</p>}</section>
 <ForecastSimulator key={days} events={rows.map(r=>({id:r.event_id,title:r.title,due:r.due_on,amount:r.amount_sen===null?null:Number(r.amount_sen),estimate:r.is_estimate}))}/>
 <p className="text-xs text-slate-500">Mileage-only maintenance tidak dimasukkan sehingga tarikh diketahui. Hutang tanpa jadual bayaran dan bil fleksibel yang belum dijana tidak dimasukkan. Unjuran tidak menjana bil atau transaksi. Penjanaan Cron belum aktif. Simulator tidak mengubah rekod.</p></>}
 </main>;
}
