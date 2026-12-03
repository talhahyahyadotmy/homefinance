import Link from "next/link";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import {
  CALENDAR_HORIZONS,
  DEFAULT_CALENDAR_LIMIT,
  buildCalendarHref,
  normalizeCalendarQuery,
  parseCalendarPage,
} from "../../../lib/calendar-page.mjs";
import ForecastSimulator from "./forecast-simulator";
import { CalendarBoard } from "./calendar-board";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (v: number) =>
  new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(
    v / 100
  );

export default async function Calendar({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; offset?: string }>;
}) {
  const { db, sandbox } = await uatContext();
  const params = await searchParams;
  const q = normalizeCalendarQuery(params);

  const pageRes = sandbox
    ? await db.rpc("uat_calendar_page", {
        p_household: sandbox.id,
        p_days: q.days,
        p_offset: q.offset,
        p_limit: DEFAULT_CALENDAR_LIMIT,
      })
    : null;

  const pageData =
    sandbox && pageRes && !pageRes.error
      ? parseCalendarPage(pageRes.data, q.days)
      : null;

  const hasPrev = Boolean(pageData && pageData.offset > 0);
  const hasNext = Boolean(
    pageData && pageData.offset + pageData.rows.length < pageData.matchedCount
  );
  const prevOffset = pageData
    ? Math.max(0, pageData.offset - pageData.limit)
    : 0;
  const nextOffset = pageData ? pageData.offset + pageData.limit : 0;

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Kalendar & Unjuran Kewangan"
        subtitle="Pantau tarikh bayaran terdekat, rancang tunai, dan terus ambil tindakan"
      />

      {/* Actionable Orientation Bar + Horizon Switcher */}
      <section className="zaimu-card-tint flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-800">
            Panduan pantas · Rancang aliran tunai
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-700">
            Pilih tempoh di kanan untuk lihat berapa tunai diperlukan, klik tarikh pada kalendar untuk fokus harian, atau tekan terus pautan bayar pada setiap agenda.
          </p>
        </div>
        <nav aria-label="Forecast horizon" className="flex flex-wrap gap-1.5">
          {CALENDAR_HORIZONS.map((d) => (
            <Link
              key={d}
              href={buildCalendarHref(d, 0)}
              prefetch={false}
              aria-current={d === q.days ? "page" : undefined}
              className={
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition " +
                (d === q.days
                  ? "bg-[#1e3a5f] text-white shadow-xs"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-blue-50")
              }
            >
              {d} hari
            </Link>
          ))}
        </nav>
      </section>

      {!sandbox ? (
        <SandboxEmpty />
      ) : !pageData ? (
        <p role="alert">
          Data kalendar tidak tersedia atau tidak lengkap. Jumlah tidak dipaparkan.
        </p>
      ) : (
        <>
          {/* Compact 4-KPI Forecast Strip */}
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="zaimu-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Keperluan tunai ({pageData.days} hari)
              </p>
              <p className="zaimu-money mt-1 text-2xl font-bold text-slate-900">
                {money(pageData.summary.known)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Hingga {pageData.until}</p>
            </div>
            <div className="zaimu-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Amaun disahkan
              </p>
              <p className="zaimu-money mt-1 text-2xl font-bold text-slate-900">
                {money(pageData.summary.confirmed)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Bil &amp; komitmen muktamad</p>
            </div>
            <div className="zaimu-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Anggaran &amp; belian
              </p>
              <p className="zaimu-money mt-1 text-2xl font-bold text-slate-900">
                {money(pageData.summary.estimated)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                +{pageData.summary.unknownCount} item tanpa amaun (bukan RM0)
              </p>
            </div>
            <div className="zaimu-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Lewat tarikh
              </p>
              <p className="zaimu-money mt-1 text-2xl font-bold text-rose-700">
                {money(pageData.summary.priorDateKnown)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {pageData.matchedCount} jumlah acara · {pageData.summary.noncashReminderCount} peringatan
              </p>
            </div>
          </section>

          {/* Interactive Modern Monthly Calendar Grid + Actionable Agenda */}
          <CalendarBoard asOf={pageData.asOf} rows={pageData.rows} />

          {/* Pagination bar (shown cleanly when multi-page) */}
          {(hasPrev || hasNext) && (
            <nav
              aria-label="Calendar pagination"
              className="zaimu-card flex flex-wrap items-center justify-between gap-2 p-3.5 text-xs"
            >
              <span className="text-slate-600">
                Halaman acara ({pageData.offset + 1}–{pageData.offset + pageData.rows.length} daripada {pageData.matchedCount})
              </span>
              <div className="flex items-center gap-2">
                {hasPrev ? (
                  <Link href={buildCalendarHref(pageData.days, prevOffset)} prefetch={false} className="zaimu-secondary">
                    ← Sebelumnya
                  </Link>
                ) : (
                  <span aria-disabled="true" className="zaimu-secondary opacity-50">← Sebelumnya</span>
                )}
                {hasNext ? (
                  <Link href={buildCalendarHref(pageData.days, nextOffset)} prefetch={false} className="zaimu-secondary">
                    Seterusnya →
                  </Link>
                ) : (
                  <span aria-disabled="true" className="zaimu-secondary opacity-50">Seterusnya →</span>
                )}
              </div>
            </nav>
          )}

          {/* Collapsible Cash Simulator */}
          <details className="zaimu-card p-4 sm:p-5">
            <summary className="text-sm font-bold text-slate-900">
              Simulator Baki Tunai — semak cukup atau tidak untuk {pageData.days} hari
            </summary>
            <p className="mt-1.5 text-xs text-slate-600">
              Masukkan baki tunai yang anda ada dan pilih acara yang ingin dibayar dahulu. Simulasi ini tidak mengubah rekod pangkalan data.
            </p>
            <div className="mt-3">
              <ForecastSimulator
                key={pageData.days}
                asOf={pageData.asOf}
                until={pageData.until}
                matchedCount={pageData.matchedCount}
                summary={pageData.summary}
                rows={pageData.rows}
              />
            </div>
          </details>
        </>
      )}
    </main>
  );
}
