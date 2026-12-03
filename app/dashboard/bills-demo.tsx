"use client";
import { useState } from "react";
import { ModernSelect } from "./custom-select";

type Bill={id:number;name:string;due:string;total:number;paid:number;estimate:boolean;debit:boolean;priority:number};
const initial:Bill[]=[
{id:1,name:"Bil lama (demo)",due:"2026-12-28",total:8500,paid:0,estimate:false,debit:false,priority:2},
{id:2,name:"Komitmen A (demo)",due:"2027-01-05",total:50000,paid:20000,estimate:false,debit:true,priority:1},
{id:3,name:"Komitmen B (demo)",due:"2027-01-10",total:75000,paid:0,estimate:false,debit:true,priority:1},
{id:4,name:"Utiliti (demo)",due:"2027-01-15",total:12000,paid:0,estimate:true,debit:false,priority:2},
{id:5,name:"Internet (demo)",due:"2027-01-20",total:9900,paid:9900,estimate:false,debit:false,priority:3},
{id:6,name:"Langganan (demo)",due:"2027-01-28",total:3900,paid:0,estimate:false,debit:false,priority:4},
{id:7,name:"Komitmen Februari (demo)",due:"2027-02-05",total:50000,paid:0,estimate:false,debit:true,priority:1}];
const today="2027-01-07";
const money=(sen:number)=>new Intl.NumberFormat("ms-MY",{style:"currency",currency:"MYR"}).format(sen/100);
const remaining=(b:Bill)=>Math.max(0,b.total-b.paid);
const toSen=(s:string)=>{if(!/^\d{1,8}(\.\d{1,2})?$/.test(s)) return null;const [w,f=""]=s.split(".");return Number(w)*100+Number(f.padEnd(2,"0"));};
const horizon=(days:number)=>{const d=new Date(today+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
export default function BillsDemo(){
 const [bills,setBills]=useState(initial);
 const [filter,setFilter]=useState("all");
 const [selected,setSelected]=useState<number[]>([]);
 const [funds,setFunds]=useState("1000");
 const [active,setActive]=useState<number|null>(null);
 const [amount,setAmount]=useState("");
 const [message,setMessage]=useState("");
 const [days,setDays]=useState(30);
 const [sort,setSort]=useState("date");
 const [contribution,setContribution]=useState({admin:20000,member:9900});
 const [split,setSplit]=useState("");
 const current=bills.filter(b=>b.due.startsWith("2027-01"));
 const sum=(rows:Bill[],field:(b:Bill)=>number)=>rows.reduce((a,b)=>a+field(b),0);
 const arrears=sum(bills.filter(b=>b.due<today),remaining);
 const forecast=sum(bills.filter(b=>b.due<=horizon(days)),remaining);
 const chosen=sum(bills.filter(b=>selected.includes(b.id)),remaining);
 const budget=toSen(funds);
 const shown=bills.filter(b=>filter==="all"||(filter==="unpaid"&&remaining(b)>0)||(filter==="paid"&&remaining(b)===0)||(filter==="overdue"&&remaining(b)>0&&b.due<today)).sort((a,b)=>sort==="priority"?a.priority-b.priority||a.due.localeCompare(b.due):a.due.localeCompare(b.due));
 const target=bills.find(b=>b.id===active);
 function open(b:Bill){setActive(b.id);setAmount((b.estimate?b.total:remaining(b))/100+"");setSplit("");setMessage("");}
 function apply(){
  if(!target)return;const n=toSen(amount);if(n===null||n<=0){setMessage("Masukkan amaun RM yang sah.");return;}
  if(target.estimate){setBills(old=>old.map(b=>b.id===target.id?{...b,total:n,estimate:false}:b));setMessage("Amaun bil sebenar disahkan (simulasi).");}
  else{const a=toSen(split);if(n>remaining(target)||a===null||a>n){setMessage("Amaun mesti dalam baki dan sumbangan Admin antara RM0 hingga jumlah bayaran.");return;}setBills(old=>old.map(b=>b.id===target.id?{...b,paid:b.paid+n}:b));setContribution(c=>({admin:c.admin+a,member:c.member+n-a}));setMessage("Pembayaran simulasi direkod sekali.");}
  setActive(null);
 }
 return <section className="mt-8 space-y-5">
 <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><p className="font-bold text-amber-900">UAT SANDBOX · DATA SIMULASI</p><p className="mt-1 text-sm text-amber-900">Tarikh contoh: 7 Januari 2027. Tiada rekod di bawah dihantar ke database. Refresh akan reset simulasi.</p><button className="mt-3 text-sm font-semibold underline" onClick={()=>{setBills(initial);setSelected([]);setActive(null);setContribution({admin:20000,member:9900});setMessage("Simulasi direset.");}}>Reset demo</button></div>
 <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
 {[[ "Komitmen Januari",sum(current,b=>b.total)],["Sudah dibayar",sum(current,b=>b.paid)],["Baki Januari",sum(current,remaining)],["Overdue termasuk lama",arrears]].map(([label,value])=><div key={label} className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-600">{label}</p><p className="mt-2 text-xl font-bold tabular-nums">{money(Number(value))}</p></div>)}
 </div>
 <div className="rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold">Financial Forecast</h3><p className="text-sm text-slate-600">Baki komitmen sehingga tarikh pilihan, termasuk overdue; bukan baki bank.</p><div className="mt-3 flex flex-wrap gap-2">{[7,14,30,90].map(d=><button key={d} aria-pressed={days===d} className={"rounded-lg px-3 py-2 text-sm "+(days===d?"bg-blue-600 text-white":"bg-slate-100")} onClick={()=>setDays(d)}>{d} hari</button>)}</div><p className="mt-3 text-2xl font-bold text-blue-700">{money(forecast)}</p><p className="text-xs text-slate-500">Termasuk amaun anggaran. Tiada maintenance atau shopping dirancang dalam demo ini.</p></div>
 <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"><h3 className="font-bold text-lg">Bills & commitments</h3><div className="my-3 flex flex-wrap items-center gap-2">{[["all","All"],["unpaid","Unpaid"],["paid","Paid"],["overdue","Overdue"]].map(([id,label])=><button key={id} aria-pressed={filter===id} className={"rounded-lg px-3 py-2 text-xs font-semibold "+(filter===id?"bg-blue-600 text-white":"bg-slate-100")} onClick={()=>setFilter(id)}>{label}</button>)}<div className="w-40"><ModernSelect name="sort" defaultValue={sort} ariaLabel="Sort bills" onValueChange={v=>setSort(v)} options={[{value:"date",label:"Due date"},{value:"priority",label:"Priority"}]}/></div></div>
 {shown.map(b=><div key={b.id} className="border-t border-slate-100 py-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold">{b.name}</p><p className="text-xs text-slate-500">{b.due} · P{b.priority} · {b.debit?"Expected debit · ":""}{b.estimate?"Estimate · ":""}{remaining(b)===0?"Paid":b.due<today?"Overdue":b.paid>0?"Partial":"Unpaid"}</p></div><div className="shrink-0 text-right"><p className="font-bold">{money(remaining(b))}</p><p className="text-xs text-slate-500">of {money(b.total)}</p></div></div>
 {remaining(b)>0&&<div className="mt-3 flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={selected.includes(b.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,b.id]:old.filter(x=>x!==b.id))}/> Plan payment</label><button onClick={()=>open(b)} className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700">{b.estimate?"Confirm actual bill":"Record payment (demo)"}</button></div>}</div>)}
 {shown.length===0&&<p className="py-4 text-sm text-slate-500">Tiada bil untuk penapis ini.</p>}
 {target&&<div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4"><p className="font-semibold">{target.name}</p><label className="mt-3 block text-sm">{target.estimate?"Amaun sebenar RM":"Bayaran RM"}<input inputMode="decimal" className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2" value={amount} onChange={e=>setAmount(e.target.value)}/></label>{!target.estimate&&<label className="mt-3 block text-sm">Sumber Admin RM (baki daripada Member)<input inputMode="decimal" className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2" value={split} onChange={e=>setSplit(e.target.value)}/></label>}<div className="mt-4 flex gap-2"><button className="rounded-lg bg-blue-600 px-4 py-2 text-white" onClick={apply}>Confirm demo</button><button className="rounded-lg border px-4 py-2" onClick={()=>setActive(null)}>Cancel</button></div></div>}
 <p role="status" className="mt-2 text-sm text-slate-700">{message}</p></div>
 <div className="rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold">Payment Simulator</h3><p className="text-sm text-slate-600">Pilih Plan payment pada bil. Simulasi tidak mengubah bayaran.</p><label className="mt-3 block text-sm">Available funds (RM)<input inputMode="decimal" className="mt-1 block w-full rounded-lg border border-slate-300 p-2" value={funds} onChange={e=>setFunds(e.target.value)}/></label><p className="mt-3 text-sm">Selected: <b>{money(chosen)}</b></p><p className="mt-1 font-semibold">{budget===null?"Masukkan amaun yang sah":budget>=chosen?"Baki dana: "+money(budget-chosen):"Kekurangan dana: "+money(chosen-budget)}</p></div>
 <div className="rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold">Family Contribution (demo)</h3><div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100"><div className="bg-blue-600" style={{width:100*contribution.admin/(contribution.admin+contribution.member)+"%"}}/><div className="bg-violet-400 flex-1"/></div><p className="mt-3 text-sm">Admin: {money(contribution.admin)} · {(100*contribution.admin/(contribution.admin+contribution.member)).toFixed(1)}%</p><p className="mt-1 text-sm">Member: {money(contribution.member)} · {(100*contribution.member/(contribution.admin+contribution.member)).toFixed(1)}%</p><p className="mt-2 text-xs text-slate-500">Jumlah sumber dana, bukan siapa yang menaip rekod. Demo ini hanya dua sumber individu.</p></div>
 </section>;
}
