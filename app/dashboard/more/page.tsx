import Link from "next/link";
import { uatContext } from "../../../lib/uat-context";
export const dynamic="force-dynamic";
export default async function More(){
 const {member}=await uatContext();
 const links=[["/dashboard/transactions","Transactions & Recycle Bin"],["/dashboard/debts","Debt & Loans"],["/dashboard/calendar","Calendar & Forecast"],["/dashboard/reports","Reports & Contributions"],...(member.role==="admin"?[["/dashboard/backup","Backup & Recovery"]]:[]),["/dashboard/uat","Notifications & Recycle Bin"]];
 return <main className="mx-auto max-w-3xl space-y-4 px-5 py-8"><h1 className="text-2xl font-bold">More</h1><p className="text-sm text-slate-600">Development sandbox · Private household</p><div className="rounded-2xl border bg-white p-3">{links.map(([href,name])=><Link key={href} href={href} className="block border-b border-slate-100 p-3 text-sm font-semibold last:border-0">{name}</Link>)}</div><form action="/auth/logout" method="post"><button className="rounded-xl border bg-white px-4 py-3 text-sm font-semibold">Log out</button></form><p className="text-xs text-slate-500">Untuk pemasangan, gunakan Add to Home Screen / Install app jika tersedia dalam browser. Aplikasi memerlukan internet; tiada cache offline untuk rekod kewangan.</p></main>;
}
