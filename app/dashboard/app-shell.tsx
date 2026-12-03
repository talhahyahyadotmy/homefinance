"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { IslamicMonogram } from "./islamic-motifs";
import { FormValidationGuard } from "./form-guard";
import { NotificationLiveWatcher } from "./notification-live";
import { ActionToastWatcher } from "./action-toast";

const groups = [
  {
    label:"Workspace",
    items:[
      {href:"/dashboard",label:"Utama",mobileLabel:"Utama",icon:"M3 10l9-7 9 7v10H3z M9 20v-7h6v7"},
      {href:"/dashboard/uat",label:"Bil & Komitmen",mobileLabel:"Bil",icon:"M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h8"},
      {href:"/dashboard/transactions",label:"Transaksi",mobileLabel:"Transaksi",icon:"M4 7h16 M4 12h16 M4 17h10"},
      {href:"/dashboard/debts",label:"Hutang & Pinjaman",mobileLabel:"Hutang",icon:"M3 6h18v12H3z M3 10h18 M7 15h3"},
      {href:"/dashboard/reports",label:"Laporan",mobileLabel:"Laporan",icon:"M4 20V10 M10 20V4 M16 20V14 M22 20H2"}
    ]
  },
  {
    label:"Household",
    items:[
      {href:"/dashboard/assets",label:"Aset & Servis",mobileLabel:"Aset",icon:"M3 15l2-7h14l2 7v5h-3v-3H6v3H3z M7 14h2 M15 14h2"},
      {href:"/dashboard/shopping",label:"Belian & Harga",mobileLabel:"Belian",icon:"M3 4h2l3 12h10l3-9H6 M9 21h.01 M18 21h.01"},
      {href:"/dashboard/calendar",label:"Kalendar",mobileLabel:"Kalendar",icon:"M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18"},
      {href:"/dashboard/reminders",label:"Peringatan 8 PM",mobileLabel:"Peringatan",icon:"M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4"}
    ]
  },
  {
    label:"Settings",
    items:[
      {href:"/dashboard/opening",label:"Data & Arkib",mobileLabel:"Arkib",icon:"M21 8v13H3V8 M1 3h22v5H1z M10 12h4"},
      {href:"/dashboard/more",label:"Lain-lain",mobileLabel:"Lagi",icon:"M5 12h.01 M12 12h.01 M19 12h.01"}
    ]
  },
];

const items=groups.flatMap(group=>group.items);
const mobile= ["/dashboard","/dashboard/uat","/dashboard/assets","/dashboard/shopping","/dashboard/more"].map(href=>items.find(item=>item.href===href)!);
type NavItem=(typeof items)[number];

function Glyph({path,size=19}:{path:string;size?:number}){
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>;
}

function NavLink({item,selected,sectionActive=false,compact=false}:{item:NavItem;selected:boolean;sectionActive?:boolean;compact?:boolean}){
  return (
    <Link href={item.href} prefetch={false} aria-current={selected?"page":undefined} data-active={selected||sectionActive} className="zaimu-nav-link">
      <Glyph path={item.icon} size={compact?19:18}/>
      <span>{compact?item.mobileLabel:item.label}</span>
    </Link>
  );
}

export default function DashboardLayout({
  children,
  preview=false,
  unreadCount=0,
}:{
  children:React.ReactNode;
  preview?:boolean;
  unreadCount?:number;
}){
  const pathname=usePathname();
  const [liveUnread,setLiveUnread]=useState(unreadCount);
  const active=(href:string)=>href==="/dashboard"?pathname===href:pathname===href||pathname.startsWith(href+"/");
  const extraLabels:[string,string][]=[
    ["/dashboard/backup","Backup & Recovery"],
    ["/dashboard/reminders","Reminders & Digest"],
    ["/dashboard/opening","Opening & Archive"],
    ["/dashboard/notifications","Notifikasi"],
    ["/dashboard/household","Keluarga & Jemputan"],
  ];
  const current=items.find(item=>active(item.href));
  const extra=extraLabels.find(([href])=>active(href));
  const pageLabel=current?.label??extra?.[1]??"Dashboard";
  const moreActive=pathname!=="/dashboard"&&!mobile.some(item=>active(item.href));
  const badgeText=liveUnread>9?"9+":String(liveUnread);

  return (
    <div className="zaimu-shell">
      <FormValidationGuard />
      <Suspense fallback={null}>
        <ActionToastWatcher />
      </Suspense>
      <NotificationLiveWatcher initialUnread={unreadCount} onUnreadChange={setLiveUnread} />
      <a href="#zaimu-content" className="zaimu-skip">Langkau ke kandungan</a>
      <aside className="zaimu-sidebar">
        <Link href="/dashboard" prefetch={false} className="zaimu-brand">
          <IslamicMonogram size={36}/>
          <span>
            <span className="zaimu-brand-name">zaimu.</span>
            <span className="zaimu-brand-sub">Manage life. Together.</span>
          </span>
        </Link>

        <Link href="/dashboard/household" prefetch={false} className="zaimu-workspace-pill" aria-label="Urus ahli keluarga dan jemput pasangan">
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="zaimu-squircle bg-blue-50 text-blue-700" style={{width:"1.9rem",height:"1.9rem",borderRadius:".55rem"}}>
              <Glyph path="M3 10l9-7 9 7v10H3z M9 20v-7h6v7" size={15}/>
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-bold text-slate-900">Keluarga Zaimu</span>
              <span className="block truncate text-[11px] text-slate-500">Ahli &amp; jemputan</span>
            </span>
          </span>
          <Glyph path="M9 6l6 6-6 6" size={14}/>
        </Link>

        <nav aria-label="Desktop navigation">
          {groups.map(group=>(
            <div className="zaimu-nav-group" key={group.label}>
              <p>{group.label}</p>
              {group.items.map(item=>(
                <NavLink
                  key={item.href}
                  item={item}
                  selected={active(item.href)}
                  sectionActive={item.href==="/dashboard/more"&&(active("/dashboard/backup")||active("/dashboard/notifications")||active("/dashboard/household"))}
                />
              ))}
            </div>
          ))}
        </nav>

        <div className="zaimu-sidebar-note">
          Ruang keluarga peribadi<br/>
          <span>{preview?"Mod preview · data simulasi":"Ruang rasmi · MYR"}</span>
        </div>
      </aside>

      <div className="zaimu-shell-body">
        <header className="zaimu-topbar">
          <div className="zaimu-header-title">
            {/* Compact single-row mobile header: monogram + current page title */}
            <Link href="/dashboard" prefetch={false} className="zaimu-mobile-brand inline-flex min-w-0 items-center gap-2">
              <IslamicMonogram size={26}/>
              <span className="truncate text-[15px] font-bold tracking-tight text-slate-900">
                {pathname==="/dashboard"?"zaimu.":pageLabel}
              </span>
            </Link>
            {/* Desktop breadcrumb */}
            <nav aria-label="Breadcrumb" className="zaimu-crumb hidden lg:flex">
              <Link href="/dashboard" prefetch={false}>Keluarga Zaimu</Link>
              <span aria-hidden="true">›</span>
              <span aria-current="page">{pageLabel}</span>
            </nav>
          </div>
          <div className="zaimu-header-actions">
            <span role="status" className="zaimu-status-pill" title={preview?"Persekitaran preview dengan data simulasi":"Ruang kewangan keluarga aktif"}>
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${preview?"bg-blue-600":"bg-emerald-500"}`}/>
              <span className="hidden sm:inline">{preview?"Preview · Data Simulasi":"Aktif · Keluarga Zaimu"}</span>
              <span className="sm:hidden">{preview?"Preview":"Aktif"}</span>
            </span>
            <Link href="/dashboard/household" prefetch={false} className="zaimu-household hidden sm:inline-flex">
              <Glyph path="M3 10l9-7 9 7v10H3z M9 20v-7h6v7" size={17}/>
              <span>Keluarga</span>
            </Link>
            <Link
              href="/dashboard/notifications"
              prefetch={false}
              className="zaimu-icon-action relative"
              aria-label={liveUnread>0?`Notifikasi (${liveUnread} belum dibaca)`:"Notifikasi pasangan"}
            >
              <Glyph path="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4" size={18}/>
              {liveUnread>0&&(
                <span className="zaimu-bell-badge" aria-hidden="true">
                  {badgeText}
                </span>
              )}
            </Link>
          </div>
        </header>
        <div id="zaimu-content" tabIndex={-1} className="zaimu-shell-content">{children}</div>
      </div>

      <nav aria-label="Mobile navigation" className="zaimu-bottom-nav">
        {mobile.map(item=>(
          <NavLink
            key={item.href}
            item={item}
            compact
            selected={active(item.href)}
            sectionActive={item.href==="/dashboard/more"&&moreActive}
          />
        ))}
      </nav>
    </div>
  );
}
