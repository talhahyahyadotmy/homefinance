import { randomUUID } from "node:crypto";
import { ModuleHeader, SandboxEmpty, StatusLabel } from "../module-ui";
import { add, sen } from "../../../lib/dashboard-present.mjs";
import { uatContext } from "../../../lib/uat-context";
import { CreateDebtForm, SettleDebtForm } from "./debt-forms";
import { DebtReconcilePanel } from "./debt-reconcile-panel";
import { reconcileDebtStatement } from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (v: unknown) => {
  const n = sen(v);
  return n === null
    ? "—"
    : new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(n / 100);
};

const message: Record<string, string> = {
  invalid: "Semak amaun dan tarikh.",
  error: "Operasi ditolak. Semak baki, tarikh atau sumber dana.",
  created: "Baki pembukaan hutang disimpan. Tiada aliran tunai dicipta.",
  settled: "Bayaran atau kutipan hutang disimpan.",
  reconciled: "Pengesahan baki penyata hutang berjaya direkodkan.",
};

export default async function Debts({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { db, sandbox } = await uatContext();
  const params = await searchParams;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const [balances, settlements, reconciliations] = sandbox
    ? await Promise.all([
        db
          .from("debt_balances")
          .select("*", { count: "exact" })
          .eq("household_id", sandbox.id)
          .order("name")
          .limit(1000),
        db
          .from("debt_settlements")
          .select("debt_id,principal_sen,interest_sen,transactions!inner(id,occurred_on,deleted_at,amount_sen)")
          .eq("household_id", sandbox.id)
          .is("transactions.deleted_at", null)
          .limit(100),
        db
          .from("debt_statement_reconciliations")
          .select("debt_id,statement_on,difference_sen,created_at")
          .eq("household_id", sandbox.id)
          .order("statement_on", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(200),
      ])
    : [null, null, null];

  const rows = balances?.data ?? [];
  const complete = balances?.count === rows.length && !balances?.error;

  const latestReconcileByDebt = new Map<
    string,
    { statementOn: string; differenceSen: number }
  >();
  for (const rec of reconciliations?.data ?? []) {
    const id = String(rec.debt_id);
    if (!latestReconcileByDebt.has(id)) {
      latestReconcileByDebt.set(id, {
        statementOn: String(rec.statement_on),
        differenceSen: Number(rec.difference_sen ?? 0),
      });
    }
  }

  const payableRows = rows.filter((x) => x.direction === "payable");
  const receivableRows = rows.filter((x) => x.direction === "receivable");
  const totalPayable = complete
    ? add(payableRows.map((x) => x.remaining_principal_sen))
    : null;
  const totalReceivable = complete
    ? add(receivableRows.map((x) => x.remaining_principal_sen))
    : null;
  const totalPayableOpening = complete
    ? add(payableRows.map((x) => x.opening_principal_sen))
    : null;
  const totalPayableSettled = complete
    ? add(payableRows.map((x) => x.settled_principal_sen))
    : null;

  const overallPaidPct =
    totalPayableOpening && totalPayableOpening > 0 && totalPayableSettled !== null
      ? Math.min(100, Math.max(0, (totalPayableSettled / totalPayableOpening) * 100))
      : 0;
  const verifiedCount = rows.filter((r) => latestReconcileByDebt.has(String(r.id))).length;

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Hutang & Pinjaman"
        subtitle="Pelan bebas hutang keluarga — pantau baki prinsipal, bayaran ansuran & pengesahan penyata"
        back="/dashboard"
        backLabel="Ringkasan"
      />

      {params.status && message[params.status] && (
        <p role="status" className="zaimu-card px-4 py-3 text-sm font-medium text-slate-800">
          {message[params.status]}
        </p>
      )}

      {!sandbox ? (
        <SandboxEmpty />
      ) : balances?.error || settlements?.error ? (
        <p role="alert">Data hutang tidak dapat dimuatkan.</p>
      ) : (
        <>
          {/* Hero Debt Payoff Anchor Card */}
          <section className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] p-5 text-white shadow-md">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
              <div className="space-y-3 lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-blue-100">
                    <svg
                      viewBox="0 0 20 20"
                      width="13"
                      height="13"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path d="M3 10h14M12 5l5 5-5 5" />
                    </svg>
                    Ringkasan Liabiliti Keluarga
                  </span>
                  <span className="text-xs text-blue-200">
                    {rows.length} akaun aktif
                  </span>
                </div>
                <div>
                  <p className="text-xs text-blue-200">Jumlah Baki Hutang Perlu Bayar</p>
                  <p className="mt-0.5 text-3xl font-extrabold tracking-tight zaimu-money sm:text-4xl">
                    {money(totalPayable)}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-blue-100">Progres Pelunasan Keseluruhan</span>
                    <span className="font-bold zaimu-money">{overallPaidPct.toFixed(1)}% selesai</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-300 transition-all duration-300"
                      style={{ width: `${overallPaidPct.toFixed(1)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 lg:col-span-5">
                <div className="rounded-xl border border-white/15 bg-white/10 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-200">
                    Perlu Diterima
                  </p>
                  <p className="mt-1 text-lg font-extrabold zaimu-money">
                    {money(totalReceivable)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-blue-200/90">
                    {receivableRows.length} akaun kutipan
                  </p>
                </div>
                <div className="rounded-xl border border-white/15 bg-white/10 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-200">
                    Penyata Disahkan
                  </p>
                  <p className="mt-1 text-lg font-extrabold zaimu-money">
                    {verifiedCount} / {rows.length}
                  </p>
                  <p className="mt-0.5 text-[11px] text-blue-200/90">
                    Semakan baki bank
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Compact Collapsible Action Drawer: Tambah Hutang */}
          <details className="zaimu-card p-4 sm:p-5">
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-sm font-bold text-slate-900">
              <span className="inline-flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#1e3a5f] text-white">
                  <svg
                    viewBox="0 0 20 20"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M10 4v12M4 10h12" />
                  </svg>
                </span>
                Tambah Akaun Hutang / Pinjaman Baharu
              </span>
              <span className="text-xs font-medium text-blue-700">Buka borang</span>
            </summary>
            <p className="mt-3 rounded-xl border border-blue-100 bg-blue-50/60 px-3.5 py-2.5 text-xs text-slate-700">
              Baki pembukaan hutang direkodkan sebagai rujukan prinsipal dan bukan pendapatan atau aliran tunai keluar.
            </p>
            <CreateDebtForm today={today} initialRequestId={randomUUID()} />
          </details>

          {/* 2-Column Visual Debt Cards Grid */}
          {rows.length === 0 ? (
            <div className="zaimu-card p-8 text-center space-y-2">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                <svg
                  viewBox="0 0 24 24"
                  width="24"
                  height="24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <path d="M2 10h20" />
                </svg>
              </div>
              <p className="text-sm font-bold text-slate-800">Tiada akaun hutang direkodkan.</p>
              <p className="text-xs text-slate-500">
                Klik &ldquo;Tambah Akaun Hutang&rdquo; di atas jika ingin menjejak pinjaman rumah, kereta, PTPTN atau kad kredit.
              </p>
            </div>
          ) : (
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {rows.map((d) => {
                const remaining = sen(d.remaining_principal_sen);
                const opening = sen(d.opening_principal_sen);
                const settled = sen(d.settled_principal_sen);
                const pct =
                  opening && opening > 0 && settled !== null
                    ? Math.min(100, Math.max(0, (settled / opening) * 100))
                    : 0;
                const rec = latestReconcileByDebt.get(String(d.id)) ?? null;
                const debtSettlements = (settlements?.data ?? []).filter(
                  (s) => s.debt_id === d.id,
                );

                return (
                  <article
                    key={d.id}
                    className="zaimu-card p-5 space-y-4 transition duration-150 hover:border-blue-200 hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              d.direction === "payable"
                                ? "bg-blue-50 text-blue-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {d.direction === "payable" ? "Perlu dibayar" : "Perlu diterima"}
                          </span>
                          {remaining === 0 && <StatusLabel kind="paid">Selesai sepenuhnya</StatusLabel>}
                        </div>
                        <h2 className="mt-2 truncate text-sm font-bold text-slate-900">
                          {d.name}
                        </h2>
                        <p className="text-xs text-slate-500">Pembukaan {d.opening_on}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[11px] font-medium text-slate-400">Baki Semasa</p>
                        <p className="text-lg font-extrabold text-slate-900 zaimu-money">
                          {money(d.remaining_principal_sen)}
                        </p>
                        <p className="text-[11px] text-slate-500 zaimu-money">
                          drp {money(d.opening_principal_sen)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">
                          Selesai: <strong className="text-slate-800 zaimu-money">{money(d.settled_principal_sen)}</strong>
                          {sen(d.interest_sen) ? (
                            <span className="ml-1.5 text-[11px] text-slate-500">
                              (Faedah {money(d.interest_sen)})
                            </span>
                          ) : null}
                        </span>
                        <span className="font-bold text-blue-700 zaimu-money">
                          {pct.toFixed(1)}% selesai
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#1e3a5f] to-blue-500 transition-all duration-300"
                          style={{ width: `${pct.toFixed(1)}%` }}
                        />
                      </div>
                    </div>

                    {/* Inline Reconcile Statement Panel with live variance */}
                    <div className="border-t border-slate-100 pt-3">
                      <DebtReconcilePanel
                        debtId={String(d.id)}
                        systemBalanceSen={remaining ?? 0}
                        today={today}
                        action={reconcileDebtStatement}
                        lastReconciledOn={rec?.statementOn ?? null}
                        lastDiffSen={rec?.differenceSen ?? null}
                      />
                    </div>

                    {/* Pay / Collect Action Drawer */}
                    {remaining !== null && remaining > 0 && (
                      <details className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                        <summary className="cursor-pointer text-xs font-bold text-[#1e3a5f]">
                          {d.direction === "payable"
                            ? "Bayar Ansuran / Rekod Bayaran"
                            : "Rekod Kutipan Hutang"}
                        </summary>
                        <SettleDebtForm
                          debtId={d.id}
                          direction={d.direction === "payable" ? "payable" : "receivable"}
                          openingOn={d.opening_on}
                          today={today}
                          initialRequestId={randomUUID()}
                        />
                      </details>
                    )}

                    {/* Settlement History Disclosure */}
                    {debtSettlements.length > 0 && (
                      <details className="border-t border-slate-100 pt-2.5 text-xs">
                        <summary className="cursor-pointer font-semibold text-slate-600">
                          Sejarah penyelesaian ({debtSettlements.length} rekod)
                        </summary>
                        <div className="mt-2 space-y-1.5">
                          {debtSettlements.map((s, i) => (
                            <div
                              key={i}
                              className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600"
                            >
                              <span>Prinsipal {money(s.principal_sen)}</span>
                              <span className="zaimu-money text-slate-500">
                                Faedah {money(s.interest_sen)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </article>
                );
              })}
            </section>
          )}
        </>
      )}
    </main>
  );
}
