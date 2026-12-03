import Link from "next/link";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import {
  availablePeriods,
  parseFinanceReport,
  period,
  type FinanceContributionRow,
} from "../../../lib/finance-report";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isSafeInteger(v)
    ? "—"
    : new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(v / 100);

const OWNER_BUCKETS = [
  { key: "you", label: "Personal · You" },
  { key: "other_member", label: "Personal · Other member" },
  { key: "joint", label: "Joint funds (separate, not 50:50)" },
  { key: "external", label: "External funding" },
  { key: "unallocated", label: "Unallocated (unresolved attribution)" },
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
  return OWNER_BUCKETS.find((b) => b.key === key)?.label ?? "Unallocated (unresolved attribution)";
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
  const totals = OWNER_BUCKETS.map((b) => ({
    key: b.key,
    label: b.label,
    total: bucketTotals.get(b.key) ?? 0,
  }));
  const denominator = totals.reduce((acc, item) => acc + item.total, 0);

  return (
    <main className="zaimu-module">
      <ModuleHeader title="Reports & Family Contribution" />
      <p className="rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-xs leading-relaxed text-slate-700">
        Ringkasan aliran keluar mengikut rekod keluarga; pindahan dan simpanan dalaman dipaparkan secara berasingan.
      </p>

      <nav aria-label="Report period" className="flex flex-wrap gap-2">
        {periodChoices.map((choice) => {
          const active = p.period === choice.value;
          return (
            <Link
              key={choice.value}
              href={"?period=" + choice.value}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={
                "inline-flex min-h-[44px] items-center rounded-xl px-3 py-2 text-sm font-medium " +
                (active
                  ? "bg-blue-600 text-white"
                  : "border border-slate-300 bg-white text-slate-900 hover:bg-blue-50")
              }
            >
              {choice.label}
            </Link>
          );
        })}
      </nav>

      <form key={p.period} className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          Bulan
          <input
            type="month"
            name="period"
            defaultValue={p.period.length === 7 ? p.period : current.slice(0, 7)}
            className="mt-1 block rounded-lg border bg-white p-2"
          />
        </label>
        <button className="zaimu-secondary">View month</button>
      </form>

      <p className="text-xs text-slate-600">
        Tempoh: {p.period}
        {p.from && p.to ? ` (${p.from} – ${p.to})` : ""}
      </p>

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
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(
              [
                ["Aliran keluar", summary.cash_out_sen],
                ["Perbelanjaan diketahui", summary.known_expense_sen],
                ["Prinsipal hutang dibayar", summary.principal_repaid_sen],
                ["Pendapatan", summary.income_sen],
                ["Pinjaman diterima", summary.borrowed_sen],
                ["Kutipan hutang", summary.collected_sen],
                ["Aliran masuk", summary.cash_in_sen],
                ["Pindahan/simpanan dalaman", summary.internal_movement_sen],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="zaimu-card p-4">
                <p className="text-xs text-slate-600">{label}</p>
                <p className="mt-2 zaimu-money text-xl font-bold">{money(value)}</p>
              </div>
            ))}
          </section>

          {summary.funding_mismatch > 0 && (
            <p role="alert">
              Amaran ketidakpadanan dana: {summary.funding_mismatch} transaksi aliran keluar
              mempunyai pecahan dana tidak sepadan. Baki kurang atau transaksi terlebih agih
              dikuarantin di bawah Unallocated (unresolved attribution) — ketidakpadanan ini bukan
              bukti pemilikan sebenar.
            </p>
          )}

          {summary.unknown_debt_split > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              {summary.unknown_debt_split} transaksi hutang tanpa pecahan prinsipal/faedah lengkap.
              Semak sebelum menggunakan laporan.
            </p>
          )}

          <section className="zaimu-card p-5">
            <h2 className="font-bold">Family Contribution</h2>
            <p className="text-xs text-slate-600">
              Sumber dana bagi aliran keluar sebenar; dana bersama dipaparkan berasingan dan tidak
              diagih 50:50.
            </p>
            {totals.map((s) => (
              <div key={s.key} className="mt-3">
                <div className="zaimu-row text-sm">
                  <b>{s.label}</b>
                  <span className="zaimu-money">
                    {money(s.total)} · {denominator ? ((100 * s.total) / denominator).toFixed(1) : "0.0"}%
                  </span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-slate-100">
                  <div
                    className="h-2 rounded-full bg-blue-600"
                    style={{ width: (denominator ? (100 * s.total) / denominator : 0) + "%" }}
                  />
                </div>
              </div>
            ))}

            <h3 className="mt-5 text-sm font-semibold text-slate-900">Mengikut kategori &amp; sumber dana</h3>
            {report.contributions.length === 0 ? (
              <p className="mt-2 text-xs text-slate-600">Tiada aliran keluar dalam tempoh ini.</p>
            ) : (
              report.contributions.map((c, i) => (
                <div key={`${c.category}-${c.owner_kind}-${c.owner_user_id ?? "none"}-${i}`} className="mt-2 flex justify-between gap-2 text-xs">
                  <span className="text-slate-700">
                    {c.category === "UAT only" ? "Umum & Komitmen" : c.category === "Uncategorized" ? "Hutang & Lain-lain" : c.category} · {ownerBucketLabel(ownerBucketKey(c, user.id))}
                  </span>
                  <b className="zaimu-money text-slate-900">{money(c.amount_sen)}</b>
                </div>
              ))
            )}
          </section>

          <section className="zaimu-card p-5">
            <h2 className="font-bold">Laporan Kategori</h2>
            <p className="mt-0.5 text-xs text-slate-500">Jumlah aliran keluar keluarga mengikut kategori perbelanjaan.</p>
            {report.categories.filter((c) => c.cash_out_sen > 0 || (c.known_expense_sen ?? 0) > 0).length === 0 ? (
              <p className="mt-2 text-xs text-slate-600">Tiada kategori dalam tempoh ini.</p>
            ) : (
              report.categories
                .filter((c) => c.cash_out_sen > 0 || (c.known_expense_sen ?? 0) > 0)
                .map((c) => {
                const label =
                  c.category === "UAT only"
                    ? "Umum & Komitmen"
                    : c.category === "Uncategorized"
                      ? "Hutang & Lain-lain"
                      : c.category;
                const pct = summary.cashOut > 0 ? Math.round((c.cash_out_sen / summary.cashOut) * 100) : 0;
                return (
                  <div key={c.category} className="mt-3 border-t border-slate-100 pt-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">{label}</span>
                      <div className="text-right">
                        <b className="zaimu-money text-slate-900">{money(c.cash_out_sen)}</b>
                        <p className="text-[11px] text-slate-500">
                          {pct}% daripada aliran keluar
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </section>

          <section className="zaimu-card p-5">
            <h2 className="font-bold">Eksport &amp; Cetak Laporan</h2>
            <p className="mt-1 text-xs text-slate-600">
              Muat turun penyata kewangan dalam format Excel untuk analisis lanjut, atau buka paparan PDF A4 yang kemas untuk dicetak dan disimpan.
            </p>
            <div className="mt-3.5 flex flex-wrap gap-2.5">
              <a
                href={`/dashboard/reports/export?format=xlsx&period=${p.period}`}
                className="zaimu-action text-xs"
              >
                Muat turun Excel (.xlsx)
              </a>
              <Link
                href={`/dashboard/reports/print?period=${p.period}`}
                prefetch={false}
                className="zaimu-secondary text-xs"
              >
                Cetak / Simpan PDF (A4)
              </Link>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              {summary.count} rekod transaksi dalam tempoh terpilih.
            </p>
          </section>
        </>
      )}
    </main>
  );
}
