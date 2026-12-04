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
const box = "zaimu-card p-5";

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
          .order("planned_on")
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

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Rancangan Perbelanjaan"
        subtitle="Senarai semak barangan dapur & penjagaan diri dengan perbandingan harga secara langsung"
      />
      <p className="rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-xs leading-relaxed text-slate-700">
        Taip harga semasa untuk lihat perbezaan % &amp; jumlah jimat berbanding rujukan pasaran dan sejarah belian lepas. Bayaran hanya masuk ke <strong>Perbelanjaan</strong> selepas anda sahkan checkout.
      </p>
      {params.status && (
        <p role="status" className={box + " text-sm"}>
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
          <details className={box}>
            <summary className="cursor-pointer font-bold">+ Senarai rancangan baharu</summary>
            <CreateShoppingListForm today={today} />
          </details>

          {(lists?.data ?? []).map((l) => {
            const rows = (l.shopping_items ?? [])
              .slice()
              .sort((a: { created_at: string }, b: { created_at: string }) =>
                a.created_at.localeCompare(b.created_at),
              ) as {
              id: string;
              name: string;
              quantity: number;
              unit: string;
              checked: boolean;
              actual_sen: number | null;
              estimated_sen: number | null;
              created_at: string;
            }[];
            const readyCount = rows.filter((i) => i.checked && i.actual_sen !== null).length;
            const ready = rows.length > 0 && readyCount === rows.length;
            const total = rows.reduce((a, i) => a + Number(i.actual_sen ?? i.estimated_sen ?? 0), 0);
            const missing = rows.filter((i) => i.actual_sen === null && i.estimated_sen === null).length;
            const pct = rows.length > 0 ? Math.round((readyCount / rows.length) * 100) : 0;

            return (
              <section key={l.id} className={box + " space-y-4"}>
                <div className="zaimu-row">
                  <div>
                    <h2 className="font-bold">{l.name}</h2>
                    <p className="text-xs text-slate-600">
                      {l.planned_on} · {l.transaction_id ? "Sudah dibeli" : `${readyCount}/${rows.length} barang sedia`}
                      {l.merchant ? " · " + l.merchant : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <b className="zaimu-money">{money(total)}</b>
                    <p className="text-xs text-slate-600">
                      {missing
                        ? `${missing} barang tiada harga`
                        : l.transaction_id
                          ? "Dibayar"
                          : "Anggaran / harga sebenar"}
                    </p>
                  </div>
                </div>

                {!l.transaction_id && rows.length > 0 && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}

                {rows.map((i) => (
                  <div key={i.id} className="border-t border-slate-100 pt-3">
                    <div className="zaimu-row text-sm">
                      <div>
                        <b>
                          {i.checked ? "✓ " : ""}
                          {i.name}
                        </b>
                        <p className="text-xs text-slate-600">
                          {i.quantity} {i.unit}
                        </p>
                      </div>
                      <p className="zaimu-money">{money(i.actual_sen ?? i.estimated_sen)}</p>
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

                {!l.transaction_id && (
                  <>
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold text-blue-700">
                        + Tambah barang
                      </summary>
                      <AddShoppingItemForm listId={l.id} history={historyRefs} />
                    </details>
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold text-blue-700">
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
                        <p className="mt-2 text-sm text-slate-600">
                          Tandakan semua barang sebagai sedia dan masukkan harga sebenar dahulu.
                        </p>
                      )}
                    </details>
                  </>
                )}
              </section>
            );
          })}

          <section className={box}>
            <h2 className="font-bold">Sejarah Harga Keluarga</h2>
            <p className="text-xs text-slate-600">
              100 rekod terkini maksimum. Harga seunit digunakan secara automatik untuk perbandingan semasa anda menaip.
            </p>
            {(prices?.data ?? []).map((i) => (
              <div
                key={i.id}
                className="mt-3 zaimu-row border-t border-slate-100 pt-3 text-sm"
              >
                <div>
                  <b>{i.name}</b>
                  <p className="text-xs text-slate-600">
                    {i.merchant} · {i.occurred_on} · {i.quantity} {i.unit}
                  </p>
                </div>
                <p className="zaimu-money">
                  {money(i.unit_price_sen)} / {i.normalized_unit}
                </p>
              </div>
            ))}
          </section>
        </>
      )}
    </main>
  );
}
