import Link from "next/link";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import {
  buildHistoryHref,
  normalizeHistoryQuery,
  parseHistoryPage,
  type HistoryKind,
} from "../../../lib/history-page.mjs";
import { uatContext } from "../../../lib/uat-context";
import { manageLinkedTransaction, manageTransaction } from "./actions";
import type { CategoryOption } from "./tx-forms";
import { TxWorkspace, type ActorProfile } from "./tx-workspace";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (n: number) =>
  Number.isSafeInteger(n)
    ? new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(n / 100)
    : "—";

const kindOptions: ReadonlyArray<{ value: HistoryKind; label: string }> = [
  { value: "all", label: "Semua" },
  { value: "expense", label: "Perbelanjaan" },
  { value: "income", label: "Pendapatan" },
  { value: "commitment_payment", label: "Bayaran bil" },
  { value: "debt_repayment", label: "Bayaran hutang" },
  { value: "receivable_collection", label: "Kutipan hutang" },
];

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

const SUPPORTED_LIFECYCLE_KINDS = new Set([
  "expense",
  "income",
  "commitment_payment",
  "debt_repayment",
  "receivable_collection",
  "transfer",
  "savings",
]);

function shortName(raw: string | null | undefined, fallback: string): string {
  const clean = (raw ?? "").trim();
  if (!clean) return fallback;
  return clean.split(/\s+/)[0] || fallback;
}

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
  const { db, sandbox, member } = await uatContext();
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

  const [activeResult, deletedResult, catResult, membersResult] = sandbox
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
        db
          .from("household_members")
          .select("user_id,role")
          .eq("household_id", sandbox.id)
          .eq("status", "active"),
      ])
    : [null, null, null, null];

  const categories: CategoryOption[] = (catResult?.data ?? []).map((c) => ({
    id: String(c.id),
    name: String(c.name),
  }));

  const activePage =
    activeResult && !activeResult.error
      ? parseHistoryPage(activeResult.data, "active", activeQuery.kind)
      : null;
  const deletedPage =
    deletedResult && !deletedResult.error
      ? parseHistoryPage(deletedResult.data, "deleted", deletedQuery.kind)
      : null;

  // Build household actor profiles (Ahli A / Ahli B display names)
  const memberRows = membersResult?.data ?? [];
  const memberUserIds = memberRows.map((m) => String(m.user_id));
  const profileMap = new Map<string, string>();
  if (sandbox && memberUserIds.length > 0) {
    const profRes = await db
      .from("profiles")
      .select("user_id,display_name")
      .in("user_id", memberUserIds);
    for (const pr of profRes.data ?? []) {
      profileMap.set(String(pr.user_id), String(pr.display_name ?? ""));
    }
  }
  const actors: ActorProfile[] = memberRows
    .slice()
    .sort((a, b) => (a.role === "admin" ? -1 : b.role === "admin" ? 1 : 0))
    .map((m, idx) => {
      const uid = String(m.user_id);
      const name = shortName(profileMap.get(uid), idx === 0 ? "Ahli A" : "Ahli B");
      return {
        userId: uid,
        name,
        initial: name.charAt(0).toUpperCase(),
        isPrimary: m.role === "admin",
      };
    });

  let externalFailed = false;
  const externalMap: Record<string, number> = {};
  if (sandbox && activePage && !activeResult?.error && !deletedResult?.error) {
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
      <ModuleHeader
        title="Perbelanjaan"
        subtitle="Pantau aliran tunai suami & isteri, ulang rekod biasa dalam 1 klik"
      />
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
          <TxWorkspace
            today={today}
            selectedKind={selectedKind}
            kindOptions={kindOptions}
            activeRows={activePage.rows}
            categories={categories}
            actors={actors}
            externalMap={externalMap}
            memberRole={member.role}
            manageTransactionAction={manageTransaction}
            manageLinkedAction={manageLinkedTransaction}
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

          {/* Collapsible Recycle Bin (14 days, Admin restore) */}
          <details id="recycle-bin" className="zaimu-card p-4 sm:p-5">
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
