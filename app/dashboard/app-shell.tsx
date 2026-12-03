"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const groups = [
  {label:"Workspace", items:[{href:"/dashboard",label:"Home",icon:"M3 10l9-7 9 7v10H3z M9 20v-7h6v7"},{href:"/dashboard/uat",label:"Bills",icon:"M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h8"},{href:"/dashboard/transactions",label:"Transactions",icon:"M4 7h16 M4 12h16 M4 17h10"},{href:"/dashboard/debts",label:"Debt & Loans",icon:"M3 6h18v12H3z M3 10h18 M7 15h3"},{href:"/dashboard/reports",label:"Reports",icon:"M4 20V10 M10 20V4 M16 20V14 M22 20H2"}]},
  {label:"Household", items:[{href:"/dashboard/assets",label:"Assets",icon:"M3 15l2-7h14l2 7v5h-3v-3H6v3H3z M7 14h2 M15 14h2"},{href:"/dashboard/shopping",label:"Shop",icon:"M3 4h2l3 12h10l3-9H6 M9 21h.01 M18 21h.01"},{href:"/dashboard/calendar",label:"Calendar",icon:"M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18"}]},
  {label:"Settings", items:[{href:"/dashboard/more",label:"More",icon:"M5 12h.01 M12 12h.01 M19 12h.01"}]},
];
const items=groups.flatMap(group=>group.items);
const mobile= ["/dashboard","/dashboard/uat","/dashboard/assets","/dashboard/shopping","/dashboard/more"].map(href=>items.find(item=>item.href===href)!);
type NavItem=(typeof items)[number];
function Glyph({path}:{path:string}){return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>}
function NavLink({item,selected,sectionActive=false}:{item:NavItem;selected:boolean;sectionActive?:boolean}){
 return <Link href={item.href} prefetch={false} aria-current={selected?"page":undefined} data-active={selected||sectionActive} className="zaimu-nav-link"><Glyph path={item.icon}/><span>{item.label}</span></Link>;
}
export default function DashboardLayout({children}:{children:React.ReactNode}){
 const pathname=usePathname();
 const active=(href:string)=>href==="/dashboard"?pathname===href:pathname===href||pathname.startsWith(href+"/");
 const extraLabels:[string,string][]=[["/dashboard/backup","Backup & Recovery"],["/dashboard/reminders","Reminders & Digest"],["/dashboard/opening","Opening & Archive"]];
 const current=items.find(item=>active(item.href));
 const extra=extraLabels.find(([href])=>active(href));
 const pageLabel=current?.label??extra?.[1]??"Dashboard";
 const moreActive=pathname!=="/dashboard"&&!mobile.some(item=>active(item.href));
 return <div className="zaimu-shell">
   <a href="#zaimu-content" className="zaimu-skip">Langkau ke kandungan</a>
   <aside className="zaimu-sidebar">
     <Link href="/dashboard" prefetch={false} className="zaimu-brand">zaimu.<span>Manage life. Together.</span></Link>
     <nav aria-label="Desktop navigation">{groups.map(group=><div className="zaimu-nav-group" key={group.label}><p>{group.label}</p>{group.items.map(item=><NavLink key={item.href} item={item} selected={active(item.href)} sectionActive={item.href==="/dashboard/more"&&Boolean(extra)}/>)}</div>)}</nav>
     <div className="zaimu-sidebar-note">Private household<br/><span>Development sandbox</span></div>
   </aside>
   <div className="zaimu-shell-body">
     <header className="zaimu-topbar">
       <div className="zaimu-header-title"><Link href="/dashboard" prefetch={false} className="zaimu-mobile-brand">zaimu.</Link><nav aria-label="Breadcrumb" className="zaimu-crumb"><Link href="/dashboard" prefetch={false}>Workspace</Link><span aria-hidden="true">/</span><span aria-current="page">{pageLabel}</span></nav></div>
       <div className="zaimu-header-actions"><Link href="/dashboard/more" prefetch={false} className="zaimu-household"><Glyph path="M3 10l9-7 9 7v10H3z M9 20v-7h6v7"/><span>Household</span></Link><Link href="/dashboard/uat#notifications" prefetch={false} className="zaimu-icon-action" aria-label="Notifications (Bills inbox)"><Glyph path="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4"/></Link></div>
     </header>
     <div id="zaimu-content" tabIndex={-1} className="zaimu-shell-content">{children}</div>
   </div>
   <nav aria-label="Mobile navigation" className="zaimu-bottom-nav">{mobile.map(item=><NavLink key={item.href} item={item} selected={active(item.href)} sectionActive={item.href==="/dashboard/more"&&moreActive}/>)}</nav>
 </div>;
}
