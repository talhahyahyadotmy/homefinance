"use client";

import { useState } from "react";
import type { ActorProfile } from "../../../lib/household-actors";
import { ActorBadge } from "../actor-badge";
import { StatusLabel } from "../module-ui";
import { DebtCardActions } from "./debt-card-actions";

export type DebtRowData = {
  id: string;
  name: string;
  direction: "payable" | "receivable";
  openingOn: string;
  openingPrincipalSen: number;
  settledPrincipalSen: number;
  remainingPrincipalSen: number;
  interestSen: number;
  monthlyInstallmentSen: number | null;
  ownerScope: "joint" | "member";
  ownerUserId: string | null;
  debtCategory: string | null;
  lender: string | null;
  dueDay: number | null;
  lastReconciledOn: string | null;
  lastDiffSen: number | null;
  isVerifiedThisMonth: boolean;
  settlements: Array<{ principalSen: number; interestSen: number }>;
  requestId: string;
};

const CATEGORY_LABELS: Record<string, string> = {
  home: "Rumah",
  vehicle: "Kenderaan",
  education: "Pendidikan",
  credit_card: "Kad Kredit",
  paylater: "PayLater / Kredit",
  personal: "Peribadi",
  other: "Pinjaman",
};

function money(sen: number): string {
  return new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
  }).format(sen / 100);
}

export function DebtsWorkspace({
  rows,
  actors,
  today,
  totalPayable,
  totalReceivable,
  overallPaidPct,
  totalMonthlyCommitment,
  verifiedCount,
  reconcileAction,
}: {
  rows: DebtRowData[];
  actors: ActorProfile[];
  today: string;
  totalPayable: number | null;
  totalReceivable: number | null;
  overallPaidPct: number;
  totalMonthlyCommitment: number;
  verifiedCount: number;
  reconcileAction: (formData: FormData) => void | Promise<void>;
}) {
  const [ownerFilter, setOwnerFilter] = useState<string>("all");

  const payableCount = rows.filter((r) => r.direction === "payable").length;

  const filteredRows = rows.filter((r) => {
    if (ownerFilter === "all") return true;
    if (ownerFilter === "joint") return r.ownerScope === "joint";
    return r.ownerScope === "member" && r.ownerUserId === ownerFilter;
  });

  return (
    <div className="space-y-5">
      {/* Hero Debt Payoff Anchor Card (1:1 with Preview) */}
      <section className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] p-5 text-white shadow-md">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-blue-100">
                <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M3 10h14M12 5l5 5-5 5" />
                </svg>
                Ringkasan Liabiliti Keluarga
              </span>
              <span className="text-xs text-blue-200">
                {payableCount > 0 ? `${payableCount} pinjaman aktif` : `${rows.length} akaun aktif`}
              </span>
            </div>
            <div>
              <p className="text-xs text-blue-200">Jumlah Baki Hutang Semasa</p>
              <p className="zaimu-money mt-0.5 text-3xl font-extrabold tracking-tight sm:text-4xl">
                {totalPayable === null ? "—" : money(totalPayable)}
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-blue-100">Progres Pelunasan Keseluruhan</span>
                <span className="zaimu-money font-bold">{overallPaidPct.toFixed(1)}% selesai</span>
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
            <div className="min-w-0 rounded-xl border border-white/15 bg-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-200">
                Komitmen Bulanan
              </p>
              <p className="zaimu-money mt-1 whitespace-nowrap text-base font-extrabold xl:text-lg">
                {totalMonthlyCommitment > 0
                  ? money(totalMonthlyCommitment)
                  : totalReceivable !== null && totalReceivable > 0
                    ? money(totalReceivable)
                    : "RM 0.00"}
              </p>
              <p className="mt-0.5 text-[11px] text-blue-200/90">
                {totalMonthlyCommitment > 0
                  ? totalReceivable !== null && totalReceivable > 0
                    ? `Kutipan: ${money(totalReceivable)}`
                    : "Auto-debit & manual"
                  : totalReceivable !== null && totalReceivable > 0
                    ? "Perlu diterima"
                    : "Isi ansuran bulanan"}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-white/15 bg-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-200">
                Disahkan Bulan Ini
              </p>
              <p className="zaimu-money mt-1 whitespace-nowrap text-base font-extrabold xl:text-lg">
                {verifiedCount} / {rows.length}
              </p>
              <p className="mt-0.5 text-[11px] text-blue-200/90">Baki sepadan penyata</p>
            </div>
          </div>
        </div>
      </section>

      {/* Owner Filter Pills */}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 [&_button]:shrink-0 sm:w-auto sm:flex-wrap"
            role="tablist"
            aria-label="Tapis pemilik hutang"
          >
            <button
              type="button"
              role="tab"
              aria-selected={ownerFilter === "all"}
              onClick={() => setOwnerFilter("all")}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                ownerFilter === "all"
                  ? "border-blue-300 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              Semua
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ownerFilter === "joint"}
              onClick={() => setOwnerFilter("joint")}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                ownerFilter === "joint"
                  ? "border-blue-300 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              Bersama
            </button>
            {actors.map((a) => (
              <button
                key={a.userId}
                type="button"
                role="tab"
                aria-selected={ownerFilter === a.userId}
                onClick={() => setOwnerFilter(a.userId)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  ownerFilter === a.userId
                    ? "border-blue-300 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {a.name}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Klik <strong>Bayar Ansuran</strong> untuk lihat baki &amp; bar progres kemas kini serta-merta.
          </p>
        </div>
      )}

      {/* 2-Column Visual Debt Cards Grid */}
      {rows.length === 0 ? (
        <div className="zaimu-card space-y-2 p-8 text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <rect x="2" y="5" width="20" height="14" rx="2" />
              <path d="M2 10h20" />
            </svg>
          </div>
          <p className="text-sm font-bold text-slate-800">Tiada akaun hutang direkodkan.</p>
          <p className="text-xs text-slate-500">
            Klik <strong>+ Tambah Hutang</strong> di penjuru atas jika ingin menjejak pinjaman rumah, kereta, PTPTN atau kad kredit.
          </p>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="zaimu-card p-6 text-center text-xs text-slate-500">
          Tiada pinjaman di bawah pemilik ini. Pilih <strong>Semua</strong> untuk lihat kesemua akaun.
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredRows.map((d) => {
            const pct =
              d.openingPrincipalSen > 0
                ? Math.min(100, Math.max(0, (d.settledPrincipalSen / d.openingPrincipalSen) * 100))
                : 0;
            const ownerActor =
              d.ownerScope === "member" && d.ownerUserId
                ? actors.find((a) => a.userId === d.ownerUserId)
                : null;
            const categoryLabel =
              d.direction === "receivable"
                ? "Perlu diterima"
                : d.debtCategory && CATEGORY_LABELS[d.debtCategory]
                  ? CATEGORY_LABELS[d.debtCategory]
                  : "Pinjaman";

            return (
              <article
                key={d.id}
                className="zaimu-card space-y-4 p-5 transition duration-150 hover:border-blue-200 hover:shadow-md"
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
                        {categoryLabel}
                      </span>
                      <ActorBadge
                        name={ownerActor ? ownerActor.name : "Bersama"}
                        variant={
                          ownerActor ? (ownerActor.isPrimary ? "primary" : "partner") : "joint"
                        }
                      />
                      {d.remainingPrincipalSen === 0 && (
                        <StatusLabel kind="paid">Selesai sepenuhnya</StatusLabel>
                      )}
                    </div>
                    <h2 className="mt-2 truncate text-sm font-bold text-slate-900">{d.name}</h2>
                    <p className="text-xs text-slate-500">
                      {d.lender ? `${d.lender} · ` : ""}Pembukaan {d.openingOn}
                      {d.dueDay ? ` · Due Date ${d.dueDay}hb` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[11px] font-medium text-slate-400">Baki Semasa</p>
                    <p className="zaimu-money text-lg font-extrabold text-slate-900">
                      {money(d.remainingPrincipalSen)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500">
                      {d.monthlyInstallmentSen && d.monthlyInstallmentSen > 0 ? (
                        d.debtCategory === "paylater" || d.debtCategory === "credit_card" ? (
                          <>
                            Bil bulan ini:{" "}
                            <strong className="zaimu-money text-slate-800">
                              {money(d.monthlyInstallmentSen)}
                            </strong>
                          </>
                        ) : (
                          <>
                            Ansuran:{" "}
                            <strong className="zaimu-money text-slate-800">
                              {money(d.monthlyInstallmentSen)}/bln
                            </strong>
                          </>
                        )
                      ) : (
                        <>
                          Selesai:{" "}
                          <strong className="zaimu-money text-slate-800">
                            {money(d.settledPrincipalSen)}
                          </strong>
                        </>
                      )}
                    </span>
                    <span className="zaimu-money font-bold text-blue-700">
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

                <DebtCardActions
                  debtId={d.id}
                  debtName={d.name}
                  direction={d.direction}
                  openingOn={d.openingOn}
                  remainingSen={d.remainingPrincipalSen}
                  monthlyInstallmentSen={d.monthlyInstallmentSen}
                  dueDay={d.dueDay}
                  lender={d.lender}
                  debtCategory={d.debtCategory}
                  ownerScope={d.ownerScope}
                  ownerUserId={d.ownerUserId}
                  actors={actors}
                  today={today}
                  initialRequestId={d.requestId}
                  reconcileAction={reconcileAction}
                  lastReconciledOn={d.lastReconciledOn}
                  lastDiffSen={d.lastDiffSen}
                  isVerifiedThisMonth={d.isVerifiedThisMonth}
                />

                {d.settlements.length > 0 && (
                  <details className="border-t border-slate-100 pt-2.5 text-xs">
                    <summary className="cursor-pointer font-semibold text-slate-600">
                      Sejarah penyelesaian ({d.settlements.length} rekod)
                    </summary>
                    <div className="mt-2 space-y-1.5">
                      {d.settlements.map((s, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600"
                        >
                          <span>Prinsipal {money(s.principalSen)}</span>
                          <span className="zaimu-money text-slate-500">
                            Faedah {money(s.interestSen)}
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
    </div>
  );
}
