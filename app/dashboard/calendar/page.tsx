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
import { buildDebtCalendarRows } from "../../../lib/debt-calendar.mjs";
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

  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const monthStart = `${today.slice(0, 7)}-01`;

  if (sandbox) {
    await db.rpc("ensure_uat_current_month_bills", { p_household: sandbox.id });
  }

  const [pageRes, dueDebtsRes, debtSettlementsRes, paidBillsRes] = sandbox
    ? await Promise.all([
        db.rpc("uat_calendar_page", {
          p_household: sandbox.id,
          p_days: q.days,
          p_offset: q.offset,
          p_limit: DEFAULT_CALENDAR_LIMIT,
        }),
        db
          .from("debt_balances")
          .select("id,name,opening_on,remaining_principal_sen,monthly_installment_sen,due_day,debt_category")
          .eq("household_id", sandbox.id)
          .eq("direction", "payable")
          .gt("remaining_principal_sen", 0)
          .not("due_day", "is", null),
        db
          .from("debt_settlements")
          .select("debt_id,transactions!inner(occurred_on,deleted_at)")
          .eq("household_id", sandbox.id)
          .is("transactions.deleted_at", null)
          .gte("transactions.occurred_on", monthStart),
        db
          .from("commitment_balances")
          .select("id,commitment_id,due_on,amount_sen,paid_sen,outstanding_sen,commitments(name)")
          .eq("household_id", sandbox.id)
          .eq("period_start", monthStart)
          .lte("outstanding_sen", 0)
          .gt("paid_sen", 0)
          .order("due_on", { ascending: true }),
      ])
    : [null, null, null, null];

  const pageData =
    sandbox && pageRes && !pageRes.error
      ? parseCalendarPage(pageRes.data, q.days)
      : null;

  const settledByMonth = new Set<string>();
  for (const row of debtSettlementsRes?.data ?? []) {
    const tx = Array.isArray(row.transactions) ? row.transactions[0] : row.transactions;
    const occurredOn = tx && typeof tx === "object" && "occurred_on" in tx ? String(tx.occurred_on) : "";
    if (occurredOn.length >= 7) {
      settledByMonth.add(`${String(row.debt_id)}:${occurredOn.slice(0, 7)}`);
    }
  }

  const debtCalendarRows =
    pageData && pageData.offset === 0 && dueDebtsRes?.data?.length
      ? buildDebtCalendarRows({
          debts: dueDebtsRes.data,
          settledByMonth,
          asOf: pageData.asOf,
          until: pageData.until,
        })
      : [];

  const paidBillRows = (paidBillsRes?.data ?? []).map((b) => {
    const comm = Array.isArray(b.commitments) ? b.commitments[0] : b.commitments;
    const title =
      comm && typeof comm === "object" && "name" in comm && comm.name
        ? String(comm.name)
        : "Bil selesai";
    const amt = Number(b.paid_sen ?? b.amount_sen ?? 0);
    return {
      event_id: `paid-bill-${String(b.id)}`,
      event_type: "paid_bill",
      title,
      due_on: String(b.due_on ?? monthStart),
      amount_sen: String(amt),
      amount: amt,
      is_estimate: false,
      date_status: "upcoming" as const,
    };
  });

  const mergedRows = pageData
    ? [...pageData.rows, ...debtCalendarRows].sort((a, b) =>
        a.due_on.localeCompare(b.due_on) || a.title.localeCompare(b.title),
      )
    : [];

  let debtConfirmedSen = 0;
  let debtOverdueSen = 0;
  let debtUnknownCount = 0;
  for (const row of debtCalendarRows) {
    if (row.amount === null) {
      debtUnknownCount += 1;
    } else if (row.date_status === "past_date") {
      debtOverdueSen += row.amount;
    } else {
      debtConfirmedSen += row.amount;
    }
  }

  const mergedSummary = pageData
    ? {
        ...pageData.summary,
        known: pageData.summary.known + debtConfirmedSen + debtOverdueSen,
        confirmed: pageData.summary.confirmed + debtConfirmedSen,
        priorDateKnown: pageData.summary.priorDateKnown + debtOverdueSen,
        unknownCount: pageData.summary.unknownCount + debtUnknownCount,
      }
    : null;
  const totalEventsCount = pageData ? pageData.matchedCount + debtCalendarRows.length : 0;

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
      <div className="hidden sm:block">
        <ModuleHeader
          title="Kalendar & Unjuran Kewangan"
          subtitle="Pantau tarikh bayaran terdekat, rancang tunai, dan terus ambil tindakan"
        />
      </div>

      {/* Mobile Compact Header + Horizon Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:hidden">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
            Unjuran Tunai
          </p>
          <h1 className="text-base font-extrabold tracking-tight text-slate-900">
            Kalendar Kewangan
          </h1>
        </div>
        <nav aria-label="Tempoh unjuran mudah alih" className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
          {CALENDAR_HORIZONS.map((d) => (
            <Link
              key={d}
              href={buildCalendarHref(d, 0)}
              prefetch={false}
              aria-current={d === q.days ? "page" : undefined}
              className={
                "rounded-lg px-2.5 py-1 transition " +
                (d === q.days
                  ? "bg-[#1e3a5f] text-white shadow-xs"
                  : "text-slate-600 hover:bg-blue-50")
              }
            >
              {d}h
            </Link>
          ))}
        </nav>
      </div>

      {/* Desktop Actionable Orientation Bar + Horizon Switcher */}
      <section className="hidden sm:flex zaimu-card-tint flex-wrap items-center justify-between gap-3 p-4">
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
          {(() => {
            let debtConfirmedSen = 0;
            let debtOverdueSen = 0;
            let debtUnknownCount = 0;
            for (const row of debtCalendarRows) {
              if (row.amount === null) {
                debtUnknownCount += 1;
              } else if (row.date_status === "past_date") {
                debtOverdueSen += row.amount;
              } else {
                debtConfirmedSen += row.amount;
              }
            }
            const totalKnown = pageData.summary.known + debtConfirmedSen + debtOverdueSen;
            const totalConfirmed = pageData.summary.confirmed + debtConfirmedSen;
            const totalOverdue = pageData.summary.priorDateKnown + debtOverdueSen;
            const totalUnknown = pageData.summary.unknownCount + debtUnknownCount;
            const totalEvents = pageData.matchedCount + debtCalendarRows.length;

            return (
              <>
                {/* Mobile Deep-Navy Forecast Hero */}
                <section
                  aria-label="Ringkasan unjuran mudah alih"
                  className="sm:hidden rounded-2xl border border-blue-200/70 bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] p-3.5 text-white shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-200">
                        Perlu Bayar ({pageData.days} Hari)
                      </p>
                      <p className="zaimu-money mt-0.5 text-2xl font-extrabold tracking-tight">
                        {money(totalKnown)}
                      </p>
                    </div>
                    {totalOverdue > 0 ? (
                      <Link
                        href="/dashboard/bills?tab=overdue"
                        prefetch={false}
                        className="inline-flex items-center gap-1 rounded-full bg-rose-500/90 px-2.5 py-0.5 text-[10px] font-bold text-white"
                      >
                        <svg viewBox="0 0 16 16" width={11} height={11} fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                          <circle cx="8" cy="8" r="6" />
                          <path d="M8 5v3.5M8 11h.01" />
                        </svg>
                        {money(totalOverdue)} lewat
                      </Link>
                    ) : (
                      <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-blue-100">
                        {totalEvents} acara
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/15 pt-2 text-[11px] text-blue-100">
                    <span>Disahkan <strong className="zaimu-money text-white">{money(totalConfirmed)}</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>Angg. <strong className="zaimu-money text-white">{money(pageData.summary.estimated)}</strong></span>
                  </div>
                </section>

                {/* Desktop 4-KPI Forecast Strip */}
                <section className="hidden sm:grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="zaimu-card min-w-0 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Keperluan tunai ({pageData.days} hari)
                    </p>
                    <p className="zaimu-money mt-1 whitespace-nowrap text-xl font-bold text-slate-900 xl:text-2xl">
                      {money(totalKnown)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Hingga {pageData.until}{debtConfirmedSen + debtOverdueSen > 0 ? " · termasuk hutang/BNPL" : ""}
                    </p>
                  </div>
                  <div className="zaimu-card min-w-0 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Amaun disahkan
                    </p>
                    <p className="zaimu-money mt-1 whitespace-nowrap text-xl font-bold text-slate-900 xl:text-2xl">
                      {money(totalConfirmed)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">Bil, komitmen &amp; ansuran hutang</p>
                  </div>
                  <div className="zaimu-card min-w-0 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Bil anggaran &amp; rancangan
                    </p>
                    <p className="zaimu-money mt-1 whitespace-nowrap text-xl font-bold text-slate-900 xl:text-2xl">
                      {money(pageData.summary.estimated)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {totalUnknown > 0
                        ? `Anggaran awal · +${totalUnknown} belum ada harga`
                        : "Bil belum muktamad & senarai belian"}
                    </p>
                  </div>
                  <div className="zaimu-card min-w-0 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Lewat tarikh
                    </p>
                    <p className="zaimu-money mt-1 whitespace-nowrap text-xl font-bold text-rose-700 xl:text-2xl">
                      {money(totalOverdue)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {totalEvents} jumlah acara · {pageData.summary.noncashReminderCount} peringatan
                    </p>
                  </div>
                </section>
              </>
            );
          })()}

          {/* Interactive Modern Monthly Calendar Grid + Actionable Agenda */}
          <CalendarBoard asOf={pageData.asOf} rows={mergedRows} paidRows={paidBillRows} />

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

          {/* Collapsible Cash Simulator (includes Debt & BNPL!) */}
          <details className="zaimu-card p-4 sm:p-5">
            <summary className="text-sm font-bold text-slate-900">
              Simulator Baki Tunai — semak cukup atau tidak untuk {pageData.days} hari
            </summary>
            <p className="mt-1.5 text-xs text-slate-600">
              Masukkan baki tunai yang anda ada dan pilih acara yang ingin dibayar dahulu (termasuk bil, hutang &amp; BNPL). Simulasi ini tidak mengubah rekod pangkalan data.
            </p>
            <div className="mt-3">
              <ForecastSimulator
                key={pageData.days}
                asOf={pageData.asOf}
                until={pageData.until}
                matchedCount={totalEventsCount}
                summary={mergedSummary ?? pageData.summary}
                rows={mergedRows}
              />
            </div>
          </details>
        </>
      )}
    </main>
  );
}
