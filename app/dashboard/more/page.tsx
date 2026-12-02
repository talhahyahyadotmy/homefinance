import Link from "next/link";
import { uatContext } from "../../../lib/uat-context";
export const dynamic="force-dynamic";
export default async function More(){
 const {member}=await uatContext();
 const groups=[
  {title:"Workspace",links:[["/dashboard/transactions","Transactions & Recycle Bin"],["/dashboard/debts","Debt & Loans"],["/dashboard/reports","Reports & Contributions"]]},
  {title:"Household",links:[["/dashboard/calendar","Calendar & Forecast"],["/dashboard/uat#notifications","Notifications · Bills inbox"]]},
  {title:"Settings",links:member.role==="admin"?[["/dashboard/backup","Backup & Recovery"]]:[]}
 ];
 return <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
 <header><h1 className="text-2xl font-bold">More</h1><p className="mt-1 text-sm text-slate-600">Private household · {member.role==="admin"?"Admin":"Member"} · Development sandbox</p></header>
 {groups.map(group=><section key={group.title} className="zaimu-card overflow-hidden p-3"><h2 className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600">{group.title}</h2>{group.links.map(([href,name])=><Link key={href} href={href} prefetch={false} className="zaimu-more-link">{name}<span aria-hidden="true">›</span></Link>)}{group.title==="Settings"&&<form action="/auth/logout" method="post"><button className="zaimu-more-link w-full text-left" type="submit">Log out<span aria-hidden="true">›</span></button></form>}</section>)}
 <p className="text-xs leading-relaxed text-slate-600">Untuk pemasangan, gunakan Add to Home Screen / Install app jika tersedia dalam browser. Aplikasi memerlukan internet; tiada cache offline untuk rekod kewangan.</p>
 </main>;
}
