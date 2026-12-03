import Link from "next/link";
import { ModuleHeader } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import { invitePartner, resetDummyData, revokePendingInvite } from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type MemberInfo = {
  user_id: string;
  display_name: string;
  role: "admin" | "member";
  active: boolean;
  is_self: boolean;
  created_at: string;
};

type PendingInvite = {
  email: string;
  display_name: string;
  role: string;
  created_at: string;
};

type AccessPayload = {
  household_id: string;
  household_name: string;
  caller_role: "admin" | "member";
  max_members: number;
  can_invite_partner: boolean;
  members: MemberInfo[];
  pending_invites: PendingInvite[];
};

const statusMessages: Record<string, { kind: "ok" | "err"; text: string }> = {
  invited: {
    kind: "ok",
    text: "Akses jemputan pasangan telah diaktifkan! Pasangan anda kini boleh terus log masuk menggunakan Google.",
  },
  revoked: {
    kind: "ok",
    text: "Jemputan menunggu telah dibatalkan.",
  },
  invalid_email: {
    kind: "err",
    text: "Sila masukkan alamat emel Google yang sah.",
  },
  invalid_name: {
    kind: "err",
    text: "Sila masukkan nama panggilan pasangan (maksimum 80 aksara).",
  },
  already_used: {
    kind: "err",
    text: "Emel tersebut sudah berdaftar atau sedang digunakan.",
  },
  limit: {
    kind: "err",
    text: "Had maksimum 2 ahli keluarga telah dicapai.",
  },
  denied: {
    kind: "err",
    text: "Hanya Admin keluarga boleh mengurus jemputan ahli.",
  },
  error: {
    kind: "err",
    text: "Operasi tidak dapat diselesaikan buat masa ini. Sila cuba semula.",
  },
};

export default async function HouseholdPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { db, member } = await uatContext();
  const params = await searchParams;
  const { data, error } = await db.rpc("admin_list_household_access");
  const access = !error && data ? (data as AccessPayload) : null;
  const members = Array.isArray(access?.members) ? access.members : [];
  const pending = Array.isArray(access?.pending_invites) ? access.pending_invites : [];
  const msg = params.status ? statusMessages[params.status] : null;

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Keluarga & Jemput Pasangan"
        subtitle="Ruang peribadi khusus untuk 2 ahli keluarga (Suami & Isteri)"
      />

      {msg && (
        <p
          role={msg.kind === "err" ? "alert" : "status"}
          className={`rounded-xl px-4 py-3 text-xs font-medium ${
            msg.kind === "ok"
              ? "border border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {msg.text}
        </p>
      )}

      {error || !access ? (
        <p role="alert">Maklumat akses keluarga tidak dapat dimuatkan.</p>
      ) : (
        <>
          {/* 2-Member Family Roster */}
          <section className="zaimu-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">{access.household_name}</h2>
                <p className="text-xs text-slate-500">
                  {members.length} daripada {access.max_members} ahli aktif
                </p>
              </div>
              <span className="zaimu-status" data-kind={members.length >= 2 ? "paid" : "estimate"}>
                {members.length >= 2 ? "Lengkap (2 ahli)" : "Menunggu pasangan"}
              </span>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {members.map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/55 p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1e3a5f] text-sm font-bold text-white">
                      {m.display_name.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {m.display_name}
                        {m.is_self && <span className="ml-1.5 text-xs font-normal text-slate-500">(Anda)</span>}
                      </p>
                      <p className="text-xs text-slate-500">
                        {m.role === "admin" ? "Admin keluarga" : "Ahli keluarga · Hak rekod sama rata"}
                      </p>
                    </div>
                  </div>
                  <span className="zaimu-status" data-kind="paid">Aktif</span>
                </div>
              ))}

              {pending.map((inv) => (
                <div
                  key={inv.email}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/45 p-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{inv.display_name}</p>
                    <p className="truncate text-xs text-slate-600">{inv.email}</p>
                    <p className="mt-0.5 text-[11px] font-medium text-blue-700">
                      Jemputan aktif — menunggu log masuk Google pertama
                    </p>
                  </div>
                  {member.role === "admin" && (
                    <form action={revokePendingInvite}>
                      <input type="hidden" name="email" value={inv.email} />
                      <button type="submit" className="zaimu-secondary text-xs">
                        Batal
                      </button>
                    </form>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Admin-only Invite Partner Form */}
          {access.can_invite_partner && (
            <section className="zaimu-card-tint p-4 sm:p-5">
              <h2 className="text-base font-bold text-slate-900">Jemput Pasangan (Google Sign-In)</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Masukkan nama panggilan dan alamat Gmail pasangan anda. Selepas disimpan, pasangan anda hanya perlu buka pautan Zaimu dan tekan <strong>Teruskan dengan Google</strong> — akses &amp; dana peribadi pasangan akan tersedia secara automatik.
              </p>

              <form action={invitePartner} className="mt-4 max-w-xl space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 font-medium text-slate-700">
                    Nama panggilan pasangan
                    <input
                      name="display_name"
                      required
                      maxLength={80}
                      placeholder="Contoh: Aisyah / Sayang"
                      className="w-full"
                    />
                  </label>
                  <label className="block space-y-1 font-medium text-slate-700">
                    Emel Google (Gmail) pasangan
                    <input
                      name="email"
                      type="email"
                      required
                      maxLength={254}
                      placeholder="nama@gmail.com"
                      className="w-full"
                    />
                  </label>
                </div>
                <button type="submit" className="zaimu-action">
                  Aktifkan akses jemputan pasangan
                </button>
              </form>
            </section>
          )}

          {/* 4-Step 2-Account UAT Checklist */}
          <section className="zaimu-card p-4 sm:p-5">
            <h2 className="text-base font-bold text-slate-900">
              Senarai Semak Ujian 2 Akaun (Sebelum Go-Live)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Lakukan 4 ujian ringkas ini bersama pasangan anda untuk memastikan semuanya berjalan lancar:
            </p>

            <ol className="mt-3.5 space-y-2.5 text-xs text-slate-700">
              <li className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1e3a5f] text-[11px] font-bold text-white">1</span>
                <span>
                  <strong>Jemput &amp; Log Masuk Pasangan:</strong> Daftar emel Gmail pasangan di atas, kemudian minta pasangan buka pautan Preview dan klik <em>Teruskan dengan Google</em>.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1e3a5f] text-[11px] font-bold text-white">2</span>
                <span>
                  <strong>Aktifkan Notifikasi Telefon Pasangan:</strong> Pada telefon pasangan, buka{" "}
                  <Link href="/dashboard/notifications" prefetch={false} className="font-semibold text-blue-700 hover:underline">
                    Notifikasi Pasangan
                  </Link>{" "}
                  dan klik <em>Aktifkan notifikasi telefon</em> (pada iPhone: kongsi → <em>Add to Home Screen</em> dahulu).
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1e3a5f] text-[11px] font-bold text-white">3</span>
                <span>
                  <strong>Uji Notifikasi Bayaran A → B:</strong> Akaun A rekod 1 bayaran di{" "}
                  <Link href="/dashboard/uat" prefetch={false} className="font-semibold text-blue-700 hover:underline">
                    Bil &amp; Komitmen
                  </Link>{" "}
                  atau{" "}
                  <Link href="/dashboard/transactions" prefetch={false} className="font-semibold text-blue-700 hover:underline">
                    Transaksi
                  </Link>{" "}
                  → sahkan telefon B menerima notifikasi pop-up &amp; lencana merah pada ikon loceng.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1e3a5f] text-[11px] font-bold text-white">4</span>
                <span>
                  <strong>Uji Hak Sama Rata &amp; Laporan:</strong> Akaun B tambah 1 transaksi &amp; semak{" "}
                  <Link href="/dashboard/reports" prefetch={false} className="font-semibold text-blue-700 hover:underline">
                    Laporan PDF A4 / Excel
                  </Link>{" "}
                  — bila sudah faham semua fungsi, guna butang <strong>Reset Data Contoh</strong> di bawah untuk mula dengan data sebenar!
                </span>
              </li>
            </ol>
          </section>

          {/* Admin-only 1-Click Reset Dummy Data */}
          {member.role === "admin" && (
            <section className="zaimu-card border-rose-200/80 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                    Mula Baharu · Data Sebenar
                  </p>
                  <h2 className="mt-0.5 text-base font-bold text-slate-900">
                    Reset / Padam Semua Data Contoh (Dummy)
                  </h2>
                  <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">
                    Apabila awak dan pasangan sudah faham cara guna Zaimu dan bersedia merekod kewangan keluarga sebenar, tekan butang di bawah untuk memadam semua bil, transaksi, hutang, aset, dan senarai belian contoh. <strong>Akaun pasangan, notifikasi telefon, sumber dana &amp; kategori keluarga akan dikekalkan.</strong>
                  </p>
                </div>
              </div>

              <form action={resetDummyData} className="mt-4 max-w-xl space-y-3 text-xs">
                <label className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-rose-950">
                  <input type="checkbox" name="confirm_reset" required className="mt-0.5" />
                  <span>
                    Saya faham tindakan ini akan memadam semua rekod contoh (bil, transaksi, hutang, aset, senarai belian &amp; notifikasi) secara kekal untuk memulakan rekod kewangan sebenar.
                  </span>
                </label>
                <button type="submit" className="zaimu-danger-action">
                  Padam semua data contoh &amp; mula kosong
                </button>
              </form>
            </section>
          )}
        </>
      )}
    </main>
  );
}
