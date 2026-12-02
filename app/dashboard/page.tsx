import BillsDemo from "./bills-demo";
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
  const { data: membership, error: memberError } = await supabase.from("household_members").select("household_id,role,households!inner(is_uat)").eq("user_id", user.id).eq("active", true).eq("households.is_uat",false).maybeSingle();
  if (memberError || !membership) redirect("/?error=access");
  const [profile, household, categories, commitments, balances] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
    supabase.from("households").select("name").eq("id", membership.household_id).single(),
    supabase.from("categories").select("id", { count: "exact", head: true }).eq("household_id", membership.household_id).is("archived_at", null),
    supabase.from("commitment_instances").select("id", { count: "exact", head: true }).eq("household_id", membership.household_id),
    supabase.from("commitment_balances").select("outstanding_sen", {count:"exact"}).eq("household_id", membership.household_id).gt("outstanding_sen",0).limit(1000),
  ]);
  const failed = profile.error || household.error || categories.error || commitments.error || balances.error;
  const complete = balances.count !== null && balances.count === balances.data?.length;
  const outstanding = complete ? balances.data?.reduce((sum,b)=>sum+Number(b.outstanding_sen),0) : null;
  const formatted = outstanding != null && Number.isSafeInteger(outstanding) ? new Intl.NumberFormat('ms-MY',{style:'currency',currency:'MYR'}).format(outstanding/100) : '—';
  const cards = [{label:"Categories",value:categories.count},{label:"Commitments",value:commitments.count}];
  return <main className="mx-auto min-h-screen max-w-4xl px-5 py-8 md:px-10">
    <header className="flex items-center justify-between gap-4 border-b border-slate-200 pb-5">
      <div className="flex items-center gap-3"><span className="rounded-xl bg-[#2563EB] px-3 py-2 text-xl font-bold text-white">z.</span><div><h1 className="text-2xl font-bold tracking-tight">zaimu.</h1><p className="text-xs text-slate-600">Manage life. Together.</p></div></div>
      <form action="/auth/logout" method="post"><button className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold">Log out</button></form>
    </header>
    <section className="py-8"><p className="text-sm font-semibold text-blue-700">PRIVATE HOUSEHOLD · CORE FINANCE UAT</p><h2 className="mt-2 text-3xl font-bold">Selamat datang, {profile.data?.display_name || "Zaimu member"}.</h2><p className="mt-2 text-sm text-slate-600">{household.data?.name || "Private household"} · {membership.role === "admin" ? "Admin" : "Member"}</p></section>
    <section className="rounded-2xl border border-blue-100 bg-blue-50 p-5"><p className="text-sm font-semibold text-blue-800">LIVE · Household database</p><h3 className="mt-2 text-sm text-slate-700">Baki semua komitmen direkodkan (termasuk anggaran)</h3><p className="mt-2 text-3xl font-bold text-blue-800">{failed ? "—" : formatted}</p><p className="mt-2 text-xs text-slate-600">Bukan baki bank. Data sebenar belum diimport. Jika jumlah tidak tersedia, data mungkin belum lengkap.</p></section>
    {failed ? <p role="alert" className="mt-5 rounded-xl bg-white p-4 text-sm text-red-700">Data belum dapat dimuatkan. Sila cuba semula.</p> : <div className="mt-5 grid grid-cols-2 gap-3">{cards.map(c=><div key={c.label} className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">{c.label}</p><p className="mt-2 text-3xl font-bold">{c.value ?? "—"}</p></div>)}</div>}
    <p className="mt-6 text-sm text-slate-600">Financial entry dikunci sehingga UAT dan backup/restore selesai. Jangan masukkan data kewangan sebenar.</p>
    <section className="mt-6 rounded-2xl border border-amber-200 bg-white p-5"><h3 className="font-bold">UAT-003 · Database Bills</h3><p className="mt-2 text-sm text-slate-600">Ruang ujian berasingan. Bayaran simulasi kekal selepas refresh tanpa mengubah household sebenar.</p><a href="/dashboard/uat" className="mt-4 inline-block rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white">Open database sandbox</a></section>
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold">Debt &amp; Loans</h3><p className="mt-2 text-sm text-slate-600">Baki prinsipal, bayaran hutang dan kutipan dalam ruang ujian berasingan.</p><a href="/dashboard/debts" className="mt-4 inline-block rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white">Open debt sandbox</a></section>
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold">Assets &amp; Maintenance</h3><p className="mt-2 text-sm text-slate-600">Asset register, service history, next maintenance and linked invoice payments.</p><a href="/dashboard/assets" className="mt-4 inline-block rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white">Open asset sandbox</a></section>
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold">Shopping &amp; Price History</h3><p className="mt-2 text-sm text-slate-600">Shared shopping lists, actual prices and one confirmed expense per list.</p><a href="/dashboard/shopping" className="mt-4 inline-block rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white">Open shopping sandbox</a></section>
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold">Financial Calendar</h3><p className="mt-2 text-sm text-slate-600">Upcoming bills, service, renewals and shopping with known forecast amounts.</p><a href="/dashboard/calendar" className="mt-4 inline-block rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white">Open calendar sandbox</a></section>
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold">Reports &amp; Family Contribution</h3><p className="mt-2 text-sm text-slate-600">Cash flow, actual funding, principal and interest, category reports and CSV/JSON export.</p><a href="/dashboard/reports" className="mt-4 inline-block rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white">Open reports sandbox</a></section>
    <BillsDemo/>
  </main>;
}
