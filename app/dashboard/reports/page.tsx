import Link from "next/link";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import {
  availablePeriods,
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

const money = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isSafeInteger(v)
    ? "—"
    : new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(v / 100);

const OWNER_BUCKETS = [
  { key: "you", label: "Akaun Sendiri · Anda", color: "#1e3a5f" },
  { key: "other_member", label: "Akaun Sendiri · Pasangan", color: "#38bdf8" },
  { key: "joint", label: "Akaun Bersama (diasingkan)", color: "#2563eb" },
  { key: "external", label: "Dana Luar", color: "#6366f1" },
  { key: "unallocated", label: "Belum Diagih", color: "#94a3b8" },
] as const;

type OwnerBucketKey = (typeof OWNER_BUCKETS)[number]["key"];

function ownerBucketKey(c: FinanceContributionRow, currentUserId: string): OwnerBucketKey {
  if (c.owner_kind === "member") {
    return c.owner_user_id === currentUserId ? "you" : "other_member";
  }
  if (c.owner_kind === "joint") return "joint";
  if (c.owner_kind === "external") return "external";
  return "unallocated";
}

function ownerBucketLabel(key: OwnerBucketKey): string {
  return OWNER_BUCKETS.find((b) => b.key === key)?.label ?? "Belum Diagih";
}

function cleanCategoryLabel(raw: string): string {
  if (raw === "UAT only") return "Umum & Komitmen";
  if (raw === "Uncategorized") return "Hutang & Lain-lain";
  return raw;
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
  const p = period((await searchParams).period, current);
  const periodChoices = availablePeriods(current);

  const reportResult = sandbox
    ? await db.rpc("uat_finance_report", {
        p_household: sandbox.id,
        p_from: p.from,
        p_to: p.to,
      })
    : null;

  const report =
    reportResult && !reportResult.error ? parseFinanceReport(reportResult.data) : null;
  const reportInvalid = Boolean(sandbox && reportResult && !reportResult.error && !report);
  const summary = report?.summary ?? null;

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

  const categoryItems: CategoryChartItem[] = (report?.categories ?? [])
    .filter((c) => c.cash_out_sen > 0)
    .map((c) => ({
      key: c.category,
      label: cleanCategoryLabel(c.category),
      amountSen: c.cash_out_sen,
    }))
    .sort((a, b) => b.amountSen - a.amountSen);

  const topCategory = categoryItems[0] ?? null;
  const topCategoryPct =
    topCategory && summary && summary.cash_out_sen > 0
      ? ((topCategory.amountSen / summary.cash_out_sen) * 100).toFixed(1)
      : "0.0";

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Laporan & Sumbangan"
        subtitle="Visualisasi pecahan kategori perbelanjaan serta nisbah sumbangan suami & isteri"
      />

      {/* Single-Row Period + Month + Export Toolbar */}
      <section className="zaimu-card p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Tempoh laporan" className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-50/70 p-1">
            {periodChoices.map((choice) => {
              const active = p.period === choice.value;
              return (
                <Link
                  key={choice.value}
                  href={"?period=" + choice.value}
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={
                    "inline-flex min-h-[36px] items-center rounded-lg px-3 py-1.5 text-xs font-semibold transition " +
                    (active
                      ? "bg-[#1e3a5f] text-white shadow-2xs"
                      : "text-slate-600 hover:bg-white hover:text-slate-900")
                  }
                >
                  {choice.label}
                </Link>
              );
            })}
          </nav>

          <form key={p.period} className="inline-flex items-center gap-1.5">
            <input
              type="month"
              name="period"
              aria-label="Pilih bulan laporan"
              defaultValue={p.period.length === 7 ? p.period : current.slice(0, 7)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            />
            <button className="zaimu-secondary px-3 py-1.5 text-xs">Lihat</button>
          </form>
        </div>

        {sandbox && report && summary && (
          <div className="flex flex-wrap items-center gap-1.5">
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a5f] px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-600"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Excel (.xlsx)</span>
            </a>
          </div>
        )}
      </section>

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
          {/* 3 Visual Anchor KPI Cards */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="zaimu-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Jumlah Aliran Keluar
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 zaimu-money">
                {money(summary.cash_out_sen)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Tempoh: {p.period} · {summary.count} rekod
              </p>
            </div>

            <div className="zaimu-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Aliran Masuk &amp; Simpanan
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-emerald-700 zaimu-money">
                {money(summary.cash_in_sen)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Pindahan/simpanan dalaman: {money(summary.internal_movement_sen)}
              </p>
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
                  ? `${money(topCategory.amountSen)} (${topCategoryPct}% drp aliran keluar)`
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
          />

          {/* Compact Detailed Ledger Breakdown (Collapsible to avoid dead space) */}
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
                  <p className="mt-1 text-sm font-bold text-slate-900 zaimu-money">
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
