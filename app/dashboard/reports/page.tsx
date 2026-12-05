import Link from "next/link";
import { SandboxEmpty } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import { fetchHouseholdActors } from "../../../lib/household-actors";
import {
  parseFinanceReport,
  period,
  type FinanceContributionRow,
} from "../../../lib/finance-report";
import {
  ReportCharts,
  type CategoryChartItem,
  type ContributorChartItem,
} from "./report-charts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SHORT_MONTHS_MY = [
  "Jan",
  "Feb",
  "Mac",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Ogos",
  "Sep",
  "Okt",
  "Nov",
  "Dis",
];

const LONG_MONTHS_MY = [
  "Januari",
  "Februari",
  "Mac",
  "April",
  "Mei",
  "Jun",
  "Julai",
  "Ogos",
  "September",
  "Oktober",
  "November",
  "Disember",
];

const money = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isSafeInteger(v)
    ? "—"
    : new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(v / 100);

type OwnerBucketKey = "you" | "other_member" | "joint" | "external" | "unallocated";

function ownerBucketKey(c: FinanceContributionRow, currentUserId: string): OwnerBucketKey {
  if (c.owner_kind === "member") {
    return c.owner_user_id === currentUserId ? "you" : "other_member";
  }
  if (c.owner_kind === "joint") return "joint";
  if (c.owner_kind === "external") return "external";
  return "unallocated";
}

function cleanCategoryLabel(raw: string): string {
  if (raw === "UAT only") return "Umum & Komitmen";
  if (raw === "Uncategorized") return "Hutang & Lain-lain";
  return raw;
}

function shiftMonth(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split("-");
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatShortPeriod(pVal: string): string {
  if (pVal.length === 7) {
    const [y, m] = pVal.split("-");
    return `${SHORT_MONTHS_MY[Math.max(0, Number(m) - 1)] ?? m} ${y}`;
  }
  if (pVal.length === 4) return pVal;
  return "Semua";
}

function formatShortMonthOnly(pVal: string): string {
  if (pVal.length === 7) {
    const m = Number(pVal.slice(5, 7));
    return SHORT_MONTHS_MY[Math.max(0, m - 1)] ?? pVal;
  }
  return pVal;
}

function formatLongPeriod(pVal: string): string {
  if (pVal.length === 7) {
    const [y, m] = pVal.split("-");
    return `${LONG_MONTHS_MY[Math.max(0, Number(m) - 1)] ?? m} ${y}`;
  }
  if (pVal.length === 4) return `Sepanjang Tahun ${pVal}`;
  return "Semua Masa";
}

export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const { db, sandbox, user } = await uatContext();
  const current = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const currMonth = current.slice(0, 7);
  const currYear = current.slice(0, 4);

  const p = period((await searchParams).period, current);
  const isYearly = p.period.length === 4;
  const isMonthly = p.period.length === 7;
  const activeYear = isMonthly ? p.period.slice(0, 4) : isYearly ? p.period : currYear;

  const monthlyTarget = isMonthly
    ? p.period
    : activeYear === currYear
      ? currMonth
      : `${activeYear}-12`;
  const yearlyTarget = activeYear;

  const prevStepPeriod = isMonthly
    ? shiftMonth(p.period, -1)
    : isYearly && Number(p.period) > 2020
      ? String(Number(p.period) - 1)
      : null;
  const nextStepPeriod = isMonthly
    ? p.period < currMonth
      ? shiftMonth(p.period, 1)
      : null
    : isYearly && p.period < currYear
      ? String(Number(p.period) + 1)
      : null;

  const prevCompare = prevStepPeriod ? period(prevStepPeriod, current) : null;

  const [reportResult, prevReportResult, actors] = sandbox
    ? await Promise.all([
        db.rpc("uat_finance_report", {
          p_household: sandbox.id,
          p_from: p.from,
          p_to: p.to,
        }),
        prevCompare
          ? db.rpc("uat_finance_report", {
              p_household: sandbox.id,
              p_from: prevCompare.from,
              p_to: prevCompare.to,
            })
          : Promise.resolve(null),
        fetchHouseholdActors(db, user.id),
      ])
    : [null, null, []];

  const report =
    reportResult && !reportResult.error ? parseFinanceReport(reportResult.data) : null;
  const prevReport =
    prevReportResult && !prevReportResult.error ? parseFinanceReport(prevReportResult.data) : null;
  const reportInvalid = Boolean(sandbox && reportResult && !reportResult.error && !report);
  const summary = report?.summary ?? null;
  const prevSummary = prevReport?.summary ?? null;

  const selfActor = actors.find((a) => a.userId === user.id);
  const partnerActor = actors.find((a) => a.userId !== user.id);

  const OWNER_BUCKETS: Array<{ key: OwnerBucketKey; label: string; color: string }> = [
    {
      key: "you",
      label: selfActor ? `${selfActor.name} (Akaun Sendiri)` : "Anda (Akaun Sendiri)",
      color: "#1e3a5f",
    },
    { key: "joint", label: "Akaun Bersama", color: "#2563eb" },
    {
      key: "other_member",
      label: partnerActor ? `${partnerActor.name} (Akaun Sendiri)` : "Pasangan (Akaun Sendiri)",
      color: "#38bdf8",
    },
    { key: "external", label: "Dana Luar", color: "#6366f1" },
    { key: "unallocated", label: "Belum Diagih", color: "#94a3b8" },
  ];

  const ownerBucketLabel = (key: OwnerBucketKey) =>
    OWNER_BUCKETS.find((b) => b.key === key)?.label ?? "Belum Diagih";

  const bucketTotals = new Map<OwnerBucketKey, number>(OWNER_BUCKETS.map((b) => [b.key, 0]));
  for (const c of report?.contributions ?? []) {
    const key = ownerBucketKey(c, user.id);
    bucketTotals.set(key, (bucketTotals.get(key) ?? 0) + c.amount_sen);
  }

  const contributorItems: ContributorChartItem[] = OWNER_BUCKETS.map((b) => ({
    key: b.key,
    label: b.label,
    amountSen: bucketTotals.get(b.key) ?? 0,
    color: b.color,
  })).filter((item, idx) => idx < 3 || item.amountSen > 0);

  const prevCatMap = new Map<string, number>();
  for (const pc of prevReport?.categories ?? []) {
    prevCatMap.set(pc.category, (prevCatMap.get(pc.category) ?? 0) + pc.cash_out_sen);
  }

  const categoryItems: CategoryChartItem[] = (report?.categories ?? [])
    .filter((c) => c.cash_out_sen > 0)
    .map((c) => {
      const prevAmt = prevCatMap.get(c.category);
      const deltaPct =
        prevAmt !== undefined && prevAmt > 0
          ? ((c.cash_out_sen - prevAmt) / prevAmt) * 100
          : null;
      return {
        key: c.category,
        label: cleanCategoryLabel(c.category),
        amountSen: c.cash_out_sen,
        deltaPct,
      };
    })
    .sort((a, b) => b.amountSen - a.amountSen);

  const topCategory = categoryItems[0] ?? null;
  const topCategoryPct =
    topCategory && summary && summary.cash_out_sen > 0
      ? ((topCategory.amountSen / summary.cash_out_sen) * 100).toFixed(1)
      : "0.0";

  const overallDeltaPct =
    summary && prevSummary && prevSummary.cash_out_sen > 0
      ? ((summary.cash_out_sen - prevSummary.cash_out_sen) / prevSummary.cash_out_sen) * 100
      : null;

  const prevShortLabel = prevCompare ? formatShortMonthOnly(prevCompare.period) : null;

  const hasIncome = Boolean(summary && summary.cash_in_sen > 0);
  const netSavedSen = summary ? summary.cash_in_sen - summary.cash_out_sen : 0;
  const saveRatePct =
    summary && summary.cash_in_sen > 0 ? (netSavedSen / summary.cash_in_sen) * 100 : 0;

  return (
    <main className="zaimu-module">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700">
            Analitik &amp; Sumbangan
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:whitespace-nowrap sm:text-3xl">
            Laporan &amp; Sumbangan
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Visualisasi pecahan kategori perbelanjaan serta nisbah sumbangan suami &amp; isteri.
          </p>
        </div>

        {/* Single-Row Period Switcher + Outlined Export Toolbar (1:1 Preview) */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <nav
            aria-label="Tempoh laporan"
            className="inline-flex items-center gap-1"
          >
            {prevStepPeriod && (
              <Link
                href={`?period=${prevStepPeriod}`}
                prefetch={false}
                aria-label="Tempoh sebelumnya"
                className="inline-flex h-9 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
              >
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                  <path d="m12 5-5 5 5 5" />
                </svg>
              </Link>
            )}

            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs">
              <Link
                href={`?period=${monthlyTarget}`}
                prefetch={false}
                aria-current={isMonthly ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 transition ${
                  isMonthly
                    ? "bg-[#1e3a5f] text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {formatShortPeriod(monthlyTarget)}
              </Link>
              <Link
                href={`?period=${yearlyTarget}`}
                prefetch={false}
                aria-current={isYearly ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 transition ${
                  isYearly
                    ? "bg-[#1e3a5f] text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                Tahunan {yearlyTarget}
              </Link>
            </div>

            {nextStepPeriod ? (
              <Link
                href={`?period=${nextStepPeriod}`}
                prefetch={false}
                aria-label="Tempoh seterusnya"
                className="inline-flex h-9 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
              >
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                  <path d="m8 5 5 5-5 5" />
                </svg>
              </Link>
            ) : (
              <span
                aria-hidden="true"
                className="inline-flex h-9 w-8 items-center justify-center rounded-xl border border-slate-100 bg-slate-50 text-slate-300"
              >
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.1">
                  <path d="m8 5 5 5-5 5" />
                </svg>
              </span>
            )}
          </nav>

          {sandbox && report && summary && (
            <div className="inline-flex items-center gap-1.5">
              <Link
                href={`/dashboard/reports/print?period=${p.period}`}
                prefetch={false}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                <span>PDF A4</span>
              </Link>
              <a
                href={`/dashboard/reports/export?format=xlsx&period=${p.period}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>Excel</span>
              </a>
              <a
                href={`/dashboard/reports/export?format=zip&period=${p.period}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
              >
                <span>ZIP</span>
              </a>
            </div>
          )}
        </div>
      </header>

      {!sandbox ? (
        <SandboxEmpty />
      ) : reportResult?.error ? (
        <p role="alert">
          Laporan gagal dimuatkan. Cuba tempoh lebih kecil (maksimum 10,000 transaksi).
        </p>
      ) : reportInvalid || !report || !summary ? (
        <p role="alert">
          Data laporan tidak melepasi pengesahan integriti (jumlah tidak selamat atau pemuliharaan
          sumbangan tidak sepadan). Paparan dan eksport disekat.
        </p>
      ) : (
        <>
          {/* 3 Report KPI Cards (1:1 Preview) */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="zaimu-card p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Jumlah Perbelanjaan
                </p>
                {overallDeltaPct !== null && prevShortLabel && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      overallDeltaPct <= 0
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    <svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                      {overallDeltaPct <= 0 ? (
                        <path d="M10 4v12m0 0-4-4m4 4 4-4" />
                      ) : (
                        <path d="M10 16V4m0 0-4 4m4-4 4 4" />
                      )}
                    </svg>
                    {Math.abs(overallDeltaPct).toFixed(1)}% drp {prevShortLabel}
                  </span>
                )}
              </div>
              <p className="zaimu-money mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900">
                {money(summary.cash_out_sen)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Tempoh: {formatLongPeriod(p.period)}
              </p>
            </div>

            <div className="zaimu-card p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Kadar Simpanan Bersih
                </p>
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                  Sasaran 25%
                </span>
              </div>
              {hasIncome ? (
                <>
                  <p
                    className={`zaimu-money mt-1.5 text-2xl font-extrabold tracking-tight ${
                      saveRatePct > 0 ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    {saveRatePct.toFixed(1)}%
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Simpanan bersih {money(netSavedSen)}
                  </p>
                </>
              ) : summary.internal_movement_sen > 0 ? (
                <>
                  <p className="zaimu-money mt-1.5 text-2xl font-extrabold tracking-tight text-emerald-700">
                    {money(summary.internal_movement_sen)}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Simpanan dalaman · tiada rekod gaji tempoh ini
                  </p>
                </>
              ) : (
                <>
                  <p className="zaimu-money mt-1.5 text-2xl font-extrabold tracking-tight text-slate-700">
                    0.0%
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Simpanan bersih {money(0)}
                  </p>
                </>
              )}
            </div>

            <div className="rounded-2xl border border-blue-200/70 bg-gradient-to-br from-[#f0f6ff] to-[#e6f0ff] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-900/70">
                Kategori Tertinggi
              </p>
              <p className="mt-1.5 truncate text-lg font-extrabold text-blue-950">
                {topCategory ? topCategory.label : "Tiada rekod"}
              </p>
              <p className="mt-0.5 text-xs text-blue-800/80">
                {topCategory
                  ? `${topCategoryPct}% daripada jumlah perbelanjaan`
                  : "Belum ada perbelanjaan dalam tempoh ini"}
              </p>
            </div>
          </section>

          {summary.funding_mismatch > 0 && (
            <p role="alert">
              Amaran ketidakpadanan dana: {summary.funding_mismatch} transaksi aliran keluar
              mempunyai pecahan dana tidak sepadan. Baki kurang atau transaksi terlebih agih
              dikuarantin di bawah Belum Diagih — ketidakpadanan ini bukan bukti pemilikan sebenar.
            </p>
          )}

          {summary.unknown_debt_split > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              {summary.unknown_debt_split} transaksi hutang tanpa pecahan prinsipal/faedah lengkap.
              Semak sebelum menggunakan laporan.
            </p>
          )}

          {/* 12-Col Interactive Pure-SVG Charts */}
          <ReportCharts
            categories={categoryItems}
            totalCashOutSen={summary.cash_out_sen}
            contributors={contributorItems}
            prevShortLabel={prevShortLabel}
          />

          {/* Compact Detailed Ledger Breakdown */}
          <details className="zaimu-card p-5">
            <summary className="cursor-pointer text-sm font-bold text-slate-900">
              Lihat perincian aliran tunai &amp; sumber dana mengikut kategori
            </summary>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ["Perbelanjaan diketahui", summary.known_expense_sen],
                  ["Prinsipal hutang dibayar", summary.principal_repaid_sen],
                  ["Pendapatan", summary.income_sen],
                  ["Pinjaman diterima", summary.borrowed_sen],
                  ["Kutipan hutang", summary.collected_sen],
                  ["Pindahan/simpanan dalaman", summary.internal_movement_sen],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">{label}</p>
                  <p className="zaimu-money mt-1 text-sm font-bold text-slate-900">
                    {money(value)}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Pecahan Kategori &amp; Sumber Dana
              </h3>
              {report.contributions.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">Tiada aliran keluar dalam tempoh ini.</p>
              ) : (
                <div className="mt-2 divide-y divide-slate-100">
                  {report.contributions.map((c, i) => (
                    <div
                      key={`${c.category}-${c.owner_kind}-${c.owner_user_id ?? "none"}-${i}`}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <span className="text-slate-700">
                        <strong className="text-slate-900">{cleanCategoryLabel(c.category)}</strong> ·{" "}
                        {ownerBucketLabel(ownerBucketKey(c, user.id))}
                      </span>
                      <b className="zaimu-money text-slate-900">{money(c.amount_sen)}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </details>
        </>
      )}
    </main>
  );
}
