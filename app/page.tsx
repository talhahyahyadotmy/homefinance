import { headers } from "next/headers";
import { IslamicCornerOrnament, IslamicMonogram } from "./dashboard/islamic-motifs";
import { appOrigin, isCanonicalHost, authConfigured } from "../lib/supabase/server";

export const dynamic = "force-dynamic";

const errors: Record<string, string> = {
  login: "Google Sign-In tidak dapat dimulakan. Cuba lagi.",
  oauth: "Google Sign-In tidak selesai. Cuba lagi.",
  access: "Akaun ini belum diberi akses kepada household Zaimu.",
  session: "Sila login semula untuk meneruskan.",
  origin: "Sila gunakan domain rasmi Zaimu.",
  logout: "Log out tidak dapat disahkan. Cuba semula dari dashboard.",
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; signedout?: string }>;
}) {
  const params = await searchParams;
  const h = await headers();
  const canonical = isCanonicalHost(h.get("host"));
  const configured = authConfigured();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
      <header className="mb-7 flex flex-col items-center text-center">
        <IslamicMonogram size={60} />
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">zaimu.</h1>
        <p className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
          Manage life. Together.
        </p>
      </header>

      <section className="zaimu-card relative overflow-hidden p-7 sm:p-8">
        <IslamicCornerOrnament className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 opacity-50" />

        <div className="relative z-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700">
            Ruang kewangan keluarga ✦
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Selamat kembali.
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
            Log masuk dengan akaun Google yang didaftarkan untuk mengurus bil, perbelanjaan, dan perancangan keluarga anda.
          </p>

          {params.error && (
            <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {errors[params.error] || "Sesi tidak dapat diteruskan."}
            </p>
          )}
          {params.signedout === "1" && (
            <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              Anda telah log keluar dengan selamat.
            </p>
          )}

          {!canonical ? (
            <a href={appOrigin} className="zaimu-action mt-6 w-full text-sm">
              Buka domain rasmi Zaimu
            </a>
          ) : configured ? (
            <form action="/auth/login" method="post">
              <button className="mt-6 flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-xs transition hover:border-blue-300 hover:bg-blue-50/40">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.5-5.2 3.5-8.9z" />
                  <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
                  <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
                  <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
                </svg>
                <span>Teruskan dengan Google</span>
              </button>
            </form>
          ) : (
            <p className="mt-6 rounded-xl bg-slate-100 p-3 text-sm text-slate-700">
              Konfigurasi log masuk belum tersedia.
            </p>
          )}

          {canonical && configured && (
            <a
              className="mt-4 block text-center text-xs font-semibold text-blue-700 hover:underline"
              href="/dashboard"
            >
              Sudah log masuk? Buka papan pemuka ›
            </a>
          )}

          <p className="mt-6 border-t border-slate-100 pt-4 text-center text-[11px] text-slate-500">
            Akses jemputan sahaja · Google Sign-In · MYR (RM)
          </p>
        </div>
      </section>

      <p className="mt-6 text-center text-xs text-slate-500">
        Persekitaran pembangunan · Data simulasi keluarga
      </p>
    </main>
  );
}
