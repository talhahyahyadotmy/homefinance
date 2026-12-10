"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { uatContext } from "../../../lib/uat-context";
import {
  errInvalid,
  isUuid,
  mapRpcError,
  okSaved,
  validateTextLength,
  type ActionState,
} from "../../../lib/action-state";

function revalidateAll() {
  revalidatePath("/dashboard/categories");
  revalidatePath("/dashboard/transactions");
  revalidatePath("/dashboard/bills");
  revalidatePath("/dashboard/reports");
}

export async function addCategoryManageState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    if (!sandbox) return errInvalid({}, "Ruang keluarga tidak ditemui.");
    const name = validateTextLength(form.get("name"), 1, 60);
    if (!name) return errInvalid({ name: "Nama kategori wajib diisi (1–60 aksara)." }, "Masukkan nama kategori yang sah.");

    const { data, error } = await db.rpc("uat_create_category", {
      p_household: sandbox.id,
      p_name: name,
    });
    if (error) return mapRpcError(error);

    revalidateAll();
    return okSaved(String(data ?? name), `Kategori "${name}" telah ditambah.`);
  } catch (err) {
    unstable_rethrow(err);
    return errInvalid({}, "Gagal menambah kategori.");
  }
}

export async function renameCategoryState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    if (!sandbox) return errInvalid({}, "Ruang keluarga tidak ditemui.");
    const categoryId = form.get("category_id");
    const name = validateTextLength(form.get("name"), 1, 60);
    if (!isUuid(categoryId)) return errInvalid({}, "ID kategori tidak sah.");
    if (!name) return errInvalid({ name: "Nama kategori wajib diisi (1–60 aksara)." }, "Masukkan nama kategori yang sah.");

    const { error } = await db.rpc("uat_rename_category", {
      p_household: sandbox.id,
      p_category_id: categoryId,
      p_new_name: name,
    });
    if (error) {
      if (error.code === "23505") {
        return errInvalid({ name: "Nama kategori ini sudah wujud." }, "Nama kategori tersebut sudah wujud.");
      }
      return mapRpcError(error);
    }

    revalidateAll();
    return okSaved(categoryId, `Kategori dikemaskini kepada "${name}".`);
  } catch (err) {
    unstable_rethrow(err);
    return errInvalid({}, "Gagal mengemaskini nama kategori.");
  }
}

export async function deleteCategoryState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    if (!sandbox) return errInvalid({}, "Ruang keluarga tidak ditemui.");
    const categoryId = form.get("category_id");
    if (!isUuid(categoryId)) return errInvalid({}, "ID kategori tidak sah.");

    const { error } = await db.rpc("uat_delete_category", {
      p_household: sandbox.id,
      p_category_id: categoryId,
    });
    if (error) return mapRpcError(error);

    revalidateAll();
    return okSaved(categoryId, "Kategori telah dipadam daripada senarai.");
  } catch (err) {
    unstable_rethrow(err);
    return errInvalid({}, "Gagal memadam kategori.");
  }
}
