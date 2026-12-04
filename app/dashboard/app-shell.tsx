"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { FormValidationGuard } from "./form-guard";
import { NotificationLiveWatcher } from "./notification-live";
import { ActionToastWatcher } from "./action-toast";

const groups = [
  {
    label: "Utama",
    items: [
      { href: "/dashboard", label: "Utama", mobileLabel: "Utama", icon: "M3 10l9-7 9 7v10H3z M9 20v-7h6v7" },
      { href: "/dashboard/bills", label: "Bil & Komitmen", mobileLabel: "Bil", icon: "M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h8" },
      { href: "/dashboard/transactions", label: "Perbelanjaan", mobileLabel: "Rekod", icon: "M4 7h16 M4 12h16 M4 17h10" },
      { href: "/dashboard/debts", label: "Hutang & Pinjaman", mobileLabel: "Hutang", icon: "M3 6h18v12H3z M3 10h18 M7 15h3" },
      { href: "/dashboard/reports", label: "Laporan", mobileLabel: "Laporan", icon: "M4 20V10 M10 20V4 M16 20V14 M22 20H2" },
    ],
  },
  {
    label: "Keluarga",
    items: [
      { href: "/dashboard/assets", label: "Aset & Servis", mobileLabel: "Aset", icon: "M3 15l2-7h14l2 7v5h-3v-3H6v3H3z M7 14h2 M15 14h2" },
      { href: "/dashboard/shopping", label: "Rancangan Perbelanjaan", mobileLabel: "Rancangan", icon: "M3 4h2l3 12h10l3-9H6 M9 21h.01 M18 21h.01" },
      { href: "/dashboard/calendar", label: "Kalendar", mobileLabel: "Kalendar", icon: "M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18" },
      { href: "/dashboard/reminders", label: "Peringatan 8 PM", mobileLabel: "Peringatan", icon: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4" },
    ],
  },
  {
    label: "Tetapan",
    items: [
      { href: "/dashboard/opening", label: "Data & Arkib", mobileLabel: "Arkib", icon: "M21 8v13H3V8 M1 3h22v5H1z M10 12h4" },
      { href: "/dashboard/more", label: "Lain-lain", mobileLabel: "Lagi", icon: "M5 12h.01 M12 12h.01 M19 12h.01" },
    ],
  },
];

const items = groups.flatMap((group) => group.items);
const mobileTabs = [
  { href: "/dashboard", label: "Utama", icon: "M3 10l9-7 9 7v10H3z M9 20v-7h6v7", primary: false },
  { href: "/dashboard/bills", label: "Bil", icon: "M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h8", primary: false },
  { href: "/dashboard/transactions#rekod", label: "Rekod", icon: "M12 5v14 M5 12h14", primary: true },
  { href: "/dashboard/calendar", label: "Kalendar", icon: "M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18", primary: false },
  { href: "/dashboard/more", label: "Lagi", icon: "M5 12h.01 M12 12h.01 M19 12h.01", primary: false },
] as const;

type NavItem = (typeof items)[number];

function Glyph({ path, size = 19 }: { path: string; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

function NavLink({
  item,
  selected,
  sectionActive = false,
}: {
  item: NavItem;
  selected: boolean;
  sectionActive?: boolean;
}) {
  return (
    <Link
      href={item.href}
      prefetch={false}
      aria-current={selected ? "page" : undefined}
      data-active={selected || sectionActive}
      className="zaimu-nav-link"
    >
      <Glyph path={item.icon} size={18} />
      <span>{item.label}</span>
    </Link>
  );
}

export default function DashboardLayout({
  children,
  preview = false,
  unreadCount = 0,
}: {
  children: React.ReactNode;
  preview?: boolean;
  unreadCount?: number;
}) {
  const pathname = usePathname();
  const [liveUnread, setLiveUnread] = useState(unreadCount);

  const active = (href: string) => {
    const clean = href.split("#")[0];
    if (clean === "/dashboard") return pathname === clean;
    if (clean === "/dashboard/bills") {
      return (
        pathname === "/dashboard/bills" ||
        pathname.startsWith("/dashboard/bills/") ||
        pathname === "/dashboard/uat" ||
        pathname.startsWith("/dashboard/uat/")
      );
    }
    return pathname === clean || pathname.startsWith(clean + "/");
  };

  const extraLabels: [string, string][] = [
    ["/dashboard/backup", "Sandaran & Pemulihan"],
    ["/dashboard/reminders", "Peringatan Harian"],
    ["/dashboard/opening", "Data & Arkib"],
    ["/dashboard/notifications", "Notifikasi"],
    ["/dashboard/household", "Keluarga & Jemputan"],
    ["/dashboard/uat", "Bil & Komitmen"],
  ];
  const current = items.find((item) => active(item.href));
  const extra = extraLabels.find(([href]) => active(href));
  const pageLabel = current?.label ?? extra?.[1] ?? "Utama";
  const moreActive =
    pathname !== "/dashboard" &&
    !mobileTabs.some((t) => !t.primary && t.href !== "/dashboard/more" && active(t.href)) &&
    !active("/dashboard/transactions");
  const badgeText = liveUnread > 9 ? "9+" : String(liveUnread);

  return (
    <div className="zaimu-shell">
      <FormValidationGuard />
      <Suspense fallback={null}>
        <ActionToastWatcher />
      </Suspense>
      <NotificationLiveWatcher initialUnread={unreadCount} onUnreadChange={setLiveUnread} />
      <a href="#zaimu-content" className="zaimu-skip">
        Langkau ke kandungan
      </a>
      <aside className="zaimu-sidebar">
        <Link href="/dashboard" prefetch={false} className="zaimu-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/zaimu-emblem.png"
            alt="Zaimu"
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 rounded-lg object-contain"
          />
          <span>
            <span className="zaimu-brand-name">zaimu.</span>
            <span className="zaimu-brand-sub">Manage life. Together.</span>
          </span>
        </Link>

        <Link
          href="/dashboard/household"
          prefetch={false}
          className="zaimu-workspace-pill"
          aria-label="Urus ahli keluarga dan jemput pasangan"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span
              className="zaimu-squircle bg-blue-50 text-blue-700"
              style={{ width: "1.9rem", height: "1.9rem", borderRadius: ".55rem" }}
            >
              <Glyph path="M3 10l9-7 9 7v10H3z M9 20v-7h6v7" size={15} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-bold text-slate-900">Keluarga Zaimu</span>
              <span className="block truncate text-[11px] text-slate-500">Ahli &amp; jemputan</span>
            </span>
          </span>
          <Glyph path="M9 6l6 6-6 6" size={14} />
        </Link>

        <nav aria-label="Desktop navigation">
          {groups.map((group) => (
            <div className="zaimu-nav-group" key={group.label}>
              <p>{group.label}</p>
              {group.items.map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  selected={active(item.href)}
                  sectionActive={
                    item.href === "/dashboard/more" &&
                    (active("/dashboard/backup") ||
                      active("/dashboard/notifications") ||
                      active("/dashboard/household"))
                  }
                />
              ))}
            </div>
          ))}
        </nav>

        <div className="zaimu-sidebar-note">
          Ruang keluarga peribadi
          <br />
          <span>{preview ? "Mod preview · data simulasi" : "Ruang rasmi · MYR"}</span>
        </div>
      </aside>

      <div className="zaimu-shell-body">
        <header className="zaimu-topbar">
          <div className="zaimu-header-title">
            <Link
              href="/dashboard"
              prefetch={false}
              className="zaimu-mobile-brand inline-flex min-w-0 items-center gap-2"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/zaimu-emblem.png"
                alt="Zaimu"
                width={26}
                height={26}
                className="h-6.5 w-6.5 shrink-0 rounded-md object-contain"
              />
              <span className="truncate text-[15px] font-bold tracking-tight text-slate-900">
                {pathname === "/dashboard" ? "zaimu." : pageLabel}
              </span>
            </Link>
            <nav aria-label="Breadcrumb" className="zaimu-crumb hidden lg:flex">
              <Link href="/dashboard" prefetch={false}>
                Keluarga Zaimu
              </Link>
              <span aria-hidden="true">›</span>
              <span aria-current="page">{pageLabel}</span>
            </nav>
          </div>
          <div className="zaimu-header-actions">
            <span
              role="status"
              className="zaimu-status-pill"
              title={
                preview ? "Persekitaran preview dengan data simulasi" : "Ruang kewangan keluarga aktif"
              }
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${preview ? "bg-blue-600" : "bg-emerald-500"}`}
              />
              <span className="hidden sm:inline">
                {preview ? "Preview · Simulasi" : "Aktif · Keluarga Zaimu"}
              </span>
              <span className="sm:hidden">{preview ? "Preview" : "Aktif"}</span>
            </span>
            <Link
              href="/dashboard/household"
              prefetch={false}
              className="zaimu-household hidden sm:inline-flex"
            >
              <Glyph path="M3 10l9-7 9 7v10H3z M9 20v-7h6v7" size={17} />
              <span>Keluarga</span>
            </Link>
            <Link
              href="/dashboard/notifications"
              prefetch={false}
              className="zaimu-icon-action relative"
              aria-label={
                liveUnread > 0 ? `Notifikasi (${liveUnread} belum dibaca)` : "Notifikasi pasangan"
              }
            >
              <Glyph
                path="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4"
                size={18}
              />
              {liveUnread > 0 && (
                <span className="zaimu-bell-badge" aria-hidden="true">
                  {badgeText}
                </span>
              )}
            </Link>
          </div>
        </header>
        <div id="zaimu-content" tabIndex={-1} className="zaimu-shell-content">
          {children}
        </div>
      </div>

      {/* Mobile-first 5-tab bottom navigation with highlighted center + Rekod button */}
      <nav aria-label="Mobile navigation" className="zaimu-bottom-nav">
        {mobileTabs.map((tab) => {
          const isSelected = active(tab.href);
          const isMore = tab.href === "/dashboard/more";
          if (tab.primary) {
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-label="Rekod transaksi baharu"
                aria-current={isSelected ? "page" : undefined}
                className="zaimu-nav-fab"
              >
                <span className="zaimu-nav-fab-circle" aria-hidden="true">
                  <Glyph path={tab.icon} size={20} />
                </span>
                <span>{tab.label}</span>
              </Link>
            );
          }
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isSelected ? "page" : undefined}
              data-active={isSelected || (isMore && moreActive)}
              className="zaimu-nav-link"
            >
              <Glyph path={tab.icon} size={19} />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
