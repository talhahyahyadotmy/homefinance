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

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Lain-lain & Tetapan"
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

      {groups.map((group) => (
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
          {group.title === "Tetapan" && (
            <form action="/auth/logout" method="post">
              <button className="zaimu-more-link w-full text-left" type="submit">
                Log keluar
                <span aria-hidden="true">›</span>
              </button>
            </form>
          )}
        </section>
      ))}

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
