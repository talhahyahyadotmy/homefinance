"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isIsoDate, isUuid, parseMyrToSen, validateTextLength } from "../../../lib/action-state";
import { uatContext } from "../../../lib/uat-context";
import { notifyPartnerPaymentPush } from "../../../lib/partner-notify";

function optionalSen(v: FormDataEntryValue | null) {
  if (v === null) return 0;
  if (typeof v !== "string") return null;
  if (v.trim() === "") return 0;
  return parseMyrToSen(v, 7);
}

function finish(status: string): never {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/transactions");
  revalidatePath("/dashboard/notifications");
  redirect("/dashboard/transactions?status=" + status);
}

export async function manageTransaction(form: FormData) {
  const { db, user, member, sandbox } = await uatContext();
  const id = form.get("id");
  const operation = form.get("operation");
  if (
    !sandbox ||
    !isUuid(id) ||
    typeof operation !== "string" ||
    !["create", "edit", "soft_delete", "restore"].includes(operation)
  ) {
    finish("invalid");
  }
  if(operation==="restore"&&member.role!=="admin")finish("error");
  let payload: Record<string, unknown> = {};
  if (operation === "create" || operation === "edit") {
    const description = validateTextLength(form.get("description"), 1, 240);
    const kind = form.get("kind");
    const date = form.get("date");
    const amount = parseMyrToSen(form.get("amount"), 7);
    const personal = parseMyrToSen(form.get("personal"), 7);
    const external = optionalSen(form.get("external"));
    const revision = form.get("revision");
    if (
      description === null ||
      (kind !== "expense" && kind !== "income") ||
      !isIsoDate(date) ||
      amount === null ||
      amount <= 0 ||
      personal === null ||
      external === null ||
      personal + external > amount ||
      (kind === "income" && (personal !== 0 || external !== 0)) ||
      (operation === "edit" && (typeof revision !== "string" || !/^\d{1,15}$/.test(revision)))
    ) {
      finish("invalid");
    }
    payload = {
      description,
      kind,
      date,
      amount_sen: amount,
      personal_sen: personal,
      external_sen: external,
      revision,
    };
  }
  const { error } = await db.rpc("manual_uat_transaction", {
    p_household: sandbox.id,
    p_id: id,
    p_action: operation,
    p_payload: payload,
  });
  if (!error && operation === "create" && payload.kind === "expense" && typeof payload.amount_sen === "number") {
    const { data: prof } = await db.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle();
    await notifyPartnerPaymentPush(db, sandbox.id, {
      actorName: prof?.display_name,
      description: String(payload.description ?? "perbelanjaan"),
      amountSen: payload.amount_sen,
      categoryLabel: "Perbelanjaan Baharu",
    });
  }
  finish(error ? "error" : "saved");
}

export async function manageLinkedTransaction(form: FormData) {
  const { db, member, sandbox } = await uatContext();
  const id = form.get("id");
  const operation = form.get("operation");
  if (
    !sandbox ||
    !isUuid(id) ||
    (operation !== "soft_delete" && operation !== "restore")
  ) {
    finish("invalid");
  }
  if (operation === "restore" && member.role !== "admin") finish("error");
  const { error } = await db.rpc("manage_uat_linked_transaction", {
    p_household: sandbox.id,
    p_transaction: id,
    p_action: operation,
  });
  finish(error ? "error" : "saved");
}

export async function recordTransfer(form: FormData) {
  const { db, sandbox } = await uatContext();
  const request = form.get("request");
  const kind = form.get("kind");
  const date = form.get("date");
  const amount = parseMyrToSen(form.get("amount"), 7);
  const description = validateTextLength(form.get("description"), 1, 240);
  if (
    !sandbox ||
    !isUuid(request) ||
    (kind !== "transfer" && kind !== "savings") ||
    !isIsoDate(date) ||
    amount === null ||
    amount <= 0 ||
    description === null
  ) {
    finish("invalid");
  }
  const { error } = await db.rpc("record_uat_transfer", {
    p_household: sandbox.id,
    p_request: request,
    p_kind: kind,
    p_date: date,
    p_amount_sen: amount,
    p_description: description,
  });
  finish(error ? "error" : "saved");
}

import { unstable_rethrow } from "next/navigation";
import { mapRpcError, type ActionErrorCode, type ActionState } from "../../../lib/action-state";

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

function revalidateTxAll() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/transactions");
  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard/reports");
}

export async function manageTransactionState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, user, member, sandbox } = await uatContext();
    const id = form.get("id");
    const operation = form.get("operation");
    if (
      !sandbox ||
      !isUuid(id) ||
      typeof operation !== "string" ||
      !["create", "edit", "soft_delete", "restore"].includes(operation)
    ) {
      return fail("invalid", "Permintaan transaksi tidak sah.");
    }
    if (operation === "restore" && member.role !== "admin") {
      return fail("denied", "Hanya Admin boleh memulihkan rekod dipadam.");
    }
    let payload: Record<string, unknown> = {};
    if (operation === "create" || operation === "edit") {
      const description = validateTextLength(form.get("description"), 1, 240);
      const kind = form.get("kind");
      const date = form.get("date");
      const amount = parseMyrToSen(form.get("amount"), 7);
      const personal = parseMyrToSen(form.get("personal"), 7);
      const external = optionalSen(form.get("external"));
      const revision = form.get("revision");
      if (
        description === null ||
        (kind !== "expense" && kind !== "income") ||
        !isIsoDate(date) ||
        amount === null ||
        amount <= 0 ||
        personal === null ||
        external === null ||
        personal + external > amount ||
        (kind === "income" && (personal !== 0 || external !== 0)) ||
        (operation === "edit" && (typeof revision !== "string" || !/^\d{1,15}$/.test(revision)))
      ) {
        return fail("invalid", "Semak butiran, amaun, tarikh dan pecahan sumber dana.");
      }
      payload = {
        description,
        kind,
        date,
        amount_sen: amount,
        personal_sen: personal,
        external_sen: external,
        revision,
      };
    }
    const { data: savedTxId, error } = await db.rpc("manual_uat_transaction", {
      p_household: sandbox.id,
      p_id: id,
      p_action: operation,
      p_payload: payload,
    });
    if (error) return mapRpcError(error);

    const rawCategory = form.get("category_id");
    const targetTxId = typeof savedTxId === "string" && isUuid(savedTxId) ? savedTxId : id;
    if ((operation === "create" || operation === "edit") && isUuid(rawCategory)) {
      await db.rpc("uat_set_transaction_category", {
        p_household: sandbox.id,
        p_transaction: targetTxId,
        p_category: rawCategory,
      });
    }

    const rawCreditDebtId = form.get("credit_debt_id");
    if (operation === "create" && payload.kind === "expense" && isUuid(rawCreditDebtId)) {
      const { error: creditErr } = await db.rpc("uat_link_transaction_credit_debt", {
        p_household: sandbox.id,
        p_transaction: targetTxId,
        p_debt_id: rawCreditDebtId,
      });
      if (creditErr) return mapRpcError(creditErr);
      revalidatePath("/dashboard/debts");
    }

    if (operation === "create" && payload.kind === "expense" && typeof payload.amount_sen === "number") {
      const { data: prof } = await db
        .from("profiles")
        .select("display_name")
        .eq("user_id", user.id)
        .maybeSingle();
      await notifyPartnerPaymentPush(db, sandbox.id, {
        actorName: prof?.display_name,
        description: String(payload.description ?? "perbelanjaan"),
        amountSen: payload.amount_sen,
        categoryLabel: isUuid(rawCreditDebtId) ? "Perbelanjaan PayLater / Kredit" : "Perbelanjaan Baharu",
      });
    }
    revalidateTxAll();
    if (operation === "soft_delete" || operation === "restore") {
      revalidatePath("/dashboard/debts");
    }
    if (operation === "create") return okSaved("Perbelanjaan baharu berjaya direkodkan.");
    if (operation === "edit") return okSaved("Perubahan rekod disimpan.");
    if (operation === "soft_delete") return okSaved("Rekod dipindahkan ke Tong Kitar Semula.");
    return okSaved("Rekod berjaya dipulihkan.");
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Operasi tidak dapat diselesaikan. Cuba semula.");
  }
}

export async function createCategoryState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    const name = validateTextLength(form.get("name"), 1, 60);
    if (!sandbox || name === null) {
      return fail("invalid", "Masukkan nama kategori yang sah (1–60 aksara).");
    }
    const { error } = await db.rpc("uat_create_category", {
      p_household: sandbox.id,
      p_name: name,
    });
    if (error) return mapRpcError(error);
    revalidateTxAll();
    return okSaved(`Kategori "${name}" telah ditambah.`);
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Gagal menambah kategori baharu.");
  }
}

export async function recordTransferState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    const request = form.get("request");
    const kind = form.get("kind");
    const date = form.get("date");
    const amount = parseMyrToSen(form.get("amount"), 7);
    const description = validateTextLength(form.get("description"), 1, 240);
    if (
      !sandbox ||
      !isUuid(request) ||
      (kind !== "transfer" && kind !== "savings") ||
      !isIsoDate(date) ||
      amount === null ||
      amount <= 0 ||
      description === null
    ) {
      return fail("invalid", "Semak jenis pindahan, butiran, amaun dan tarikh.");
    }
    const { error } = await db.rpc("record_uat_transfer", {
      p_household: sandbox.id,
      p_request: request,
      p_kind: kind,
      p_date: date,
      p_amount_sen: amount,
      p_description: description,
    });
    if (error) return mapRpcError(error);
    revalidateTxAll();
    return okSaved("Pindahan / simpanan dalaman berjaya direkodkan.");
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Gagal merekodkan pindahan. Cuba semula.");
  }
}

function cleanMyrDraft(v: FormDataEntryValue | null): FormDataEntryValue | null {
  return typeof v === "string" ? v.replace(/,/g, "").trim() : v;
}

export async function confirmExpenseDraftState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, user, sandbox } = await uatContext();
    const draftId = form.get("draft_id");
    const description = validateTextLength(form.get("description"), 1, 240);
    const date = form.get("date");
    const amount = parseMyrToSen(cleanMyrDraft(form.get("amount")), 7);
    const personal = optionalSen(cleanMyrDraft(form.get("personal")));
    const rawCategory = form.get("category_id");

    if (
      !sandbox ||
      !isUuid(draftId) ||
      description === null ||
      !isIsoDate(date) ||
      amount === null ||
      amount <= 0 ||
      personal === null ||
      personal > amount
    ) {
      return fail("invalid", "Semak butiran, amaun dan tarikh draf perbelanjaan.");
    }

    const txId = crypto.randomUUID();
    const { data: savedTxId, error: txErr } = await db.rpc("manual_uat_transaction", {
      p_household: sandbox.id,
      p_id: txId,
      p_action: "create",
      p_payload: {
        description,
        kind: "expense",
        date,
        amount_sen: amount,
        personal_sen: personal,
        external_sen: 0,
      },
    });
    if (txErr) return mapRpcError(txErr);

    const targetTxId = typeof savedTxId === "string" && isUuid(savedTxId) ? savedTxId : txId;

    if (isUuid(rawCategory)) {
      await db.rpc("uat_set_transaction_category", {
        p_household: sandbox.id,
        p_transaction: targetTxId,
        p_category: rawCategory,
      });
    }

    const { error: resErr } = await db.rpc("uat_resolve_expense_draft", {
      p_household: sandbox.id,
      p_draft_id: draftId,
      p_status: "confirmed",
      p_transaction_id: targetTxId,
    });
    if (resErr) return mapRpcError(resErr);

    const { data: prof } = await db
      .from("profiles")
      .select("display_name")
      .eq("user_id", user.id)
      .maybeSingle();
    await notifyPartnerPaymentPush(db, sandbox.id, {
      actorName: prof?.display_name,
      description,
      amountSen: amount,
      categoryLabel: "Perbelanjaan Disahkan",
    });

    revalidateTxAll();
    return okSaved("Draf disahkan & direkodkan ke dalam Perbelanjaan.");
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Gagal mengesahkan draf perbelanjaan. Cuba semula.");
  }
}

export async function dismissExpenseDraftState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    const draftId = form.get("draft_id");
    if (!sandbox || !isUuid(draftId)) {
      return fail("invalid", "Draf perbelanjaan tidak sah.");
    }
    const { error } = await db.rpc("uat_resolve_expense_draft", {
      p_household: sandbox.id,
      p_draft_id: draftId,
      p_status: "dismissed",
      p_transaction_id: null,
    });
    if (error) return mapRpcError(error);
    revalidateTxAll();
    return okSaved("Draf dibuang daripada peti masuk.");
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Gagal membuang draf. Cuba semula.");
  }
}

