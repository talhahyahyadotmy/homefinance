export default function Loading() {
  return <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-10" aria-busy="true">
    <p role="status" className="text-sm font-medium text-slate-600">Memuatkan Zaimu…</p>
    <div aria-hidden="true" className="zaimu-skeleton mt-6 animate-pulse space-y-4">
      <div className="h-8 w-2/3 rounded bg-slate-200" />
      <div className="zaimu-card h-40 p-5"><div className="h-5 w-1/2 rounded bg-slate-200" /><div className="mt-5 h-9 w-1/3 rounded bg-slate-200" /></div>
      <div className="grid gap-3 sm:grid-cols-2">{[1,2].map(n => <div key={n} className="zaimu-card h-28 p-5"><div className="h-4 w-1/2 rounded bg-slate-200" /><div className="mt-4 h-8 w-1/3 rounded bg-slate-200" /></div>)}</div>
    </div>
  </main>;
}
