import { ModuleHeader } from "../module-ui";
import Link from "next/link";
import { uatContext } from "../../../lib/uat-context";
export const dynamic="force-dynamic";
export default async function More(){
 const {member}=await uatContext();
 const groups=[
  {title:"Workspace",links:[["/dashboard/transactions","Transactions & Recycle Bin"],["/dashboard/debts","Debt & Loans"],["/dashboard/reports","Reports & Contributions"]]},
  {title:"Household",links:[["/dashboard/calendar","Calendar & Forecast"],["/dashboard/reminders","Reminders & Daily Digest · 8 PM MYT"],["/dashboard/uat#notifications","Notifications · Bills inbox"]]},
  {title:"Settings",links:[["/dashboard/opening","Opening Data & Legacy Archive"],...(member.role==="admin"?[["/dashboard/backup","Backup & Recovery"]]:[])]}
 ];
 return <main className="zaimu-module">
 <ModuleHeader title="Lain-lain & Tetapan" subtitle={"Keluarga Zaimu · "+(member.role==="admin"?"Admin":"Ahli")}/>
 <Link href="/dashboard/household" prefetch={false} className="zaimu-card-tint flex items-center justify-between gap-3 p-4 text-sm font-semibold text-slate-900 no-underline transition hover:border-blue-300">
  <span>
   <span className="block font-bold">Ahli Keluarga &amp; Jemput Pasangan</span>
   <span className="block text-xs font-normal text-slate-600">Urus akses Google Sign-In untuk 2 ahli &amp; senarai semak ujian</span>
  </span>
  <span aria-hidden="true" className="text-blue-700">›</span>
 </Link>
 {groups.map(group=><section key={group.title} className="zaimu-card overflow-hidden p-3"><h2 className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600">{group.title}</h2>{group.links.map(([href,name])=><Link key={href} href={href} prefetch={false} className="zaimu-more-link">{name}<span aria-hidden="true">›</span></Link>)}{group.title==="Settings"&&<form action="/auth/logout" method="post"><button className="zaimu-more-link w-full text-left" type="submit">Log out<span aria-hidden="true">›</span></button></form>}</section>)}
 <p className="text-xs leading-relaxed text-slate-600">Untuk pemasangan, gunakan Add to Home Screen / Install app jika tersedia dalam browser. Aplikasi memerlukan internet; tiada cache offline untuk rekod kewangan.</p>
 </main>;
}
