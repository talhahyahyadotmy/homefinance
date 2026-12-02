import { headers } from "next/headers";
import { appOrigin } from "../lib/supabase/server";

export const dynamic = "force-dynamic";

const errors: Record<string,string> = {
  login: "Google Sign-In tidak dapat dimulakan. Cuba lagi.",
  oauth: "Google Sign-In tidak selesai. Cuba lagi.",
  access: "Akaun ini belum diberi akses kepada household Zaimu.",
  session: "Sila login semula untuk meneruskan.",
  origin: "Sila gunakan domain rasmi Zaimu.",
  logout: "Log out tidak dapat disahkan. Cuba semula dari dashboard."
};
export default async function Home({searchParams}:{searchParams:Promise<{error?:string;signedout?:string}>}){
  const params=await searchParams;
  const h=await headers();
  const canonical=h.get("host")==="myzaimu.vercel.app";
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-12">
    <header className="mb-8 flex items-center gap-3"><span className="rounded-2xl bg-[#2563EB] px-4 py-3 text-2xl font-bold text-white">z.</span><div><h1 className="text-3xl font-bold tracking-tight">zaimu.</h1><p className="text-sm text-slate-600">Manage life. Together.</p></div></header>
    <section className="rounded-3xl border border-slate-200 bg-white p-7 shadow-sm">
      <p className="mb-3 text-xs font-semibold tracking-widest text-blue-700">AUTHENTICATION UAT · v0.2</p>
      <h2 className="text-2xl font-bold">Selamat datang.</h2><p className="mt-3 leading-relaxed text-slate-600">Ruang kewangan keluarga, khusus untuk ahli yang dijemput.</p>
      {params.error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{errors[params.error] || "Sesi tidak dapat diteruskan."}</p>}
      {params.signedout==="1" && <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">Anda telah log out.</p>}
      {!canonical ? <a href={appOrigin} className="mt-6 block rounded-xl bg-[#2563EB] p-3 text-center font-semibold text-white">Buka domain rasmi Zaimu</a> : configured ? <form action="/auth/login" method="post"><button className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white p-3 font-semibold hover:bg-slate-50"><span aria-hidden="true" className="text-xl font-bold text-blue-600">G</span> Continue with Google</button></form> : <p className="mt-6 rounded-xl bg-slate-100 p-3 text-sm">Authentication configuration unavailable.</p>}
      {canonical && configured && <a className="mt-4 block text-center text-sm font-medium text-blue-700 underline" href="/dashboard">Sudah login? Buka dashboard</a>}
      <p className="mt-6 text-center text-xs leading-relaxed text-slate-500">Invitation only · Google Sign-In · MYR (RM)</p>
    </section><p className="mt-6 text-center text-xs text-slate-500">Development edition · Jangan masukkan data kewangan sebenar.</p>
  </main>;
}
