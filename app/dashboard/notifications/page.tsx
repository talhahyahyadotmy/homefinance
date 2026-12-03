import Link from "next/link";
import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import { vapidConfig } from "../../../lib/web-push";
import { markAllNotificationsRead, markNotificationRead } from "./actions";
import { PushSubscriptionCard } from "./push-toggle";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type InboxRow = {
  id: string;
  event_type: string;
  transaction_kind?: string;
  actor_id: string;
  actor_name: string;
  transaction_id: string;
  title: string;
  amount_sen: string;
  created_at: string;
  read_at: string | null;
};

type InboxPayload = {
  unread_count: number;
  rows: InboxRow[];
};

const money = (senStr: string) => {
  const n = Number(senStr);
  if (!Number.isSafeInteger(n)) return "—";
  return new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(n / 100);
};

function kindBadge(kind?: string) {
  if (kind === "commitment_payment") return { label: "Bayaran bil", bg: "bg-blue-50 text-blue-700" };
  if (kind === "debt_repayment") return { label: "Bayaran hutang", bg: "bg-indigo-50 text-indigo-700" };
  return { label: "Belanja / Belian", bg: "bg-emerald-50 text-emerald-700" };
}

function eventLabel(evt: string) {
  if (evt === "payment_recorded") return "Direkodkan";
  if (evt === "payment_removed") return "Dibatalkan";
  return "Dipulihkan";
}

function formatMYT(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("ms-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { db, user, sandbox } = await uatContext();
  const params = await searchParams;
  const vapid = vapidConfig();

  const [inboxRes, subRes] = sandbox
    ? await Promise.all([
        db.rpc("uat_notifications_inbox", { p_household: sandbox.id, p_limit: 50 }),
        db
          .from("push_subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("household_id", sandbox.id)
          .eq("user_id", user.id),
      ])
    : [null, null];

  const inbox =
    inboxRes && !inboxRes.error && inboxRes.data
      ? (inboxRes.data as InboxPayload)
      : null;
  const rows = Array.isArray(inbox?.rows) ? inbox.rows : [];
  const unreadCount = typeof inbox?.unread_count === "number" ? inbox.unread_count : 0;
  const deviceCount = subRes && !subRes.error ? (subRes.count ?? 0) : 0;

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Notifikasi Pasangan"
        subtitle="Makluman segera setiap kali pasangan merekodkan bayaran keluarga"
      />

      {params.status && (
        <p role="status" className="zaimu-card px-4 py-2.5 text-xs font-medium text-slate-700">
          {params.status === "read_all"
            ? "Semua notifikasi telah ditanda sebagai dibaca."
            : params.status === "read"
              ? "Notifikasi ditanda sebagai dibaca."
              : "Tidak dapat mengemas kini status notifikasi."}
        </p>
      )}

      {!sandbox ? (
        <SandboxEmpty />
      ) : (
        <>
          <PushSubscriptionCard
            vapidPublicKey={vapid.configured ? vapid.publicKey : ""}
            hasPublicKey={Boolean(vapid.publicKey)}
            hasPrivateKey={Boolean(vapid.privateKey)}
            initialDeviceCount={deviceCount}
          />

          <section className="zaimu-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Inboks Aktiviti Pasangan
                  {unreadCount > 0 && (
                    <span className="ml-2 inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">
                      {unreadCount} baharu
                    </span>
                  )}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Merangkumi bayaran bil, belanja harian, checkout belian, bayaran hutang &amp; servis aset oleh pasangan anda.
                </p>
              </div>
              {unreadCount > 0 && (
                <form action={markAllNotificationsRead}>
                  <button className="zaimu-secondary text-xs">Tanda semua dibaca</button>
                </form>
              )}
            </div>

            {inboxRes?.error ? (
              <p role="alert" className="mt-4">
                Inboks notifikasi tidak dapat dimuatkan buat masa ini.
              </p>
            ) : rows.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
                <p className="text-sm font-semibold text-slate-700">Belum ada makluman daripada pasangan</p>
                <p className="mt-1 text-xs text-slate-500">
                  Apabila ahli keluarga lain merekodkan sebarang bayaran atau belanja, makluman akan terus muncul di sini dan dihantar ke telefon anda.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Link href="/dashboard/uat" prefetch={false} className="zaimu-secondary text-xs">
                    Buka Bil &amp; Komitmen
                  </Link>
                  <Link href="/dashboard/reminders" prefetch={false} className="zaimu-secondary text-xs">
                    Peringatan 8 PM MYT
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {rows.map((n) => {
                  const badge = kindBadge(n.transaction_kind);
                  const unread = !n.read_at;
                  return (
                    <li
                      key={n.id}
                      className={`flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm ${
                        unread ? "bg-blue-50/35 -mx-2 rounded-xl px-2" : ""
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {unread && (
                            <span
                              aria-label="Belum dibaca"
                              className="h-2 w-2 shrink-0 rounded-full bg-blue-600"
                            />
                          )}
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.bg}`}>
                            {badge.label}
                          </span>
                          <span className="text-xs font-medium text-slate-500">
                            {eventLabel(n.event_type)} oleh <strong className="text-slate-700">{n.actor_name}</strong>
                          </span>
                        </div>
                        <p className="mt-1 font-semibold text-slate-900">{n.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{formatMYT(n.created_at)}</p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="zaimu-money text-sm font-bold text-slate-900">
                          {money(n.amount_sen)}
                        </span>
                        {unread && (
                          <form action={markNotificationRead}>
                            <input type="hidden" name="notification" value={n.id} />
                            <button className="zaimu-secondary text-xs">Dibaca</button>
                          </form>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
