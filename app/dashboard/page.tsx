import Link from "next/link";
import { ForecastPanel, type HorizonForecast } from "./forecast-panel";
import { IslamicCornerOrnament } from "./islamic-motifs";
import { DashboardAttentionMobile } from "./dashboard-attention-mobile";
import { uatContext } from "../../lib/uat-context";
import { fetchHouseholdActors } from "../../lib/household-actors";
import { parseOverview } from "../../lib/dashboard-overview.mjs";
import { sen } from "../../lib/dashboard-present.mjs";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (v: number | null | undefined) =>
  v == null || sen(v) === null
    ? "—"
    : new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(v / 100);

const horizons = [7, 14, 30, 90];

const contributionMeta: Record<string, { label: string; color: string; dot: string }> = {
  you: { label: "Dana peribadi anda", color: "#1e3a5f", dot: "bg-[#1e3a5f]" },
  partner: { label: "Dana peribadi pasangan", color: "#2563eb", dot: "bg-blue-600" },
  joint: { label: "Dana bersama", color: "#0ea5e9", dot: "bg-sky-500" },
  external: { label: "Dana luar", color: "#6366f1", dot: "bg-indigo-500" },
  unallocated: { label: "Belum diperuntukkan", color: "#cbd5e1", dot: "bg-slate-300" },
};

function formatHumanDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("ms-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function formatMonthLabel(period: string): string {
  const parsed = new Date(`${period}-01T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return period;
  return new Intl.DateTimeFormat("ms-MY", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function Icon({ path, size = 18 }: { path: string; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

function ArrowUpRightIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      width={15}
      height={15}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 14L14 6M7 6h7v7" />
    </svg>
  );
}

function Unavailable({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-sm text-slate-600">
      {children}
    </p>
  );
}

function eventStatusMeta(dateStatus: string, eventType: string, dueOn: string, todayIso: string) {
  if (dateStatus === "unpaid_invoice") {
    return { label: "Belum bayar", kind: "unpaid", bg: "bg-rose-50 text-rose-700" };
  }
  if (dateStatus === "past_date") {
    return { label: "Lewat tarikh", kind: "unpaid", bg: "bg-rose-50 text-rose-700" };
  }
  if (dateStatus === "noncash_reminder") {
    return { label: "Peringatan", kind: "estimate", bg: "bg-amber-50 text-amber-800" };
  }
  if (dueOn === todayIso) {
    return { label: "Hari ini", kind: "partial", bg: "bg-blue-50 text-blue-700" };
  }
  if (eventType === "projected_bill") {
    return { label: "Dijadualkan", kind: "neutral", bg: "bg-blue-50 text-blue-700" };
  }
  return { label: "Akan datang", kind: "neutral", bg: "bg-slate-100 text-slate-700" };
}

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const { db, user, member, sandbox } = await uatContext();
  const { days: raw } = await searchParams;
  const days = horizons.includes(Number(raw)) ? Number(raw) : 30;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  if (sandbox) {
    await db.rpc("ensure_uat_current_month_bills", { p_household: sandbox.id });
  }

  const monthStart = `${today.slice(0, 7)}-01`;
  const [parent, result, actors, dueDebtsRes, monthDebtSettlementsRes] = await Promise.all([
    db.rpc("own_dashboard_summary"),
    sandbox ? db.rpc("uat_dashboard_overview_v2", { p_household: sandbox.id }) : null,
    fetchHouseholdActors(db, user.id),
    sandbox
      ? db
          .from("debt_balances")
          .select("id,name,direction,opening_on,remaining_principal_sen,monthly_installment_sen,due_day")
          .eq("household_id", sandbox.id)
          .eq("direction", "payable")
          .gt("remaining_principal_sen", 0)
          .not("due_day", "is", null)
      : null,
    sandbox
      ? db
          .from("debt_settlements")
          .select("debt_id,transactions!inner(occurred_on,deleted_at)")
          .eq("household_id", sandbox.id)
          .is("transactions.deleted_at", null)
          .gte("transactions.occurred_on", monthStart)
      : null,
  ]);

  const identity =
    parent.error || parent.data?.household_id !== member.household_id ? null : parent.data;
  const overview =
    sandbox && result && !result.error
      ? parseOverview(result.data, sandbox.id, user.id, days)
      : null;

  const k = overview?.k ?? null;
  const c = overview?.c ?? null;
  const coverage = overview?.coverage ?? null;
  const payments = overview?.payments ?? null;
  const asOf = overview?.asOf ?? today;

  // Merge upcoming/overdue unpaid Debt installments (within 7 days or past due this month) into Attention
  const settledDebtIdsThisMonth = new Set(
    (monthDebtSettlementsRes?.data ?? []).map((r) => String(r.debt_id)),
  );
  const debtAlertRows: Array<{
    event_id: string;
    title: string;
    due_on: string;
    date_status: string;
    event_type: string;
    is_estimate: boolean;
    amount: number | null;
  }> = [];

  if (dueDebtsRes?.data?.length) {
    const [yrStr, moStr] = asOf.split("-");
    const yr = Number(yrStr);
    const mo = Number(moStr);
    const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
    const nextYr = mo === 12 ? yr + 1 : yr;
    const nextMo = mo === 12 ? 1 : mo + 1;
    const daysInNextMonth = new Date(Date.UTC(nextYr, nextMo, 0)).getUTCDate();
    const asOfDate = new Date(`${asOf}T00:00:00Z`);
    const horizonEnd = new Date(asOfDate.getTime() + 7 * 86_400_000).toISOString().slice(0, 10);

    for (const d of dueDebtsRes.data) {
      const id = String(d.id);
      if (settledDebtIdsThisMonth.has(id)) continue;
      const rawDay = Number(d.due_day);
      if (!Number.isInteger(rawDay) || rawDay < 1 || rawDay > 31) continue;
      const openingOn = typeof d.opening_on === "string" ? d.opening_on : null;
      const clampedDay = Math.min(rawDay, daysInMonth);
      let dueIso = `${yrStr}-${moStr}-${String(clampedDay).padStart(2, "0")}`;
      // If the opening balance was recorded AFTER this month's due date, the opening balance already
      // reflects that month's installment — roll the first reminder forward to next month.
      if (openingOn && dueIso < openingOn) {
        const nextClamped = Math.min(rawDay, daysInNextMonth);
        dueIso = `${nextYr}-${String(nextMo).padStart(2, "0")}-${String(nextClamped).padStart(2, "0")}`;
      }
      if (dueIso <= horizonEnd) {
        const instSen = Number(d.monthly_installment_sen ?? 0);
        debtAlertRows.push({
          event_id: `debt-due-${id}-${dueIso}`,
          title: `Ansuran: ${String(d.name)}`,
          due_on: dueIso,
          date_status: dueIso < asOf ? "past_date" : "upcoming",
          event_type: "debt_installment",
          is_estimate: false,
          amount: instSen > 0 ? instSen : null,
        });
      }
    }
  }

  const baseAttention = overview?.attention ?? null;
  const attention = baseAttention
    ? {
        count: baseAttention.count + debtAlertRows.length,
        rows: [...baseAttention.rows, ...debtAlertRows].sort((a, b) =>
          a.due_on.localeCompare(b.due_on),
        ),
      }
    : debtAlertRows.length > 0
      ? {
          count: debtAlertRows.length,
          rows: debtAlertRows.sort((a, b) => a.due_on.localeCompare(b.due_on)),
        }
      : null;

  const forecasts: Record<number, HorizonForecast | null> = {};
  for (const d of horizons) {
    const ov =
      sandbox && result && !result.error ? parseOverview(result.data, sandbox.id, user.id, d) : null;
    if (ov?.f) {
      const endDate = new Date(`${asOf}T00:00:00Z`);
      endDate.setUTCDate(endDate.getUTCDate() + d - 1);
      forecasts[d] = {
        days: d,
        until: endDate.toISOString().slice(0, 10),
        confirmed: ov.f.confirmed,
        estimate: ov.f.estimate,
        known: ov.f.known,
        unknown: ov.f.unknown,
        reminders: ov.f.reminders,
      };
    } else {
      forecasts[d] = null;
    }
  }

  const period = asOf.slice(0, 7);
  const monthLabel = formatMonthLabel(period);
  const shortMonth = monthLabel.split(" ")[0] || period;
  const firstName = (identity?.display_name ?? "Ahli Zaimu").trim().split(/\s+/)[0] || "Ahli Zaimu";

  const selfActor = actors.find((a) => a.isPrimary);
  const partnerActor = actors.find((a) => !a.isPrimary);
  const selfName = (selfActor?.name ?? firstName).trim().split(/\s+/)[0] || firstName;
  const partnerName = partnerActor?.name?.trim().split(/\s+/)[0] || null;
  const getContributionLabel = (key: string): string => {
    if (key === "you") return `${selfName} (Sendiri)`;
    if (key === "partner") return partnerName ?? "Pasangan";
    if (key === "joint") return "Akaun Bersama";
    if (key === "external") return "Dana Luar";
    if (key === "unallocated") return "Belum Diagih";
    return key;
  };
  const progressPct = Math.min(100, Math.max(0, k?.progress ?? 0));
  const activeContributions = c ? c.groups.filter((item) => item.amount > 0) : [];

  return (
    <main className="mx-auto max-w-7xl space-y-4 px-3.5 py-3.5 sm:space-y-5 sm:px-6 sm:py-5 lg:px-8 lg:py-7">
      {/* Desktop Editorial Greeting Header */}
      <header className="hidden lg:flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700">
            Urus kehidupan, bersama ✦
          </p>
          <h1 className="mt-1 break-words text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Apa khabar, {firstName}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-slate-600">
            <span className="font-medium text-slate-700">
              {identity?.household_name ?? "Keluarga Zaimu"}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatHumanDate(asOf)}</span>
            <span aria-hidden="true">·</span>
            <span>{member.role === "admin" ? "Admin" : "Ahli"}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/transactions#rekod" prefetch={false} className="zaimu-action text-sm">
            <Icon path="M12 5v14 M5 12h14" size={16} />
            <span>Rekod transaksi</span>
          </Link>
          <form action="/auth/logout" method="post">
            <button className="zaimu-secondary text-sm">Log keluar</button>
          </form>
        </div>
      </header>

      {!sandbox ? (
        <section className="zaimu-card p-6">
          <h2 className="text-lg font-bold text-slate-900">Ruang keluarga belum disegerakkan</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
            Buka halaman Bil &amp; Komitmen untuk menyegerakkan ruang kewangan keluarga anda.
          </p>
          <Link href="/dashboard/bills" prefetch={false} className="zaimu-action mt-4 text-sm">
            Buka Bil &amp; Komitmen
          </Link>
        </section>
      ) : (
        <>
          {/* MOBILE DASHBOARD (1:1 V2.5 Preview — clean, zero Unjuran padat) */}
          <div className="space-y-3.5 lg:hidden">
            {/* Compact 1-Row Greeting */}
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h1 className="truncate text-base font-extrabold tracking-tight text-slate-900">
                Apa khabar, {firstName}
              </h1>
              <span className="shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                {formatHumanDate(asOf)}
              </span>
            </div>

            {/* Deep-Navy Hero Summary Anchor Card */}
            <section
              aria-label="Ringkasan komitmen bulan ini"
              className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] p-4 text-white shadow-md"
            >
              <IslamicCornerOrnament className="pointer-events-none absolute -top-8 -right-8 h-32 w-32 opacity-30" />

              <div className="relative z-10 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-200">
                      Perlu Dibayar Bulan Ini
                    </p>
                    <p className="zaimu-money mt-0.5 text-2xl font-extrabold tracking-tight">
                      {money(k?.required)}
                    </p>
                  </div>
                  <Link
                    href="/dashboard/bills"
                    prefetch={false}
                    className="rounded-lg bg-white/15 px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-white/25"
                  >
                    Urus Bil ›
                  </Link>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-blue-100">
                    <span>
                      Bil diselesaikan ({k?.progress != null ? `${k.progress}%` : "—"})
                    </span>
                    <span className="zaimu-money font-bold">{money(k?.paid)}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-300 transition-all"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-0.5 text-[11px]">
                  <Link
                    href="/dashboard/transactions"
                    prefetch={false}
                    className="rounded-xl border border-white/15 bg-white/10 px-2.5 py-2 text-left transition hover:bg-white/20"
                  >
                    <span className="block text-[10px] text-blue-200">
                      Aliran Keluar {shortMonth}
                    </span>
                    <strong className="zaimu-money text-xs">{money(c?.sum)}</strong>
                  </Link>
                  <Link
                    href={k && k.arrears > 0 ? "/dashboard/bills?tab=overdue" : "/dashboard/bills"}
                    prefetch={false}
                    className="rounded-xl border border-white/15 bg-white/10 px-2.5 py-2 text-left transition hover:bg-white/20"
                  >
                    <span
                      className={`block text-[10px] ${
                        k && k.arrears > 0 ? "text-rose-200" : "text-blue-200"
                      }`}
                    >
                      Tunggakan Lampau
                    </span>
                    <strong
                      className={`zaimu-money text-xs ${
                        k && k.arrears > 0 ? "text-rose-100" : "text-white"
                      }`}
                    >
                      {k == null
                        ? "—"
                        : k.arrears > 0
                          ? money(k.arrears)
                          : "RM 0.00 · Tiada"}
                    </strong>
                  </Link>
                </div>
              </div>
            </section>

            {/* Top 3 Perlu Perhatian Terdekat (Expandable) */}
            {attention ? (
              <DashboardAttentionMobile
                rows={attention.rows}
                count={attention.count}
                asOf={asOf}
              />
            ) : (
              <Unavailable>Senarai perhatian tidak tersedia buat masa ini.</Unavailable>
            )}

            {/* 4 Pintasan Pantas Sebaris */}
            <nav aria-label="Pintasan pantas" className="grid grid-cols-4 gap-2">
              <Link
                href="/dashboard/transactions"
                prefetch={false}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-xs transition hover:border-blue-300"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <Icon path="M4 7h16 M4 12h16 M4 17h10" size={16} />
                </span>
                <span className="text-[10px] font-bold text-slate-700">Belanja</span>
              </Link>
              <Link
                href="/dashboard/debts"
                prefetch={false}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-xs transition hover:border-blue-300"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <Icon path="M2 7h20v10H2z M2 11h20" size={16} />
                </span>
                <span className="text-[10px] font-bold text-slate-700">Hutang</span>
              </Link>
              <Link
                href="/dashboard/assets"
                prefetch={false}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-xs transition hover:border-blue-300"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <Icon path="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" size={16} />
                </span>
                <span className="text-[10px] font-bold text-slate-700">Aset</span>
              </Link>
              <Link
                href={`/dashboard/reports?period=${period}`}
                prefetch={false}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-xs transition hover:border-blue-300"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <Icon path="M4 20V10 M10 20V4 M16 20V14" size={16} />
                </span>
                <span className="text-[10px] font-bold text-slate-700">Laporan</span>
              </Link>
            </nav>

            {/* Sumbangan Keluarga (Real Names + Clean Bar) */}
            <section
              aria-label="Sumbangan keluarga"
              className="rounded-2xl border border-slate-200/80 bg-white p-3.5 space-y-2.5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-extrabold text-slate-900">
                    Sumbangan keluarga · {shortMonth}
                  </h2>
                  <p className="text-[10px] text-slate-500">
                    Dana bersama dipaparkan berasingan
                  </p>
                </div>
                <Link
                  href={`/dashboard/reports?period=${period}`}
                  prefetch={false}
                  className="text-[11px] font-bold text-blue-700 hover:underline"
                >
                  Laporan ›
                </Link>
              </div>

              {c ? (
                activeContributions.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada aliran keluar direkodkan untuk {shortMonth}.
                  </p>
                ) : (
                  <>
                    <div
                      aria-hidden="true"
                      className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
                    >
                      {activeContributions.map((item) => {
                        const pct = c.sum > 0 ? Math.max(2, (item.amount / c.sum) * 100) : 0;
                        const meta = contributionMeta[item.key] ?? contributionMeta.unallocated;
                        return (
                          <span
                            key={item.key}
                            style={{ width: `${pct}%`, backgroundColor: meta.color }}
                          />
                        );
                      })}
                    </div>

                    <dl className="space-y-1.5 text-[11px]">
                      {activeContributions.map((item) => {
                        const meta = contributionMeta[item.key] ?? {
                          label: item.key,
                          color: "#94a3b8",
                          dot: "bg-slate-400",
                        };
                        const pct =
                          c.sum > 0 ? ((item.amount / c.sum) * 100).toFixed(1) : "0.0";
                        return (
                          <div key={item.key} className="flex items-center justify-between gap-2">
                            <dt className="flex min-w-0 items-center gap-1.5 font-medium text-slate-700">
                              <span
                                aria-hidden="true"
                                className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`}
                              />
                              <span className="truncate">{getContributionLabel(item.key)}</span>
                            </dt>
                            <dd className="zaimu-money shrink-0 font-bold text-slate-900">
                              {money(item.amount)}{" "}
                              <span className="text-[10px] font-normal text-slate-400">
                                ({pct}%)
                              </span>
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </>
                )
              ) : (
                <Unavailable>Ringkasan sumbangan bulan ini tidak tersedia.</Unavailable>
              )}
            </section>
          </div>

          {/* DESKTOP DASHBOARD */}
          <div className="hidden lg:flex lg:flex-col lg:gap-5">
            {/* 4 Editorial KPI Cards: 4-column on lg/desktop */}
            <section
              aria-label="Ringkasan kewangan utama"
              className="order-2 lg:order-1 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
            >
            {/* KPI 1: Perlu dibayar */}
            <article className="zaimu-card flex min-w-0 flex-col justify-between p-3.5 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="zaimu-squircle bg-blue-50 text-blue-700">
                  <Icon path="M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h6" />
                </span>
                <Link
                  href="/dashboard/bills"
                  prefetch={false}
                  aria-label="Buka Bil & Komitmen"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-blue-700"
                >
                  <ArrowUpRightIcon />
                </Link>
              </div>
              <div className="mt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Perlu dibayar
                </p>
                <p className="zaimu-money mt-1 whitespace-nowrap text-lg font-bold tracking-tight text-slate-900 xl:text-2xl">
                  {money(k?.required)}
                </p>
                {k ? (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 sm:text-xs">
                    Sah <span className="zaimu-money font-semibold text-slate-800">{money(k.confirmed)}</span>
                    {" · "}Angg. <span className="zaimu-money font-semibold text-slate-800">{money(k.estimate)}</span>
                  </p>
                ) : (
                  <p className="mt-1.5 text-[11px] text-slate-500">Data bil tidak tersedia.</p>
                )}
                {coverage && coverage.unissuedScheduledCount > 0 && (
                  <p className="mt-1.5 inline-flex rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                    +{coverage.unissuedScheduledCount} belum dijana
                  </p>
                )}
              </div>
            </article>

            {/* KPI 2: Bil diselesaikan */}
            <article className="zaimu-card flex min-w-0 flex-col justify-between p-3.5 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="zaimu-squircle bg-emerald-50 text-emerald-700">
                  <Icon path="M20 6L9 17l-5-5" />
                </span>
                <Link
                  href="/dashboard/bills?tab=paid"
                  prefetch={false}
                  aria-label="Semak bil yang telah diselesaikan"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-emerald-700"
                >
                  <ArrowUpRightIcon />
                </Link>
              </div>
              <div className="mt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Bil diselesaikan
                </p>
                <p className="zaimu-money mt-1 whitespace-nowrap text-lg font-bold tracking-tight text-slate-900 xl:text-2xl">
                  {money(k?.paid)}
                </p>
                {k && k.progress != null ? (
                  <div className="mt-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>{k.progress}% selesai</span>
                    </div>
                    <progress
                      aria-label="Kemajuan pembayaran bil bulan ini"
                      className="mt-1 h-1.5 w-full overflow-hidden rounded-full accent-emerald-600"
                      value={k.progress}
                      max={100}
                    />
                  </div>
                ) : (
                  <p className="mt-1.5 text-[11px] text-slate-500">Kemajuan belum tersedia.</p>
                )}
                {payments && (
                  <p className="mt-1.5 hidden text-[11px] text-slate-500 sm:block">
                    Tunai dialokasi bulan ini:{" "}
                    <span className="zaimu-money font-semibold text-slate-700">
                      {money(payments.actualMonthAllocated)}
                    </span>
                  </p>
                )}
              </div>
            </article>

            {/* KPI 3: Tunggakan lampau -> links directly to overdue filter! */}
            <article className="zaimu-card flex min-w-0 flex-col justify-between p-3.5 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`zaimu-squircle ${
                    k && k.arrears > 0 ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <Icon path="M12 8v4l3 3 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />
                </span>
                <Link
                  href="/dashboard/bills?tab=overdue"
                  prefetch={false}
                  aria-label="Semak bil tertunggak"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-rose-700"
                >
                  <ArrowUpRightIcon />
                </Link>
              </div>
              <div className="mt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Tunggakan lampau
                </p>
                <p className="zaimu-money mt-1 whitespace-nowrap text-lg font-bold tracking-tight text-slate-900 xl:text-2xl">
                  {money(k?.arrears)}
                </p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 sm:text-xs">
                  {k == null
                    ? "Tidak tersedia."
                    : k.arrears > 0
                      ? "Klik anak panah untuk lihat bil tertunggak."
                      : "Alhamdulillah, tiada tunggakan."}
                </p>
              </div>
            </article>

            {/* KPI 4: Aliran keluar bulan ini */}
            <article className="zaimu-card-tint flex min-w-0 flex-col justify-between p-3.5 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="zaimu-squircle bg-white/85 text-blue-700 shadow-xs">
                  <Icon path="M4 20V10 M10 20V4 M16 20V14 M22 20H2" />
                </span>
                <Link
                  href={`/dashboard/reports?period=${period}`}
                  prefetch={false}
                  aria-label="Buka Laporan Kewangan"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-blue-700/70 transition hover:bg-white/70 hover:text-blue-900"
                >
                  <ArrowUpRightIcon />
                </Link>
              </div>
              <div className="mt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-900/75">
                  Aliran keluar · {monthLabel.split(" ")[0]}
                </p>
                <p className="zaimu-money mt-1 whitespace-nowrap text-lg font-bold tracking-tight text-blue-950 xl:text-2xl">
                  {money(c?.sum)}
                </p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-blue-900/75 sm:text-xs">
                  {c ? "Semua perbelanjaan bulan ini." : "Belum tersedia."}
                </p>
              </div>
            </article>
          </section>

          {/* Priority Row on Mobile (order-1 mobile, order-2 lg): Perlu Perhatian + Sumbangan Keluarga */}
          <section className="order-1 lg:order-2 grid min-w-0 gap-5 lg:grid-cols-12">
            {/* Perlu Perhatian Terdekat */}
            <div className="zaimu-card flex min-w-0 flex-col justify-between p-5 sm:p-6 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold tracking-tight text-slate-900">
                      Perlu perhatian terdekat
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {attention
                        ? `${attention.count} perkara dalam tempoh 7 hari akan datang & tertunggak`
                        : "Senarai bil, peringatan dan acara terdekat"}
                    </p>
                  </div>
                  <Link
                    href="/dashboard/calendar"
                    prefetch={false}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
                  >
                    Kalendar <span aria-hidden="true">›</span>
                  </Link>
                </div>

                {!attention ? (
                  <div className="mt-4">
                    <Unavailable>Senarai perhatian tidak tersedia buat masa ini.</Unavailable>
                  </div>
                ) : !attention.rows.length ? (
                  <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
                    <p className="text-sm font-semibold text-slate-700">
                      Tiada perkara mendesak buat masa ini
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Semua bil dan peringatan dalam 7 hari terdekat berada dalam keadaan teratur.
                    </p>
                  </div>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {attention.rows.map((event) => {
                      const st = eventStatusMeta(
                        event.date_status,
                        event.event_type,
                        event.due_on,
                        asOf,
                      );
                      return (
                        <li
                          key={event.event_id}
                          className="flex items-start justify-between gap-3 py-3 text-sm"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <span
                              className={`zaimu-squircle shrink-0 ${st.bg}`}
                              style={{ width: "2.1rem", height: "2.1rem", borderRadius: ".65rem" }}
                            >
                              <Icon
                                path={
                                  event.date_status === "noncash_reminder"
                                    ? "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4"
                                    : "M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h5"
                                }
                                size={15}
                              />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-slate-900">{event.title}</p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                                <span className="whitespace-nowrap">{formatHumanDate(event.due_on)}</span>
                                <span aria-hidden="true">·</span>
                                <span className="zaimu-status" data-kind={st.kind}>
                                  {st.label}
                                </span>
                                {event.is_estimate && (
                                  <span className="zaimu-status" data-kind="estimate">
                                    Anggaran
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <b className="zaimu-money shrink-0 whitespace-nowrap pt-0.5 text-right text-sm font-bold text-slate-900">
                            {event.date_status === "noncash_reminder"
                              ? "Peringatan"
                              : event.amount === null
                                ? "Belum pasti"
                                : money(event.amount)}
                          </b>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs text-slate-500">
                <span>Disusun mengikut tarikh paling awal (maks. 12 item).</span>
                <Link
                  href="/dashboard/bills"
                  prefetch={false}
                  className="font-semibold text-blue-700 hover:underline"
                >
                  Urus bil sekarang ›
                </Link>
              </div>
            </div>

            {/* Family Contribution Breakdown */}
            <div className="zaimu-card flex min-w-0 flex-col justify-between p-5 sm:p-6 lg:col-span-5">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900">
                  Sumbangan keluarga
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Sumber dana bagi perbelanjaan {monthLabel}. Dana bersama kekal sebagai dana bersama.
                </p>

                {c ? (
                  <>
                    <p className="zaimu-money mt-4 text-3xl font-bold tracking-tight text-slate-900">
                      {money(c.sum)}
                    </p>

                    {c.mismatch > 0 && (
                      <p role="status" className="mt-2.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        {c.mismatch} transaksi mempunyai sumber dana yang belum sepadan. Semak perincian di Laporan.
                      </p>
                    )}

                    {c.sum > 0 && (
                      <div
                        aria-hidden="true"
                        className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-slate-100"
                      >
                        {c.groups.map((item) => {
                          if (item.amount <= 0) return null;
                          const pct = Math.max(2, (item.amount / c.sum) * 100);
                          const meta = contributionMeta[item.key] ?? contributionMeta.unallocated;
                          const label = getContributionLabel(item.key);
                          return (
                            <span
                              key={item.key}
                              style={{ width: `${pct}%`, backgroundColor: meta.color }}
                              title={`${label}: ${money(item.amount)}`}
                            />
                          );
                        })}
                      </div>
                    )}

                    <dl className="mt-5 space-y-3">
                      {c.groups.map((item) => {
                        const meta = contributionMeta[item.key] ?? {
                          label: item.key,
                          color: "#94a3b8",
                          dot: "bg-slate-400",
                        };
                        const label = getContributionLabel(item.key);
                        const pct = c.sum > 0 ? Math.round((item.amount / c.sum) * 100) : 0;
                        return (
                          <div key={item.key} className="flex items-center justify-between gap-2 text-sm">
                            <dt className="flex min-w-0 items-center gap-2 text-slate-700">
                              <span
                                aria-hidden="true"
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dot}`}
                              />
                              <span className="truncate">{label}</span>
                            </dt>
                            <dd className="flex shrink-0 items-baseline gap-2">
                              <span className="text-xs text-slate-400">{pct}%</span>
                              <span className="zaimu-money font-semibold text-slate-900">
                                {money(item.amount)}
                              </span>
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </>
                ) : (
                  <div className="mt-4">
                    <Unavailable>Ringkasan sumbangan bulan ini tidak tersedia.</Unavailable>
                  </div>
                )}
              </div>

              <div className="mt-5 border-t border-slate-100 pt-3.5">
                <Link
                  href={`/dashboard/reports?period=${period}`}
                  prefetch={false}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Lihat laporan &amp; eksport lengkap ›
                </Link>
              </div>
            </div>
          </section>

          {/* Instant Zero-Reload Forecast & Simulator Row */}
          <ForecastPanel initialDays={days} forecasts={forecasts} />

          {/* Collapsible Coverage & Completeness Disclosure */}
          <details className="order-4 zaimu-card p-5">
            <summary className="cursor-pointer text-sm font-bold text-slate-900">
              Ketelusan &amp; Had Liputan Data
            </summary>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Pendedahan perkara yang belum mempunyai bil atau amaun muktamad. Angka di bawah ialah penunjuk liputan, bukan jumlah tunai tambahan.
            </p>
            {coverage ? (
              <>
                <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <dt className="text-xs font-semibold text-slate-700">Bil berjadual belum dijana</dt>
                    <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                      {coverage.unissuedScheduledCount} bil
                    </dd>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Anggaran {money(coverage.unissuedScheduledEstimate)} (diunjurkan berasingan).
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <dt className="text-xs font-semibold text-slate-700">Komitmen fleksibel</dt>
                    <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                      {coverage.unissuedFlexibleCount}
                    </dd>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Belum mempunyai bil bulan ini; tiada amaun diandaikan.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <dt className="text-xs font-semibold text-slate-700">Servis ikut jarak (km)</dt>
                    <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                      {coverage.mileageOnlyCount}
                    </dd>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Tiba masa: <strong>{coverage.mileageDueNowCount}</strong> · Belum pasti:{" "}
                      <strong>{coverage.mileageUnknownCount}</strong>.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <dt className="text-xs font-semibold text-slate-700">Hutang tanpa jadual</dt>
                    <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                      {coverage.unscheduledPayableDebtCount}
                    </dd>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Prinsipal penuh tidak dimasukkan ke unjuran automatik.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <dt className="text-xs font-semibold text-slate-700">Senarai belian tanpa tarikh</dt>
                    <dd className="zaimu-money mt-1 text-lg font-bold text-slate-900">
                      {coverage.undatedShoppingCount}
                    </dd>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Belum dijadualkan ke dalam kalendar tunai.
                    </p>
                  </div>
                </dl>

                <ul className="mt-4 list-disc space-y-1 rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 pl-8 text-xs text-slate-700">
                  <li>
                    {coverage.requiredFundsGeneratedOnly
                      ? `Jumlah "Perlu dibayar" hanya merangkumi bil yang sudah dijana; ${coverage.unissuedScheduledCount} bil berjadual belum dijana (anggaran ${money(coverage.unissuedScheduledEstimate)}) dipaparkan secara berasingan.`
                      : "Jumlah Perlu dibayar merangkumi rekod bil semasa."}
                  </li>
                  <li>
                    {coverage.forecastComplete
                      ? "Liputan unjuran ditanda lengkap bagi rekod yang diketahui."
                      : "Unjuran hanya merangkumi rekod yang sudah dimasukkan; item tanpa amaun tidak dikira RM 0.00."}
                  </li>
                  <li>
                    {coverage.arbitraryPlannedSpendSupported
                      ? "Perbelanjaan terancang bebas disokong dalam unjuran."
                      : "Perbelanjaan terancang bebas belum dimasukkan dalam unjuran automatik."}
                  </li>
                  <li>
                    {coverage.debtScheduleSupported
                      ? "Jadual ansuran hutang disokong dalam unjuran."
                      : "Hutang tanpa jadual ansuran kekal diurus dalam modul Hutang & Pinjaman."}
                  </li>
                </ul>
              </>
            ) : (
              <div className="mt-3">
                <Unavailable>Maklumat liputan data tidak tersedia buat masa ini.</Unavailable>
              </div>
            )}
          </details>
          </div>
        </>
      )}
    </main>
  );
}
