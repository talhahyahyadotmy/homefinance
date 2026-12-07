"use server";

import { redirect, unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { mapRpcError, type ActionErrorCode, type ActionState } from "../../../lib/action-state";
import { uatContext } from "../../../lib/uat-context";
import { notifyPartnerActivityPush, notifyPartnerPaymentPush } from "../../../lib/partner-notify";

const fail = (code: ActionErrorCode, message: string): ActionState => ({
  ok: false,
  code,
  message,
  retryable: code === "unavailable" || code === "unknown",
});
const okSaved = (message: string): ActionState => ({
  ok: true,
  code: "saved",
  requestId: "",
  message,
});

const path = "/dashboard/shopping";
const uuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);

function sen(v: FormDataEntryValue | null) {
  if (v === "" || v === null) return null;
  if (typeof v !== "string" || !/^\d{1,7}(\.\d{1,2})?$/.test(v.trim())) return undefined;
  const [w, f = ""] = v.trim().split(".");
  return Number(w) * 100 + Number(f.padEnd(2, "0"));
}

function date(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function revalidateShopping() {
  revalidatePath(path);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/calendar");
  revalidatePath("/dashboard/notifications");
}

function finish(status: string): never {
  revalidateShopping();
  redirect(path + "?status=" + status);
}

async function runShoppingCore(form: FormData): Promise<ActionState> {
  const { db, user, sandbox } = await uatContext();
  const action = form.get("operation");
  const list = form.get("list");
  if (!sandbox || !uuid(list)) {
    return fail("invalid", "Senarai belian tidak sah.");
  }

  let payload: Record<string, unknown> = {};
  if (action === "create_list") {
    const name = form.get("name");
    const d = form.get("date");
    if (typeof name !== "string" || !name.trim() || name.length > 120 || !date(d)) {
      return fail("invalid", "Semak nama senarai dan tarikh dirancang.");
    }
    payload = { name: name.trim(), date: d };
  } else if (action === "add_item") {
    const item = form.get("item");
    const name = form.get("name");
    const q = form.get("quantity");
    const unit = form.get("unit");
    const estimate = sen(form.get("estimate"));
    if (
      !uuid(item) ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 120 ||
      typeof q !== "string" ||
      !/^\d{1,7}(\.\d{1,3})?$/.test(q.trim()) ||
      Number(q) <= 0 ||
      Number(q) > 1000000 ||
      typeof unit !== "string" ||
      !["unit", "kg", "g", "l", "ml"].includes(unit) ||
      estimate === undefined
    ) {
      return fail("invalid", "Semak nama barang, kuantiti, unit dan anggaran harga.");
    }
    payload = { item, name: name.trim(), quantity: Number(q), unit, estimated_sen: estimate };
  } else if (action === "check_item") {
    const item = form.get("item");
    const actual = sen(form.get("actual"));
    const checked = form.get("checked") === "on";
    if (!uuid(item) || actual === undefined) {
      return fail("invalid", "Masukkan harga sebenar yang sah (cth: 12.50).");
    }
    payload = { item, actual_sen: actual, checked };
  } else if (action === "checkout") {
    const request = form.get("request");
    const d = form.get("date");
    const merchant = form.get("merchant");
    const personal = sen(form.get("personal"));
    const revision = form.get("revision");
    if (
      !uuid(request) ||
      !date(d) ||
      typeof merchant !== "string" ||
      !merchant.trim() ||
      merchant.length > 120 ||
      personal === null ||
      personal === undefined ||
      typeof revision !== "string" ||
      !/^\d{1,15}$/.test(revision)
    ) {
      return fail("invalid", "Semak nama kedai, tarikh belian dan amaun dana peribadi.");
    }
    payload = { request, date: d, merchant: merchant.trim(), personal_sen: personal, revision };
  } else if (action === "delete_item" || action === "delete_list") {
    const target = action === "delete_item" ? form.get("item") : list;
    if (!uuid(target)) return fail("invalid", "Rekod belian tidak sah.");
    const { error: delError } = await db.rpc("shopping_delete_uat", {
      p_household: sandbox.id,
      p_kind: action === "delete_item" ? "item" : "list",
      p_id: target,
    });
    if (delError) return mapRpcError(delError);
    revalidateShopping();
    return okSaved(action === "delete_item" ? "Item dibuang daripada senarai." : "Senarai belian dibuang.");
  } else {
    return fail("invalid", "Operasi belian tidak dikenali.");
  }

  const { data: txId, error } = await db.rpc("shopping_uat", {
    p_household: sandbox.id,
    p_action: action,
    p_list: list,
    p_payload: payload,
  });

  if (error) {
    return mapRpcError(error);
  }

  if (action === "create_list") {
    const { data: prof } = await db
      .from("profiles")
      .select("display_name")
      .eq("user_id", user.id)
      .maybeSingle();
    const actor = prof?.display_name?.trim() || "Pasangan anda";
    const listName = String(payload.name ?? "Senarai baharu").trim();
    const plannedDate = String(payload.date ?? "").trim();
    await notifyPartnerActivityPush(db, sandbox.id, {
      title: "Zaimu · Senarai Pembelian Baharu",
      body: plannedDate
        ? `${actor} cipta senarai pembelian "${listName}" (${plannedDate}).`
        : `${actor} cipta senarai pembelian "${listName}".`,
      url: "/dashboard/shopping",
      tagPrefix: "zaimu-shopping-list",
    });
  } else if (action === "checkout" && txId) {
    const rawCategory = form.get("category_id");
    if (uuid(rawCategory)) {
      await db.rpc("uat_set_transaction_category", {
        p_household: sandbox.id,
        p_transaction: String(txId),
        p_category: rawCategory,
      });
    }
    const rawCreditDebtId = form.get("credit_debt_id");
    if (uuid(rawCreditDebtId)) {
      const { error: creditErr } = await db.rpc("uat_link_transaction_credit_debt", {
        p_household: sandbox.id,
        p_transaction: String(txId),
        p_debt_id: rawCreditDebtId,
      });
      if (creditErr) {
        return mapRpcError(creditErr);
      }
      revalidatePath("/dashboard/debts");
    }
    const [{ data: prof }, { data: tx }] = await Promise.all([
      db.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
      db.from("transactions").select("description,amount_sen").eq("id", txId).maybeSingle(),
    ]);
    if (tx && Number(tx.amount_sen) > 0) {
      await notifyPartnerPaymentPush(db, sandbox.id, {
        actorName: prof?.display_name,
        description: tx.description || `Belian di ${String(payload.merchant ?? "kedai")}`,
        amountSen: Number(tx.amount_sen),
        categoryLabel: "Checkout Belian",
      });
    }
  }

  revalidateShopping();

  if (action === "create_list") return okSaved("Senarai belian baharu dicipta & pasangan dimaklumkan.");
  if (action === "add_item") return okSaved("Barang ditambah ke senarai.");
  if (action === "check_item") return okSaved("Item dikemas kini.");
  return okSaved("Checkout berjaya disimpan & pasangan dimaklumkan.");
}

export async function shoppingAction(form: FormData) {
  const res = await runShoppingCore(form);
  finish(res.ok ? "saved" : res.code === "invalid" ? "invalid" : "error");
}

export async function shoppingActionState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    return await runShoppingCore(form);
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Operasi belian tidak dapat diselesaikan. Cuba semula.");
  }
}
