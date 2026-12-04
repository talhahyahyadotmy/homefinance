import Link from "next/link";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import {
  buildHistoryHref,
  normalizeHistoryQuery,
  parseHistoryPage,
  type HistoryKind,
  type HistoryPageData,
  type HistoryPageRow,
} from "../../../lib/history-page.mjs";
import { uatContext } from "../../../lib/uat-context";
import { manageLinkedTransaction, manageTransaction } from "./actions";
import {
  AddCategoryMiniForm,
  RecordDisclosureCard,
  TransactionInlineForm,
  TransferInlineForm,
  TxFilterBar,
  type CategoryOption,
} from "./tx-forms";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (n: number) =>
  Number.isSafeInteger(n)
    ? new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(n / 100)
    : "—";

const box = "zaimu-card p-4";

const kindOptions: ReadonlyArray<{ value: HistoryKind; label: string }> = [
  { value: "all", label: "Semua jenis" },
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

function Entry({
  row,
  today,
  externalSen = 0,
  categories = [],
}: {
  row?: HistoryPageRow;
  today: string;
  externalSen?: number;
  categories?: readonly CategoryOption[];
}) {
  return (
    <TransactionInlineForm
      row={row}
      today={today}
      externalSen={externalSen}
      categories={categories}
    />
  );
}

function TransferEntry({ today }: { today: string }) {
  return <TransferInlineForm today={today} />;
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

  const [activeResult, deletedResult, catResult] = sandbox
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
      ])
    : [null, null, null];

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
      <ModuleHeader
        title="Perbelanjaan & Tong Kitar Semula"
        subtitle="Buku lejar utama keluarga — rekod belanja harian, pendapatan, simpanan & kategori"
      />
      <p className="rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-xs leading-relaxed text-slate-700">
        Kedua-dua ahli berkongsi hak kemas kini rekod manual. Pindahan &amp; simpanan dalaman diasingkan daripada perbelanjaan; rekod dipadam boleh dipulihkan oleh Admin dalam 14 hari.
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
          <RecordDisclosureCard>
            <Entry today={today} categories={categories} />
            <details className="mt-4 border-t border-slate-100 pt-3">
              <summary className="cursor-pointer text-xs font-semibold text-blue-700">
                + Tambah kategori keluarga baharu
              </summary>
              <AddCategoryMiniForm />
            </details>
          </RecordDisclosureCard>

          <details className={box}>
            <summary className="cursor-pointer font-semibold">+ Internal transfer / savings</summary>
            <TransferEntry today={today} />
          </details>

          <section className={box} aria-label="Tapis perbelanjaan mengikut jenis">
            <TxFilterBar selectedKind={selectedKind} options={kindOptions} />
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
              <section
                key={key}
                id={key === "active" ? "active-transactions" : "recycle-bin"}
                className={box + " space-y-3"}
              >
                <div>
                  <h2 className="font-bold">{title}</h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {page.rows.length > 0
                      ? `Memaparkan ${rangeStart}–${rangeEnd} daripada ${page.total_count} rekod`
                      : `Jumlah keseluruhan: ${page.total_count} rekod`}
                  </p>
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
                        <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
                          <div className="min-w-0 flex-1">
                            <b className="break-words">{r.description}</b>
                            <p className="text-xs text-slate-500">
                              {r.occurred_on} · {kindDisplay[r.kind] ?? r.kind}
                            </p>
                          </div>
                          <b className="zaimu-money shrink-0 text-right">{money(r.amount)}</b>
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
                        {editable && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-sm text-blue-700">Sunting</summary>
                            <Entry
                              key={`${r.id}:${r.revision}:${externalByTx.get(r.id) ?? 0}`}
                              row={r}
                              today={today}
                              externalSen={externalByTx.get(r.id) ?? 0}
                              categories={categories}
                            />
                          </details>
                        )}
                        {supported && (!r.deleted_at || (!expired && member.role === "admin")) && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-sm text-blue-700">
                              {r.deleted_at ? "Pulihkan" : "Padam"}
                            </summary>
                            <form action={manageTransaction} className="mt-2">
                              <input type="hidden" name="id" value={r.id} />
                              <input
                                type="hidden"
                                name="operation"
                                value={r.deleted_at ? "restore" : "soft_delete"}
                              />
                              <button className="zaimu-secondary">
                                {r.deleted_at ? "Sahkan pulih" : "Sahkan padam"}
                              </button>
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

                {(page.total_count > 0 || hasPrev) && (
                  <nav
                    aria-label={navLabel}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3"
                  >
                    {hasPrev ? (
                      <Link
                        href={pageLink(prevOffset)}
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
                      Halaman {currentPage} / {totalPages} · {page.total_count} rekod
                    </p>
                    {hasNext ? (
                      <Link
                        href={pageLink(nextOffset)}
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
              </section>
            );
          })}
        </>
      )}
    </main>
  );
}


