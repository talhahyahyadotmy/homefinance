import Link from "next/link";
import LegacyDemo from "./legacy-demo";
import AvailableFunds from "./available-funds";
import { IslamicCornerOrnament } from "./islamic-motifs";
import { uatContext } from "../../lib/uat-context";
import { parseOverview } from "../../lib/dashboard-overview.mjs";
import { sen } from "../../lib/dashboard-present.mjs";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (v: number | null | undefined) =>
  v == null || sen(v) === null
    ? "—"
    : new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(v / 100);

const horizons = [7, 14, 30, 90];

const contributionMeta: Record<string, { label: string; color: string; dot: string }> = {
  you: { label: "Dana peribadi anda", color: "#1e3a5f", dot: "bg-[#1e3a5f]" },
  partner: { label: "Dana peribadi pasangan", color: "#2563eb", dot: "bg-blue-600" },
  joint: { label: "Dana bersama", color: "#0ea5e9", dot: "bg-sky-500" },
  external: { label: "Dana luar", color: "#6366f1", dot: "bg-indigo-500" },
  unallocated: { label: "Belum diperuntukkan", color: "#cbd5e1", dot: "bg-slate-300" },
};

function formatHumanDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("ms-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function formatMonthLabel(period: string): string {
  const parsed = new Date(`${period}-01T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return period;
  return new Intl.DateTimeFormat("ms-MY", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function Icon({ path, size = 18 }: { path: string; size?: number }) {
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

function Unavailable({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-sm text-slate-600">
      {children}
    </p>
  );
}

function eventStatusMeta(dateStatus: string, eventType: string) {
  if (dateStatus === "unpaid_invoice") {
    return { label: "Belum bayar", kind: "unpaid", bg: "bg-rose-50 text-rose-700" };
  }
  if (dateStatus === "past_date") {
    return { label: "Lewat tarikh", kind: "unpaid", bg: "bg-rose-50 text-rose-700" };
  }
  if (dateStatus === "noncash_reminder") {
    return { label: "Peringatan", kind: "estimate", bg: "bg-amber-50 text-amber-800" };
  }
  if (eventType === "projected_bill") {
    return { label: "Dijadualkan", kind: "neutral", bg: "bg-blue-50 text-blue-700" };
  }
  return { label: "Akan datang", kind: "neutral", bg: "bg-slate-100 text-slate-700" };
}

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const { db, user, member, sandbox } = await uatContext();
  const { days: raw } = await searchParams;
  const days = horizons.includes(Number(raw)) ? Number(raw) : 30;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const [parent, result] = await Promise.all([
    db.rpc("own_dashboard_summary"),
    sandbox ? db.rpc("uat_dashboard_overview_v2", { p_household: sandbox.id }) : null,
  ]);

  const identity =
    parent.error || parent.data?.household_id !== member.household_id ? null : parent.data;
  const overview =
    sandbox && result && !result.error
      ? parseOverview(result.data, sandbox.id, user.id, days)
      : null;

  const k = overview?.k ?? null;
  const f = overview?.f ?? null;
  const c = overview?.c ?? null;
  const attention = overview?.attention ?? null;
  const coverage = overview?.coverage ?? null;
  const payments = overview?.payments ?? null;
  const asOf = overview?.asOf ?? today;

  const end = new Date(`${asOf}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + days - 1);
  const until = end.toISOString().slice(0, 10);
  const period = asOf.slice(0, 7);
  const monthLabel = formatMonthLabel(period);
  const firstName = (identity?.display_name ?? "Ahli Zaimu").trim().split(/\s+/)[0] || "Ahli Zaimu";

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Editorial Greeting Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700">
            Urus kehidupan, bersama ✦
          </p>
          <h1 className="mt-1.5 break-words text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Apa khabar, {firstName} <span aria-hidden="true" className="text-blue-600">✦</span>
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
            <span className="font-medium text-slate-700">
              {identity?.household_name ?? "Keluarga Zaimu"}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatHumanDate(asOf)}</span>
            <span aria-hidden="true">·</span>
            <span>{member.role === "admin" ? "Admin" : "Ahli"}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/dashboard/transactions" prefetch={false} className="zaimu-action text-sm">
            <Icon path="M12 5v14 M5 12h14" size={16} />
            <span>Rekod transaksi</span>
          </Link>
          <form action="/auth/logout" method="post">
            <button className="zaimu-secondary text-sm">Log keluar</button>
          </form>
        </div>
      </header>

      {!sandbox ? (
        <section className="zaimu-card p-6">
          <h2 className="text-lg font-bold text-slate-900">Ruang simulasi belum sedia</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
            Buka halaman Bil &amp; Komitmen untuk mengaktifkan ruang keluarga simulasi supaya anda boleh mencuba aliran kerja penuh Zaimu.
          </p>
          <Link href="/dashboard/uat" prefetch={false} className="zaimu-action mt-4 text-sm">
            Buka Bil &amp; Komitmen
          </Link>
        </section>
      ) : (
        <>
          {/* 4 Editorial KPI Cards */}
          <section aria-label="Ringkasan kewangan utama" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* KPI 1: Perlu dibayar */}
            <article className="zaimu-card flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="zaimu-squircle bg-blue-50 text-blue-700">
                  <Icon path="M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h6" />
                </span>
                <Link
                  href="/dashboard/uat"
                  prefetch={false}
                  aria-label="Buka Bil & Komitmen"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-blue-700"
                >
                  ↗
                </Link>
              </div>
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Perlu dibayar
                </p>
                <p className="zaimu-money mt-1 text-2xl font-bold tracking-tight text-slate-900">
                  {money(k?.required)}
                </p>
                {k ? (
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    Disahkan <span className="zaimu-money font-semibold text-slate-800">{money(k.confirmed)}</span>
                    {" · "}Anggaran <span className="zaimu-money font-semibold text-slate-800">{money(k.estimate)}</span>
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">Data bil tidak tersedia.</p>
                )}
                {coverage && coverage.unissuedScheduledCount > 0 && (
                  <p className="mt-2 inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800">
                    +{coverage.unissuedScheduledCount} bil berjadual belum dijana
                  </p>
                )}
              </div>
            </article>

            {/* KPI 2: Bil diselesaikan */}
            <article className="zaimu-card flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="zaimu-squircle bg-emerald-50 text-emerald-700">
                  <Icon path="M20 6L9 17l-5-5" />
                </span>
                <Link
                  href="/dashboard/uat"
                  prefetch={false}
                  aria-label="Semak status pembayaran bil"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-emerald-700"
                >
                  ↗
                </Link>
              </div>
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Bil diselesaikan
                </p>
                <p className="zaimu-money mt-1 text-2xl font-bold tracking-tight text-slate-900">
                  {money(k?.paid)}
                </p>
                {k && k.progress != null ? (
                  <div className="mt-2.5">
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>{k.progress}% daripada {money(k.total)}</span>
                    </div>
                    <progress
                      aria-label="Kemajuan pembayaran bil bulan ini"
                      className="mt-1.5 h-2 w-full overflow-hidden rounded-full accent-emerald-600"
                      value={k.progress}
                      max={100}
                    />
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">Kemajuan bil belum tersedia.</p>
                )}
                {payments && (
                  <p className="mt-2 text-[11px] text-slate-500">
                    Tunai dialokasi bulan ini:{" "}
                    <span className="zaimu-money font-semibold text-slate-700">
                      {money(payments.actualMonthAllocated)}
                    </span>
                  </p>
                )}
              </div>
            </article>

            {/* KPI 3: Tunggakan */}
            <article className="zaimu-card flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-3">
                <span
                  className={`zaimu-squircle ${
                    k && k.arrears > 0
                      ? "bg-rose-50 text-rose-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <Icon path="M12 8v4l3 3 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />
                </span>
                <Link
                  href="/dashboard/uat"
                  prefetch={false}
                  aria-label="Semak tunggakan bil"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-rose-700"
                >
                  ↗
                </Link>
              </div>
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Tunggakan lampau
                </p>
                <p className="zaimu-money mt-1 text-2xl font-bold tracking-tight text-slate-900">
                  {money(k?.arrears)}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {k == null
                    ? "Maklumat tunggakan tidak tersedia."
                    : k.arrears > 0
                      ? "Baki bil bulan terdahulu yang belum selesai."
                      : "Alhamdulillah, tiada tunggakan bulan lalu."}
                </p>
                {k && (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Baki bulan ini:{" "}
                    <span className="zaimu-money font-semibold text-slate-700">
                      {money(k.currentOutstanding)}
                    </span>
                  </p>
                )}
              </div>
            </article>

            {/* KPI 4: Soft Blue Tinted Card — Aliran keluar bulan ini */}
            <article className="zaimu-card-tint flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="zaimu-squircle bg-white/85 text-blue-700 shadow-xs">
                  <Icon path="M4 20V10 M10 20V4 M16 20V14 M22 20H2" />
                </span>
                <Link
                  href={`/dashboard/reports?period=${period}`}
                  prefetch={false}
                  aria-label="Buka Laporan Kewangan"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-blue-700/70 transition hover:bg-white/70 hover:text-blue-900"
                >
                  ↗
                </Link>
              </div>
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-900/75">
                  Aliran keluar · {monthLabel}
                </p>
                <p className="zaimu-money mt-1 text-2xl font-bold tracking-tight text-blue-950">
                  {money(c?.sum)}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-blue-900/75">
                  {c
                    ? "Jumlah perbelanjaan direkodkan merentas semua sumber dana."
                    : "Ringkasan aliran keluar belum tersedia."}
                </p>
              </div>
            </article>
          </section>

          {/* Main 2-Column Editorial Grid: Attention List + Deep Navy Hero Card */}
          <section className="grid min-w-0 gap-5 xl:grid-cols-12">
            {/* Left: Perlu Perhatian Terdekat */}
            <div className="zaimu-card flex min-w-0 flex-col justify-between p-5 sm:p-6 xl:col-span-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold tracking-tight text-slate-900">
                      Perlu perhatian terdekat
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {attention
                        ? `${attention.count} perkara dalam tempoh 7 hari akan datang & tertunggak`
                        : "Senarai bil, peringatan dan acara terdekat"}
                    </p>
                  </div>
                  <Link
                    href="/dashboard/calendar"
                    prefetch={false}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
                  >
                    Lihat kalendar <span aria-hidden="true">›</span>
                  </Link>
                </div>

                {!attention ? (
                  <div className="mt-4">
                    <Unavailable>Senarai perhatian tidak tersedia buat masa ini.</Unavailable>
                  </div>
                ) : !attention.rows.length ? (
                  <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
                    <p className="text-sm font-semibold text-slate-700">
                      Tiada perkara mendesak buat masa ini
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Semua bil dan peringatan dalam 7 hari terdekat berada dalam keadaan teratur.
                    </p>
                  </div>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {attention.rows.map((event) => {
                      const st = eventStatusMeta(event.date_status, event.event_type);
                      return (
                        <li
                          key={event.event_id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className={`zaimu-squircle ${st.bg}`} style={{ width: "2.1rem", height: "2.1rem", borderRadius: ".65rem" }}>
                              <Icon
                                path={
                                  event.date_status === "noncash_reminder"
                                    ? "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4"
                                    : "M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h5"
                                }
                                size={15}
                              />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-900">{event.title}</p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                                <span>{formatHumanDate(event.due_on)}</span>
                                <span aria-hidden="true">·</span>
                                <span className="zaimu-status" data-kind={st.kind}>
                                  {st.label}
                                </span>
                                {event.is_estimate && (
                                  <span className="zaimu-status" data-kind="estimate">
                                    Anggaran
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <b className="zaimu-money text-sm font-bold text-slate-900">
                            {event.date_status === "noncash_reminder"
                              ? "Peringatan"
                              : event.amount === null
                                ? "Belum pasti"
                                : money(event.amount)}
                          </b>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs text-slate-500">
                <span>Disusun mengikut tarikh paling awal (maksimum 12 item).</span>
                <Link
                  href="/dashboard/uat"
                  prefetch={false}
                  className="font-semibold text-blue-700 hover:underline"
                >
                  Urus bil sekarang ›
                </Link>
              </div>
            </div>

            {/* Right: Deep Navy-Blue Hero Card with Islamic Geometric Corner Ornament */}
            <aside className="zaimu-card-hero flex flex-col justify-between p-6 xl:col-span-5">
              <IslamicCornerOrnament className="pointer-events-none absolute -top-12 -right-12 h-52 w-52 opacity-90" />

              <div className="relative z-10">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-200">
                  Tindakan Pantas ✦
                </p>
                <h2 className="mt-1.5 text-xl font-bold tracking-tight text-white">
                  Nak urus apa hari ini?
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-blue-100/85">
                  Pilih modul utama untuk merekod belanja, menyelesaikan bil atau menyemak perancangan keluarga.
                </p>

                <div className="mt-5 grid gap-2.5">
                  <Link href="/dashboard/uat" prefetch={false} className="zaimu-hero-btn">
                    <span className="flex items-center gap-2.5">
                      <Icon path="M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h6" size={17} />
                      <span>Bayar bil &amp; komitmen bulanan</span>
                    </span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                  <Link href="/dashboard/transactions" prefetch={false} className="zaimu-hero-btn">
                    <span className="flex items-center gap-2.5">
                      <Icon path="M4 7h16 M4 12h16 M4 17h10" size={17} />
                      <span>Rekod belanja &amp; pindah dana</span>
                    </span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                  <Link href={`/dashboard/calendar?days=${days}`} prefetch={false} className="zaimu-hero-btn">
                    <span className="flex items-center gap-2.5">
                      <Icon path="M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18" size={17} />
                      <span>Semak kalendar &amp; unjuran dana</span>
                    </span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                  <Link href="/dashboard/shopping" prefetch={false} className="zaimu-hero-btn">
                    <span className="flex items-center gap-2.5">
                      <Icon path="M3 4h2l3 12h10l3-9H6 M9 21h.01 M18 21h.01" size={17} />
                      <span>Senarai belian &amp; servis aset</span>
                    </span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                </div>
              </div>

              <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-4 text-xs text-blue-100">
                <Link href="/dashboard/debts" prefetch={false} className="font-semibold hover:text-white hover:underline">
                  Hutang &amp; Pinjaman ›
                </Link>
                <Link href="/dashboard/assets" prefetch={false} className="font-semibold hover:text-white hover:underline">
                  Aset &amp; Servis ›
                </Link>
                <Link href="/dashboard/reminders" prefetch={false} className="font-semibold hover:text-white hover:underline">
                  Peringatan 8 PM ›
                </Link>
              </div>
            </aside>
          </section>

          {/* Insights Row: Forecast + Simulator (Left) & Family Contribution (Right) */}
          <section className="grid min-w-0 gap-5 xl:grid-cols-12">
            {/* Forecast & Available Funds Simulator */}
            <div className="zaimu-card min-w-0 p-5 sm:p-6 xl:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">
                    Unjuran aliran tunai
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Hingga {formatHumanDate(until)} (termasuk tunggakan; berasingan daripada Perlu Dibayar)
                  </p>
                </div>
                <nav aria-label="Forecast horizon" className="flex flex-wrap gap-1.5">
                  {horizons.map((d) => (
                    <Link
                      key={d}
                      href={`/dashboard?days=${d}`}
                      prefetch={false}
                      aria-current={d === days ? "page" : undefined}
                      className={`inline-flex min-h-9 items-center rounded-lg border px-3 text-xs font-semibold transition ${
                        d === days
                          ? "border-[#1e3a5f] bg-[#1e3a5f] text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {d} hari
                    </Link>
                  ))}
                </nav>
              </div>

              {f ? (
                <>
                  <div className="mt-5 flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Jumlah diketahui</p>
                      <p className="zaimu-money mt-1 text-3xl font-bold tracking-tight text-slate-900">
                        {money(f.known)}
                      </p>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
                      <div>
                        <dt className="text-slate-500">Disahkan</dt>
                        <dd className="zaimu-money mt-0.5 font-semibold text-slate-900">
                          {money(f.confirmed)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Anggaran</dt>
                        <dd className="zaimu-money mt-0.5 font-semibold text-slate-900">
                          {money(f.estimate)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Tiada amaun</dt>
                        <dd className="mt-0.5 font-semibold text-slate-900">{f.unknown} acara</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Peringatan</dt>
                        <dd className="mt-0.5 font-semibold text-slate-900">{f.reminders}</dd>
                      </div>
                    </dl>
                  </div>

                  <p className="mt-3 text-xs text-slate-500">
                    Acara tanpa amaun tidak diandaikan sebagai RM 0.00.
                  </p>

                  <details className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
                    <summary className="cursor-pointer text-sm font-semibold text-slate-900">
                      Simulasi dana tersedia ({days} hari)
                    </summary>
                    <p className="mt-1 text-xs text-slate-600">
                      Bandingkan tunai di tangan dengan keperluan tempoh ini tanpa menyimpan sebarang rekod.
                    </p>
                    <AvailableFunds
                      key={days}
                      known={f.known}
                      estimate={f.estimate}
                      unknown={f.unknown}
                    />
                    <Link
                      href={`/dashboard/calendar?days=${days}`}
                      prefetch={false}
                      className="mt-3 inline-block text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Pilih item khusus dalam simulator Kalendar ›
                    </Link>
                  </details>
                </>
              ) : (
                <div className="mt-4">
                  <Unavailable>
                    Unjuran aliran tunai tidak tersedia. Tiada jumlah separa dipaparkan.
                  </Unavailable>
                </div>
              )}
            </div>

            {/* Family Contribution Breakdown */}
            <div className="zaimu-card flex min-w-0 flex-col justify-between p-5 sm:p-6 xl:col-span-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold tracking-tight text-slate-900">
                      Sumbangan keluarga
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Sumber dana bagi perbelanjaan {monthLabel}. Dana bersama kekal sebagai dana bersama.
                    </p>
                  </div>
                </div>

                {c ? (
                  <>
                    <p className="zaimu-money mt-4 text-3xl font-bold tracking-tight text-slate-900">
                      {money(c.sum)}
                    </p>

                    {c.mismatch > 0 && (
                      <p role="status" className="mt-2.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        {c.mismatch} transaksi mempunyai sumber dana yang belum sepadan. Semak perincian di Laporan.
                      </p>
                    )}

                    {/* Segmented visual bar */}
                    {c.sum > 0 && (
                      <div
                        aria-hidden="true"
                        className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-slate-100"
                      >
                        {c.groups.map((item) => {
                          if (item.amount <= 0) return null;
                          const pct = Math.max(2, (item.amount / c.sum) * 100);
                          const meta = contributionMeta[item.key] ?? contributionMeta.unallocated;
                          return (
                            <span
                              key={item.key}
                              style={{ width: `${pct}%`, backgroundColor: meta.color }}
                              title={`${meta.label}: ${money(item.amount)}`}
                            />
                          );
                        })}
                      </div>
                    )}

                    <dl className="mt-5 space-y-3">
                      {c.groups.map((item) => {
                        const meta = contributionMeta[item.key] ?? {
                          label: item.key,
                          color: "#94a3b8",
                          dot: "bg-slate-400",
                        };
                        const pct = c.sum > 0 ? Math.round((item.amount / c.sum) * 100) : 0;
                        return (
                          <div key={item.key} className="flex items-center justify-between gap-2 text-sm">
                            <dt className="flex min-w-0 items-center gap-2 text-slate-700">
                              <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dot}`} />
                              <span className="truncate">{meta.label}</span>
                            </dt>
                            <dd className="flex shrink-0 items-baseline gap-2">
                              <span className="text-xs text-slate-400">{pct}%</span>
                              <span className="zaimu-money font-semibold text-slate-900">
                                {money(item.amount)}
                              </span>
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </>
                ) : (
                  <div className="mt-4">
                    <Unavailable>Ringkasan sumbangan bulan ini tidak tersedia.</Unavailable>
                  </div>
                )}
              </div>

              <div className="mt-5 border-t border-slate-100 pt-3.5">
                <Link
                  href={`/dashboard/reports?period=${period}`}
                  prefetch={false}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Lihat laporan &amp; eksport lengkap ›
                </Link>
              </div>
            </div>
          </section>

          {/* Collapsible Coverage & Completeness Disclosure (Human Bahasa Malaysia, zero SQL jargon) */}
          <details className="zaimu-card p-5">
            <summary className="cursor-pointer text-sm font-bold text-slate-900">
              Ketelusan &amp; Had Liputan Data
            </summary>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Pendedahan perkara yang belum mempunyai bil atau amaun muktamad. Angka di bawah ialah penunjuk liputan, bukan jumlah tunai tambahan.
            </p>
            {coverage ? (
              <>
                <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <dt className="text-xs font-semibold text-slate-700">Bil berjadual belum dijana</dt>
                    <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                      {coverage.unissuedScheduledCount} bil
                    </dd>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Anggaran {money(coverage.unissuedScheduledEstimate)} (diunjurkan berasingan).
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <dt className="text-xs font-semibold text-slate-700">Komitmen fleksibel</dt>
                    <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                      {coverage.unissuedFlexibleCount}
                    </dd>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Belum mempunyai bil bulan ini; tiada amaun diandaikan.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <dt className="text-xs font-semibold text-slate-700">Servis ikut jarak (km)</dt>
                    <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                      {coverage.mileageOnlyCount}
                    </dd>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Tiba masa: <strong>{coverage.mileageDueNowCount}</strong> · Belum pasti:{" "}
                      <strong>{coverage.mileageUnknownCount}</strong>.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <dt className="text-xs font-semibold text-slate-700">Hutang tanpa jadual</dt>
                    <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                      {coverage.unscheduledPayableDebtCount}
                    </dd>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Prinsipal penuh tidak dimasukkan ke unjuran automatik.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <dt className="text-xs font-semibold text-slate-700">Senarai belian tanpa tarikh</dt>
                    <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                      {coverage.undatedShoppingCount}
                    </dd>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Belum dijadualkan ke dalam kalendar tunai.
                    </p>
                  </div>
                </dl>

                <ul className="mt-4 list-disc space-y-1 rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 pl-8 text-xs text-slate-700">
                  <li>
                    {coverage.requiredFundsGeneratedOnly
                      ? `Jumlah "Perlu dibayar" hanya merangkumi bil yang sudah dijana; ${coverage.unissuedScheduledCount} bil berjadual belum dijana (anggaran ${money(coverage.unissuedScheduledEstimate)}) dipaparkan secara berasingan.`
                      : "Jumlah Perlu dibayar merangkumi rekod bil semasa."}
                  </li>
                  <li>
                    {coverage.forecastComplete
                      ? "Liputan unjuran ditanda lengkap bagi rekod yang diketahui."
                      : "Unjuran hanya merangkumi rekod yang sudah dimasukkan; item tanpa amaun tidak dikira RM 0.00."}
                  </li>
                  <li>
                    {coverage.arbitraryPlannedSpendSupported
                      ? "Perbelanjaan terancang bebas disokong dalam unjuran."
                      : "Perbelanjaan terancang bebas belum dimasukkan dalam unjuran automatik."}
                  </li>
                  <li>
                    {coverage.debtScheduleSupported
                      ? "Jadual ansuran hutang disokong dalam unjuran."
                      : "Hutang tanpa jadual ansuran kekal diurus dalam modul Hutang & Pinjaman."}
                  </li>
                </ul>
              </>
            ) : (
              <div className="mt-3">
                <Unavailable>Maklumat liputan data tidak tersedia buat masa ini.</Unavailable>
              </div>
            )}
          </details>
        </>
      )}

      {/* Quiet Household & Archive Footer */}
      <details className="zaimu-card p-5">
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">
          Maklumat keluarga induk &amp; catatan mod ujian
        </summary>
        <p className="mt-2 text-xs text-slate-500">
          Maklumat di bawah merujuk ruang keluarga induk (berasingan daripada angka simulasi di atas).
        </p>
        {identity ? (
          <dl className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
              <dt className="text-xs text-slate-500">Baki bil induk</dt>
              <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                {money(sen(identity.outstanding_sen))}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
              <dt className="text-xs text-slate-500">Kategori aktif</dt>
              <dd className="mt-1 text-lg font-bold text-slate-900">
                {identity.category_count ?? "—"}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
              <dt className="text-xs text-slate-500">Komitmen induk</dt>
              <dd className="mt-1 text-lg font-bold text-slate-900">
                {identity.commitment_count ?? "—"}
              </dd>
            </div>
          </dl>
        ) : (
          <div className="mt-3">
            <Unavailable>Maklumat keluarga induk tidak tersedia.</Unavailable>
          </div>
        )}
        <div className="mt-4">
          <LegacyDemo />
        </div>
      </details>
    </main>
  );
}
