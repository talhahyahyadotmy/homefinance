import Link from "next/link";
import { SandboxEmpty } from "../module-ui";
import { ModernSelect } from "../custom-select";
import { IslamicCornerOrnament } from "../islamic-motifs";
import { BillsFolderDeck } from "./bills-folder-deck";
import { NewCommitmentModalButton } from "./bill-action-forms";
import { EbillAutomationModalButton, type EbillWebhookStatus } from "./ebill-automation-modal";
import { BillsActivityTabs } from "./bills-activity-tabs";
import { normalizeBillsQuery, parseBillsPage } from "../../../lib/bills-page.mjs";
import { buildHistoryHref, normalizeHistoryQuery, parseHistoryPage } from "../../../lib/history-page.mjs";
import { authEnvironment } from "../../../lib/auth-environment";
import { fetchHouseholdActors } from "../../../lib/household-actors";
import { uatContext } from "../../../lib/uat-context";
import { openSandbox, managePayment, readNotification } from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (n: number) =>
  Number.isSafeInteger(n)
    ? new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(n / 100)
    : "—";

const messages: Record<string, string> = {
  opened: "Sumber dana keluarga disegerakkan.",
  confirmed: "Amaun sebenar bil disimpan.",
  paid: "Bayaran bil disimpan.",
  invalid: "Semak amaun dan pecahan dana.",
  error: "Operasi tidak berjaya. Semak baki atau muat semula sebelum mencuba lagi.",
  sync: "Sila tekan Segerak data dahulu.",
  created: "Komitmen baharu disimpan.",
  deleted: "Pembayaran dipindahkan ke Tong Kitar Semula.",
  restored: "Pembayaran dipulihkan.",
  recovery_error: "Operasi pemulihan ditolak. Semak tempoh 14 hari, peranan Admin atau baki bil.",
  read: "Notifikasi ditanda dibaca.",
};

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
    tab?: string;
  }>;
}) {
  const { db, user, member, sandbox } = await uatContext();
  const params = await searchParams;
  const status = typeof params.status === "string" ? messages[params.status] : undefined;
  const initialTab =
    params.tab === "overdue" ||
    params.tab === "pending" ||
    params.tab === "estimate" ||
    params.tab === "paid"
      ? params.tab
      : "all";
  const initialActivityTab = params.binOffset && Number(params.binOffset) > 0 ? "bin" : "history";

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

  // Fasa 1: Auto-generate current month's recurring commitments (fixed + variable estimates) idempotently
  if (sandbox) {
    await db.rpc("ensure_uat_current_month_bills", { p_household: sandbox.id });
  }

  const [
    actors,
    [billsResult, activePaymentsResult, deletedPaymentsResult, audit, sources, inbox, commitmentsRes, ebillStatusRes],
  ] = await Promise.all([
    fetchHouseholdActors(db, user.id),
    sandbox
      ? Promise.all([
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
          db
            .from("audit_logs")
            .select("id", { count: "exact", head: true })
            .eq("household_id", sandbox.id),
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
            .limit(20),
          db
            .from("commitments")
            .select("id,name,provider,account_ref,notes,frequency,archived_at")
            .eq("household_id", sandbox.id),
          db.rpc("get_uat_ebill_webhook_status", { p_household: sandbox.id }),
        ])
      : Promise.resolve([null, null, null, null, null, null, null, null] as const),
  ]);

  const selfActor = actors.find((a) => a.isPrimary);
  const selfFirstName =
    (selfActor?.name ?? "Duit Sendiri").trim().split(/\s+/)[0] || "Duit Sendiri";
  const actorById = new Map(actors.map((a) => [a.userId, a]));
  const actorLabel = (uid: string | null | undefined) => {
    if (!uid) return "Ahli keluarga";
    const found = actorById.get(uid);
    if (found) return found.isPrimary ? `${found.name} (Anda)` : found.name;
    return uid === user.id ? "Anda" : "Pasangan";
  };

  const pageData = billsResult && !billsResult.error ? parseBillsPage(billsResult.data) : null;
  const commitmentMetaById = new Map<
    string,
    { provider: string | null; account_ref: string | null; notes: string | null; frequency: string | null }
  >();
  const activeCommitmentSummaries: Array<{ id: string; name: string; account_ref: string | null }> = [];
  for (const c of commitmentsRes?.data ?? []) {
    commitmentMetaById.set(c.id, {
      provider: c.provider ?? null,
      account_ref: c.account_ref ?? null,
      notes: c.notes ?? null,
      frequency: c.frequency ?? null,
    });
    if (!c.archived_at) {
      activeCommitmentSummaries.push({
        id: c.id,
        name: c.name,
        account_ref: c.account_ref ?? null,
      });
    }
  }
  const ebillStatus: EbillWebhookStatus =
    ebillStatusRes && !ebillStatusRes.error && ebillStatusRes.data
      ? (ebillStatusRes.data as EbillWebhookStatus)
      : {
          configured: false,
          enabled: false,
          token_prefix: null,
          updated_at: null,
          last_received_at: null,
          last_matched_name: null,
          total_matched_count: 0,
          tracked_commitments_count: activeCommitmentSummaries.filter((c) => Boolean(c.account_ref)).length,
        };
  const appOrigin = authEnvironment().origin || "https://myzaimu.vercel.app";
  const enrichedBillRows = (pageData?.rows ?? []).map((row) => ({
    ...row,
    ...(commitmentMetaById.get(row.commitment_id) ?? {}),
  }));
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
        !deletedPaymentsPage),
  );
  const failed =
    billsFailed || historyFailed || Boolean(audit?.error || sources?.error || inbox?.error);

  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const ready = Boolean(
    sources?.data?.some((s) => s.owner_kind === "member" && s.owner_user_id === user.id) &&
      sources?.data?.some((s) => s.owner_kind === "joint"),
  );

  const billsHref = (overrides: {
    q?: string;
    filter?: string;
    sort?: string;
    offset?: number;
    payOffset?: number;
    binOffset?: number;
  }) =>
    buildHistoryHref("/dashboard/bills", {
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
  const currentPage = pageData ? Math.floor(pageData.offset / pageData.limit) + 1 : 1;
  const totalPages = pageData ? Math.max(1, Math.ceil(pageData.matched_count / pageData.limit)) : 1;

  const payHasPrev = Boolean(activePaymentsPage && activePaymentsPage.offset > 0);
  const payPrevOffset = activePaymentsPage
    ? Math.max(0, activePaymentsPage.offset - activePaymentsPage.limit)
    : 0;
  const payNextOffset = activePaymentsPage
    ? activePaymentsPage.offset + activePaymentsPage.limit
    : 0;
  const payHasNext = Boolean(
    activePaymentsPage && payNextOffset < activePaymentsPage.total_count,
  );
  const payRangeStart =
    activePaymentsPage && activePaymentsPage.rows.length > 0
      ? activePaymentsPage.offset + 1
      : 0;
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
  const binNextOffset = deletedPaymentsPage
    ? deletedPaymentsPage.offset + deletedPaymentsPage.limit
    : 0;
  const binHasNext = Boolean(
    deletedPaymentsPage && binNextOffset < deletedPaymentsPage.total_count,
  );
  const binRangeStart =
    deletedPaymentsPage && deletedPaymentsPage.rows.length > 0
      ? deletedPaymentsPage.offset + 1
      : 0;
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

  const unreadNotifications = (inbox?.data ?? []).filter((n) => !n.read_at);
  const latestUnread = unreadNotifications[0] ?? null;

  const overallPct =
    pageData && pageData.totals.amount > 0
      ? Math.min(100, Math.round((pageData.totals.paid / pageData.totals.amount) * 100))
      : 0;
  const currentOverdueCount = pageData
    ? pageData.rows.filter((r) => r.status !== "paid" && r.due_on < today).length
    : 0;

  return (
    <main className="zaimu-module">
      <header className="zaimu-module-header">
        <div className="min-w-0 flex-1">
          <p className="hidden text-[10px] font-bold uppercase tracking-[0.13em] text-blue-700/80 sm:block">
            ZAIMU · MANAGE LIFE. TOGETHER.
          </p>
          <h1 className="sm:mt-0.5">Bil &amp; Komitmen</h1>
          <p>Urus bil bulanan, tunggakan, dan rekod pembayaran keluarga</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {sandbox && ready && <NewCommitmentModalButton today={today} />}
          {sandbox && (
            <EbillAutomationModalButton
              status={ebillStatus}
              isAdmin={member.role === "admin"}
              commitments={activeCommitmentSummaries}
              originUrl={appOrigin}
            />
          )}
        </div>
      </header>

      {!ready && sandbox && (
        <section className="zaimu-card-tint flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-800">
              Penyelarasan sumber dana
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-700">
              Tekan butang di sebelah untuk menyegerakkan sumber dana peribadi &amp; bersama sebelum merekod bayaran.
            </p>
          </div>
          <form action={openSandbox}>
            <button className="zaimu-secondary text-xs">Segerak data</button>
          </form>
        </section>
      )}

      {status && (
        <p role="status" className="zaimu-card p-3 text-sm font-medium text-slate-800">
          {status}
        </p>
      )}

      {!sandbox ? (
        <SandboxEmpty />
      ) : failed ? (
        <p role="alert">
          Data bil tidak dapat dimuatkan buat masa ini. Tiada jumlah dipaparkan; muat semula halaman dan cuba lagi.
        </p>
      ) : (
        pageData &&
        activePaymentsPage &&
        deletedPaymentsPage && (
          <>
            {/* Compact Unread Partner Activity Banner (shown only when unread > 0) */}
            {latestUnread && (
              <section
                id="notifications"
                aria-label="Makluman aktiviti pasangan"
                className="flex flex-col gap-2.5 rounded-2xl border border-blue-200/80 bg-gradient-to-r from-[#f0f6ff] to-white px-3.5 py-3 text-xs shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:px-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1e3a5f] text-white">
                    <svg
                      viewBox="0 0 24 24"
                      width={15}
                      height={15}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      aria-hidden="true"
                    >
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">
                        {latestUnread.event_type === "payment_recorded"
                          ? "Bayaran direkodkan"
                          : latestUnread.event_type === "payment_removed"
                            ? "Bayaran dipadam"
                            : "Bayaran dipulihkan"}
                      </span>
                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                        {actorLabel(latestUnread.actor_id)}
                      </span>
                      {unreadNotifications.length > 1 && (
                        <span className="text-[11px] font-semibold text-blue-700">
                          +{unreadNotifications.length - 1} lagi
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-slate-600">
                      {latestUnread.title} ·{" "}
                      <strong className="zaimu-money text-slate-900">
                        {money(Number(latestUnread.amount_sen))}
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-blue-100/80 pt-2 sm:shrink-0 sm:border-t-0 sm:pt-0">
                  <form action={readNotification}>
                    <input type="hidden" name="notification" value={latestUnread.id} />
                    <button className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700">
                      Tanda dibaca
                    </button>
                  </form>
                  <Link
                    href="/dashboard/notifications"
                    prefetch={false}
                    className="whitespace-nowrap text-[11px] font-bold text-blue-700 hover:underline"
                  >
                    Buka Inboks ›
                  </Link>
                </div>
              </section>
            )}

            {/* Modern 3-Card Visual Anchor KPI Row */}
            <section aria-label="Ringkasan bil keseluruhan" className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                {/* Card 1: Deep-Navy Anchor */}
                <article className="relative col-span-2 overflow-hidden rounded-2xl bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] p-4 text-white shadow-md sm:col-span-1">
                  <IslamicCornerOrnament className="pointer-events-none absolute -top-10 -right-10 h-32 w-32 opacity-35" />
                  <div className="relative z-10 space-y-2.5">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-blue-200">
                        Baki Perlu Dibayar
                      </p>
                      <p className="zaimu-money mt-1 text-2xl font-extrabold tracking-tight">
                        {money(pageData.totals.outstanding)}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-blue-100">
                        <span>Kemajuan ({overallPct}%)</span>
                        <span className="zaimu-money font-semibold text-white">
                          Disahkan {money(pageData.totals.confirmedOutstanding)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-300"
                          style={{ width: `${overallPct}%` }}
                        />
                      </div>
                    </div>
                    <p className="zaimu-money text-[11px] text-blue-200">
                      Anggaran berbaki: {money(pageData.totals.estimatedOutstanding)}
                    </p>
                  </div>
                </article>

                {/* Card 2: Telah Diselesaikan */}
                <article className="zaimu-card flex flex-col justify-between p-3.5 sm:p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-[11px]">
                      Telah Diselesaikan
                    </p>
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                      <svg
                        viewBox="0 0 24 24"
                        width={16}
                        height={16}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.2}
                        aria-hidden="true"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    </span>
                  </div>
                  <div className="mt-2">
                    <p className="zaimu-money text-xl font-extrabold tracking-tight text-emerald-700 sm:text-2xl">
                      {money(pageData.totals.paid)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {pageData.total_count} bil keseluruhan · {overallPct}% selesai
                    </p>
                  </div>
                </article>

                {/* Card 3: Jumlah Bil Dijana */}
                <article className="zaimu-card flex flex-col justify-between p-3.5 sm:p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-[11px]">
                      Jumlah Bil Dijana
                    </p>
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                        currentOverdueCount > 0
                          ? "bg-rose-50 text-rose-700"
                          : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width={16}
                        height={16}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        aria-hidden="true"
                      >
                        <path d="M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h6" />
                      </svg>
                    </span>
                  </div>
                  <div className="mt-2">
                    <p className="zaimu-money text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                      {money(pageData.totals.amount)}
                    </p>
                    <p
                      className={`mt-0.5 text-[11px] font-medium ${
                        currentOverdueCount > 0 ? "text-rose-700" : "text-slate-500"
                      }`}
                    >
                      {currentOverdueCount > 0
                        ? `${currentOverdueCount} bil tertunggak di halaman ini`
                        : "Semua tempoh bil aktif"}
                    </p>
                  </div>
                </article>
              </div>

              {pageData.totals.excessCount > 0 && (
                <p
                  role="status"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900"
                >
                  Amaran terlebih bayar: {pageData.totals.excessCount} bil mempunyai alokasi melebihi amaun bil. Semak tab Sejarah Pembayaran di bawah.
                </p>
              )}
            </section>

            {/* Gaya B Folder Cabinet & Detached Floating Sheet (filter toolbar hidden unless URL query/filter active) */}
            <section className="space-y-3.5" aria-labelledby="bill-list">
              <h2 id="bill-list" className="sr-only">
                Kabinet Bil &amp; Komitmen
              </h2>

              {(q.q !== "" || q.filter !== "all" || q.sort !== "due") && (
                <div className="zaimu-card p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">Tapisan aktif</p>
                      <p className="text-[11px] text-slate-500">
                        {pageData.matched_count} bil sepadan
                      </p>
                    </div>
                    <Link
                      href={buildHistoryHref("/dashboard/bills", {
                        payOffset: payQuery.offset,
                        binOffset: binQuery.offset,
                      })}
                      prefetch={false}
                      className="zaimu-secondary text-xs"
                    >
                      Reset tapisan
                    </Link>
                  </div>

                  <form
                    key={`${q.q}|${q.filter}|${q.sort}`}
                    method="get"
                    action="/dashboard/bills"
                    className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end"
                  >
                    {payQuery.offset > 0 && (
                      <input type="hidden" name="payOffset" value={payQuery.offset} />
                    )}
                    {binQuery.offset > 0 && (
                      <input type="hidden" name="binOffset" value={binQuery.offset} />
                    )}
                    <label className="space-y-1 text-xs font-medium text-slate-600 sm:col-span-5">
                      <span>Cari bil</span>
                      <input
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none"
                        name="q"
                        type="search"
                        maxLength={120}
                        defaultValue={q.q}
                        placeholder="Nama bil atau tarikh (YYYY-MM-DD)"
                      />
                    </label>
                    <div className="space-y-1 text-xs font-medium text-slate-600 sm:col-span-3">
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
                    <div className="space-y-1 text-xs font-medium text-slate-600 sm:col-span-3">
                      <span>Susun</span>
                      <ModernSelect
                        name="sort"
                        ariaLabel="Susun senarai bil"
                        defaultValue={q.sort}
                        options={[
                          { value: "due", label: "Due Date terdekat" },
                          { value: "latest", label: "Due Date terbaru" },
                          { value: "outstanding", label: "Baki tertinggi" },
                        ]}
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <button
                        type="submit"
                        className="w-full rounded-xl bg-[#1e3a5f] px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
                      >
                        Tapis
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {pageData.rows.length === 0 ? (
                <div className="zaimu-empty">
                  {pageData.matched_count > 0 && pageData.offset >= pageData.matched_count ? (
                    <div className="space-y-3">
                      <p>Halaman ini melebihi julat bil yang sepadan.</p>
                      <Link href={billsHref({ offset: 0 })} prefetch={false} className="zaimu-secondary">
                        Kembali ke halaman pertama
                      </Link>
                    </div>
                  ) : (
                    <p>Tiada bil sepadan dengan carian atau tapisan ini.</p>
                  )}
                </div>
              ) : (
                <BillsFolderDeck
                  rows={enrichedBillRows}
                  ready={ready}
                  todayIso={today}
                  totalGenerated={pageData.total_count}
                  initialTab={initialTab}
                  selfName={selfFirstName}
                />
              )}

              {(hasPrev || hasNext) && (
                <nav
                  aria-label="Bills pagination"
                  className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-3 py-2 text-xs shadow-xs"
                >
                  {hasPrev ? (
                    <Link
                      href={billsHref({ offset: prevOffset })}
                      prefetch={false}
                      rel="prev"
                      className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                    >
                      ‹ Sebelum
                    </Link>
                  ) : (
                    <span
                      className="inline-flex items-center rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-300"
                      aria-disabled="true"
                    >
                      ‹ Sebelum
                    </span>
                  )}
                  <p className="text-[11px] font-semibold text-slate-500">
                    Hal. {currentPage} / {totalPages}
                  </p>
                  {hasNext ? (
                    <Link
                      href={billsHref({ offset: nextOffset })}
                      prefetch={false}
                      rel="next"
                      className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                    >
                      Seterusnya ›
                    </Link>
                  ) : (
                    <span
                      className="inline-flex items-center rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-300"
                      aria-disabled="true"
                    >
                      Seterusnya ›
                    </span>
                  )}
                </nav>
              )}
            </section>

            {/* Tabbed Activity Hub: Sejarah Pembayaran & Tong Kitar Semula */}
            <BillsActivityTabs
              initialTab={initialActivityTab}
              historyCount={activePaymentsPage.total_count}
              binCount={deletedPaymentsPage.total_count}
              auditCount={audit?.count ?? null}
              historySlot={
                <div id="payment-history" className="space-y-2.5">
                  {activePaymentsPage.rows.length ? (
                    <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
                      {activePaymentsPage.rows.map((t) => (
                        <div
                          key={t.id}
                          className="rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-3 text-sm"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-900">
                                {t.description}
                              </p>
                              <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                                {t.occurred_on} · {actorLabel(t.paid_by)}
                              </p>
                            </div>
                            <b className="zaimu-money shrink-0 text-sm font-bold text-slate-900">
                              {money(t.amount)}
                            </b>
                          </div>
                          <details className="mt-2 border-t border-slate-200/60 pt-1.5">
                            <summary className="cursor-pointer text-[11px] font-semibold text-rose-600 hover:text-rose-700">
                              Padam bayaran
                            </summary>
                            <form
                              action={managePayment}
                              className="mt-2 rounded-xl border border-rose-100 bg-rose-50/70 p-3"
                            >
                              <input type="hidden" name="transaction" value={t.id} />
                              <input type="hidden" name="operation" value="soft_delete" />
                              <p className="text-xs text-slate-600">
                                Baki bil akan dikira semula. Rekod ini boleh dipulihkan oleh Admin dalam tempoh 14 hari.
                              </p>
                              <button className="zaimu-danger-action mt-2 text-xs">
                                Sahkan padam bayaran
                              </button>
                            </form>
                          </details>
                        </div>
                      ))}
                    </div>
                  ) : activePaymentsPage.total_count > 0 &&
                    activePaymentsPage.offset >= activePaymentsPage.total_count ? (
                    <div className="space-y-2 py-2 text-xs text-slate-600">
                      <p>
                        Halaman ini melebihi julat sejarah pembayaran ({activePaymentsPage.total_count} jumlah rekod).
                      </p>
                      <Link
                        href={billsHref({ payOffset: 0 })}
                        prefetch={false}
                        className="zaimu-secondary inline-block"
                      >
                        Kembali ke halaman pertama
                      </Link>
                    </div>
                  ) : (
                    <p className="py-3 text-xs text-slate-500">Belum ada rekod pembayaran bil.</p>
                  )}

                  {(payHasPrev || payHasNext) && (
                    <nav
                      aria-label="Payment history pagination"
                      className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs"
                    >
                      {payHasPrev ? (
                        <Link
                          href={billsHref({ payOffset: payPrevOffset })}
                          prefetch={false}
                          rel="prev"
                          className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                        >
                          ‹ Sebelum
                        </Link>
                      ) : (
                        <span
                          className="inline-flex items-center rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-300"
                          aria-disabled="true"
                        >
                          ‹ Sebelum
                        </span>
                      )}
                      <p className="text-[11px] font-semibold text-slate-500">
                        Hal. {payCurrentPage} / {payTotalPages}
                      </p>
                      {payHasNext ? (
                        <Link
                          href={billsHref({ payOffset: payNextOffset })}
                          prefetch={false}
                          rel="next"
                          className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                        >
                          Seterusnya ›
                        </Link>
                      ) : (
                        <span
                          className="inline-flex items-center rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-300"
                          aria-disabled="true"
                        >
                          Seterusnya ›
                        </span>
                      )}
                    </nav>
                  )}
                </div>
              }
              binSlot={
                <div id="recycle-bin" className="space-y-2.5">
                  <p className="text-[11px] text-slate-500">
                    Rekod dipadam boleh dipulihkan oleh Admin dalam tempoh 14 hari.
                  </p>

                  {deletedPaymentsPage.rows.length ? (
                    <div className="space-y-2">
                      {deletedPaymentsPage.rows.map((t) => {
                        const deadline = t.restore_expires_at ? Date.parse(t.restore_expires_at) : 0;
                        const expired = !Number.isFinite(deadline) || deadline <= Date.now();
                        return (
                          <div
                            key={t.id}
                            className="rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-3 text-sm"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <span className="font-semibold text-slate-800">{t.description}</span>
                              <b className="zaimu-money shrink-0 text-sm font-bold text-slate-900">
                                {money(t.amount)}
                              </b>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-500">
                              {expired
                                ? "Tempoh pemulihan tamat"
                                : "Pulihkan sebelum " +
                                  new Intl.DateTimeFormat("ms-MY", {
                                    timeZone: "Asia/Kuala_Lumpur",
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }).format(deadline)}
                            </p>
                            {!expired && member.role === "admin" && (
                              <form action={managePayment} className="mt-2">
                                <input type="hidden" name="transaction" value={t.id} />
                                <input type="hidden" name="operation" value="restore" />
                                <button className="zaimu-action text-xs">Pulihkan bayaran</button>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : deletedPaymentsPage.total_count > 0 &&
                    deletedPaymentsPage.offset >= deletedPaymentsPage.total_count ? (
                    <div className="space-y-2 py-2 text-xs text-slate-600">
                      <p>
                        Halaman ini melebihi julat Tong Kitar Semula ({deletedPaymentsPage.total_count} jumlah rekod).
                      </p>
                      <Link
                        href={billsHref({ binOffset: 0 })}
                        prefetch={false}
                        className="zaimu-secondary inline-block"
                      >
                        Kembali ke halaman pertama
                      </Link>
                    </div>
                  ) : (
                    <p className="py-3 text-xs text-slate-500">Tong kitar semula kosong.</p>
                  )}

                  {(binHasPrev || binHasNext) && (
                    <nav
                      aria-label="Recycle bin pagination"
                      className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs"
                    >
                      {binHasPrev ? (
                        <Link
                          href={billsHref({ binOffset: binPrevOffset })}
                          prefetch={false}
                          rel="prev"
                          className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                        >
                          ‹ Sebelum
                        </Link>
                      ) : (
                        <span
                          className="inline-flex items-center rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-300"
                          aria-disabled="true"
                        >
                          ‹ Sebelum
                        </span>
                      )}
                      <p className="text-[11px] font-semibold text-slate-500">
                        Hal. {binCurrentPage} / {binTotalPages}
                      </p>
                      {binHasNext ? (
                        <Link
                          href={billsHref({ binOffset: binNextOffset })}
                          prefetch={false}
                          rel="next"
                          className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                        >
                          Seterusnya ›
                        </Link>
                      ) : (
                        <span
                          className="inline-flex items-center rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-300"
                          aria-disabled="true"
                        >
                          Seterusnya ›
                        </span>
                      )}
                    </nav>
                  )}
                </div>
              }
            />
          </>
        )
      )}
    </main>
  );
}
