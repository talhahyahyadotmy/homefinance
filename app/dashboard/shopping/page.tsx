import { HeaderActionDrawer } from "../header-action-drawer";
import { SandboxEmpty } from "../module-ui";
import { fetchHouseholdActors } from "../../../lib/household-actors";
import type { PriceHistoryRef } from "../../../lib/malaysia-catalog";
import { uatContext } from "../../../lib/uat-context";
import { CreateShoppingListForm } from "./shopping-forms";
import {
  ShoppingWorkspace,
  type ShoppingItemData,
  type ShoppingListData,
} from "./shopping-workspace";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function Shopping({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { db, sandbox, user } = await uatContext();
  const params = await searchParams;
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const [lists, prices, actors, catRes, creditDebtRes] = sandbox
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
        fetchHouseholdActors(db, user.id),
        db
          .from("categories")
          .select("id,name")
          .eq("household_id", sandbox.id)
          .is("archived_at", null)
          .neq("name", "UAT only")
          .order("name"),
        db
          .from("debt_accounts")
          .select("id,name,debt_category")
          .eq("household_id", sandbox.id)
          .eq("direction", "payable")
          .in("debt_category", ["credit_card", "paylater"])
          .order("name"),
      ])
    : [null, null, [], null, null];

  const categories = (catRes?.data ?? []).map((c) => ({
    id: String(c.id),
    name: String(c.name),
  }));
  const creditCards = (creditDebtRes?.data ?? []).map((d) => ({
    id: String(d.id),
    name: String(d.name),
    category: String(d.debt_category ?? "paylater"),
  }));

  const failed = lists?.error || prices?.error || (lists && lists.count !== lists.data?.length);

  const historyRefs: PriceHistoryRef[] = (prices?.data ?? []).map((p) => ({
    item_id: p.id ? String(p.id) : undefined,
    name: String(p.name ?? ""),
    merchant: String(p.merchant ?? ""),
    occurred_on: String(p.occurred_on ?? ""),
    unit_price_sen: Number(p.unit_price_sen ?? 0),
    normalized_unit: String(p.normalized_unit ?? "unit"),
  }));

  const rawLists = lists?.data ?? [];
  const activeLists = rawLists.filter((l) => !l.transaction_id);
  const completedLists = rawLists.filter((l) => Boolean(l.transaction_id));
  const orderedLists: ShoppingListData[] = [...activeLists, ...completedLists].map((l) => {
    const rawItems = (
      Array.isArray(l.shopping_items) ? l.shopping_items : []
    ) as Array<Record<string, unknown>>;
    const items: ShoppingItemData[] = rawItems
      .slice()
      .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")))
      .map((i) => ({
        id: String(i.id),
        name: String(i.name ?? ""),
        quantity: Number(i.quantity ?? 1),
        unit: String(i.unit ?? "unit"),
        checked: Boolean(i.checked),
        actual_sen: i.actual_sen === null || i.actual_sen === undefined ? null : Number(i.actual_sen),
        estimated_sen:
          i.estimated_sen === null || i.estimated_sen === undefined ? null : Number(i.estimated_sen),
        created_at: String(i.created_at ?? ""),
        created_by: i.created_by ? String(i.created_by) : null,
      }));
    return {
      id: String(l.id),
      name: String(l.name ?? ""),
      planned_on: String(l.planned_on ?? ""),
      merchant: l.merchant ? String(l.merchant) : null,
      transaction_id: l.transaction_id ? String(l.transaction_id) : null,
      revision: l.revision ?? 0,
      created_by: l.created_by ? String(l.created_by) : null,
      items,
    };
  });

  return (
    <main className="zaimu-module">
      <HeaderActionDrawer
        eyebrow="Senarai & Pantau Harga"
        title="Rancangan Perbelanjaan"
        subtitle="Rancang belian dapur & keperluan asas dengan bandingan harga rujukan secara langsung."
        actionLabel="Senarai Baharu"
        drawerTitle="Cipta Senarai Belian Baharu"
        drawerHint="Bayaran hanya masuk ke Perbelanjaan selepas anda sahkan checkout."
      >
        <CreateShoppingListForm today={today} />
      </HeaderActionDrawer>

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
        <ShoppingWorkspace
          lists={orderedLists}
          historyRefs={historyRefs}
          actors={actors}
          categories={categories}
          creditCards={creditCards}
          today={today}
        />
      )}
    </main>
  );
}
