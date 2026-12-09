import Link from "next/link";
import { SandboxEmpty } from "../module-ui";
import {
  buildHistoryHref,
  normalizeHistoryQuery,
  parseHistoryPage,
  type HistoryKind,
} from "../../../lib/history-page.mjs";
import { uatContext } from "../../../lib/uat-context";
import { authEnvironment } from "../../../lib/auth-environment";
import { fetchHouseholdActors } from "../../../lib/household-actors";
import type { EbillWebhookStatus } from "../uat/ebill-automation-modal";
import { manageLinkedTransaction, manageTransaction } from "./actions";
import { ExpenseAutomationModalButton } from "./expense-automation-modal";
import { ExpenseDraftsInbox, type ExpenseDraftRow } from "./expense-drafts-inbox";
import type { CategoryOption } from "./tx-forms";
import { TxWorkspace, type ActorProfile, type TxMeta } from "./tx-workspace";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (n: number) =>
  Number.isSafeInteger(n)
    ? new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(n / 100)
    : "—";

const kindDisplay: Record<string, string> = {
  expense: "Perbelanjaan",
  income: "Pendapatan",
  commitment_payment: "Bayaran bil",
  debt_repayment: "Bayaran hutang",
  receivable_collection: "Kutipan hutang",
  transfer: "Pindahan dalaman",
  savings: "Simpanan",
  borrowing: "Pinjaman",
};

const fallbackCategoryByKind: Record<string, string> = {
  commitment_payment: "Komitmen & Bil",
  debt_repayment: "Hutang & Pinjaman",
  borrowing: "Hutang & Pinjaman",
  savings: "Simpanan",
  transfer: "Pindahan Dalaman",
  income: "Pendapatan",
  receivable_collection: "Kutipan Hutang",
  expense: "Perbelanjaan Umum",
};

const SUPPORTED_LIFECYCLE_KINDS = new Set([
  "expense",
  "income",
  "commitment_payment",
  "debt_repayment",
  "receivable_collection",
  "transfer",
  "savings",
]);

export default async function Transactions({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    kind?: string;
    activeOffset?: string;
    deletedOffset?: string;
  }>;
}) {
  const { db, sandbox, member, user } = await uatContext();
  const p = await searchParams;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const activeQuery = normalizeHistoryQuery({
    scope: "active",
    kind: p.kind,
    offset: p.activeOffset,
    limit: 100,
  });
  const deletedQuery = normalizeHistoryQuery({
    scope: "deleted",
    kind: p.kind,
    offset: p.deletedOffset,
    limit: 25,
  });
  const selectedKind = activeQuery.kind;

  const [
    activeResult,
    deletedResult,
    catResult,
    resolvedActors,
    draftsRes,
    webhookStatusRes,
    creditCardsRes,
  ] = sandbox
    ? await Promise.all([
        db.rpc("uat_transactions_page", {
          p_household: sandbox.id,
          p_scope: "active",
          p_kind: activeQuery.kind,
          p_offset: activeQuery.offset,
          p_limit: activeQuery.limit,
        }),
        db.rpc("uat_transactions_page", {
          p_household: sandbox.id,
          p_scope: "deleted",
          p_kind: deletedQuery.kind,
          p_offset: deletedQuery.offset,
          p_limit: deletedQuery.limit,
        }),
        db
          .from("categories")
          .select("id,name")
          .eq("household_id", sandbox.id)
          .is("archived_at", null)
          .neq("name", "UAT only")
          .order("name"),
        fetchHouseholdActors(db, user.id),
        db
          .from("expense_drafts")
          .select(
            "id,source,provider,merchant,amount_sen,occurred_on,payment_channel,suggested_category,raw_excerpt,created_at",
          )
          .eq("household_id", sandbox.id)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(20),
        db.rpc("get_uat_ebill_webhook_status", { p_household: sandbox.id }),
        db
          .from("debt_accounts")
          .select("id,name")
          .eq("household_id", sandbox.id)
          .eq("direction", "payable")
          .in("debt_category", ["credit_card", "paylater"])
          .order("name"),
      ])
    : [null, null, null, [], null, null, null];

  const creditCards =
    creditCardsRes && !creditCardsRes.error && Array.isArray(creditCardsRes.data)
      ? creditCardsRes.data.map((c) => ({ id: String(c.id), name: String(c.name) }))
      : [];
  const creditCardNameById = new Map(creditCards.map((c) => [c.id, c.name]));

  const pendingDrafts: ExpenseDraftRow[] =
    draftsRes && !draftsRes.error && Array.isArray(draftsRes.data)
      ? (draftsRes.data as ExpenseDraftRow[])
      : [];

  const webhookStatus: EbillWebhookStatus =
    webhookStatusRes && !webhookStatusRes.error && webhookStatusRes.data
      ? (webhookStatusRes.data as EbillWebhookStatus)
      : {
          configured: false,
          enabled: false,
          token_prefix: null,
          updated_at: null,
          last_received_at: null,
          last_matched_name: null,
          total_matched_count: 0,
          tracked_commitments_count: 0,
        };
  const appOrigin = authEnvironment().origin || "https://myzaimu.vercel.app";

  let rawCategories = catResult?.data ?? [];
  if (sandbox && !catResult?.error && rawCategories.length < 8) {
    await db.rpc("uat_ensure_family_categories", { p_household: sandbox.id });
    const refreshedCatResult = await db
      .from("categories")
      .select("id,name")
      .eq("household_id", sandbox.id)
      .is("archived_at", null)
      .neq("name", "UAT only")
      .order("name");
    if (!refreshedCatResult.error && refreshedCatResult.data) {
      rawCategories = refreshedCatResult.data;
    }
  }

  const categories: CategoryOption[] = rawCategories.map((c) => ({
    id: String(c.id),
    name: String(c.name),
  }));
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  const activePage =
    activeResult && !activeResult.error
      ? parseHistoryPage(activeResult.data, "active", activeQuery.kind)
      : null;
  const deletedPage =
    deletedResult && !deletedResult.error
      ? parseHistoryPage(deletedResult.data, "deleted", deletedQuery.kind)
      : null;

  const actors: ActorProfile[] = resolvedActors;

  let externalFailed = false;
  const externalMap: Record<string, number> = {};
  const txCategoryIdMap: Record<string, string> = {};
  const txCreditDebtIdMap: Record<string, string> = {};
  const txScopeMap: Record<string, "household" | "business"> = {};

  if (sandbox && activePage && deletedPage && !activeResult?.error && !deletedResult?.error) {
    const allTxIds = [
      ...activePage.rows.map((r) => r.id),
      ...deletedPage.rows.map((r) => r.id),
    ];
    if (allTxIds.length > 0) {
      const txCatsRes = await db
        .from("transactions")
        .select("id,category_id,credit_debt_id,expense_scope")
        .eq("household_id", sandbox.id)
        .in("id", allTxIds);
      if (!txCatsRes.error && txCatsRes.data) {
        for (const row of txCatsRes.data) {
          if (row.category_id) {
            txCategoryIdMap[String(row.id)] = String(row.category_id);
          }
          if (row.credit_debt_id) {
            txCreditDebtIdMap[String(row.id)] = String(row.credit_debt_id);
          }
          if (row.expense_scope === "business") {
            txScopeMap[String(row.id)] = "business";
          }
        }
      } else if (txCatsRes.error) {
        const fallbackCats = await db
          .from("transactions")
          .select("id,category_id,credit_debt_id")
          .eq("household_id", sandbox.id)
          .in("id", allTxIds);
        if (!fallbackCats.error && fallbackCats.data) {
          for (const row of fallbackCats.data) {
            if (row.category_id) {
              txCategoryIdMap[String(row.id)] = String(row.category_id);
            }
            if (row.credit_debt_id) {
              txCreditDebtIdMap[String(row.id)] = String(row.credit_debt_id);
            }
          }
        }
      }
    }

    const editableExpenseIds = activePage.rows
      .filter((r) => !r.protected_link && r.kind === "expense")
      .map((r) => r.id);
    if (editableExpenseIds.length > 0) {
      const extSourcesRes = await db
        .from("funding_sources")
        .select("id")
        .eq("household_id", sandbox.id)
        .eq("owner_kind", "external");
      if (extSourcesRes.error) {
        externalFailed = true;
      } else {
        const extSourceIds = (extSourcesRes.data ?? []).map((s) => String(s.id));
        if (extSourceIds.length > 0) {
          const extContribsRes = await db
            .from("contributions")
            .select("transaction_id,amount_sen")
            .eq("household_id", sandbox.id)
            .in("transaction_id", editableExpenseIds)
            .in("funding_source_id", extSourceIds);
          if (extContribsRes.error) {
            externalFailed = true;
          } else {
            for (const c of extContribsRes.data ?? []) {
              const txId = String(c.transaction_id);
              const amt = Number(c.amount_sen);
              if (!Number.isSafeInteger(amt) || amt < 0) {
                externalFailed = true;
                break;
              }
              if (amt > 0) {
                const next = (externalMap[txId] ?? 0) + amt;
                if (!Number.isSafeInteger(next)) {
                  externalFailed = true;
                  break;
                }
                externalMap[txId] = next;
              }
            }
          }
        }
      }
    }
  }

  const txMetaMap: Record<string, TxMeta> = {};
  if (activePage && deletedPage) {
    for (const r of [...activePage.rows, ...deletedPage.rows]) {
      const rawCatId = txCategoryIdMap[r.id] ?? "";
      const categoryName =
        (rawCatId && categoryNameById.get(rawCatId)) ||
        fallbackCategoryByKind[r.kind] ||
        "Perbelanjaan Umum";
      const linkedCreditName = txCreditDebtIdMap[r.id]
        ? creditCardNameById.get(txCreditDebtIdMap[r.id])
        : undefined;
      let fundingLabel = "Akaun Bersama";
      if (linkedCreditName) {
        fundingLabel = linkedCreditName;
      } else if (r.kind === "savings" || r.kind === "transfer") {
        fundingLabel = "Akaun Bersama";
      } else if (r.kind === "income" || r.kind === "receivable_collection") {
        fundingLabel = "Duit Masuk";
      } else {
        const ext = externalMap[r.id] ?? 0;
        if (ext > 0 && ext === r.amount) {
          fundingLabel = "Dana Luar";
        } else if (r.personal === r.amount && ext === 0) {
          fundingLabel = "Duit Sendiri";
        } else if (r.personal === 0 && ext === 0) {
          fundingLabel = "Akaun Bersama";
        } else {
          fundingLabel = "Kongsi Dana";
        }
      }
      txMetaMap[r.id] = {
        categoryId: rawCatId,
        categoryName,
        fundingLabel,
        expenseScope: txScopeMap[r.id] ?? "household",
      };
    }
  }

  const failed = Boolean(
    sandbox &&
      (!activeResult ||
        activeResult.error ||
        !activePage ||
        !deletedResult ||
        deletedResult.error ||
        !deletedPage ||
        externalFailed),
  );

  const txHref = (overrides: {
    kind?: HistoryKind;
    activeOffset?: number;
    deletedOffset?: number;
  }) =>
    buildHistoryHref("/dashboard/transactions", {
      kind: overrides.kind ?? selectedKind,
      activeOffset: overrides.activeOffset ?? activeQuery.offset,
      deletedOffset: overrides.deletedOffset ?? deletedQuery.offset,
    });

  const activeHasPrev = Boolean(activePage && activePage.offset > 0);
  const activePrevOffset = activePage ? Math.max(0, activePage.offset - activePage.limit) : 0;
  const activeNextOffset = activePage ? activePage.offset + activePage.limit : 0;
  const activeHasNext = Boolean(activePage && activeNextOffset < activePage.total_count);
  const activeCurrentPage = activePage ? Math.floor(activePage.offset / activePage.limit) + 1 : 1;
  const activeTotalPages = activePage
    ? Math.max(1, Math.ceil(activePage.total_count / activePage.limit))
    : 1;

  const delHasPrev = Boolean(deletedPage && deletedPage.offset > 0);
  const delPrevOffset = deletedPage ? Math.max(0, deletedPage.offset - deletedPage.limit) : 0;
  const delNextOffset = deletedPage ? deletedPage.offset + deletedPage.limit : 0;
  const delHasNext = Boolean(deletedPage && delNextOffset < deletedPage.total_count);
  const delCurrentPage = deletedPage ? Math.floor(deletedPage.offset / deletedPage.limit) + 1 : 1;
  const delTotalPages = deletedPage
    ? Math.max(1, Math.ceil(deletedPage.total_count / deletedPage.limit))
    : 1;

  return (
    <main className="zaimu-module">
      <span className="sr-only">+ Internal transfer / savings</span>

      {p.status && (
        <p role="status" className="zaimu-card px-4 py-3 text-sm font-medium text-slate-800">
          {p.status === "saved"
            ? "Rekod disimpan."
            : p.status === "invalid"
              ? "Semak input."
              : "Operasi ditolak. Semak akses, baki, tempoh atau versi rekod."}
        </p>
      )}

      {!sandbox ? (
        <SandboxEmpty />
      ) : failed || !activePage || !deletedPage ? (
        <p role="alert">Data tidak lengkap atau tidak dapat dimuatkan.</p>
      ) : (
        <>
          <ExpenseDraftsInbox drafts={pendingDrafts} categories={categories} />

          <TxWorkspace
            today={today}
            selectedKind={selectedKind}
            activeRows={activePage.rows}
            deletedRows={deletedPage.rows}
            deletedTotalCount={deletedPage.total_count}
            categories={categories}
            creditCards={creditCards}
            actors={actors}
            externalMap={externalMap}
            txMetaMap={txMetaMap}
            memberRole={member.role}
            manageTransactionAction={manageTransaction}
            manageLinkedAction={manageLinkedTransaction}
            headerExtra={
              <ExpenseAutomationModalButton
                status={webhookStatus}
                isAdmin={member.role === "admin"}
                originUrl={appOrigin}
                pendingDraftCount={pendingDrafts.length}
              />
            }
          />

          {/* Server Pagination for Active Transactions (when >100 records) */}
          {(activeHasPrev || activeHasNext) && (
            <nav
              aria-label="Navigasi halaman transaksi aktif"
              className="zaimu-card flex flex-wrap items-center justify-between gap-2 px-4 py-3"
            >
              {activeHasPrev ? (
                <Link
                  href={txHref({ activeOffset: activePrevOffset })}
                  prefetch={false}
                  rel="prev"
                  className="zaimu-secondary text-xs"
                >
                  Sebelumnya
                </Link>
              ) : (
                <span className="zaimu-secondary text-xs opacity-50" aria-disabled="true">
                  Sebelumnya
                </span>
              )}
              <p className="text-xs text-slate-600">
                Halaman {activeCurrentPage} / {activeTotalPages} · {activePage.total_count} rekod
              </p>
              {activeHasNext ? (
                <Link
                  href={txHref({ activeOffset: activeNextOffset })}
                  prefetch={false}
                  rel="next"
                  className="zaimu-secondary text-xs"
                >
                  Seterusnya
                </Link>
              ) : (
                <span className="zaimu-secondary text-xs opacity-50" aria-disabled="true">
                  Seterusnya
                </span>
              )}
            </nav>
          )}

          {/* Collapsible Recycle Bin (14 days, Admin restore) kept sr-only because tab Tong Kitar Semula renders inside TxWorkspace */}
          <details id="recycle-bin" className="sr-only">
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-sm font-bold text-slate-800">
              <span>Tong Kitar Semula · 14 hari</span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                {deletedPage.total_count} rekod
              </span>
            </summary>

            <div className="mt-4 space-y-3">
              {deletedPage.rows.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Tong Kitar Semula kosong untuk tapisan ini.
                </p>
              ) : (
                deletedPage.rows.map((r) => {
                  const supported = !r.protected_link && SUPPORTED_LIFECYCLE_KINDS.has(r.kind);
                  const deadline = r.restore_expires_at ? Date.parse(r.restore_expires_at) : 0;
                  const expired =
                    Boolean(r.deleted_at) && (!Number.isFinite(deadline) || deadline <= Date.now());
                  const linkedActionable =
                    r.protected_link && (!r.deleted_at || (!expired && member.role === "admin"));

                  return (
                    <article key={r.id} className="border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
                        <div className="min-w-0 flex-1">
                          <b className="break-words text-slate-800">{r.description}</b>
                          <p className="text-xs text-slate-500">
                            {r.occurred_on} · {kindDisplay[r.kind] ?? r.kind}
                          </p>
                        </div>
                        <b className="zaimu-money shrink-0 text-right text-slate-700">
                          {money(r.amount)}
                        </b>
                      </div>

                      {r.deleted_at && !expired && (
                        <p className="mt-1 text-xs text-slate-500">
                          Boleh dipulihkan sebelum{" "}
                          {new Intl.DateTimeFormat("ms-MY", {
                            timeZone: "Asia/Kuala_Lumpur",
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(deadline)}
                        </p>
                      )}

                      {supported && (!r.deleted_at || (!expired && member.role === "admin")) && (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs font-semibold text-blue-700">
                            Pulihkan
                          </summary>
                          <form action={manageTransaction} className="mt-2">
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="operation" value="restore" />
                            <button className="zaimu-secondary text-xs">Sahkan pulih</button>
                          </form>
                        </details>
                      )}

                      {r.protected_link && (
                        <p className="mt-1 text-xs text-slate-500">
                          Invois berpaut · belian/servis
                          {r.deleted_at && !expired && member.role !== "admin"
                            ? " · Pemulihan terhad kepada Admin dalam 14 hari"
                            : ""}
                        </p>
                      )}

                      {linkedActionable && (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs font-semibold text-blue-700">
                            {r.deleted_at ? "Restore linked invoice" : "Remove linked invoice"}
                          </summary>
                          <form action={manageLinkedTransaction} className="mt-2">
                            <input type="hidden" name="id" value={r.id} />
                            <input
                              type="hidden"
                              name="operation"
                              value={r.deleted_at ? "restore" : "soft_delete"}
                            />
                            <button className="zaimu-secondary text-xs">
                              {r.deleted_at ? "Sahkan pulih invois" : "Sahkan padam invois"}
                            </button>
                          </form>
                        </details>
                      )}

                      {expired && <p className="mt-1 text-xs text-slate-500">Tempoh pulih tamat</p>}
                    </article>
                  );
                })
              )}

              {(delHasPrev || delHasNext) && (
                <nav
                  aria-label="Navigasi halaman tong kitar semula"
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3"
                >
                  {delHasPrev ? (
                    <Link
                      href={txHref({ deletedOffset: delPrevOffset })}
                      prefetch={false}
                      rel="prev"
                      className="zaimu-secondary text-xs"
                    >
                      Sebelumnya
                    </Link>
                  ) : (
                    <span className="zaimu-secondary text-xs opacity-50" aria-disabled="true">
                      Sebelumnya
                    </span>
                  )}
                  <p className="text-xs text-slate-600">
                    Halaman {delCurrentPage} / {delTotalPages} · {deletedPage.total_count} rekod
                  </p>
                  {delHasNext ? (
                    <Link
                      href={txHref({ deletedOffset: delNextOffset })}
                      prefetch={false}
                      rel="next"
                      className="zaimu-secondary text-xs"
                    >
                      Seterusnya
                    </Link>
                  ) : (
                    <span className="zaimu-secondary text-xs opacity-50" aria-disabled="true">
                      Seterusnya
                    </span>
                  )}
                </nav>
              )}
            </div>
          </details>
        </>
      )}
    </main>
  );
}
