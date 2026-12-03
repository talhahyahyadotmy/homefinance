import Link from "next/link";
import { randomUUID } from "node:crypto";
import { ModuleHeader, StatusLabel } from "../module-ui";
import { ModernSelect } from "../custom-select";
import { normalizeBillsQuery, parseBillsPage, type BillStatus } from "../../../lib/bills-page.mjs";
import { buildHistoryHref, normalizeHistoryQuery, parseHistoryPage } from "../../../lib/history-page.mjs";
import { uatContext } from "../../../lib/uat-context";
import { openSandbox, confirmBill, recordPayment, createCommitment, managePayment, readNotification } from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (n: number) =>
  Number.isSafeInteger(n)
    ? new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(n / 100)
    : "—";

const messages: Record<string, string> = {
  opened: "Sandbox tersedia. Membuka semula tidak menggandakan bil.",
  confirmed: "Amaun sebenar bil UAT disimpan.",
  paid: "Bayaran UAT disimpan.",
  invalid: "Semak amaun dan pecahan dana.",
  error: "Operasi tidak berjaya. Semak baki atau muat semula sebelum mencuba lagi.",
  sync: "Sila tekan Sync sandbox dahulu.",
  created: "Komitmen UAT disimpan.",
  deleted: "Pembayaran dipindahkan ke Recycle Bin.",
  restored: "Pembayaran dipulihkan.",
  recovery_error: "Operasi pemulihan ditolak. Semak tempoh 14 hari, peranan Admin atau baki bil.",
  read: "Notifikasi ditanda dibaca.",
};

const statusLabels: Record<BillStatus, string> = {
  estimate: "Estimate",
  paid: "Paid",
  partial: "Partial",
  unpaid: "Unpaid",
};

const btn = "zaimu-action";
const input = "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5";

export default async function UatPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    q?: string;
    filter?: string;
    sort?: string;
    offset?: string;
    payOffset?: string;
    binOffset?: string;
  }>;
}) {
  const { db, user, member, sandbox } = await uatContext();
  const params = await searchParams;
  const status = typeof params.status === "string" ? messages[params.status] : undefined;
  const q = normalizeBillsQuery({
    q: params.q,
    filter: params.filter,
    sort: params.sort,
    offset: params.offset,
  });
  const payQuery = normalizeHistoryQuery({
    scope: "active",
    kind: "commitment_payment",
    offset: params.payOffset,
    limit: 20,
  });
  const binQuery = normalizeHistoryQuery({
    scope: "deleted",
    kind: "commitment_payment",
    offset: params.binOffset,
    limit: 20,
  });

  const [billsResult, activePaymentsResult, deletedPaymentsResult, audit, sources, inbox] = sandbox
    ? await Promise.all([
        db.rpc("uat_bills_page", {
          p_household: sandbox.id,
          p_query: q.q,
          p_filter: q.filter,
          p_sort: q.sort,
          p_offset: q.offset,
          p_limit: q.limit,
        }),
        db.rpc("uat_transactions_page", {
          p_household: sandbox.id,
          p_scope: "active",
          p_kind: "commitment_payment",
          p_offset: payQuery.offset,
          p_limit: payQuery.limit,
        }),
        db.rpc("uat_transactions_page", {
          p_household: sandbox.id,
          p_scope: "deleted",
          p_kind: "commitment_payment",
          p_offset: binQuery.offset,
          p_limit: binQuery.limit,
        }),
        db.from("audit_logs").select("id", { count: "exact", head: true }).eq("household_id", sandbox.id),
        db
          .from("funding_sources")
          .select("id,owner_kind,owner_user_id")
          .eq("household_id", sandbox.id)
          .is("archived_at", null),
        db
          .from("notifications")
          .select("id,event_type,actor_id,title,amount_sen,created_at,read_at")
          .eq("household_id", sandbox.id)
          .eq("recipient_id", user.id)
          .order("created_at", { ascending: false })
          .limit(50),
      ])
    : [null, null, null, null, null, null];

  const pageData = billsResult && !billsResult.error ? parseBillsPage(billsResult.data) : null;
  const activePaymentsPage =
    activePaymentsResult && !activePaymentsResult.error
      ? parseHistoryPage(activePaymentsResult.data, "active", "commitment_payment")
      : null;
  const deletedPaymentsPage =
    deletedPaymentsResult && !deletedPaymentsResult.error
      ? parseHistoryPage(deletedPaymentsResult.data, "deleted", "commitment_payment")
      : null;
  const billsFailed = Boolean(sandbox && (!billsResult || billsResult.error || !pageData));
  const historyFailed = Boolean(
    sandbox &&
      (!activePaymentsResult ||
        activePaymentsResult.error ||
        !activePaymentsPage ||
        !deletedPaymentsResult ||
        deletedPaymentsResult.error ||
        !deletedPaymentsPage)
  );
  const failed =
    billsFailed || historyFailed || Boolean(audit?.error || sources?.error || inbox?.error);

  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const ready =
    sources?.data?.some((s) => s.owner_kind === "member" && s.owner_user_id === user.id) &&
    sources?.data?.some((s) => s.owner_kind === "joint");

  const uatHref = (overrides: {
    q?: string;
    filter?: string;
    sort?: string;
    offset?: number;
    payOffset?: number;
    binOffset?: number;
  }) =>
    buildHistoryHref("/dashboard/uat", {
      q: overrides.q ?? q.q,
      filter: overrides.filter ?? q.filter,
      sort: overrides.sort ?? q.sort,
      offset: overrides.offset ?? q.offset,
      payOffset: overrides.payOffset ?? payQuery.offset,
      binOffset: overrides.binOffset ?? binQuery.offset,
    });

  const hasPrev = Boolean(pageData && pageData.offset > 0);
  const prevOffset = pageData ? Math.max(0, pageData.offset - pageData.limit) : 0;
  const nextOffset = pageData ? pageData.offset + pageData.limit : 0;
  const hasNext = Boolean(pageData && nextOffset < pageData.matched_count);
  const rangeStart = pageData && pageData.rows.length > 0 ? pageData.offset + 1 : 0;
  const rangeEnd = pageData && pageData.rows.length > 0 ? pageData.offset + pageData.rows.length : 0;
  const currentPage = pageData ? Math.floor(pageData.offset / pageData.limit) + 1 : 1;
  const totalPages = pageData ? Math.max(1, Math.ceil(pageData.matched_count / pageData.limit)) : 1;

  const payHasPrev = Boolean(activePaymentsPage && activePaymentsPage.offset > 0);
  const payPrevOffset = activePaymentsPage ? Math.max(0, activePaymentsPage.offset - activePaymentsPage.limit) : 0;
  const payNextOffset = activePaymentsPage ? activePaymentsPage.offset + activePaymentsPage.limit : 0;
  const payHasNext = Boolean(activePaymentsPage && payNextOffset < activePaymentsPage.total_count);
  const payRangeStart =
    activePaymentsPage && activePaymentsPage.rows.length > 0 ? activePaymentsPage.offset + 1 : 0;
  const payRangeEnd =
    activePaymentsPage && activePaymentsPage.rows.length > 0
      ? activePaymentsPage.offset + activePaymentsPage.rows.length
      : 0;
  const payCurrentPage = activePaymentsPage
    ? Math.floor(activePaymentsPage.offset / activePaymentsPage.limit) + 1
    : 1;
  const payTotalPages = activePaymentsPage
    ? Math.max(1, Math.ceil(activePaymentsPage.total_count / activePaymentsPage.limit))
    : 1;

  const binHasPrev = Boolean(deletedPaymentsPage && deletedPaymentsPage.offset > 0);
  const binPrevOffset = deletedPaymentsPage
    ? Math.max(0, deletedPaymentsPage.offset - deletedPaymentsPage.limit)
    : 0;
  const binNextOffset = deletedPaymentsPage ? deletedPaymentsPage.offset + deletedPaymentsPage.limit : 0;
  const binHasNext = Boolean(deletedPaymentsPage && binNextOffset < deletedPaymentsPage.total_count);
  const binRangeStart =
    deletedPaymentsPage && deletedPaymentsPage.rows.length > 0 ? deletedPaymentsPage.offset + 1 : 0;
  const binRangeEnd =
    deletedPaymentsPage && deletedPaymentsPage.rows.length > 0
      ? deletedPaymentsPage.offset + deletedPaymentsPage.rows.length
      : 0;
  const binCurrentPage = deletedPaymentsPage
    ? Math.floor(deletedPaymentsPage.offset / deletedPaymentsPage.limit) + 1
    : 1;
  const binTotalPages = deletedPaymentsPage
    ? Math.max(1, Math.ceil(deletedPaymentsPage.total_count / deletedPaymentsPage.limit))
    : 1;

  return (
    <main className="zaimu-module">
      <ModuleHeader title="Bills & Payments" />
      <section className="zaimu-card-tint flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-800">Ruang simulasi keluarga</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-700">
            Semua rekod bil dan pembayaran disimpan dalam ruang simulasi yang terasing daripada data sebenar.
          </p>
        </div>
        <form action={openSandbox}>
          <button className="zaimu-secondary text-xs">{sandbox ? "Segerak data" : "Aktifkan ruang"}</button>
        </form>
      </section>
      {status && (
        <p role="status" className="zaimu-card p-3 text-sm">
          {status}
        </p>
      )}
      {failed ? (
        <p role="alert">
          Data bil UAT tidak dapat dimuatkan atau tidak sah. Tiada jumlah dipaparkan; muat semula atau tekan Sync sandbox sebelum mencuba lagi.
        </p>
      ) : (
        sandbox &&
        pageData &&
        activePaymentsPage &&
        deletedPaymentsPage && (
          <>
            <section id="notifications" className="zaimu-card p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold">Notifikasi Aktiviti Pasangan</h3>
                  <p className="text-xs text-slate-600">
                    Makluman terkini bayaran bil, belanja &amp; hutang oleh ahli lain.
                  </p>
                </div>
                <Link href="/dashboard/notifications" prefetch={false} className="zaimu-secondary text-xs">
                  Buka Inboks &amp; Web Push ›
                </Link>
              </div>
              {inbox?.data?.length ? (
                inbox.data.map((n) => (
                  <div key={n.id} className="mt-3 border-t border-slate-100 pt-3 text-sm">
                    <div className="zaimu-row">
                      <div>
                        <p className="font-semibold">
                          {n.event_type === "payment_recorded"
                            ? "Payment recorded"
                            : n.event_type === "payment_removed"
                              ? "Payment removed"
                              : "Payment restored"}
                          {!n.read_at ? " · New" : ""}
                        </p>
                        <p>
                          {n.title} · {money(Number(n.amount_sen))}
                        </p>
                        <p className="text-xs text-slate-500">
                          {new Intl.DateTimeFormat("ms-MY", {
                            timeZone: "Asia/Kuala_Lumpur",
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(n.created_at))}{" "}
                          · Other household member
                        </p>
                      </div>
                      {!n.read_at && (
                        <form action={readNotification}>
                          <input type="hidden" name="notification" value={n.id} />
                          <button className="zaimu-secondary">Mark read</button>
                        </form>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <p className="mt-3 text-sm text-slate-500">Tiada notifikasi baharu.</p>
              )}
            </section>

            <section aria-label="All generated sandbox bill totals" className="space-y-3">
              <div className="zaimu-grid" data-columns="3">
                <div className="zaimu-card p-3">
                  <p className="text-xs text-slate-600">Total (all generated periods)</p>
                  <p className="zaimu-money mt-2 text-base font-bold sm:text-xl">
                    {money(pageData.totals.amount)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{pageData.total_count} generated bills</p>
                </div>
                <div className="zaimu-card p-3">
                  <p className="text-xs text-slate-600">Paid (allocated)</p>
                  <p className="zaimu-money mt-2 text-base font-bold sm:text-xl">
                    {money(pageData.totals.paid)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Raw allocated payments across sandbox</p>
                </div>
                <div className="zaimu-card p-3">
                  <p className="text-xs text-slate-600">Outstanding (all generated periods)</p>
                  <p className="zaimu-money mt-2 text-base font-bold sm:text-xl">
                    {money(pageData.totals.outstanding)}
                  </p>
                  <p className="zaimu-money mt-1 text-xs text-slate-600">
                    Confirmed {money(pageData.totals.confirmedOutstanding)} · Estimated{" "}
                    {money(pageData.totals.estimatedOutstanding)}
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600">
                Jumlah di atas merangkumi semua tempoh bil dijana dalam sandbox ({pageData.total_count} bil keseluruhan), tidak berubah mengikut carian/tapisan/halaman, dan bukan Required Funds bulan semasa di Dashboard.
              </p>
              {pageData.totals.excessCount > 0 && (
                <p
                  role="status"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                >
                  Amaran terlebih bayar: {pageData.totals.excessCount} bil mempunyai alokasi melebihi amaun bil (excess allocation). Semak sejarah pembayaran di bawah.
                </p>
              )}
            </section>

            <details className="zaimu-card p-5">
              <summary className="cursor-pointer font-bold">+ Add commitment (UAT)</summary>
              <form action={createCommitment} className="mt-4 space-y-3">
                <input type="hidden" name="request" value={randomUUID()} />
                <label className="block text-sm">
                  Nama bil ujian
                  <input name="name" maxLength={120} required className={input} placeholder="Test bill" />
                </label>
                <label className="block text-sm">
                  Amaun RM
                  <input name="amount" required inputMode="decimal" className={input} />
                </label>
                <label className="block text-sm">
                  Due date
                  <input type="date" name="due" required defaultValue={today} className={input} />
                </label>
                <label className="block text-sm">
                  Frequency
                  <select name="frequency" className={input}>
                    <option value="monthly">Monthly</option>
                    <option value="one_off">One-off</option>
                  </select>
                </label>
                <label className="block text-sm">
                  Priority
                  <select name="priority" defaultValue="3" className={input}>
                    {[1, 2, 3, 4].map((p) => (
                      <option key={p} value={p}>
                        P{p}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="variable" /> Variable bill (estimate)
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="debit" /> Expected auto-debit
                </label>
                <button className={btn}>Create test commitment</button>
                <p className="text-xs text-slate-500">
                  UAT creates the first due instance only; future scheduled generation is not active.
                </p>
              </form>
            </details>

            <section className="space-y-3" aria-labelledby="bill-list">
              <div className="zaimu-card">
                <h2 id="bill-list">Commitment list</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Carian, tapisan dan halaman diproses di server ({pageData.limit} bil per halaman, satu snapshot SQL). Kedudukan halaman boleh berubah jika ahli lain mengemas kini rekod antara permintaan; unjuran forecast tidak dimasukkan sebagai bil boleh bayar.
                </p>
                <form
                  key={`${q.q}|${q.filter}|${q.sort}`}
                  method="get"
                  action="/dashboard/uat"
                  className="zaimu-filter mt-3"
                >
                  {payQuery.offset > 0 && <input type="hidden" name="payOffset" value={payQuery.offset} />}
                  {binQuery.offset > 0 && <input type="hidden" name="binOffset" value={binQuery.offset} />}
                  <label className="text-sm">
                    Cari bil
                    <input
                      className={input}
                      name="q"
                      type="search"
                      maxLength={120}
                      defaultValue={q.q}
                      placeholder="Nama atau tarikh (YYYY-MM-DD)"
                    />
                  </label>
                  <div className="space-y-1 text-xs font-medium text-slate-600">
                    <span>Status</span>
                    <ModernSelect
                      name="filter"
                      ariaLabel="Tapis mengikut status bil"
                      defaultValue={q.filter}
                      options={[
                        { value: "all", label: "Semua status" },
                        { value: "unpaid", label: "Belum bayar" },
                        { value: "partial", label: "Bayar separuh" },
                        { value: "paid", label: "Sudah dibayar" },
                        { value: "estimate", label: "Anggaran" },
                      ]}
                    />
                  </div>
                  <div className="space-y-1 text-xs font-medium text-slate-600">
                    <span>Susun</span>
                    <ModernSelect
                      name="sort"
                      ariaLabel="Susun senarai bil"
                      defaultValue={q.sort}
                      options={[
                        { value: "due", label: "Tarikh matang terdekat" },
                        { value: "latest", label: "Tarikh matang terbaru" },
                        { value: "outstanding", label: "Baki tertinggi" },
                      ]}
                    />
                  </div>
                  <button type="submit" className="zaimu-action">
                    Tapis
                  </button>
                </form>
                <div className="mt-3 zaimu-row">
                  <p role="status" className="text-sm text-slate-600">
                    {pageData.rows.length > 0
                      ? `Memaparkan ${rangeStart}–${rangeEnd} daripada ${pageData.matched_count} bil sepadan (${pageData.total_count} jumlah bil dijana)`
                      : pageData.matched_count > 0
                        ? `0 rekod pada halaman ini · ${pageData.matched_count} bil sepadan (${pageData.total_count} jumlah bil dijana)`
                        : `0 bil sepadan daripada ${pageData.total_count} jumlah bil dijana`}
                  </p>
                  <Link
                    href={buildHistoryHref("/dashboard/uat", {
                      payOffset: payQuery.offset,
                      binOffset: binQuery.offset,
                    })}
                    prefetch={false}
                    className="zaimu-secondary"
                  >
                    Clear filters
                  </Link>
                </div>
              </div>

              {pageData.rows.length === 0 && (
                <div className="zaimu-empty">
                  {pageData.matched_count > 0 && pageData.offset >= pageData.matched_count ? (
                    <div className="space-y-3">
                      <p>Halaman ini melebihi julat bil yang sepadan.</p>
                      <Link href={uatHref({ offset: 0 })} prefetch={false} className="zaimu-secondary">
                        Kembali ke halaman pertama
                      </Link>
                    </div>
                  ) : (
                    <p>Tiada bil sepadan dengan carian atau tapisan ini.</p>
                  )}
                </div>
              )}

              {pageData.rows.map((row) => (
                <article key={row.id} className="zaimu-card p-5">
                  <div className="zaimu-row">
                    <div>
                      <h3 className="font-bold">{row.name}</h3>
                      <p className="text-xs text-slate-600">
                        P{row.priority} · Due {row.due_on} · Period {row.period_start}
                        {row.expected_debit ? " · Expected debit" : ""}
                      </p>
                      <StatusLabel kind={row.status}>{statusLabels[row.status]}</StatusLabel>
                    </div>
                    <div className="text-right">
                      <p className="zaimu-money font-bold">{money(row.outstanding)}</p>
                      <p className="zaimu-money text-xs text-slate-600">
                        of {money(row.amount)}
                        {row.paid > 0 ? ` · Paid ${money(row.paid)}` : ""}
                      </p>
                    </div>
                  </div>
                  {row.is_estimate ? (
                    <form action={confirmBill} className="mt-4 space-y-3">
                      <input type="hidden" name="instance" value={row.id} />
                      <label className="block text-sm">
                        Actual bill (RM)
                        <input
                          name="amount"
                          className={input}
                          inputMode="decimal"
                          required
                          defaultValue={(row.amount / 100).toFixed(2)}
                        />
                      </label>
                      <button className={btn}>Confirm actual bill</button>
                    </form>
                  ) : row.outstanding > 0 && ready ? (
                    <form action={recordPayment} className="mt-4 space-y-3">
                      <input type="hidden" name="instance" value={row.id} />
                      <input type="hidden" name="request" value={randomUUID()} />
                      <label className="block text-sm">
                        Payment amount (RM)
                        <input name="amount" className={input} inputMode="decimal" required defaultValue="" />
                      </label>
                      <label className="block text-sm">
                        Personal funds (RM) — baki dari joint funds
                        <input name="personal" className={input} inputMode="decimal" required defaultValue="0" />
                      </label>
                      <p className="text-xs text-slate-600">
                        Pembayar: akaun aktif semasa · Tarikh: hari ini (MYT). Pasangan anda akan dimaklumkan secara automatik.
                      </p>
                      <button className={btn}>Record UAT payment</button>
                    </form>
                  ) : row.outstanding > 0 ? (
                    <p className="mt-3 text-xs">Tekan Sync sandbox untuk menyediakan sumber dana.</p>
                  ) : null}
                </article>
              ))}

              {(pageData.matched_count > 0 || hasPrev) && (
                <nav
                  aria-label="Bills pagination"
                  className="zaimu-card zaimu-row items-center"
                >
                  {hasPrev ? (
                    <Link
                      href={uatHref({ offset: prevOffset })}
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
                    Page {currentPage} of {totalPages} · {pageData.matched_count} matching
                  </p>
                  {hasNext ? (
                    <Link
                      href={uatHref({ offset: nextOffset })}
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

            <section id="payment-history" className="zaimu-card p-5">
              <h3 className="font-bold">Payment history</h3>
              <p className="text-xs text-slate-600">Audit entries: {audit?.count ?? "—"}</p>
              <p className="mt-1 text-xs text-slate-600">
                Halaman sejarah pembayaran diproses di server ({activePaymentsPage.limit} rekod per halaman, jumlah keseluruhan {activePaymentsPage.total_count} pembayaran aktif).
              </p>
              {activePaymentsPage.rows.length > 0 && (
                <p role="status" className="mt-2 text-xs text-slate-600">
                  Memaparkan {payRangeStart}–{payRangeEnd} daripada {activePaymentsPage.total_count} pembayaran aktif
                </p>
              )}
              {activePaymentsPage.rows.length ? (
                activePaymentsPage.rows.map((t) => (
                  <div key={t.id} className="mt-3 border-t border-slate-100 pt-3 text-sm">
                    <div className="zaimu-row">
                      <div>
                        {t.description}
                        <p className="text-xs text-slate-500">
                          {t.occurred_on} · {t.paid_by === user.id ? "You" : "Other household member"}
                        </p>
                      </div>
                      <b className="zaimu-money">{money(t.amount)}</b>
                    </div>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs text-red-700">Remove payment</summary>
                      <form action={managePayment} className="mt-2">
                        <input type="hidden" name="transaction" value={t.id} />
                        <input type="hidden" name="operation" value="soft_delete" />
                        <p className="text-xs text-slate-600">
                          Baki bil akan dikira semula. Rekod boleh dipulihkan oleh Admin dalam 14 hari.
                        </p>
                        <button className="mt-2 zaimu-danger-action">Confirm remove (UAT)</button>
                      </form>
                    </details>
                  </div>
                ))
              ) : activePaymentsPage.total_count > 0 && activePaymentsPage.offset >= activePaymentsPage.total_count ? (
                <div className="mt-3 space-y-2 text-sm text-slate-600">
                  <p>Halaman ini melebihi julat sejarah pembayaran ({activePaymentsPage.total_count} jumlah rekod).</p>
                  <Link href={uatHref({ payOffset: 0 })} prefetch={false} className="zaimu-secondary inline-block">
                    Kembali ke halaman pertama
                  </Link>
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">Belum ada pembayaran UAT.</p>
              )}
              {(activePaymentsPage.total_count > 0 || payHasPrev) && (
                <nav
                  aria-label="Payment history pagination"
                  className="mt-4 border-t border-slate-100 pt-3 zaimu-row items-center"
                >
                  {payHasPrev ? (
                    <Link
                      href={uatHref({ payOffset: payPrevOffset })}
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
                    Page {payCurrentPage} of {payTotalPages} · {activePaymentsPage.total_count} total
                  </p>
                  {payHasNext ? (
                    <Link
                      href={uatHref({ payOffset: payNextOffset })}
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

            <section id="recycle-bin" className="zaimu-card p-5">
              <h3 className="font-bold">Recycle Bin · 14 days</h3>
              <p className="text-xs text-slate-600">
                Rekod dipadam tidak termasuk dalam baki. Restore hanya untuk Admin dan tidak boleh menyebabkan terlebih bayar.
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Halaman Recycle Bin diproses di server ({deletedPaymentsPage.limit} rekod per halaman, jumlah keseluruhan {deletedPaymentsPage.total_count} rekod dipadam).
              </p>
              {deletedPaymentsPage.rows.length > 0 && (
                <p role="status" className="mt-2 text-xs text-slate-600">
                  Memaparkan {binRangeStart}–{binRangeEnd} daripada {deletedPaymentsPage.total_count} rekod dipadam
                </p>
              )}
              {deletedPaymentsPage.rows.length ? (
                deletedPaymentsPage.rows.map((t) => {
                  const deadline = t.restore_expires_at ? Date.parse(t.restore_expires_at) : 0;
                  const expired = !Number.isFinite(deadline) || deadline <= Date.now();
                  return (
                    <div key={t.id} className="mt-3 border-t border-slate-100 pt-3 text-sm">
                      <div className="zaimu-row">
                        <span>{t.description}</span>
                        <b className="zaimu-money">{money(t.amount)}</b>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {expired
                          ? "Restore expired"
                          : "Restore before " +
                            new Intl.DateTimeFormat("ms-MY", {
                              timeZone: "Asia/Kuala_Lumpur",
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(deadline)}
                      </p>
                      {!expired && member.role === "admin" && (
                        <form action={managePayment}>
                          <input type="hidden" name="transaction" value={t.id} />
                          <input type="hidden" name="operation" value="restore" />
                          <button className={btn + " mt-2"}>Restore payment</button>
                        </form>
                      )}
                    </div>
                  );
                })
              ) : deletedPaymentsPage.total_count > 0 && deletedPaymentsPage.offset >= deletedPaymentsPage.total_count ? (
                <div className="mt-3 space-y-2 text-sm text-slate-600">
                  <p>Halaman ini melebihi julat Recycle Bin ({deletedPaymentsPage.total_count} jumlah rekod).</p>
                  <Link href={uatHref({ binOffset: 0 })} prefetch={false} className="zaimu-secondary inline-block">
                    Kembali ke halaman pertama
                  </Link>
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">Recycle Bin kosong.</p>
              )}
              {(deletedPaymentsPage.total_count > 0 || binHasPrev) && (
                <nav
                  aria-label="Recycle bin pagination"
                  className="mt-4 border-t border-slate-100 pt-3 zaimu-row items-center"
                >
                  {binHasPrev ? (
                    <Link
                      href={uatHref({ binOffset: binPrevOffset })}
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
                    Page {binCurrentPage} of {binTotalPages} · {deletedPaymentsPage.total_count} total
                  </p>
                  {binHasNext ? (
                    <Link
                      href={uatHref({ binOffset: binNextOffset })}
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
              <p className="mt-3 text-xs text-slate-500">Automatic permanent purge belum aktif.</p>
            </section>
          </>
        )
      )}
    </main>
  );
}

