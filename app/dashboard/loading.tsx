export default function Loading(){
 return <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8" aria-busy="true">
 <p role="status" className="text-sm font-medium text-slate-600">Memuatkan Zaimu…</p>
 <div aria-hidden="true" className="zaimu-skeleton animate-pulse space-y-4"><div className="h-9 w-2/3 rounded bg-slate-200"/><div className="grid gap-3 lg:grid-cols-3"><div className="zaimu-card h-48 bg-blue-50 lg:col-span-2"/><div className="zaimu-card h-48"/></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[1,2,3].map(i=><div key={i} className="zaimu-card h-28"/>)}</div><div className="grid gap-3 xl:grid-cols-2">{[1,2].map(i=><div key={i} className="zaimu-card h-64"/>)}</div></div>
 </main>;
}
