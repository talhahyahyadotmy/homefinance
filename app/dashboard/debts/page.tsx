import { randomUUID } from "node:crypto";
import { HeaderActionDrawer } from "../header-action-drawer";
import { SandboxEmpty } from "../module-ui";
import { add, sen } from "../../../lib/dashboard-present.mjs";
import { fetchHouseholdActors } from "../../../lib/household-actors";
import { uatContext } from "../../../lib/uat-context";
import { CreateDebtForm } from "./debt-forms";
import { DebtsWorkspace, type DebtRowData } from "./debts-workspace";
import { reconcileDebtStatement } from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const message: Record<string, string> = {
  invalid: "Semak amaun dan tarikh.",
  error: "Operasi ditolak. Semak baki, tarikh atau sumber dana.",
  created: "Pinjaman disimpan. Tiada aliran tunai dicipta.",
  settled: "Bayaran atau kutipan hutang disimpan.",
  reconciled: "Pengesahan baki penyata hutang berjaya direkodkan.",
};

export default async function Debts({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { db, sandbox, user } = await uatContext();
  const params = await searchParams;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const currentMonth = today.slice(0, 7);

  const [balances, settlements, reconciliations, actors] = sandbox
    ? await Promise.all([
        db
          .from("debt_balances")
          .select("*", { count: "exact" })
          .eq("household_id", sandbox.id)
          .order("name")
          .limit(1000),
        db
          .from("debt_settlements")
          .select(
            "debt_id,principal_sen,interest_sen,transactions!inner(id,occurred_on,deleted_at,amount_sen)",
          )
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
        fetchHouseholdActors(db, user.id),
      ])
    : [null, null, null, []];

  const rawRows = balances?.data ?? [];
  const complete = balances?.count === rawRows.length && !balances?.error;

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

  const payableRows = rawRows.filter((x) => x.direction === "payable");
  const receivableRows = rawRows.filter((x) => x.direction === "receivable");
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

  const totalMonthlyCommitment = payableRows.reduce((sum, x) => {
    const rem = sen(x.remaining_principal_sen) ?? 0;
    const mon = sen(x.monthly_installment_sen) ?? 0;
    return rem > 0 && mon > 0 ? sum + mon : sum;
  }, 0);

  const verifiedThisMonthCount = rawRows.filter((r) => {
    const rec = latestReconcileByDebt.get(String(r.id));
    return rec && rec.statementOn.startsWith(currentMonth) && rec.differenceSen === 0;
  }).length;
  const verifiedTotalCount =
    verifiedThisMonthCount > 0
      ? verifiedThisMonthCount
      : rawRows.filter((r) => latestReconcileByDebt.has(String(r.id))).length;

  const normalizedRows: DebtRowData[] = rawRows.map((d) => {
    const id = String(d.id);
    const rec = latestReconcileByDebt.get(id) ?? null;
    const debtSettlements = (settlements?.data ?? [])
      .filter((s) => String(s.debt_id) === id)
      .map((s) => ({
        principalSen: Number(s.principal_sen ?? 0),
        interestSen: Number(s.interest_sen ?? 0),
      }));
    return {
      id,
      name: String(d.name ?? ""),
      direction: d.direction === "receivable" ? "receivable" : "payable",
      openingOn: String(d.opening_on ?? ""),
      openingPrincipalSen: sen(d.opening_principal_sen) ?? 0,
      settledPrincipalSen: sen(d.settled_principal_sen) ?? 0,
      remainingPrincipalSen: sen(d.remaining_principal_sen) ?? 0,
      interestSen: sen(d.interest_sen) ?? 0,
      monthlyInstallmentSen: sen(d.monthly_installment_sen),
      ownerScope: d.owner_scope === "member" ? "member" : "joint",
      ownerUserId: d.owner_user_id ? String(d.owner_user_id) : null,
      debtCategory: d.debt_category ? String(d.debt_category) : null,
      lender: d.lender ? String(d.lender) : null,
      dueDay: d.due_day !== null && d.due_day !== undefined ? Number(d.due_day) : null,
      lastReconciledOn: rec?.statementOn ?? null,
      lastDiffSen: rec?.differenceSen ?? null,
      isVerifiedThisMonth: Boolean(rec && rec.statementOn.startsWith(currentMonth)),
      settlements: debtSettlements,
      requestId: randomUUID(),
    };
  });

  return (
    <main className="zaimu-module">
      <HeaderActionDrawer
        eyebrow="Pelan Bebas Hutang"
        title="Hutang & Pinjaman"
        subtitle="Jejak baki ansuran rumah, kereta, pendidikan & kad dengan progres visual jelas."
        actionLabel="Tambah Hutang"
        drawerTitle="Daftar Hutang / Pinjaman Baharu"
        drawerHint="Borang muncul apabila perlu sahaja — baki pembukaan tidak mencipta aliran tunai keluar."
      >
        <CreateDebtForm
          today={today}
          initialRequestId={randomUUID()}
          actors={actors}
        />
      </HeaderActionDrawer>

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
        <DebtsWorkspace
          rows={normalizedRows}
          actors={actors}
          today={today}
          totalPayable={totalPayable}
          totalReceivable={totalReceivable}
          overallPaidPct={overallPaidPct}
          totalMonthlyCommitment={totalMonthlyCommitment}
          verifiedCount={verifiedTotalCount}
          reconcileAction={reconcileDebtStatement}
        />
      )}
    </main>
  );
}
