"use server";
import { redirect, unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uatContext } from "../../../lib/uat-context";
import {
  errInvalid,
  isIsoDate,
  isUuid,
  mapRpcError,
  okSaved,
  parseMyrToSen,
  validateTextLength,
  type ActionState,
} from "../../../lib/action-state";

const path = "/dashboard/debts";
const MAX_DEBT_SEN = 1_000_000_000_000;
const DEBT_CATEGORIES = new Set(["home", "vehicle", "education", "credit_card", "paylater", "personal", "other"]);

const uuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);

function cleanMyr(v: FormDataEntryValue | null): FormDataEntryValue | null {
  if (typeof v !== "string") return v;
  return v.trim().replace(/,/g, "");
}

function sen(v: FormDataEntryValue | null) {
  const cleaned = cleanMyr(v);
  if (typeof cleaned !== "string" || !/^\d{1,10}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [w, f = ""] = cleaned.split(".");
  return Number(w) * 100 + Number(f.padEnd(2, "0"));
}

function optSen(v: FormDataEntryValue | null): { valid: boolean; value: number | null } {
  const cleaned = cleanMyr(v);
  if (cleaned === null || (typeof cleaned === "string" && cleaned === "")) {
    return { valid: true, value: null };
  }
  const parsed = parseMyrToSen(cleaned);
  if (parsed === null || parsed > MAX_DEBT_SEN) {
    return { valid: false, value: null };
  }
  return { valid: true, value: parsed };
}

function parseOwner(raw: FormDataEntryValue | null): {
  valid: boolean;
  scope: "joint" | "member";
  userId: string | null;
} {
  if (raw === null || raw === "" || raw === "joint") {
    return { valid: true, scope: "joint", userId: null };
  }
  if (typeof raw === "string" && raw.startsWith("member:")) {
    const uid = raw.slice("member:".length);
    if (isUuid(uid)) {
      return { valid: true, scope: "member", userId: uid };
    }
  }
  return { valid: false, scope: "joint", userId: null };
}

function parseCategory(raw: FormDataEntryValue | null): {
  valid: boolean;
  value: string | null;
} {
  if (raw === null || (typeof raw === "string" && raw.trim() === "")) {
    return { valid: true, value: null };
  }
  if (typeof raw === "string" && DEBT_CATEGORIES.has(raw.trim())) {
    return { valid: true, value: raw.trim() };
  }
  return { valid: false, value: null };
}

function parseDueDay(raw: FormDataEntryValue | null): {
  valid: boolean;
  value: number | null;
} {
  if (raw === null || (typeof raw === "string" && raw.trim() === "")) {
    return { valid: true, value: null };
  }
  if (typeof raw === "string" && /^\d{1,2}$/.test(raw.trim())) {
    const n = Number(raw.trim());
    if (n >= 1 && n <= 31) return { valid: true, value: n };
  }
  return { valid: false, value: null };
}

function date(v: FormDataEntryValue | null): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function finish(status: string): never {
  revalidatePath(path);
  redirect(path + "?status=" + status);
}

function todayMyt(): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function createDebt(form: FormData) {
  const { db, sandbox } = await uatContext();
  const request = form.get("request");
  const name = form.get("name");
  const direction = form.get("direction");
  const principal = sen(form.get("principal"));
  const opening = form.get("opening");
  const monthly = optSen(form.get("monthly"));
  const owner = parseOwner(form.get("owner"));
  const category = parseCategory(form.get("category"));
  const lenderRaw = form.get("lender");
  const lender =
    typeof lenderRaw === "string" && lenderRaw.trim() ? lenderRaw.trim().slice(0, 120) : null;
  const dueDay = parseDueDay(form.get("due_day"));

  if (
    !sandbox ||
    !uuid(request) ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 120 ||
    (direction !== "payable" && direction !== "receivable") ||
    principal === null ||
    principal <= 0 ||
    !date(opening) ||
    !monthly.valid ||
    !owner.valid ||
    !category.valid ||
    !dueDay.valid
  ) {
    finish("invalid");
  }

  const { error } = await db.rpc("create_uat_debt", {
    p_household: sandbox.id,
    p_request: request,
    p_name: name,
    p_direction: direction,
    p_principal: principal,
    p_opening: opening,
    p_monthly_installment_sen: monthly.value,
    p_owner_scope: owner.scope,
    p_owner_user_id: owner.userId,
    p_debt_category: category.value,
    p_lender: lender,
    p_due_day: dueDay.value,
  });
  finish(error ? "error" : "created");
}

export async function settleDebt(form: FormData) {
  const { db, sandbox } = await uatContext();
  const request = form.get("request");
  const debt = form.get("debt");
  const principal = sen(form.get("principal"));
  const interest = sen(form.get("interest"));
  const personal = sen(form.get("personal"));
  const occurred = form.get("date");
  if (
    !sandbox ||
    !uuid(request) ||
    !uuid(debt) ||
    principal === null ||
    interest === null ||
    personal === null ||
    principal + interest <= 0 ||
    personal > principal + interest ||
    !date(occurred)
  ) {
    finish("invalid");
  }
  const { error } = await db.rpc("settle_uat_debt", {
    p_household: sandbox.id,
    p_debt: debt,
    p_request: request,
    p_principal: principal,
    p_interest: interest,
    p_date: occurred,
    p_personal: personal,
  });
  finish(error ? "error" : "settled");
}

export async function createDebtState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  const rawRequest = form.get("request");
  const validRequestId = isUuid(rawRequest) ? rawRequest : undefined;

  let ctx: Awaited<ReturnType<typeof uatContext>>;
  try {
    ctx = await uatContext();
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err, validRequestId, { unavailable: true });
  }
  const { db, sandbox } = ctx;
  if (!sandbox) {
    return {
      ok: false,
      code: "denied",
      ...(validRequestId ? { requestId: validRequestId } : {}),
      message: "Sandbox UAT belum aktif. Sila aktifkan sandbox melalui Bil terlebih dahulu.",
      retryable: false,
    };
  }

  const fieldErrors: Record<string, string> = {};
  if (!validRequestId) {
    fieldErrors.request = "ID permintaan tidak sah. Muat semula halaman dan cuba lagi.";
  }

  const name = validateTextLength(form.get("name"), 1, 120);
  if (name === null) {
    fieldErrors.name = "Masukkan nama hutang antara 1 hingga 120 aksara.";
  }

  const rawDirection = form.get("direction");
  const direction =
    rawDirection === "payable" || rawDirection === "receivable" ? rawDirection : null;
  if (direction === null) {
    fieldErrors.direction = "Pilih jenis hutang yang sah.";
  }

  const rawCategoryStr = typeof form.get("category") === "string" ? String(form.get("category")).trim() : "";
  const isRevolving = rawCategoryStr === "credit_card" || rawCategoryStr === "paylater";
  const principal = parseMyrToSen(cleanMyr(form.get("principal")));
  if (
    principal === null ||
    (isRevolving ? principal < 0 : principal <= 0) ||
    principal > MAX_DEBT_SEN
  ) {
    fieldErrors.principal = isRevolving
      ? "Masukkan baki semasa RM 0.00 atau lebih (cth: 0.00 atau 250.00)."
      : "Masukkan baki semasa melebihi RM 0.00 (cth: 158163.48).";
  }

  const rawOpening = form.get("opening");
  const today = todayMyt();
  const opening = isIsoDate(rawOpening) ? rawOpening : null;
  if (opening === null) {
    fieldErrors.opening = "Masukkan tarikh kalendar yang sah.";
  } else if (opening > today) {
    fieldErrors.opening = "Tarikh baki pembukaan tidak boleh melebihi hari ini.";
  }

  const monthly = optSen(form.get("monthly"));
  if (!monthly.valid) {
    fieldErrors.monthly = "Masukkan ansuran bulanan RM yang sah (pilihan).";
  }

  const owner = parseOwner(form.get("owner"));
  if (!owner.valid) {
    fieldErrors.owner = "Pilih pemilik akaun yang sah.";
  }

  const category = parseCategory(form.get("category"));
  if (!category.valid) {
    fieldErrors.category = "Pilih kategori pinjaman yang sah.";
  }

  const rawLender = form.get("lender");
  const lender =
    rawLender === null || (typeof rawLender === "string" && rawLender.trim() === "")
      ? null
      : validateTextLength(rawLender, 1, 120);
  if (
    rawLender !== null &&
    typeof rawLender === "string" &&
    rawLender.trim() !== "" &&
    lender === null
  ) {
    fieldErrors.lender = "Nama bank / institusi maksimum 120 aksara.";
  }

  const dueDay = parseDueDay(form.get("due_day"));
  if (!dueDay.valid) {
    fieldErrors.due_day = "Due Date (haribulan) mesti antara 1 hingga 31.";
  }

  if (
    Object.keys(fieldErrors).length > 0 ||
    !validRequestId ||
    name === null ||
    direction === null ||
    principal === null ||
    opening === null
  ) {
    return errInvalid(
      fieldErrors,
      "Semak maklumat pinjaman dan cuba lagi.",
      validRequestId,
    );
  }

  try {
    const { error } = await db.rpc("create_uat_debt", {
      p_household: sandbox.id,
      p_request: validRequestId,
      p_name: name,
      p_direction: direction,
      p_principal: principal,
      p_opening: opening,
      p_monthly_installment_sen: monthly.value,
      p_owner_scope: owner.scope,
      p_owner_user_id: owner.userId,
      p_debt_category: category.value,
      p_lender: lender,
      p_due_day: dueDay.value,
    });
    if (error) {
      return mapRpcError(error, validRequestId, {
        allowConflict: true,
        invalidMessage: "Operasi ditolak. Semak amaun prinsipal, pemilik dan tarikh baki.",
        conflictMessage:
          "ID permintaan ini telah digunakan untuk rekod berbeza. Ubah borang atau muat semula halaman.",
      });
    }
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err, validRequestId);
  }

  revalidatePath(path);
  revalidatePath("/dashboard");
  return okSaved(validRequestId, "Pinjaman disimpan. Tiada aliran tunai dicipta.");
}

export async function settleDebtState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  const rawRequest = form.get("request");
  const validRequestId = isUuid(rawRequest) ? rawRequest : undefined;

  let ctx: Awaited<ReturnType<typeof uatContext>>;
  try {
    ctx = await uatContext();
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err, validRequestId, { unavailable: true });
  }
  const { db, sandbox } = ctx;
  if (!sandbox) {
    return {
      ok: false,
      code: "denied",
      ...(validRequestId ? { requestId: validRequestId } : {}),
      message: "Sandbox UAT belum aktif. Sila aktifkan sandbox melalui Bil terlebih dahulu.",
      retryable: false,
    };
  }

  const fieldErrors: Record<string, string> = {};
  if (!validRequestId) {
    fieldErrors.request = "ID permintaan tidak sah. Muat semula halaman dan cuba lagi.";
  }

  const rawDebt = form.get("debt");
  const debtId = isUuid(rawDebt) ? rawDebt : null;
  if (debtId === null) {
    fieldErrors.debt = "Akaun hutang tidak sah.";
  }

  const principal = parseMyrToSen(cleanMyr(form.get("principal")));
  if (principal === null || principal > MAX_DEBT_SEN) {
    fieldErrors.principal = "Masukkan amaun prinsipal yang sah (RM 0.00 atau lebih).";
  }

  const interest = parseMyrToSen(cleanMyr(form.get("interest")));
  if (interest === null || interest > MAX_DEBT_SEN) {
    fieldErrors.interest = "Masukkan amaun faedah yang sah (RM 0.00 atau lebih).";
  }

  const personal = parseMyrToSen(cleanMyr(form.get("personal")));
  if (personal === null) {
    fieldErrors.personal = "Masukkan amaun dana peribadi yang sah.";
  }

  if (principal !== null && interest !== null) {
    const total = principal + interest;
    if (!Number.isSafeInteger(total) || total <= 0) {
      fieldErrors.principal = "Jumlah prinsipal dan faedah mesti melebihi RM 0.00.";
    } else if (personal !== null && personal > total) {
      fieldErrors.personal = "Dana peribadi tidak boleh melebihi jumlah prinsipal dan faedah.";
    }
  }

  const rawDate = form.get("date");
  const today = todayMyt();
  const occurred = isIsoDate(rawDate) ? rawDate : null;
  if (occurred === null) {
    fieldErrors.date = "Masukkan tarikh kalendar yang sah.";
  } else if (occurred > today) {
    fieldErrors.date = "Tarikh penyelesaian tidak boleh melebihi hari ini.";
  }

  if (
    Object.keys(fieldErrors).length > 0 ||
    !validRequestId ||
    debtId === null ||
    principal === null ||
    interest === null ||
    personal === null ||
    occurred === null
  ) {
    return errInvalid(
      fieldErrors,
      "Semak amaun dan tarikh penyelesaian sebelum menyimpan.",
      validRequestId,
    );
  }

  try {
    const { error } = await db.rpc("settle_uat_debt", {
      p_household: sandbox.id,
      p_debt: debtId,
      p_request: validRequestId,
      p_principal: principal,
      p_interest: interest,
      p_date: occurred,
      p_personal: personal,
    });
    if (error) {
      return mapRpcError(error, validRequestId, {
        allowConflict: true,
        invalidMessage: "Operasi ditolak. Semak baki prinsipal, tarikh atau sumber dana.",
        conflictMessage:
          "ID permintaan ini telah digunakan untuk penyelesaian berbeza. Ubah borang atau muat semula halaman.",
      });
    }
    const [{ data: debt }, { data: prof }] = await Promise.all([
      db.from("debt_accounts").select("name,direction").eq("id", debtId).maybeSingle(),
      db.from("profiles").select("display_name").eq("user_id", ctx.user.id).maybeSingle(),
    ]);
    if (debt?.direction === "payable") {
      const { notifyPartnerPaymentPush } = await import("../../../lib/partner-notify");
      await notifyPartnerPaymentPush(db, sandbox.id, {
        actorName: prof?.display_name,
        description: debt.name || "bayaran hutang",
        amountSen: principal + interest,
        categoryLabel: "Bayaran Hutang",
      });
    }
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err, validRequestId);
  }

  revalidatePath(path);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/notifications");
  return okSaved(validRequestId, "Bayaran atau kutipan hutang disimpan.");
}

export async function reconcileDebtStatement(form: FormData) {
  const { db, sandbox } = await uatContext();
  const debtId = form.get("debt");
  const statementOn = form.get("statement_on");
  const balance = parseMyrToSen(cleanMyr(form.get("statement_balance")));
  const note = validateTextLength(form.get("note"), 0, 240);
  const syncBalance = form.get("sync_balance") === "on";
  const { redirect } = await import("next/navigation");
  if (
    !sandbox ||
    !isUuid(debtId) ||
    !isIsoDate(statementOn) ||
    balance === null ||
    balance < 0 ||
    balance > MAX_DEBT_SEN
  ) {
    return redirect(path + "?status=invalid");
  }
  if (syncBalance) {
    const { error: adjErr } = await db.rpc("adjust_uat_debt_balance", {
      p_household: sandbox.id,
      p_debt_id: debtId,
      p_target_remaining_sen: balance,
      p_reason: note || `Penyelarasan penyata (${statementOn})`,
    });
    if (adjErr) return redirect(path + "?status=error");
  }
  const { error } = await db.rpc("reconcile_uat_debt_statement", {
    p_household: sandbox.id,
    p_debt: debtId,
    p_statement_on: statementOn,
    p_statement_balance_sen: balance,
    p_note: note || null,
  });
  revalidatePath(path);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/calendar");
  return redirect(path + "?status=" + (error ? "error" : "reconciled"));
}

export async function updateDebtMetaState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  const { db, sandbox } = await uatContext();
  if (!sandbox) {
    return errInvalid({}, "Sila segerakkan ruang keluarga terlebih dahulu.");
  }

  const debtId = form.get("debt");
  const name = validateTextLength(form.get("name"), 1, 120);
  const monthly = optSen(form.get("monthly"));
  const remaining = optSen(form.get("remaining_balance"));
  const initialRemainingRaw = form.get("initial_remaining_sen");
  const initialRemainingSen =
    typeof initialRemainingRaw === "string" && /^\d+$/.test(initialRemainingRaw.trim())
      ? Number(initialRemainingRaw.trim())
      : null;
  const dueDay = parseDueDay(form.get("due_day"));
  const owner = parseOwner(form.get("owner"));
  const category = parseCategory(form.get("category"));
  const lenderRaw = form.get("lender");
  const lender =
    typeof lenderRaw === "string" && lenderRaw.trim() ? lenderRaw.trim().slice(0, 120) : null;

  const fieldErrors: Record<string, string> = {};
  if (!isUuid(debtId)) {
    fieldErrors.debt = "Akaun hutang tidak sah.";
  }
  if (name === null) {
    fieldErrors.name = "Nama pinjaman wajib diisi (1–120 aksara).";
  }
  if (!monthly.valid) {
    fieldErrors.monthly = "Ansuran bulanan tidak sah (cth: 580 atau 580.00).";
  }
  if (!remaining.valid) {
    fieldErrors.remaining_balance = "Baki semasa tidak sah (cth: 1500 atau 1500.50).";
  }
  if (!dueDay.valid) {
    fieldErrors.due_day = "Due Date (haribulan) mesti antara 1 hingga 31.";
  }
  if (!owner.valid) {
    fieldErrors.owner = "Pemilik akaun tidak sah.";
  }
  if (!category.valid) {
    fieldErrors.category = "Kategori pinjaman tidak sah.";
  }

  if (Object.keys(fieldErrors).length > 0 || !isUuid(debtId) || name === null) {
    return errInvalid(fieldErrors, "Sila semak ruangan bertanda sebelum menyimpan.");
  }

  let error;
  try {
    ({ error } = await db.rpc("update_uat_debt_meta", {
      p_household: sandbox.id,
      p_debt: debtId,
      p_name: name,
      p_monthly_installment_sen: monthly.value,
      p_due_day: dueDay.value,
      p_lender: lender,
      p_debt_category: category.value,
      p_owner_scope: owner.scope,
      p_owner_user_id: owner.userId,
    }));
  } catch (err) {
    unstable_rethrow(err);
    return mapRpcError(err);
  }

  if (error) return mapRpcError(error);

  if (
    remaining.value !== null &&
    (initialRemainingSen === null || remaining.value !== initialRemainingSen)
  ) {
    const { error: adjErr } = await db.rpc("adjust_uat_debt_balance", {
      p_household: sandbox.id,
      p_debt_id: debtId,
      p_target_remaining_sen: remaining.value,
      p_reason: "Suntingan baki semasa oleh ahli keluarga",
    });
    if (adjErr) return mapRpcError(adjErr);
  }

  revalidatePath(path);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/calendar");
  return okSaved(debtId, "Maklumat & baki pinjaman dikemaskini.");
}

export async function deleteDebtAccountState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    if (!sandbox) return errInvalid({}, "Ruang keluarga tidak ditemui.");
    const debtId = form.get("debt");
    if (!isUuid(debtId)) return errInvalid({}, "ID akaun hutang tidak sah.");

    const { error } = await db.rpc("delete_uat_debt_account", {
      p_household: sandbox.id,
      p_debt_id: debtId,
    });
    if (error) {
      if (error.message?.includes("rekod bayaran aktif")) {
        return errInvalid(
          {},
          "Akaun ini sudah mempunyai rekod bayaran aktif. Padam bayaran berkaitan di Perbelanjaan dahulu.",
        );
      }
      if (error.message?.includes("perbelanjaan kredit aktif")) {
        return errInvalid(
          {},
          "Akaun ini dipautkan pada perbelanjaan kredit aktif. Padam atau ubah transaksi tersebut dahulu.",
        );
      }
      return mapRpcError(error);
    }

    revalidatePath(path);
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/calendar");
    revalidatePath("/dashboard/transactions");
    return okSaved(debtId, "Akaun hutang telah dipadam.");
  } catch (err) {
    unstable_rethrow(err);
    return errInvalid({}, "Gagal memadam akaun hutang.");
  }
}


