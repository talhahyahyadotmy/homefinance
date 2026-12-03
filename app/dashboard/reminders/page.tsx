import { EmptyState, ModuleHeader, SandboxEmpty, StatusLabel } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import {
  DIGEST_TIMEZONE,
  formatDigestTime,
  parseDigestPreview,
  type DigestItemKind,
} from "../../../lib/digest-policy.mjs";
import {
  CommitmentReminderForm,
  DigestSettingsForm,
  GenerateMonthForm,
} from "./reminder-forms";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type ActiveCommitmentRow = {
  id: string;
  name: string;
  frequency: string;
  due_day: number | null;
  auto_debit: boolean;
  archived_at: string | null;
};

type ReminderRow = {
  commitment_id: string;
  days_before: number;
  enabled: boolean;
};

function mytYearMonth(offsetMonths = 0): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DIGEST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const d = new Date(Date.UTC(year, month - 1 + offsetMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function digestKindBadge(kind: DigestItemKind): {
  status: "unpaid" | "estimate" | "partial";
  label: string;
} {
  if (kind === "arrears") return { status: "unpaid", label: "Arrears · Tertunggak" };
  if (kind === "due_today") return { status: "estimate", label: "Due today · Hari ini" };
  return { status: "partial", label: "Reminder · Peringatan" };
}

function formatDaysUntil(daysUntil: number): string {
  if (daysUntil < 0) return `${Math.abs(daysUntil)} hari lewat`;
  if (daysUntil === 0) return "Hari ini (0 hari)";
  return `${daysUntil} hari lagi`;
}

function formatFrequency(frequency: string, dueDay: number | null): string {
  const base =
    frequency === "monthly"
      ? "Bulanan"
      : frequency === "quarterly"
        ? "Suku tahunan"
        : frequency === "yearly"
          ? "Tahunan"
          : frequency === "one_off"
            ? "Sekali sahaja"
            : frequency;
  return dueDay !== null ? `${base} · Hari ke-${dueDay}` : base;
}

export default async function RemindersPage() {
  const { db, member, sandbox } = await uatContext();
  const isAdmin = member.role === "admin";
  const currentMonth = mytYearMonth(0);
  const minMonth = mytYearMonth(-1);
  const maxMonth = mytYearMonth(3);

  const [digestRes, commitmentsRes, remindersRes] = sandbox
    ? await Promise.all([
        db.rpc("uat_daily_digest_preview", { p_household: sandbox.id }),
        db
          .from("commitments")
          .select("id,name,frequency,due_day,auto_debit,archived_at")
          .eq("household_id", sandbox.id)
          .is("archived_at", null)
          .order("name"),
        db
          .from("commitment_reminders")
          .select("commitment_id,days_before,enabled")
          .eq("household_id", sandbox.id)
          .eq("enabled", true)
          .order("days_before", { ascending: false }),
      ])
    : [null, null, null];

  const digest =
    digestRes && !digestRes.error ? parseDigestPreview(digestRes.data) : null;
  const loadError =
    Boolean(digestRes?.error) ||
    Boolean(commitmentsRes?.error) ||
    Boolean(remindersRes?.error) ||
    (sandbox !== null && digest === null);

  const commitments = (commitmentsRes?.data ?? []) as ActiveCommitmentRow[];
  const reminderRows = (remindersRes?.data ?? []) as ReminderRow[];
  const remindersByCommitment = new Map<string, number[]>();
  for (const row of reminderRows) {
    const existing = remindersByCommitment.get(row.commitment_id) ?? [];
    existing.push(row.days_before);
    remindersByCommitment.set(row.commitment_id, existing);
  }

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Reminders & Daily Digest"
        back="/dashboard/more"
        backLabel="Back to More"
        subtitle={`Private household · ${isAdmin ? "Admin" : "Member"} · Development sandbox`}
      />

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <b>UAT SANDBOX ONLY</b>
        <p className="mt-1">
          Ringkasan harian dalam aplikasi (lalai 8:00 PM MYT) dan peringatan komitmen untuk
          sandbox ujian sahaja. Tiada push/SMS/emel luar dihantar.
        </p>
      </section>

      {!sandbox ? (
        <SandboxEmpty />
      ) : loadError || !digest ? (
        <p role="alert">
          Data ringkasan harian atau peringatan komitmen tidak dapat disahkan. Sila muat semula
          halaman dan cuba lagi.
        </p>
      ) : (
        <>
          <section className="zaimu-card space-y-4">
            <div className="zaimu-row">
              <div>
                <h2>In-App Daily Digest (BR-022 / BR-036)</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Tarikh semakan (MYT): <strong>{digest.as_of}</strong> · Jadual:{" "}
                  <strong>{formatDigestTime(digest.schedule.hour, digest.schedule.minute)}</strong>
                </p>
              </div>
              <StatusLabel kind={digest.schedule.enabled ? "paid" : "partial"}>
                {digest.schedule.enabled ? "Digest aktif" : "Digest dinyahaktifkan"}
              </StatusLabel>
            </div>

            <div className="zaimu-grid" data-columns="3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-medium text-slate-600">Due today</p>
                <p className="mt-1 zaimu-money text-2xl font-bold text-slate-900">
                  {digest.due_today_count}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-medium text-slate-600">Reminder matches</p>
                <p className="mt-1 zaimu-money text-2xl font-bold text-slate-900">
                  {digest.reminder_match_count}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-medium text-slate-600">Arrears</p>
                <p className="mt-1 zaimu-money text-2xl font-bold text-slate-900">
                  {digest.arrears_count}
                </p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-600">
              Setiap kiraan dipaparkan berasingan dan tidak dijumlahkan kerana peringatan 0 hari
              (hari matang) bertindih dengan bil yang matang hari ini. Paparan ringkasan ini
              selamat privasi (BR-036): tiada amaun, butiran bank, atau pecahan sumber dana
              didedahkan.
            </p>

            {digest.items.length === 0 ? (
              <EmptyState>
                Tiada bil tertunggak, matang hari ini, atau padanan peringatan buat masa ini.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                {digest.items.map((item, idx) => {
                  const badge = digestKindBadge(item.kind);
                  return (
                    <li
                      key={`${item.kind}-${item.due_on}-${item.title}-${idx}`}
                      className="zaimu-row p-3.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {item.category} · Matang {item.due_on} · {formatDaysUntil(item.days_until)}
                        </p>
                      </div>
                      <StatusLabel kind={badge.status}>{badge.label}</StatusLabel>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="zaimu-card space-y-2">
            <h2>Digest Schedule Settings (8 PM MYT default)</h2>
            <p className="text-sm text-slate-600">
              Konfigurasi waktu ringkasan harian rumah tangga dalam zon masa {DIGEST_TIMEZONE}.
            </p>
            {isAdmin ? (
              <DigestSettingsForm
                initialEnabled={digest.schedule.enabled}
                initialHour={digest.schedule.hour}
                initialMinute={digest.schedule.minute}
                isAdmin={true}
              />
            ) : (
              <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                <p>
                  Status:{" "}
                  <strong>{digest.schedule.enabled ? "Aktif" : "Dinyahaktifkan"}</strong> · Waktu:{" "}
                  <strong>
                    {formatDigestTime(digest.schedule.hour, digest.schedule.minute)}
                  </strong>{" "}
                  ({digest.schedule.timezone})
                </p>
                <p className="text-xs text-slate-600">
                  Hanya Admin rumah tangga boleh mengubah tetapan jadual ringkasan harian (BR-031).
                </p>
              </div>
            )}
          </section>

          <section className="zaimu-card space-y-2">
            <h2>Recurring Bill Generation (Sandbox)</h2>
            <p className="text-sm text-slate-600">
              Jana bil berulang bagi bulan pilihan dalam sandbox. Proses ini bersifat idempoten —
              bil yang sudah wujud tidak akan diduplikasi.
            </p>
            <GenerateMonthForm
              defaultMonth={currentMonth}
              minMonth={minMonth}
              maxMonth={maxMonth}
            />
          </section>

          <section className="zaimu-card space-y-4">
            <div>
              <h2>Custom Reminders per Commitment (BR-004)</h2>
              <p className="mt-1 text-sm text-slate-600">
                Kedua-dua ahli aktif rumah tangga boleh menetapkan sehingga 5 peringatan khas
                (0–90 hari sebelum tarikh matang) bagi setiap komitmen aktif.
              </p>
            </div>

            {commitments.length === 0 ? (
              <EmptyState>
                Tiada komitmen aktif dalam sandbox. Tambah komitmen melalui Bills terlebih dahulu.
              </EmptyState>
            ) : (
              <div className="space-y-4">
                {commitments.map((commitment) => {
                  const days = remindersByCommitment.get(commitment.id) ?? [];
                  return (
                    <article
                      key={commitment.id}
                      className="rounded-xl border border-slate-200 p-4"
                    >
                      <div className="zaimu-row">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900">
                            {commitment.name}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {formatFrequency(commitment.frequency, commitment.due_day)}
                            {commitment.auto_debit ? " · Auto-debit" : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {days.length === 0 ? (
                            <span className="zaimu-status">Tiada peringatan khas</span>
                          ) : (
                            days.map((d) => (
                              <span key={d} className="zaimu-status" data-kind="paid">
                                {d === 0 ? "Hari matang (0h)" : `${d} hari sebelum`}
                              </span>
                            ))
                          )}
                        </div>
                      </div>

                      <CommitmentReminderForm
                        commitmentId={commitment.id}
                        commitmentName={commitment.name}
                        initialDays={days}
                      />
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
