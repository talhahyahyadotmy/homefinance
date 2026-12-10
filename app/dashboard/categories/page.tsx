import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import { CategoriesWorkspace, type ManagedCategory } from "./categories-workspace";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function CategoriesPage() {
  const { db, sandbox } = await uatContext();

  if (!sandbox) {
    return (
      <main className="zaimu-module">
        <ModuleHeader
          title="Urus Kategori"
          back="/dashboard/more"
          backLabel="Kembali ke Lagi"
          subtitle="Tambah, sunting nama, atau padam kategori perbelanjaan keluarga"
        />
        <SandboxEmpty />
      </main>
    );
  }

  await db.rpc("uat_ensure_family_categories", { p_household: sandbox.id });

  const [catsRes, txRes] = await Promise.all([
    db
      .from("categories")
      .select("id,name")
      .eq("household_id", sandbox.id)
      .is("archived_at", null)
      .order("name", { ascending: true }),
    db
      .from("transactions")
      .select("category_id")
      .eq("household_id", sandbox.id)
      .is("deleted_at", null)
      .not("category_id", "is", null),
  ]);

  const usageMap = new Map<string, number>();
  for (const t of txRes.data ?? []) {
    const cid = String(t.category_id);
    usageMap.set(cid, (usageMap.get(cid) ?? 0) + 1);
  }

  const categories: ManagedCategory[] = (catsRes.data ?? [])
    .filter((c) => String(c.name) !== "UAT only")
    .map((c) => ({
      id: String(c.id),
      name: String(c.name),
      usageCount: usageMap.get(String(c.id)) ?? 0,
    }));

  return (
    <main className="zaimu-module pb-6">
      <ModuleHeader
        title="Urus Kategori"
        back="/dashboard/more"
        backLabel="Kembali ke Lagi"
        subtitle="Tambah, sunting nama, atau padam kategori perbelanjaan keluarga"
      />
      <CategoriesWorkspace categories={categories} />
    </main>
  );
}
