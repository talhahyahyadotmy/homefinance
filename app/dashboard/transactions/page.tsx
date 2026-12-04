import Link from "next/link";
import { randomUUID } from "node:crypto";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { ModernSelect } from "../custom-select";
import { ModernDatePicker } from "../modern-date-picker";
import {
  buildHistoryHref,
  normalizeHistoryQuery,
  parseHistoryPage,
  type HistoryKind,
  type HistoryPageData,
  type HistoryPageRow,
} from "../../../lib/history-page.mjs";
import { uatContext } from "../../../lib/uat-context";
import { manageLinkedTransaction, manageTransaction, recordTransfer } from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (n: number) =>
  Number.isSafeInteger(n)
    ? new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(n / 100)
    : "—";

const box = "zaimu-card p-4";
const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2";
const button = "zaimu-action";

const kindOptions: ReadonlyArray<{ value: HistoryKind; label: string }> = [
  { value: "all", label: "Semua jenis" },
  { value: "expense", label: "Perbelanjaan" },
  { value: "income", label: "Pendapatan" },
  { value: "commitment_payment", label: "Bayaran bil" },
  { value: "debt_repayment", label: "Bayaran hutang" },
  { value: "receivable_collection", label: "Kutipan hutang" },
];

const SUPPORTED_LIFECYCLE_KINDS = new Set([
  "expense",
  "income",
  "commitment_payment",
  "debt_repayment",
  "receivable_collection",
  "transfer",
  "savings",
]);

function Entry({
  row,
  today,
  externalSen = 0,
}: {
  row?: HistoryPageRow;
  today: string;
  externalSen?: number;
}) {
  return (
    <form action={manageTransaction} className="mt-3 space-y-3">
      <input type="hidden" name="id" value={row?.id ?? randomUUID()} />
      <input type="hidden" name="operation" value={row ? "edit" : "create"} />
      {row && <input type="hidden" name="revision" value={row.revision} />}
      {row ? (
        <input type="hidden" name="kind" value={row.kind} />
      ) : (
        <div className="space-y-1 text-sm">
          <span>Jenis</span>
          <ModernSelect
            name="kind"
            defaultValue="expense"
            ariaLabel="Jenis transaksi"
            options={[
              { value: "expense", label: "Perbelanjaan (Expense)" },
              { value: "income", label: "Pendapatan (Income · bukan pinjaman)" },
            ]}
          />
        </div>
      )}
      <label className="block text-sm">
        Butiran
        <input
          name="description"
          required
          maxLength={240}
          defaultValue={row?.description ?? ""}
          className={input}
        />
      </label>
      <label className="block text-sm">
        Amaun RM
        <input
          name="amount"
          inputMode="decimal"
          defaultValue={row ? (row.amount / 100).toFixed(2) : ""}
          required
          className={input}
        />
      </label>
      <div className="space-y-1 text-sm">
        <span>Tarikh</span>
        <ModernDatePicker
          name="date"
          required
          max={today}
          defaultValue={row?.occurred_on ?? today}
          ariaLabel="Tarikh transaksi"
        />
      </div>
      <label className="block text-sm">
        Dana peribadi RM (baki dana bersama; income mesti 0)
        <input
          name="personal"
          inputMode="decimal"
          required
          defaultValue={row ? (row.personal / 100).toFixed(2) : "0"}
          className={input}
        />
      </label>
      <label className="block text-sm">
        Dana luar RM (opsyenal; sumber luaran berasingan; income mesti 0)
        <input
          name="external"
          inputMode="decimal"
          defaultValue={row ? (externalSen / 100).toFixed(2) : "0"}
          className={input}
        />
      </label>
      <button className={button}>{row ? "Simpan perubahan" : "Rekod transaksi"}</button>
    </form>
  );
}

function TransferEntry({ today }: { today: string }) {
  return (
    <form action={recordTransfer} className="mt-3 max-w-lg space-y-3">
      <input type="hidden" name="request" value={randomUUID()} />
      <p className="text-xs text-slate-600">
        Pindahan dalaman dan simpanan direkod berasingan dan dikecualikan daripada jumlah perbelanjaan serta pendapatan isi rumah (BR-011).
      </p>
      <div className="space-y-1 text-sm">
        <span>Jenis pergerakan</span>
        <ModernSelect
          name="kind"
          defaultValue="transfer"
          ariaLabel="Jenis pergerakan dana"
          options={[
            { value: "transfer", label: "Internal transfer (pindahan dalaman)" },
            { value: "savings", label: "Savings (simpanan)" },
          ]}
        />
      </div>
      <label className="block text-sm">
        Butiran
        <input name="description" required maxLength={240} className={input} />
      </label>
      <label className="block text-sm">
        Amaun RM
        <input name="amount" inputMode="decimal" required className={input} />
      </label>
      <div className="space-y-1 text-sm">
        <span>Tarikh</span>
        <ModernDatePicker name="date" required max={today} defaultValue={today} ariaLabel="Tarikh pindahan" />
      </div>
      <button className={button}>Rekod pindahan / simpanan</button>
    </form>
  );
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
    limit: 25,
  });
  const deletedQuery = normalizeHistoryQuery({
    scope: "deleted",
    kind: p.kind,
    offset: p.deletedOffset,
    limit: 25,
  });
  const selectedKind = activeQuery.kind;

  const [activeResult, deletedResult] = sandbox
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
      ])
    : [null, null];

  const activePage =
    activeResult && !activeResult.error
      ? parseHistoryPage(activeResult.data, "active", activeQuery.kind)
      : null;
  const deletedPage =
    deletedResult && !deletedResult.error
      ? parseHistoryPage(deletedResult.data, "deleted", deletedQuery.kind)
      : null;

  let externalFailed = false;
  const externalByTx = new Map<string, number>();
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
                const next = (externalByTx.get(txId) ?? 0) + amt;
                if (!Number.isSafeInteger(next)) {
                  externalFailed = true;
                  break;
                }
                externalByTx.set(txId, next);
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
        externalFailed)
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

  const sections: ReadonlyArray<{
    key: "active" | "deleted";
    title: string;
    emptyText: string;
    navLabel: string;
    page: HistoryPageData;
  }> =
    activePage && deletedPage
      ? [
          {
            key: "active",
            title: "Transaksi aktif",
            emptyText: "Tiada transaksi aktif untuk tapisan ini.",
            navLabel: "Navigasi halaman transaksi aktif",
            page: activePage,
          },
          {
            key: "deleted",
            title: "Tong Kitar Semula · 14 hari",
            emptyText: "Tong Kitar Semula kosong untuk tapisan ini.",
            navLabel: "Navigasi halaman tong kitar semula",
            page: deletedPage,
          },
        ]
      : [];

  return (
    <main className="zaimu-module">
      <ModuleHeader title="Transaksi & Tong Kitar Semula" />
      <p className="rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-xs leading-relaxed text-slate-700">
        Kedua-dua ahli berkongsi hak kemas kini transaksi manual dengan sokongan dana luar berasingan. Pindahan &amp; simpanan dalaman diasingkan daripada perbelanjaan; rekod dipadam boleh dipulihkan oleh Admin dalam 14 hari.
      </p>
      {p.status && (
        <p role="status" className={box}>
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
          <details id="rekod" open className={box}>
            <summary className="cursor-pointer font-semibold">+ Rekod belanja atau pendapatan</summary>
            <Entry today={today} />
          </details>

          <details className={box}>
            <summary className="cursor-pointer font-semibold">+ Internal transfer / savings</summary>
            <TransferEntry today={today} />
          </details>

          <section className={box} aria-label="Filter transactions by kind">
            <form
              key={selectedKind}
              method="get"
              action="/dashboard/transactions"
              className="flex flex-wrap items-end gap-2.5"
            >
              <div className="min-w-[13rem] flex-1 space-y-1 text-xs font-medium text-slate-600 sm:max-w-xs">
                <span>Jenis transaksi</span>
                <ModernSelect
                  name="kind"
                  ariaLabel="Tapis mengikut jenis transaksi"
                  defaultValue={selectedKind}
                  options={kindOptions}
                />
              </div>
              <button type="submit" className={button}>
                Tapis
              </button>
              {selectedKind !== "all" && (
                <Link href="/dashboard/transactions" prefetch={false} className="zaimu-secondary">
                  Reset tapisan
                </Link>
              )}
            </form>
          </section>

          {sections.map(({ key, title, emptyText, navLabel, page }) => {
            const hasPrev = page.offset > 0;
            const prevOffset = Math.max(0, page.offset - page.limit);
            const nextOffset = page.offset + page.limit;
            const hasNext = nextOffset < page.total_count;
            const rangeStart = page.rows.length > 0 ? page.offset + 1 : 0;
            const rangeEnd = page.rows.length > 0 ? page.offset + page.rows.length : 0;
            const currentPage = Math.floor(page.offset / page.limit) + 1;
            const totalPages = Math.max(1, Math.ceil(page.total_count / page.limit));
            const pageLink = (next: number) =>
              key === "active"
                ? txHref({ activeOffset: next })
                : txHref({ deletedOffset: next });

            return (
              <section key={key} id={key === "active" ? "active-transactions" : "recycle-bin"} className={box + " space-y-3"}>
                <div>
                  <h2 className="font-bold">{title}</h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Halaman diproses di server ({page.limit} rekod per halaman, jumlah keseluruhan {page.total_count} rekod).
                  </p>
                  {page.rows.length > 0 && (
                    <p role="status" className="mt-1 text-xs text-slate-600">
                      Memaparkan {rangeStart}–{rangeEnd} daripada {page.total_count} rekod
                    </p>
                  )}
                </div>

                {page.rows.length === 0 ? (
                  page.total_count > 0 && page.offset >= page.total_count ? (
                    <div className="space-y-2 text-sm text-slate-600">
                      <p>Halaman ini melebihi julat rekod ({page.total_count} jumlah rekod).</p>
                      <Link href={pageLink(0)} prefetch={false} className="zaimu-secondary inline-block">
                        Kembali ke halaman pertama
                      </Link>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">{emptyText}</p>
                  )
                ) : (
                  page.rows.map((r) => {
                    // BR-031: Both active household members have equal financial edit rights
                    // on non-linked active manual expense/income rows.
                    const editable =
                      !r.protected_link &&
                      (r.kind === "expense" || r.kind === "income") &&
                      !r.deleted_at;
                    const supported = !r.protected_link && SUPPORTED_LIFECYCLE_KINDS.has(r.kind);
                    const deadline = r.restore_expires_at ? Date.parse(r.restore_expires_at) : 0;
                    const expired =
                      Boolean(r.deleted_at) && (!Number.isFinite(deadline) || deadline <= Date.now());
                    const linkedActionable =
                      r.protected_link && (!r.deleted_at || (!expired && member.role === "admin"));

                    return (
                      <article key={r.id} className="border-t border-slate-100 pt-3">
                        <div className="zaimu-row text-sm">
                          <div>
                            <b>{r.description}</b>
                            <p className="text-xs text-slate-500">
                              {r.occurred_on} · {r.kind}
                            </p>
                          </div>
                          <b className="zaimu-money">{money(r.amount)}</b>
                        </div>
                        {r.deleted_at && !expired && (
                          <p className="mt-1 text-xs text-slate-500">
                            Restore before{" "}
                            {new Intl.DateTimeFormat("ms-MY", {
                              timeZone: "Asia/Kuala_Lumpur",
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(deadline)}
                          </p>
                        )}
                        {editable && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-sm text-blue-700">Edit</summary>
                            <Entry
                              key={`${r.id}:${r.revision}:${externalByTx.get(r.id) ?? 0}`}
                              row={r}
                              today={today}
                              externalSen={externalByTx.get(r.id) ?? 0}
                            />
                          </details>
                        )}
                        {supported && (!r.deleted_at || (!expired && member.role === "admin")) && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-sm text-blue-700">
                              {r.deleted_at ? "Restore" : "Remove"}
                            </summary>
                            <form action={manageTransaction} className="mt-2">
                              <input type="hidden" name="id" value={r.id} />
                              <input
                                type="hidden"
                                name="operation"
                                value={r.deleted_at ? "restore" : "soft_delete"}
                              />
                              <button className="zaimu-secondary">
                                {r.deleted_at ? "Confirm restore" : "Confirm remove"}
                              </button>
                            </form>
                          </details>
                        )}
                        {r.protected_link && (
                          <p className="mt-1 text-xs text-slate-500">
                            Linked invoice · shopping/service
                            {r.deleted_at && !expired && member.role !== "admin"
                              ? " · Admin-only restore within 14 days"
                              : ""}
                          </p>
                        )}
                        {linkedActionable && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-sm text-blue-700">
                              {r.deleted_at ? "Restore linked invoice" : "Remove linked invoice"}
                            </summary>
                            <form action={manageLinkedTransaction} className="mt-2">
                              <input type="hidden" name="id" value={r.id} />
                              <input
                                type="hidden"
                                name="operation"
                                value={r.deleted_at ? "restore" : "soft_delete"}
                              />
                              <button className="zaimu-secondary">
                                {r.deleted_at ? "Confirm linked restore" : "Confirm linked remove"}
                              </button>
                            </form>
                          </details>
                        )}
                        {expired && <p className="mt-1 text-xs text-slate-500">Restore expired</p>}
                      </article>
                    );
                  })
                )}

                {(page.total_count > 0 || hasPrev) && (
                  <nav
                    aria-label={navLabel}
                    className="border-t border-slate-100 pt-3 zaimu-row items-center"
                  >
                    {hasPrev ? (
                      <Link
                        href={pageLink(prevOffset)}
                        prefetch={false}
                        rel="prev"
                        className="zaimu-secondary"
                      >
                        Previous
                      </Link>
                    ) : (
                      <span className="zaimu-secondary opacity-50" aria-disabled="true">
                        Previous
                      </span>
                    )}
                    <p className="text-sm text-slate-600">
                      Page {currentPage} of {totalPages} · {page.total_count} total
                    </p>
                    {hasNext ? (
                      <Link
                        href={pageLink(nextOffset)}
                        prefetch={false}
                        rel="next"
                        className="zaimu-secondary"
                      >
                        Next
                      </Link>
                    ) : (
                      <span className="zaimu-secondary opacity-50" aria-disabled="true">
                        Next
                      </span>
                    )}
                  </nav>
                )}
              </section>
            );
          })}
        </>
      )}
    </main>
  );
}


