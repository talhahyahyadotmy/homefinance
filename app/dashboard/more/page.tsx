import { ModuleHeader } from "../module-ui";
import Link from "next/link";
import { uatContext } from "../../../lib/uat-context";

export const dynamic = "force-dynamic";

type ModuleTile = {
  href: string;
  name: string;
  sub: string;
  wide?: boolean;
};

export default async function More() {
  const { member } = await uatContext();

  const financeTiles: ModuleTile[] = [
    { href: "/dashboard/bills", name: "Bil & Komitmen", sub: "Jadual & bayaran" },
    { href: "/dashboard/transactions", name: "Perbelanjaan", sub: "Rekod & arkib" },
    { href: "/dashboard/debts", name: "Hutang & Pinjaman", sub: "Ansuran & PayLater" },
    { href: "/dashboard/reports", name: "Laporan & Sumbangan", sub: "Nisbah & eksport" },
  ];

  const familyTiles: ModuleTile[] = [
    { href: "/dashboard/assets", name: "Aset & Servis", sub: "Kenderaan & waranti" },
    { href: "/dashboard/shopping", name: "Senarai Belian", sub: "Barang & bajet" },
    { href: "/dashboard/calendar", name: "Kalendar & Unjuran", sub: "Due date & simulator" },
    { href: "/dashboard/reminders", name: "Peringatan Harian", sub: "8:00 PM MYT" },
    {
      href: "/dashboard/notifications",
      name: "Notifikasi Pasangan",
      sub: "Makluman segera setiap transaksi & bil keluarga",
      wide: true,
    },
  ];

  const moduleIcon = (href: string) => {
    switch (href) {
      case "/dashboard/bills":
        return {
          bg: "bg-indigo-50 text-indigo-700",
          path: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2 M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2 M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2 M9 12h6 M9 16h4",
        };
      case "/dashboard/transactions":
        return { bg: "bg-blue-50 text-blue-700", path: "M4 7h16 M4 12h16 M4 17h10" };
      case "/dashboard/debts":
        return { bg: "bg-violet-50 text-violet-700", path: "M2 7h20v10H2z M2 11h20" };
      case "/dashboard/reports":
        return { bg: "bg-sky-50 text-sky-700", path: "M4 20V10 M10 20V4 M16 20V14" };
      case "/dashboard/assets":
        return {
          bg: "bg-blue-50 text-blue-700",
          path: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
        };
      case "/dashboard/shopping":
        return {
          bg: "bg-emerald-50 text-emerald-700",
          path: "M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z M3 6h18",
        };
      case "/dashboard/calendar":
        return {
          bg: "bg-blue-50 text-blue-700",
          path: "M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
        };
      case "/dashboard/reminders":
        return {
          bg: "bg-amber-50 text-amber-700",
          path: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4",
        };
      case "/dashboard/notifications":
        return {
          bg: "bg-sky-50 text-sky-700",
          path: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
        };
      default:
        return { bg: "bg-slate-100 text-slate-700", path: "M9 18l6-6-6-6" };
    }
  };

  const renderTileSection = (title: string, tiles: ModuleTile[]) => (
    <section className="space-y-2">
      <h2 className="px-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
        {title}
      </h2>
      <div className="grid grid-cols-2 gap-2.5 text-xs">
        {tiles.map((tile) => {
          const ic = moduleIcon(tile.href);
          if (tile.wide) {
            return (
              <Link
                key={tile.href}
                href={tile.href}
                prefetch={false}
                className="zaimu-card col-span-2 flex items-center justify-between gap-3 p-3.5 no-underline transition hover:border-blue-300"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${ic.bg}`}
                    aria-hidden="true"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width={16}
                      height={16}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d={ic.path} />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <span className="block font-bold leading-snug text-slate-900">{tile.name}</span>
                    <span className="block truncate text-[11px] font-normal text-slate-500">
                      {tile.sub}
                    </span>
                  </div>
                </div>
                <span aria-hidden="true" className="shrink-0 text-sm text-slate-400">
                  ›
                </span>
              </Link>
            );
          }
          return (
            <Link
              key={tile.href}
              href={tile.href}
              prefetch={false}
              className="zaimu-card flex flex-col items-start justify-between gap-2 p-3.5 no-underline transition hover:border-blue-300"
            >
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${ic.bg}`}
                aria-hidden="true"
              >
                <svg
                  viewBox="0 0 24 24"
                  width={16}
                  height={16}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={ic.path} />
                </svg>
              </span>
              <div className="min-w-0">
                <span className="block font-bold leading-snug text-slate-900">{tile.name}</span>
                <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                  {tile.sub}
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );

  return (
    <main className="zaimu-module pb-6">
      <ModuleHeader
        title="Semua Modul & Tetapan"
        subtitle={`Keluarga Zaimu · ${member.role === "admin" ? "Admin" : "Ahli"}`}
      />

      <Link
        href="/dashboard/household"
        prefetch={false}
        className="zaimu-card-tint flex items-center justify-between gap-3 p-4 text-sm font-semibold text-slate-900 no-underline transition hover:border-blue-300"
      >
        <span className="min-w-0">
          <span className="block font-bold">Ahli Keluarga &amp; Jemput Pasangan</span>
          <span className="block text-xs font-normal text-slate-600">
            Urus nama paparan, akses Google Sign-In &amp; tetapan keluarga
          </span>
        </span>
        <span aria-hidden="true" className="shrink-0 text-blue-700">
          ›
        </span>
      </Link>

      {renderTileSection("Kewangan", financeTiles)}
      {renderTileSection("Keluarga", familyTiles)}

      <section className="zaimu-card overflow-hidden p-3">
        <h2 className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Tetapan
        </h2>
        <Link href="/dashboard/categories" prefetch={false} className="zaimu-more-link">
          Urus Kategori Perbelanjaan
          <span aria-hidden="true">›</span>
        </Link>
        {member.role === "admin" && (
          <Link href="/dashboard/backup" prefetch={false} className="zaimu-more-link">
            Sandaran &amp; Pemulihan
            <span aria-hidden="true">›</span>
          </Link>
        )}
        <form action="/auth/logout" method="post">
          <button className="zaimu-more-link w-full text-left text-rose-700" type="submit">
            Log keluar
            <span aria-hidden="true">›</span>
          </button>
        </form>
      </section>

      <details className="zaimu-card p-3.5 text-xs text-slate-600">
        <summary className="cursor-pointer select-none font-bold text-slate-800">
          Pasang Zaimu di Skrin Utama Telefon
        </summary>
        <div className="mt-2 space-y-1.5 leading-relaxed">
          <p>
            <strong>Android (Chrome):</strong> Tekan menu ⋮ di penjuru atas kanan → pilih{" "}
            <em>Install app</em> / <em>Add to Home screen</em>.
          </p>
          <p>
            <strong>iPhone (Safari):</strong> Tekan ikon Kongsi (Share) di bawah → pilih{" "}
            <em>Add to Home Screen</em> supaya Zaimu dibuka skrin penuh dan menyokong notifikasi telefon.
          </p>
        </div>
      </details>
    </main>
  );
}
