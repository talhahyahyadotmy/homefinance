import { ModuleHeader } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import {
  invitePartner,
  lockDummyReset,
  resetDummyData,
  revokePendingInvite,
  updateMemberDisplayName,
} from "./actions";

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
  renamed: {
    kind: "ok",
    text: "Nama paparan ahli telah dikemas kini di seluruh Zaimu.",
  },
  revoked: {
    kind: "ok",
    text: "Jemputan menunggu telah dibatalkan.",
  },
  reset: {
    kind: "ok",
    text: "Semua data contoh telah dipadam (log audit & arkib dikekalkan).",
  },
  locked: {
    kind: "ok",
    text: "Fungsi reset data contoh telah dikunci secara kekal untuk melindungi data sebenar keluarga.",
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
    text: "Hanya Admin keluarga boleh mengurus tetapan ini.",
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
  const { db, member, sandbox } = await uatContext();
  const params = await searchParams;
  const [{ data, error }, lockRes] = await Promise.all([
    db.rpc("admin_list_household_access"),
    sandbox
      ? db.from("households").select("dummy_reset_locked").eq("id", sandbox.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const access = !error && data ? (data as AccessPayload) : null;
  const members = Array.isArray(access?.members) ? access.members : [];
  const pending = Array.isArray(access?.pending_invites) ? access.pending_invites : [];
  const resetLocked = Boolean(
    lockRes?.data && (lockRes.data as { dummy_reset_locked?: boolean }).dummy_reset_locked,
  );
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
              {members.map((m) => {
                const canRename = m.is_self || member.role === "admin";
                return (
                  <div
                    key={m.user_id}
                    className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/55 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1e3a5f] text-sm font-bold text-white">
                          {m.display_name.slice(0, 1).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {m.display_name}
                            {m.is_self && (
                              <span className="ml-1.5 text-xs font-normal text-slate-500">(Anda)</span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500">
                            {m.role === "admin"
                              ? "Admin keluarga"
                              : "Ahli keluarga · Hak rekod sama rata"}
                          </p>
                        </div>
                      </div>
                      <span className="zaimu-status" data-kind="paid">Aktif</span>
                    </div>

                    {canRename && (
                      <details className="border-t border-slate-200/70 pt-2.5 text-xs">
                        <summary className="cursor-pointer select-none font-semibold text-blue-700 hover:text-blue-800">
                          Sunting nama paparan
                        </summary>
                        <form
                          action={updateMemberDisplayName}
                          className="mt-2.5 flex items-center gap-2"
                        >
                          <input type="hidden" name="target_user_id" value={m.user_id} />
                          <input
                            name="display_name"
                            required
                            maxLength={80}
                            defaultValue={m.display_name}
                            placeholder="Nama paparan baharu"
                            aria-label={`Nama paparan ${m.display_name}`}
                            className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                          <button type="submit" className="zaimu-action shrink-0 px-3 py-1.5 text-xs">
                            Simpan
                          </button>
                        </form>
                      </details>
                    )}
                  </div>
                );
              })}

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

          {/* Admin-only Reset Dummy Data + Permanent Go-Live Lock */}
          {member.role === "admin" && (
            <section className="zaimu-card border-rose-200/80 p-4 sm:p-5">
              {resetLocked ? (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    Mod Data Sebenar · Dikunci Kekal
                  </p>
                  <h2 className="text-base font-bold text-slate-900">
                    Fungsi Reset Data Contoh Telah Dimatikan
                  </h2>
                  <p className="max-w-2xl text-xs leading-relaxed text-slate-600">
                    Admin telah mengunci ruang kewangan ini secara kekal. Data sebenar keluarga dilindungi dan tidak boleh dipadam secara pukal.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                      Mula Baharu · Data Sebenar
                    </p>
                    <h2 className="mt-0.5 text-base font-bold text-slate-900">
                      Reset / Padam Semua Data Contoh (Dummy)
                    </h2>
                    <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">
                      Apabila anda dan pasangan sudah faham cara guna Zaimu dan bersedia merekod kewangan keluarga sebenar, tekan butang di bawah untuk memadam semua bil, transaksi, hutang, aset, dan senarai belian contoh.{" "}
                      <strong>Akaun pasangan, notifikasi telefon, sumber dana, kategori keluarga, log audit &amp; arkib akan dikekalkan.</strong>
                    </p>

                    <form action={resetDummyData} className="mt-4 max-w-xl space-y-3 text-xs">
                      <label className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-rose-950">
                        <input type="checkbox" name="confirm_reset" required className="mt-0.5" />
                        <span>
                          Saya faham tindakan ini akan memadam semua rekod contoh (bil, transaksi, hutang, aset, senarai belian &amp; notifikasi) untuk memulakan rekod kewangan sebenar.
                        </span>
                      </label>
                      <button type="submit" className="zaimu-danger-action">
                        Padam semua data contoh &amp; mula kosong
                      </button>
                    </form>
                  </div>

                  <div className="border-t border-slate-200 pt-4">
                    <h3 className="text-sm font-bold text-slate-900">
                      Kunci Kekal Fungsi Reset (Selepas Data Sebenar Dimasukkan)
                    </h3>
                    <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">
                      Sebaik anda mula memasukkan rekod kewangan sebenar, kunci fungsi reset di bawah supaya butang padam di atas dimatikan selama-lamanya.
                    </p>
                    <form action={lockDummyReset} className="mt-3 max-w-xl space-y-2.5 text-xs">
                      <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-800">
                        <input type="checkbox" name="confirm_lock" required className="mt-0.5" />
                        <span>
                          Saya mahu mengunci fungsi reset secara kekal kerana ruang ini kini digunakan untuk data sebenar keluarga.
                        </span>
                      </label>
                      <button type="submit" className="zaimu-secondary">
                        Kunci fungsi reset selama-lamanya
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
