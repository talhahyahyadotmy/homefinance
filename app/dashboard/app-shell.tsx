"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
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
      { href: "/dashboard/more", label: "Lain-lain", mobileLabel: "Lagi", icon: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z" },
    ],
  },
];

const items = groups.flatMap((group) => group.items);
const mobileTabs = [
  { href: "/dashboard", label: "Utama", icon: "M3 10l9-7 9 7v10H3z M9 20v-7h6v7", primary: false },
  { href: "/dashboard/bills", label: "Bil", icon: "M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h8", primary: false },
  { href: "/dashboard/transactions#rekod", label: "Rekod", icon: "M12 5v14 M5 12h14", primary: true },
  { href: "/dashboard/calendar", label: "Kalendar", icon: "M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18", primary: false },
  { href: "/dashboard/more", label: "Lagi", icon: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z", primary: false },
] as const;

type NavItem = (typeof items)[number];

function Glyph({ path, size = 19, strokeWidth = 1.9 }: { path: string; size?: number; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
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
  const router = useRouter();
  const [liveUnread, setLiveUnread] = useState(unreadCount);
  const [chooserOpen, setChooserOpen] = useState(false);

  useEffect(() => {
    setChooserOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!chooserOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setChooserOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [chooserOpen]);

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
    !mobileTabs.some((t) => !t.primary && t.href !== "/dashboard/more" && active(t.href));
  const badgeText = liveUnread > 9 ? "9+" : String(liveUnread);

  function handleChooseAction(dest: "tx" | "shopping") {
    setChooserOpen(false);
    if (dest === "tx") {
      if (pathname === "/dashboard/transactions") {
        window.dispatchEvent(new CustomEvent("zaimu:open-tx-record"));
      } else {
        router.push("/dashboard/transactions#rekod");
      }
    } else {
      if (pathname === "/dashboard/shopping") {
        window.dispatchEvent(new CustomEvent("zaimu:focus-shop-add"));
      } else {
        router.push("/dashboard/shopping#tambah");
      }
    }
  }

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

      {/* Mobile + Rekod Chooser Bottom Sheet */}
      {chooserOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="zaimu-chooser-title"
        >
          <button
            type="button"
            aria-label="Tutup pilihan"
            onClick={() => setChooserOpen(false)}
            className="absolute inset-0 bg-slate-900/45 backdrop-blur-[1px]"
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-slate-200 bg-white px-4 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] pt-3 shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300" />
            <div className="space-y-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                  Tindakan Pantas
                </p>
                <h2 id="zaimu-chooser-title" className="text-sm font-extrabold text-slate-900">
                  Apa yang ingin anda rekod?
                </h2>
                <p className="text-[11px] text-slate-500">
                  Pilih aliran sebelum terus dibawa ke borang berkaitan.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleChooseAction("tx")}
                  className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-gradient-to-r from-[#f0f6ff] to-white p-3.5 text-left transition hover:border-blue-400"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1e3a5f] text-white">
                    <Glyph path="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" size={18} strokeWidth={2} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-extrabold text-slate-900">
                      Rekod Perbelanjaan
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Duit sudah dibayar, bil atau pendapatan harian
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-base font-bold text-blue-700">
                    ›
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleChooseAction("shopping")}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-blue-300 hover:bg-slate-50"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                    <Glyph path="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z M3 6h18" size={18} strokeWidth={2} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-extrabold text-slate-900">
                      Rancangan Perbelanjaan
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Tambah barang &amp; semak harga rujukan di kedai
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-base font-bold text-slate-400">
                    ›
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setChooserOpen(false)}
                className="w-full rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Icon-Only 5-Tab Mobile Bottom Navigation (Dashboard | Bil | (+) | Kalendar | Lagi) */}
      <nav aria-label="Mobile navigation" className="zaimu-bottom-nav">
        {mobileTabs.map((tab) => {
          const isSelected = active(tab.href);
          const isMore = tab.href === "/dashboard/more";
          const lit = isSelected || (isMore && moreActive);

          if (tab.primary) {
            return (
              <button
                key={tab.href}
                type="button"
                onClick={() => setChooserOpen((v) => !v)}
                aria-label="Tambah Rekod atau Rancangan"
                aria-expanded={chooserOpen}
                title="Tambah (+)"
                className="zaimu-nav-fab"
              >
                <span className="zaimu-nav-fab-circle" aria-hidden="true">
                  <Glyph path={chooserOpen ? "M6 6l12 12 M18 6l-12 12" : tab.icon} size={22} strokeWidth={2.3} />
                </span>
              </button>
            );
          }

          return (
            <Link
              key={tab.href}
              href={tab.href}
              prefetch={false}
              aria-label={tab.label}
              title={tab.label}
              aria-current={lit ? "page" : undefined}
              data-active={lit}
              className="zaimu-nav-link"
            >
              <span
                className={`inline-flex h-9 w-11 items-center justify-center rounded-xl transition ${
                  lit ? "bg-blue-50 text-blue-700" : "text-slate-400 hover:text-slate-600"
                }`}
              >
                <Glyph path={tab.icon} size={21} strokeWidth={2} />
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
