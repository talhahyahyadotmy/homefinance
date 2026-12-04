import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import type { PriceHistoryRef } from "../../../lib/malaysia-catalog";
import {
  AddShoppingItemForm,
  CheckShoppingItemForm,
  CheckoutShoppingListForm,
  CreateShoppingListForm,
} from "./shopping-forms";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (v: unknown) =>
  v === null || v === undefined
    ? "—"
    : new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(Number(v) / 100);

type ShoppingItemRow = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  checked: boolean;
  actual_sen: number | null;
  estimated_sen: number | null;
  created_at: string;
};

export default async function Shopping({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { db, sandbox } = await uatContext();
  const params = await searchParams;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const [lists, prices] = sandbox
    ? await Promise.all([
        db
          .from("shopping_lists")
          .select("*,shopping_items(*)", { count: "exact" })
          .eq("household_id", sandbox.id)
          .order("planned_on", { ascending: false })
          .limit(1000),
        db
          .from("shopping_price_history")
          .select("*", { count: "exact" })
          .eq("household_id", sandbox.id)
          .order("occurred_on", { ascending: false })
          .limit(100),
      ])
    : [null, null];

  const failed = lists?.error || prices?.error || (lists && lists.count !== lists.data?.length);

  const historyRefs: PriceHistoryRef[] = (prices?.data ?? []).map((p) => ({
    name: String(p.name ?? ""),
    merchant: String(p.merchant ?? ""),
    occurred_on: String(p.occurred_on ?? ""),
    unit_price_sen: Number(p.unit_price_sen ?? 0),
    normalized_unit: String(p.normalized_unit ?? "unit"),
  }));

  const allLists = lists?.data ?? [];
  const activeLists = allLists.filter((l) => !l.transaction_id);
  const completedLists = allLists.filter((l) => Boolean(l.transaction_id));
  const orderedLists = [...activeLists, ...completedLists];

  let activeBudgetSen = 0;
  let activeItemsTotal = 0;
  let activeItemsReady = 0;
  for (const l of activeLists) {
    const items = (l.shopping_items ?? []) as ShoppingItemRow[];
    activeItemsTotal += items.length;
    for (const it of items) {
      activeBudgetSen += Number(it.actual_sen ?? it.estimated_sen ?? 0);
      if (it.checked && it.actual_sen !== null) activeItemsReady += 1;
    }
  }
  const activePct = activeItemsTotal > 0 ? Math.round((activeItemsReady / activeItemsTotal) * 100) : 0;

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Rancangan Perbelanjaan"
        subtitle="Senarai belian dapur & penjagaan diri dengan bandingan harga katalog Malaysia secara langsung"
      />

      {params.status && (
        <p role="status" className="zaimu-card px-4 py-3 text-sm font-medium text-slate-800">
          {params.status === "saved"
            ? "Rekod disimpan."
            : params.status === "invalid"
              ? "Semak input."
              : "Operasi ditolak. Semak item, harga dan sumber dana; muat semula jika senarai telah berubah."}
        </p>
      )}

      {!sandbox ? (
        <SandboxEmpty />
      ) : failed ? (
        <p role="alert">Data tidak lengkap atau gagal dimuatkan.</p>
      ) : (
        <>
          {/* 3 Summary KPI Anchor Cards */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="zaimu-card p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Anggaran Senarai Aktif
                </p>
                <p className="mt-1 text-xl font-extrabold text-slate-900 zaimu-money">
                  {money(activeBudgetSen)}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {activeLists.length} senarai aktif · {completedLists.length} selesai
                </p>
              </div>
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                  <path d="M3 6h18" />
                </svg>
              </span>
            </div>

            <div className="zaimu-card p-4 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Status Item Aktif
                </p>
                <p className="mt-1 text-xl font-extrabold text-slate-900 zaimu-money">
                  {activeItemsReady} / {activeItemsTotal} item
                </p>
                <div className="mt-1.5 h-1.5 w-full max-w-[9rem] overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${activePct}%` }}
                  />
                </div>
              </div>
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="m9 11 3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
              </span>
            </div>

            <div className="rounded-2xl border border-blue-200/70 bg-gradient-to-br from-[#f0f6ff] to-[#e6f0ff] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-900/70">
                  Rujukan Harga Keluarga
                </p>
                <p className="mt-1 text-xl font-extrabold text-blue-950 zaimu-money">
                  {historyRefs.length} rekod
                </p>
                <p className="mt-0.5 text-xs text-blue-800/80">
                  Bandingan Lotus&apos;s, Mydin &amp; Watsons aktif
                </p>
              </div>
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80 text-blue-700">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <polyline points="23 18 13.5 8.5 8.5 13.5 1 6" />
                  <polyline points="17 18 23 18 23 12" />
                </svg>
              </span>
            </div>
          </section>

          {/* Compact Collapsible Action Drawer: Senarai Baharu */}
          <details className="zaimu-card p-4 sm:p-5">
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-sm font-bold text-slate-900">
              <span className="inline-flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#1e3a5f] text-white">
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <path d="M10 4v12M4 10h12" />
                  </svg>
                </span>
                Cipta Senarai Rancangan Baharu
              </span>
              <span className="text-xs font-medium text-blue-700">Buka borang</span>
            </summary>
            <CreateShoppingListForm today={today} />
          </details>

          {/* 12-Col Asymmetric Split: 8-Col Active Shopping Lists + 4-Col Price History Side Panel */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              {orderedLists.length === 0 ? (
                <div className="zaimu-card p-8 text-center space-y-2">
                  <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                      <path d="M3 6h18" />
                      <path d="M16 10a4 4 0 0 1-8 0" />
                    </svg>
                  </div>
                  <p className="text-sm font-bold text-slate-800">Belum ada senarai rancangan belian.</p>
                  <p className="text-xs text-slate-500">
                    Klik &ldquo;Cipta Senarai Rancangan Baharu&rdquo; di atas untuk mula merancang belian pasar raya atau farmasi.
                  </p>
                </div>
              ) : (
                orderedLists.map((l) => {
                  const rows = ((l.shopping_items ?? []) as ShoppingItemRow[])
                    .slice()
                    .sort((a, b) => a.created_at.localeCompare(b.created_at));
                  const readyCount = rows.filter((i) => i.checked && i.actual_sen !== null).length;
                  const ready = rows.length > 0 && readyCount === rows.length;
                  const total = rows.reduce((a, i) => a + Number(i.actual_sen ?? i.estimated_sen ?? 0), 0);
                  const missing = rows.filter((i) => i.actual_sen === null && i.estimated_sen === null).length;
                  const pct = rows.length > 0 ? Math.round((readyCount / rows.length) * 100) : 0;

                  return (
                    <article key={l.id} className="zaimu-card p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                l.transaction_id
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-blue-50 text-blue-700"
                              }`}
                            >
                              {l.transaction_id ? "Sudah dibeli" : `${readyCount}/${rows.length} sedia`}
                            </span>
                            {l.merchant && (
                              <span className="text-xs font-medium text-slate-500">{l.merchant}</span>
                            )}
                          </div>
                          <h2 className="mt-1.5 text-base font-extrabold text-slate-900">{l.name}</h2>
                          <p className="text-xs text-slate-500">Tarikh dirancang: {l.planned_on}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-lg font-extrabold text-slate-900 zaimu-money">{money(total)}</p>
                          <p className="text-[11px] text-slate-500">
                            {missing
                              ? `${missing} item tiada harga`
                              : l.transaction_id
                                ? "Masuk ke Perbelanjaan"
                                : "Anggaran / sebenar"}
                          </p>
                        </div>
                      </div>

                      {!l.transaction_id && rows.length > 0 && (
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#1e3a5f] to-blue-500 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}

                      {rows.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
                          Senarai ini masih kosong. Tambah barang pertama di bawah.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {rows.map((i) => (
                            <div
                              key={i.id}
                              className="py-3 first:pt-1 transition rounded-xl px-2 hover:bg-slate-50/80"
                            >
                              <div className="flex items-start justify-between gap-2 text-sm">
                                <div className="min-w-0">
                                  <p
                                    className={`font-bold ${
                                      i.checked && l.transaction_id
                                        ? "text-slate-500 line-through"
                                        : "text-slate-900"
                                    }`}
                                  >
                                    {i.checked ? "✓ " : ""}
                                    {i.name}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    {i.quantity} {i.unit}
                                  </p>
                                </div>
                                <p className="zaimu-money shrink-0 font-bold text-slate-900">
                                  {money(i.actual_sen ?? i.estimated_sen)}
                                </p>
                              </div>
                              {!l.transaction_id && (
                                <CheckShoppingItemForm
                                  listId={l.id}
                                  itemId={i.id}
                                  itemName={i.name}
                                  quantity={Number(i.quantity)}
                                  unit={i.unit}
                                  initialChecked={i.checked}
                                  initialActual={
                                    i.actual_sen === null ? "" : (Number(i.actual_sen) / 100).toFixed(2)
                                  }
                                  history={historyRefs}
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {!l.transaction_id && (
                        <div className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-2">
                          <details className="rounded-xl border border-blue-200/80 bg-blue-50/35 p-3">
                            <summary className="cursor-pointer text-xs font-bold text-blue-800">
                              + Tambah barang ke senarai
                            </summary>
                            <AddShoppingItemForm listId={l.id} history={historyRefs} />
                          </details>

                          <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                            <summary className="cursor-pointer text-xs font-bold text-[#1e3a5f]">
                              Checkout keseluruhan senarai
                            </summary>
                            {ready ? (
                              <CheckoutShoppingListForm
                                listId={l.id}
                                revision={l.revision}
                                today={today}
                                totalLabel={money(total)}
                              />
                            ) : (
                              <p className="mt-2 text-xs text-slate-600">
                                Tandakan semua barang sebagai sedia dan masukkan harga sebenar dahulu.
                              </p>
                            )}
                          </details>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            {/* Right 4-Col Sticky Side Panel: Sejarah Harga Keluarga */}
            <aside className="zaimu-card p-4 sm:p-5 lg:col-span-4 lg:sticky lg:top-20 h-fit space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">Sejarah Harga Keluarga</h2>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                  {historyRefs.length} rekod
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Harga seunit terakhir direkodkan — dibandingkan secara automatik semasa anda menaip harga barang.
              </p>

              {(prices?.data ?? []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center text-xs text-slate-500">
                  Belum ada sejarah harga keluarga. Rekod akan terkumpul selepas anda checkout senarai belian.
                </div>
              ) : (
                <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                  {(prices?.data ?? []).slice(0, 25).map((i) => (
                    <div
                      key={i.id}
                      className="rounded-xl border border-slate-100 bg-slate-50/75 p-3 transition hover:border-blue-200 hover:bg-blue-50/35"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900">{i.name}</p>
                        <p className="shrink-0 text-xs font-extrabold text-blue-800 zaimu-money">
                          {money(i.unit_price_sen)} / {i.normalized_unit}
                        </p>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {i.merchant} · {i.occurred_on} · {i.quantity} {i.unit}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </aside>
          </section>
        </>
      )}
    </main>
  );
}
