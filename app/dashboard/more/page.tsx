import { ModuleHeader } from "../module-ui";
import Link from "next/link";
import { uatContext } from "../../../lib/uat-context";

export const dynamic = "force-dynamic";

export default async function More() {
  const { member } = await uatContext();
  const groups = [
    {
      title: "Kewangan",
      links: [
        ["/dashboard/transactions", "Perbelanjaan & Tong Kitar Semula"],
        ["/dashboard/debts", "Hutang & Pinjaman"],
        ["/dashboard/reports", "Laporan & Sumbangan"],
      ],
    },
    {
      title: "Keluarga",
      links: [
        ["/dashboard/assets", "Aset & Servis"],
        ["/dashboard/shopping", "Rancangan Perbelanjaan"],
        ["/dashboard/calendar", "Kalendar & Unjuran"],
        ["/dashboard/reminders", "Peringatan Harian · 8:00 PM MYT"],
        ["/dashboard/notifications", "Notifikasi Pasangan"],
      ],
    },
    {
      title: "Tetapan",
      links: [
        ["/dashboard/opening", "Data Pembukaan & Arkib"],
        ...(member.role === "admin" ? [["/dashboard/backup", "Sandaran & Pemulihan"]] : []),
      ],
    },
  ];

  const moduleIcon = (href: string) => {
    switch (href) {
      case "/dashboard/transactions":
        return { bg: "bg-blue-50 text-blue-700", path: "M4 7h16 M4 12h16 M4 17h10" };
      case "/dashboard/debts":
        return { bg: "bg-blue-50 text-blue-700", path: "M2 7h20v10H2z M2 11h20" };
      case "/dashboard/reports":
        return { bg: "bg-blue-50 text-blue-700", path: "M4 20V10 M10 20V4 M16 20V14" };
      case "/dashboard/assets":
        return { bg: "bg-blue-50 text-blue-700", path: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" };
      case "/dashboard/shopping":
        return { bg: "bg-emerald-50 text-emerald-700", path: "M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z M3 6h18" };
      case "/dashboard/calendar":
        return { bg: "bg-blue-50 text-blue-700", path: "M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" };
      case "/dashboard/reminders":
        return { bg: "bg-amber-50 text-amber-700", path: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4" };
      case "/dashboard/notifications":
        return { bg: "bg-sky-50 text-sky-700", path: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" };
      default:
        return { bg: "bg-slate-100 text-slate-700", path: "M9 18l6-6-6-6" };
    }
  };

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Semua Modul & Tetapan"
        subtitle={`Keluarga Zaimu · ${member.role === "admin" ? "Admin" : "Ahli"}`}
      />

      <Link
        href="/dashboard/household"
        prefetch={false}
        className="zaimu-card-tint flex items-center justify-between gap-3 p-4 text-sm font-semibold text-slate-900 no-underline transition hover:border-blue-300"
      >
        <span>
          <span className="block font-bold">Ahli Keluarga &amp; Jemput Pasangan</span>
          <span className="block text-xs font-normal text-slate-600">
            Urus akses Google Sign-In untuk 2 ahli &amp; tetapan data contoh
          </span>
        </span>
        <span aria-hidden="true" className="text-blue-700">
          ›
        </span>
      </Link>

      {groups.map((group) =>
        group.title === "Tetapan" ? (
          <section key={group.title} className="zaimu-card overflow-hidden p-3">
            <h2 className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              {group.title}
            </h2>
            {group.links.map(([href, name]) => (
              <Link key={href} href={href} prefetch={false} className="zaimu-more-link">
                {name}
                <span aria-hidden="true">›</span>
              </Link>
            ))}
            <form action="/auth/logout" method="post">
              <button className="zaimu-more-link w-full text-left" type="submit">
                Log keluar
                <span aria-hidden="true">›</span>
              </button>
            </form>
          </section>
        ) : (
          <section key={group.title} className="space-y-2">
            <h2 className="px-0.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              {group.title}
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 text-xs">
              {group.links.map(([href, name]) => {
                const ic = moduleIcon(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    prefetch={false}
                    className="zaimu-card flex flex-col items-start justify-between gap-2.5 p-3.5 no-underline transition hover:border-blue-300"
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
                    <span className="font-bold leading-snug text-slate-900">{name}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        ),
      )}

      <section className="zaimu-card p-4 text-xs leading-relaxed text-slate-600">
        <p className="font-bold text-slate-800">Pasang Zaimu di Skrin Utama Telefon</p>
        <p className="mt-1">
          <strong>Android (Chrome):</strong> Tekan menu ⋮ di penjuru atas kanan → pilih{" "}
          <em>Install app</em> / <em>Add to Home screen</em>.
        </p>
        <p className="mt-1">
          <strong>iPhone (Safari):</strong> Tekan ikon Kongsi (Share) di bawah → pilih{" "}
          <em>Add to Home Screen</em> supaya Zaimu dibuka skrin penuh dan menyokong notifikasi telefon.
        </p>
      </section>
    </main>
  );
}
