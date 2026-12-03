import Link from "next/link";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import ForecastSimulator from "./forecast-simulator";
import { uatContext } from "../../../lib/uat-context";
import {
  CALENDAR_HORIZONS,
  buildCalendarHref,
  normalizeCalendarQuery,
  parseCalendarPage,
  type CalendarRow,
} from "../../../lib/calendar-page.mjs";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (v: number) =>
  new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
  }).format(v / 100);

const eventTypeLabels: Record<string, string> = {
  bill: "Bill",
  unpaid_service: "Unpaid service",
  maintenance: "Maintenance due",
  road_tax: "Road tax",
  insurance: "Insurance",
  warranty: "Warranty",
  shopping: "Shopping",
  projected_bill: "Projected bill",
};

function describeEvent(row: CalendarRow): string {
  const typeLabel = eventTypeLabels[row.event_type] ?? row.event_type;
  switch (row.date_status) {
    case "noncash_reminder":
      return `${row.due_on} · ${typeLabel} · Noncash reminder`;
    case "unpaid_invoice":
      return `${row.due_on} · Unpaid invoice (tarikh servis)`;
    case "past_date":
      if (row.event_type === "bill") {
        return `${row.due_on} · ${typeLabel} · Overdue bill`;
      }
      if (row.event_type === "projected_bill") {
        return `${row.due_on} · Unissued projection · past date`;
      }
      return `${row.due_on} · ${typeLabel} · Past date`;
    case "upcoming":
      return `${row.due_on} · ${typeLabel} · Upcoming`;
  }
}

export default async function Calendar({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; offset?: string }>;
}) {
  const { db, sandbox } = await uatContext();
  const params = await searchParams;
  const q = normalizeCalendarQuery({ days: params.days, offset: params.offset });

  const result = sandbox
    ? await db.rpc("uat_calendar_page", {
        p_household: sandbox.id,
        p_days: q.days,
        p_offset: q.offset,
        p_limit: q.limit,
      })
    : null;

  const parsed =
    sandbox && result && !result.error
      ? parseCalendarPage(result.data, q.days)
      : null;
  const pageData =
    parsed && parsed.offset === q.offset && parsed.limit === q.limit
      ? parsed
      : null;

  const hasPrev = pageData ? pageData.offset > 0 : false;
  const prevOffset = pageData ? Math.max(0, pageData.offset - pageData.limit) : 0;
  const hasNext = pageData
    ? pageData.offset + pageData.rows.length < pageData.matchedCount
    : false;
  const nextOffset = pageData ? pageData.offset + pageData.limit : 0;
  const rangeStart =
    pageData && pageData.rows.length > 0 ? pageData.offset + 1 : 0;
  const rangeEnd =
    pageData && pageData.rows.length > 0
      ? pageData.offset + pageData.rows.length
      : 0;

  return (
    <main className="zaimu-module">
      <ModuleHeader title="Financial Calendar & Forecast" />

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <b>UAT SANDBOX ONLY</b>
        <p>
          Forecast merangkumi bil dijana, unjuran komitmen berulang dan acara
          kewangan lain. Unjuran bukan bil yang telah dijana. Amaun belum
          diketahui tidak dikira sebagai RM0.
        </p>
      </section>

      <nav aria-label="Forecast horizon" className="flex flex-wrap gap-2">
        {CALENDAR_HORIZONS.map((d) => (
          <Link
            key={d}
            href={buildCalendarHref(d, 0)}
            prefetch={false}
            aria-current={d === q.days ? "page" : undefined}
            className={
              "rounded-xl px-4 py-2 text-sm font-semibold " +
              (d === q.days
                ? "bg-blue-600 text-white"
                : "border border-slate-200 bg-white")
            }
          >
            {d} hari
          </Link>
        ))}
      </nav>

      {!sandbox ? (
        <SandboxEmpty />
      ) : !pageData ? (
        <p role="alert">
          Data kalender tidak tersedia atau tidak lengkap. Jumlah tidak
          dipaparkan.
        </p>
      ) : (
        <>
          <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5 space-y-3">
            <div>
              <p className="text-sm text-blue-900">
                Known forecast hingga {pageData.until} (inklusif, setakat{" "}
                {pageData.asOf} termasuk tarikh terdahulu)
              </p>
              <p className="zaimu-money text-3xl font-bold text-blue-950">
                {money(pageData.summary.known)}
              </p>
            </div>

            <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs text-blue-900">Amaun disahkan (confirmed)</dt>
                <dd className="zaimu-money font-semibold text-blue-950">
                  {money(pageData.summary.confirmed)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-blue-900">Amaun anggaran (estimated)</dt>
                <dd className="zaimu-money font-semibold text-blue-950">
                  {money(pageData.summary.estimated)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-blue-900">
                  Amaun diketahui bertarikh sebelum {pageData.asOf} (bukan semua
                  hutang tertunggak)
                </dt>
                <dd className="zaimu-money font-semibold text-blue-950">
                  {money(pageData.summary.priorDateKnown)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-blue-900">Jumlah acara horizon</dt>
                <dd className="font-semibold text-blue-950">
                  {pageData.matchedCount} acara
                </dd>
              </div>
            </dl>

            <p className="text-sm text-blue-950">
              <b>{pageData.summary.unknownCount}</b> acara tanpa amaun diketahui
              (tidak dikira RM0) ·{" "}
              <b>{pageData.summary.noncashReminderCount}</b> peringatan bukan
              tunai / waranti (dikecualikan daripada jumlah tunai)
            </p>
          </section>

          <section className="zaimu-card p-5">
            <div className="zaimu-row">
              <div>
                <h2 className="font-bold">Calendar events</h2>
                <p className="mt-1 text-xs text-slate-600">
                  {pageData.matchedCount === 0
                    ? "Memaparkan 0 daripada 0 acara"
                    : pageData.rows.length > 0
                      ? `Memaparkan ${rangeStart}–${rangeEnd} daripada ${pageData.matchedCount} acara`
                      : `Tiada acara pada offset ${pageData.offset} daripada ${pageData.matchedCount} acara`}
                </p>
              </div>

              <nav
                aria-label="Calendar pagination"
                className="flex flex-wrap items-center gap-2"
              >
                {hasPrev ? (
                  <Link
                    href={buildCalendarHref(pageData.days, prevOffset)}
                    prefetch={false}
                    className="zaimu-secondary"
                  >
                    Sebelumnya
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="zaimu-secondary opacity-50"
                  >
                    Sebelumnya
                  </span>
                )}
                {hasNext ? (
                  <Link
                    href={buildCalendarHref(pageData.days, nextOffset)}
                    prefetch={false}
                    className="zaimu-secondary"
                  >
                    Seterusnya
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="zaimu-secondary opacity-50"
                  >
                    Seterusnya
                  </span>
                )}
              </nav>
            </div>

            {pageData.rows.map((row) => (
              <div
                key={row.event_id}
                className="mt-3 zaimu-row border-t border-slate-100 pt-3 text-sm"
              >
                <div>
                  <b>{row.title}</b>
                  <p className="text-xs text-slate-600">{describeEvent(row)}</p>
                </div>
                <div className="text-right">
                  <b className="zaimu-money">
                    {row.date_status === "noncash_reminder"
                      ? "Reminder"
                      : row.amount === null
                        ? "Unknown"
                        : money(row.amount)}
                  </b>
                  {row.is_estimate && row.date_status !== "noncash_reminder" && (
                    <p className="text-xs text-slate-500">Estimate</p>
                  )}
                </div>
              </div>
            ))}

            {!pageData.rows.length && (
              <div className="mt-3 space-y-2 text-sm text-slate-600">
                <p>
                  {pageData.matchedCount > 0
                    ? "Tiada acara pada halaman ini."
                    : "Tiada acara."}
                </p>
                {pageData.matchedCount > 0 && pageData.offset > 0 && (
                  <Link
                    href={buildCalendarHref(pageData.days, 0)}
                    prefetch={false}
                    className="zaimu-secondary"
                  >
                    Kembali ke halaman pertama
                  </Link>
                )}
              </div>
            )}
          </section>

          <ForecastSimulator
            key={pageData.days}
            asOf={pageData.asOf}
            until={pageData.until}
            matchedCount={pageData.matchedCount}
            summary={pageData.summary}
            rows={pageData.rows}
          />

          <p className="text-xs text-slate-500">
            Forecast ini tidak merangkumi semua perbelanjaan masa hadapan
            {pageData.forecastComplete ? "" : " (liputan separa)"}. Mileage-only
            maintenance tidak dimasukkan sehingga tarikh diketahui. Hutang tanpa
            jadual bayaran dan bil fleksibel yang belum dijana tidak dimasukkan.
            Horizon tidak ditambah kepada Required Funds. Unjuran tidak menjana
            bil atau transaksi. Penjanaan Cron belum aktif. Simulator tidak
            mengubah rekod.
          </p>
        </>
      )}
    </main>
  );
}
