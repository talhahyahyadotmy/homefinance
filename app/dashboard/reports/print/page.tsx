import { IslamicMonogram } from "../../islamic-motifs";
import { uatContext } from "../../../../lib/uat-context";
import {
  availablePeriods,
  parseFinanceReport,
  period,
  type FinanceContributionRow,
} from "../../../../lib/finance-report";
import { PrintReportBar } from "./print-button";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (v: number) =>
  new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(v / 100);

const OWNER_BUCKETS = [
  { key: "you", label: "Dana peribadi anda" },
  { key: "other_member", label: "Dana peribadi pasangan" },
  { key: "joint", label: "Dana bersama" },
  { key: "external", label: "Dana luar" },
  { key: "unallocated", label: "Belum diperuntukkan" },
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

function cleanCategoryName(raw: string): string {
  if (raw === "UAT only") return "Umum & Komitmen";
  if (raw === "Uncategorized") return "Hutang & Lain-lain";
  return raw;
}

export default async function PrintableReportPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const { db, user, member, sandbox } = await uatContext();
  const params = await searchParams;
  const current = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const p = period(params.period, current);
  const periodChoices = availablePeriods(current);
  const periodLabel = periodChoices.find((c) => c.value === p.period)?.label ?? p.period;

  const [parentRes, reportRes] = await Promise.all([
    db.rpc("own_dashboard_summary"),
    sandbox
      ? db.rpc("uat_finance_report", { p_household: sandbox.id, p_from: p.from, p_to: p.to })
      : null,
  ]);

  const householdName =
    !parentRes.error && parentRes.data?.household_id === member.household_id
      ? String(parentRes.data.household_name ?? "Keluarga Zaimu")
      : "Keluarga Zaimu";

  const report =
    sandbox && reportRes && !reportRes.error ? parseFinanceReport(reportRes.data) : null;
  const summary = report?.summary ?? null;
  const generatedAt = new Intl.DateTimeFormat("ms-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());

  const bucketTotals = new Map<OwnerBucketKey, number>(OWNER_BUCKETS.map((b) => [b.key, 0]));
  for (const row of report?.contributions ?? []) {
    const k = ownerBucketKey(row, user.id);
    bucketTotals.set(k, (bucketTotals.get(k) ?? 0) + row.amount_sen);
  }
  const totals = OWNER_BUCKETS.map((b) => ({
    key: b.key,
    label: b.label,
    total: bucketTotals.get(b.key) ?? 0,
  })).filter((b) => b.total > 0 || b.key === "you" || b.key === "other_member");
  const denom = totals.reduce((a, b) => a + b.total, 0);

  const visibleCategories = (report?.categories ?? []).filter(
    (c) => c.cash_out_sen > 0 || (c.known_expense_sen ?? 0) > 0,
  );

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <PrintReportBar backHref={`/dashboard/reports?period=${p.period}`} />

      {!sandbox || !report || !summary ? (
        <section className="zaimu-card p-6 text-sm text-slate-600">
          Data laporan tidak tersedia untuk dicetak.
        </section>
      ) : (
        <article className="zaimu-print-sheet rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#1e3a5f] pb-5">
            <div className="flex items-center gap-3">
              <IslamicMonogram size={44} />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700">
                  Penyata Kewangan Keluarga
                </p>
                <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                  zaimu. · {householdName}
                </h1>
              </div>
            </div>
            <div className="text-left text-xs text-slate-600 sm:text-right">
              <p className="font-bold text-slate-900">Tempoh: {periodLabel}</p>
              <p className="mt-0.5">Dijana pada: {generatedAt} MYT</p>
              <p className="mt-0.5">Mata wang: MYR (RM) · {summary.count} rekod</p>
            </div>
          </header>

          <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Aliran Keluar</p>
              <p className="zaimu-money mt-1 text-lg font-bold text-slate-900">{money(summary.cashOut)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Perbelanjaan</p>
              <p className="zaimu-money mt-1 text-lg font-bold text-slate-900">{money(summary.knownExpense)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pendapatan</p>
              <p className="zaimu-money mt-1 text-lg font-bold text-emerald-700">{money(summary.income)}</p>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-800">Simpanan &amp; Pindahan</p>
              <p className="zaimu-money mt-1 text-lg font-bold text-blue-950">
                {money(summary.savings + summary.transfers)}
              </p>
            </div>
          </section>

          <section className="mt-7 grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="border-b border-slate-200 pb-2 text-sm font-bold uppercase tracking-wide text-slate-800">
                Pecahan Mengikut Kategori
              </h2>
              <table className="mt-2 w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-left font-semibold">Kategori</th>
                    <th className="py-2 text-right font-semibold">Aliran Keluar</th>
                    <th className="py-2 text-right font-semibold">Peratus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleCategories.map((c) => {
                    const pct = summary.cashOut > 0 ? ((c.cash_out_sen / summary.cashOut) * 100).toFixed(1) : "0.0";
                    return (
                      <tr key={c.category}>
                        <td className="py-2 font-medium text-slate-800">{cleanCategoryName(c.category)}</td>
                        <td className="zaimu-money py-2 text-right font-semibold text-slate-900">
                          {money(c.cash_out_sen)}
                        </td>
                        <td className="zaimu-money py-2 text-right text-slate-500">{pct}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div>
              <h2 className="border-b border-slate-200 pb-2 text-sm font-bold uppercase tracking-wide text-slate-800">
                Sumbangan Sumber Dana
              </h2>
              <table className="mt-2 w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-left font-semibold">Sumber Dana</th>
                    <th className="py-2 text-right font-semibold">Jumlah</th>
                    <th className="py-2 text-right font-semibold">Bahagian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {totals.map((t) => {
                    const pct = denom > 0 ? ((t.total / denom) * 100).toFixed(1) : "0.0";
                    return (
                      <tr key={t.key}>
                        <td className="py-2 font-medium text-slate-800">{t.label}</td>
                        <td className="zaimu-money py-2 text-right font-semibold text-slate-900">
                          {money(t.total)}
                        </td>
                        <td className="zaimu-money py-2 text-right text-slate-500">{pct}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="mt-7">
            <h2 className="border-b border-slate-200 pb-2 text-sm font-bold uppercase tracking-wide text-slate-800">
              Senarai Transaksi ({report.transactions.length})
            </h2>
            <table className="mt-2 w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-left font-semibold">Tarikh</th>
                  <th className="py-2 text-left font-semibold">Keterangan</th>
                  <th className="py-2 text-left font-semibold">Kategori</th>
                  <th className="py-2 text-right font-semibold">Amaun</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2 whitespace-nowrap text-slate-600">{tx.occurred_on}</td>
                    <td className="py-2 font-medium text-slate-900">{tx.description}</td>
                    <td className="py-2 text-slate-600">{cleanCategoryName(tx.category)}</td>
                    <td className="zaimu-money py-2 text-right font-semibold text-slate-900">
                      {money(tx.amount_sen)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <footer className="mt-8 flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3 text-[11px] text-slate-500">
            <span>Zaimu · Manage life. Together.</span>
            <span>Penyata ini dijana terus daripada rekod keluarga Zaimu (MYR).</span>
          </footer>
        </article>
      )}
    </main>
  );
}
