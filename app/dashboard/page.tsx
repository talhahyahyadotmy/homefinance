import Link from "next/link";
import LegacyDemo from "./legacy-demo";
import AvailableFunds from "./available-funds";
import { uatContext } from "../../lib/uat-context";
import { period, type FinanceReport } from "../../lib/finance-report";
import { authEnvironment } from "../../lib/auth-environment";
import { balances, forecast, contribution, sen } from "../../lib/dashboard-present.mjs";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const money=(v:number|null|undefined)=>v==null||sen(v)===null?"—":new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(v/100);
const horizons=[7,14,30,90];
const quick=[["/dashboard/uat","Bills","Semak bil, rekod pembayaran"],["/dashboard/transactions","Transactions","Rekod transaksi dan sejarah"],["/dashboard/debts","Debt & Loans","Semak baki hutang"],["/dashboard/assets","Assets","Servis dan pembaharuan"],["/dashboard/shopping","Shop","Senarai belian dan harga"],["/dashboard/calendar","Calendar","Semak acara dan unjuran"],["/dashboard/reports","Reports","Laporan kewangan"]];
const labels:Record<string,string>={you:"Dana peribadi anda",partner:"Dana peribadi pasangan",joint:"Dana bersama",external:"Dana luar",unallocated:"Belum diperuntukkan"};
function Metric({label,value,note}:{label:string;value:number|null|undefined;note?:string}){
 return <div className="zaimu-card p-4 sm:p-5"><p className="text-sm font-medium text-slate-600">{label}</p><p className="zaimu-money mt-2 text-2xl font-semibold tracking-tight">{money(value)}</p>{note&&<p className="mt-2 text-xs text-slate-600">{note}</p>}</div>;
}
function Unavailable({children}:{children:React.ReactNode}){return <p role="status" className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{children}</p>}
export default async function Dashboard({searchParams}:{searchParams:Promise<{days?:string}>}){
 const {db,user,member,sandbox}=await uatContext();
 const {days:raw}=await searchParams;
 const days=horizons.includes(Number(raw))?Number(raw):30;
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const p=period(today.slice(0,7));const first=p.from!,last=p.to!;
 const end=new Date(today+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+days);const until=end.toISOString().slice(0,10);
 const fetchUntil=until>last?until:last;
 const [parent,billResult,forecastResult,reportResult]=await Promise.all([
   db.rpc("own_dashboard_summary"),
   sandbox?db.from("commitment_balances").select("id,due_on,amount_sen,paid_sen,outstanding_sen,is_estimate",{count:"exact"}).eq("household_id",sandbox.id).lte("due_on",last).order("due_on").limit(1000):null,
   sandbox?db.from("financial_forecast").select("event_id,event_type,title,due_on,amount_sen,is_estimate",{count:"exact"}).eq("household_id",sandbox.id).lte("due_on",fetchUntil).order("due_on").limit(1000):null,
   sandbox?db.rpc("uat_finance_report",{p_household:sandbox.id,p_from:first,p_to:last}):null
 ]);
 const identity=parent.error||parent.data?.household_id!==member.household_id?null:parent.data;
 const billRows=billResult?.data??[];
 const forecastRows=forecastResult?.data??[];
 const k=sandbox&&billResult&&!billResult.error&&billResult.count===billRows.length?balances(billRows,first,last):null;
 const f=sandbox&&forecastResult&&!forecastResult.error&&forecastResult.count===forecastRows.length?forecast(forecastRows,today,until,last):null;
 const report=reportResult&&!reportResult.error?reportResult.data as FinanceReport|null:null;
 const c=report&&report.summary&&Array.isArray(report.contributions)?contribution(report.contributions,report.summary,user.id):null;
 const preview=authEnvironment().preview;
 return <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
   <header className="flex flex-wrap items-start justify-between gap-3">
    <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-widest text-blue-700">Financial overview · {today.slice(0,7)}</p><h1 className="mt-2 break-words text-2xl font-bold tracking-tight sm:text-3xl">Selamat datang, {identity?.display_name??"Zaimu member"}.</h1><p className="mt-1 break-words text-sm text-slate-600">{identity?.household_name??"Private household"} · {member.role==="admin"?"Admin":"Member"}</p></div>
    <form action="/auth/logout" method="post"><button className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold">Log out</button></form>
   </header>
   <aside className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><strong>{preview?"PREVIEW / SYNTHETIC DATA":"UAT SANDBOX / TEST DATA"}</strong><p className="mt-1">Angka kewangan di bawah ialah rekod ujian dalam sandbox, bukan baki bank atau data kewangan keluarga sebenar.</p></aside>
   {!sandbox?<section className="zaimu-card p-5"><h2 className="font-semibold">Sandbox belum tersedia</h2><p className="mt-2 text-sm text-slate-600">Tiada angka kewangan sehingga sandbox diwujudkan melalui aliran Bills yang sedia ada.</p><Link href="/dashboard/uat" prefetch={false} className="zaimu-action mt-4 text-sm">Buka Bills</Link></section>:<>
   <section aria-labelledby="required-title" className="grid min-w-0 gap-4 lg:grid-cols-3">
     <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5 lg:col-span-2 sm:p-6"><p id="required-title" className="text-sm font-semibold text-blue-900">Required Funds · baki bil dijana</p><p className="zaimu-money mt-2 text-3xl font-bold text-blue-950 sm:text-4xl">{money(k?.required)}</p>
      {k?<><div className="mt-4 grid gap-3 sm:grid-cols-2"><div><p className="text-xs text-blue-900">Baki bil bulan ini</p><p className="zaimu-money text-xl font-semibold">{money(k.currentOutstanding)}</p></div><div><p className="text-xs text-blue-900">Tunggakan sebelum {first}</p><p className="zaimu-money text-xl font-semibold">{money(k.arrears)}</p></div></div><p className="mt-4 text-xs text-blue-900">Baki confirmed {money(k.confirmed)} · termasuk anggaran {money(k.estimate)}. Bil dijana sahaja; tidak termasuk forecast atau bil belum dijana.</p></>:<Unavailable>Jumlah tidak tersedia atau data bil tidak lengkap.</Unavailable>}
      <p className="mt-2 text-xs text-blue-900">{f?f.projectionCount+" unjuran bil belum dijana hingga akhir bulan.":"Kelengkapan bil belum dijana belum dapat disahkan."} Semak forecast; jangan anggap jumlah ini keseluruhan keperluan kewangan.</p>
     </div>
     <div className="zaimu-card p-5"><h2 className="text-sm font-semibold">Payment progress · bil bulan ini</h2><p className="zaimu-money mt-2 text-2xl font-bold">{money(k?.paid)}</p><p className="mt-1 text-xs text-slate-600">Bayaran direkodkan untuk bil bertarikh bulan ini, tanpa mengira tarikh pembayaran. Bukan cash flow bulan ini.</p>{k?.progress!=null?<><progress aria-label="Payment progress untuk bil bulan ini" className="mt-4 h-3 w-full accent-blue-600" value={k.progress} max={100}/><p className="mt-1 text-sm font-semibold">{k.progress}% daripada jumlah bil dijana (termasuk anggaran)</p></>:<p className="mt-3 text-xs text-slate-600">Progress belum tersedia.</p>}</div>
   </section>
   <section aria-label="Current month and arrears" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <Metric label="Current Month Commitments" value={k?.total} note="Jumlah bil dijana mengikut due date bulan ini; termasuk anggaran."/>
      <Metric label="Outstanding Arrears" value={k?.arrears} note="Baki bil dengan due date sebelum bulan ini. Tidak dikira dua kali."/>
      <Metric label="Confirmed Payments" value={k?.paid} note="Alokasi transaksi aktif untuk bil bulan ini; auto-debit bukan bukti bayar."/>
   </section>
   <section className="grid min-w-0 gap-4 xl:grid-cols-2">
     <div className="zaimu-card min-w-0 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Attention List</h2><Link href="/dashboard/calendar" prefetch={false} className="text-sm font-semibold text-blue-700 underline">Lihat semua</Link></div><p className="mt-1 text-xs text-slate-600">Maksimum 6 acara overdue, due hari ini, anggaran atau amaun tidak diketahui dalam horizon.</p>{!f?<Unavailable>Data forecast tidak lengkap atau gagal dimuatkan.</Unavailable>:!f.attention.length?<p className="mt-4 text-sm text-slate-600">Tiada acara yang memerlukan perhatian dalam horizon dipilih.</p>:<ul className="mt-3 divide-y divide-slate-100">{f.attention.map(event=><li key={event.event_id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm"><div className="min-w-0"><p className="break-words font-semibold">{event.title}</p><p className="text-xs text-slate-600">{event.due_on} · {event.event_type==="projected_bill"?"Unissued projection":event.due_on<today?"Overdue":event.due_on===today?"Due today":"Upcoming"}{event.is_estimate?" · Estimate":""}</p></div><b className="zaimu-money">{event.amount_sen===null?"Unknown":money(sen(event.amount_sen))}</b></li>)}</ul>}</div>
     <div className="zaimu-card min-w-0 p-5"><h2 className="text-lg font-semibold">Financial Forecast</h2><nav aria-label="Forecast horizon" className="mt-3 flex flex-wrap gap-2">{horizons.map(d=><Link key={d} href={"/dashboard?days="+d} prefetch={false} aria-current={d===days?"page":undefined} className={"inline-flex min-h-11 items-center rounded-xl border px-3 text-sm font-semibold "+(d===days?"border-blue-600 bg-blue-600 text-white":"border-slate-200 bg-white")}>{d} hari</Link>)}</nav><p className="mt-3 text-xs text-slate-600">Hingga {until}, termasuk acara tertunggak. Tidak ditambah kepada Required Funds.</p>{f?<><p className="zaimu-money mt-2 text-3xl font-bold">{money(f.known)}</p><dl className="mt-3 space-y-2 text-sm"><div className="flex flex-wrap justify-between gap-2"><dt>Termasuk anggaran</dt><dd className="zaimu-money font-semibold">{money(f.estimate)}</dd></div><div className="flex flex-wrap justify-between gap-2"><dt>Amaun sebelum hari ini</dt><dd className="zaimu-money font-semibold">{money(f.overdue)}</dd></div><div className="flex flex-wrap justify-between gap-2"><dt>Acara tanpa amaun diketahui</dt><dd className="font-semibold">{f.unknown}</dd></div></dl><p className="mt-3 text-xs text-slate-600">Amaun tidak diketahui tidak dikira sebagai RM0. Mileage-only, hutang tanpa jadual dan bil fleksibel belum dijana mungkin tidak termasuk.</p></>:<Unavailable>Forecast tidak tersedia. Tiada jumlah separa dipaparkan.</Unavailable>}<Link href={"/dashboard/calendar?days="+days} prefetch={false} className="mt-4 inline-block text-sm font-semibold text-blue-700 underline">Buka Financial Calendar</Link></div>
   </section>
   <section className="grid min-w-0 gap-4 xl:grid-cols-2">
     <div className="zaimu-card p-5"><h2 className="text-lg font-semibold">Actual Family Contribution</h2><p className="mt-1 text-xs text-slate-600">Sumber dana bagi aliran keluar direkodkan dalam {p.period}. Dana bersama tidak diagih 50:50.</p>{c?<><p className="zaimu-money mt-3 text-2xl font-bold">{money(c.sum)}</p><dl className="mt-3 space-y-3">{c.groups.map(item=><div key={item.key}><div className="flex flex-wrap justify-between gap-2 text-sm"><dt>{labels[item.key]}</dt><dd className="zaimu-money font-semibold">{money(item.amount)}</dd></div><progress aria-label={labels[item.key]} className="mt-1 h-2 w-full accent-blue-600" value={item.amount} max={c.sum||1}/></div>)}</dl></>:<Unavailable>Laporan belum tersedia atau sumber dana tidak sepadan. Semak Reports sebelum menggunakan jumlah.</Unavailable>}<Link href={"/dashboard/reports?period="+p.period} prefetch={false} className="mt-4 inline-block text-sm font-semibold text-blue-700 underline">Lihat laporan lengkap</Link></div>
     <div className="zaimu-card p-5"><h2 className="text-lg font-semibold">Available Funds Simulator</h2><p className="mt-1 text-xs text-slate-600">Bandingkan dana anda dengan amaun forecast diketahui untuk horizon dipilih. Tiada transaksi atau perubahan rekod.</p>{f?<AvailableFunds key={days} known={f.known} estimate={f.estimate} unknown={f.unknown}/>:<Unavailable>Simulator menunggu forecast yang lengkap.</Unavailable>}<Link href={"/dashboard/calendar?days="+days} prefetch={false} className="mt-4 inline-block text-sm font-semibold text-blue-700 underline">Pilih acara dalam simulator Calendar</Link></div>
   </section>
   </>}
   <section className="zaimu-card p-5"><h2 className="text-lg font-semibold">Quick Actions</h2><div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{quick.map(([href,label,note])=><Link key={href} href={href} prefetch={false} className="flex min-h-16 flex-col justify-center rounded-xl border border-slate-200 p-3 hover:bg-blue-50"><span className="font-semibold text-blue-700">{label} <span aria-hidden="true">›</span></span><span className="text-xs text-slate-600">{note}</span></Link>)}</div></section>
   <details className="zaimu-card p-5"><summary className="cursor-pointer font-semibold">Household induk · maklumat berasingan</summary><p className="mt-2 text-xs text-slate-600">Bukan angka sandbox di atas. Data kewangan sebenar belum diluluskan untuk import.</p>{identity?<div className="mt-3 grid gap-2 sm:grid-cols-3"><Metric label="Baki semua bil induk" value={sen(identity.outstanding_sen)}/><p className="p-3 text-sm">Categories: {identity.category_count??"—"}</p><p className="p-3 text-sm">Commitments: {identity.commitment_count??"—"}</p></div>:<Unavailable>Maklumat household tidak tersedia.</Unavailable>}</details>
   <LegacyDemo/>
 </main>;
}
