export default function Home(){
return <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-12">
<header className="mb-8 flex items-center gap-3"><span className="rounded-2xl bg-[#2563EB] px-4 py-3 text-2xl font-bold text-white">z.</span><div><h1 className="text-3xl font-bold tracking-tight">zaimu.</h1><p className="text-sm text-slate-600">Manage life. Together.</p></div></header>
<section className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
<p className="mb-3 text-sm font-semibold text-blue-700">DEVELOPMENT · FOUNDATION 0.1</p>
<h2 className="text-2xl font-bold">New year. New chapter.</h2><p className="mt-3 leading-relaxed text-slate-600">Foundation Zaimu tersedia. Google Sign-In, household access dan database belum disambungkan. Halaman ini tidak menerima atau menyimpan rekod kewangan.</p>
<div className="mt-6 grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-600">Currency</p><p className="mt-1 font-semibold">MYR (RM)</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-600">Target</p><p className="mt-1 font-semibold">1 Jan 2027</p></div></div>
<button disabled className="mt-6 w-full cursor-not-allowed rounded-xl bg-slate-200 p-3 font-semibold text-slate-600">Google Sign-In — belum tersedia</button>
</section><p className="mt-6 text-center text-xs text-slate-500">Private household application · No real data · Light mode</p></main>
}
