import { redirect } from "next/navigation";
import { createClient, appOrigin } from "../../lib/supabase/server";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function Dashboard() {
  const h = await headers();
  if (h.get("host") !== "myzaimu.vercel.app") redirect(appOrigin);
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || user.app_metadata.provider !== "google") redirect("/?error=session");
  const { data: membership, error: memberError } = await supabase.from("household_members").select("household_id,role").eq("user_id", user.id).eq("active", true).maybeSingle();
  if (memberError || !membership) redirect("/?error=access");
  const [profile, household, categories, commitments] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
    supabase.from("households").select("name").eq("id", membership.household_id).single(),
    supabase.from("categories").select("id", { count: "exact", head: true }).eq("household_id", membership.household_id).is("archived_at", null),
    supabase.from("commitment_instances").select("id", { count: "exact", head: true }).eq("household_id", membership.household_id),
  ]);
  const failed = profile.error || household.error || categories.error || commitments.error;
  const cards = [{label:"Categories",value:categories.count},{label:"Commitments",value:commitments.count}];
  return <main className="mx-auto min-h-screen max-w-4xl px-5 py-8 md:px-10">
    <header className="flex items-center justify-between gap-4 border-b border-slate-200 pb-5">
      <div className="flex items-center gap-3"><span className="rounded-xl bg-[#2563EB] px-3 py-2 text-xl font-bold text-white">z.</span><div><h1 className="text-2xl font-bold tracking-tight">zaimu.</h1><p className="text-xs text-slate-600">Manage life. Together.</p></div></div>
      <form action="/auth/logout" method="post"><button className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold">Log out</button></form>
    </header>
    <section className="py-8"><p className="text-sm font-semibold text-blue-700">PRIVATE HOUSEHOLD · AUTHENTICATION UAT</p><h2 className="mt-2 text-3xl font-bold">Selamat datang, {profile.data?.display_name || "Zaimu member"}.</h2><p className="mt-2 text-sm text-slate-600">{household.data?.name || "Private household"} · {membership.role === "admin" ? "Admin" : "Member"}</p></section>
    <section className="rounded-2xl border border-blue-100 bg-blue-50 p-5"><h3 className="font-semibold">Google Sign-In berjaya</h3><p className="mt-1 text-sm text-slate-700">Keahlian keluarga telah disahkan. Ini halaman ujian authentication, bukan dashboard kewangan lengkap.</p></section>
    {failed ? <p role="alert" className="mt-5 rounded-xl bg-white p-4 text-sm text-red-700">Data belum dapat dimuatkan. Sila cuba semula.</p> : <div className="mt-5 grid grid-cols-2 gap-3">{cards.map(c=><div key={c.label} className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">{c.label}</p><p className="mt-2 text-3xl font-bold">{c.value ?? "—"}</p></div>)}</div>}
    <p className="mt-6 text-sm text-slate-600">Financial entry dikunci sehingga UAT dan backup/restore selesai. Jangan masukkan data kewangan sebenar.</p>
  </main>;
}
