"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uatContext } from "../../../lib/uat-context";
import { notifyPartnerPaymentPush } from "../../../lib/partner-notify";

const path="/dashboard/uat";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
function sen(v:FormDataEntryValue|null){if(typeof v!=="string"||!/^\d{1,8}(\.\d{1,2})?$/.test(v))return null;const [whole,fraction=""]=v.split(".");return Number(whole)*100+Number(fraction.padEnd(2,"0"));}
function finish(status:string):never{revalidatePath(path);revalidatePath("/dashboard");revalidatePath("/dashboard/notifications");redirect(path+"?status="+status);}
function todayKL(){return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());}

export async function openSandbox(){
  const {db,member}=await uatContext();
  const {error}=await db.rpc("open_uat_household",{p_parent:member.household_id});
  finish(error?"error":"opened");
}
export async function confirmBill(form:FormData){
  const {db,sandbox}=await uatContext();
  const id=form.get("instance"),amount=sen(form.get("amount"));
  if(!sandbox||!uuid(id)||amount===null||amount<=0)finish("invalid");
  const {error}=await db.rpc("confirm_uat_bill",{p_household:sandbox.id,p_instance:id,p_amount_sen:amount});
  finish(error?"error":"confirmed");
}
export async function recordPayment(form:FormData){
  const {db,user,sandbox}=await uatContext();
  const id=form.get("instance"),request=form.get("request"),amount=sen(form.get("amount")),personal=sen(form.get("personal"));
  if(!sandbox||!uuid(id)||!uuid(request)||amount===null||amount<=0||personal===null||personal<0||personal>amount)finish("invalid");
  const {data:sources,error:sourceError}=await db.from("funding_sources").select("id,owner_kind,owner_user_id").eq("household_id",sandbox.id).is("archived_at",null);
  if(sourceError||!sources)finish("error");
  const own=sources.find(s=>s.owner_kind==="member"&&s.owner_user_id===user.id);
  const joint=sources.find(s=>s.owner_kind==="joint");
  if(!own||!joint)finish("sync");
  const funding:Record<string,number>={};
  if(personal>0)funding[own.id]=personal;
  if(amount-personal>0)funding[joint.id]=amount-personal;
  const {error}=await db.rpc("record_payment",{p_household_id:sandbox.id,p_instance_id:id,p_request_id:request,p_amount_sen:amount,p_occurred_on:todayKL(),p_paid_by:user.id,p_funding:funding});
  if(!error){
    const {data:prof}=await db.from("profiles").select("display_name").eq("user_id",user.id).maybeSingle();
    await notifyPartnerPaymentPush(db,sandbox.id,{
      actorName:prof?.display_name,
      description:"bayaran bil komitmen",
      amountSen:amount,
      categoryLabel:"Bayaran Bil",
    });
  }
  finish(error?"error":"paid");
}

function cleanOpt(v: FormDataEntryValue | null, max: number): string | null | "__INVALID__" {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) return "__INVALID__";
  return trimmed;
}

const ALLOWED_FREQUENCIES = ["monthly", "half_yearly", "annual", "one_off"];

export async function createCommitment(form:FormData){
 const {db,sandbox}=await uatContext();
 const request=form.get("request"), name=form.get("name"), amount=sen(form.get("amount")), due=form.get("due"), frequency=form.get("frequency"), priority=Number(form.get("priority"));
 const provider = cleanOpt(form.get("provider"), 120);
 const accountRef = cleanOpt(form.get("account_ref"), 80);
 const notes = cleanOpt(form.get("notes"), 300);
 if(!sandbox||!uuid(request)||typeof name!=="string"||!name.trim()||name.length>120||amount===null||amount<=0||typeof due!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(due)||typeof frequency!=="string"||!ALLOWED_FREQUENCIES.includes(frequency)||!Number.isInteger(priority)||priority<1||priority>4||provider==="__INVALID__"||accountRef==="__INVALID__"||notes==="__INVALID__")finish("invalid");
 const {error}=await db.rpc("create_uat_commitment",{p_household:sandbox.id,p_request:request,p_name:name,p_amount_sen:amount,p_due:due,p_frequency:frequency,p_variable:form.get("variable")==="on",p_debit:form.get("debit")==="on",p_priority:priority,p_provider:provider,p_account_ref:accountRef,p_notes:notes});
 finish(error?"error":"created");
}
export async function managePayment(form:FormData){
 const {db,member,sandbox}=await uatContext();
 const id=form.get("transaction"), action=form.get("operation");
 if(!sandbox||!uuid(id)||(action!=="soft_delete"&&action!=="restore"))finish("invalid");
 if(action==="restore"&&member.role!=="admin")finish("recovery_error");
 const {error}=await db.rpc("manage_uat_payment",{p_household:sandbox.id,p_transaction:id,p_action:action});
 finish(error?"recovery_error":action==="restore"?"restored":"deleted");
}

export async function readNotification(form:FormData){
 const {db,user,sandbox}=await uatContext();
 const id=form.get("notification");
 if(!sandbox||!uuid(id))finish("invalid");
 const {error}=await db.from("notifications").update({read_at:new Date().toISOString()}).eq("id",id).eq("household_id",sandbox.id).eq("recipient_id",user.id).is("read_at",null);
 finish(error?"error":"read");
}

import { randomBytes } from "node:crypto";
import { unstable_rethrow } from "next/navigation";
import { mapRpcError, type ActionErrorCode, type ActionState } from "../../../lib/action-state";
import {
  extractAccountTokens,
  extractNewBillDetailsFromText,
} from "../../../lib/ebill-parser.mjs";
import { extractPdfTextFromBytes } from "../../../lib/pdf-text";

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

function revalidateBillsAll() {
  revalidatePath("/dashboard/bills");
  revalidatePath("/dashboard/uat");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/calendar");
  revalidatePath("/dashboard/notifications");
}

export async function confirmBillState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    const id = form.get("instance");
    const amount = sen(form.get("amount"));
    if (!sandbox || !uuid(id) || amount === null || amount <= 0) {
      return fail("invalid", "Masukkan amaun bil sebenar yang sah (cth: 120.50).");
    }
    const { error } = await db.rpc("confirm_uat_bill", {
      p_household: sandbox.id,
      p_instance: id,
      p_amount_sen: amount,
    });
    if (error) return mapRpcError(error);
    revalidateBillsAll();
    return okSaved("Amaun bil semasa telah dikemas kini.");
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Gagal mengemas kini amaun bil. Cuba semula.");
  }
}

export async function recordPaymentState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, user, sandbox } = await uatContext();
    const id = form.get("instance");
    const request = form.get("request");
    const amount = sen(form.get("amount"));
    const personal = sen(form.get("personal"));
    const rawBillTotal = form.get("bill_total");
    const explicitBillTotal =
      typeof rawBillTotal === "string" && rawBillTotal.trim() ? sen(rawBillTotal) : null;
    const rawAdvanceMonths = form.get("advance_months");
    const advanceMonths =
      typeof rawAdvanceMonths === "string" && /^\d{1,2}$/.test(rawAdvanceMonths.trim())
        ? Number(rawAdvanceMonths.trim())
        : 1;

    if (
      !sandbox ||
      !uuid(id) ||
      !uuid(request) ||
      amount === null ||
      amount <= 0 ||
      personal === null ||
      personal < 0 ||
      personal > amount ||
      advanceMonths < 1 ||
      advanceMonths > 12
    ) {
      return fail("invalid", "Semak amaun bayaran, tempoh bulan dan dana peribadi (tidak boleh melebihi bayaran).");
    }

    const { data: bal } = await db
      .from("commitment_balances")
      .select("commitment_id,outstanding_sen,is_estimate")
      .eq("household_id", sandbox.id)
      .eq("id", id)
      .maybeSingle();

    if (!bal) {
      return fail("invalid", "Rekod bil tidak ditemui.");
    }

    const { data: sources, error: sourceError } = await db
      .from("funding_sources")
      .select("id,owner_kind,owner_user_id")
      .eq("household_id", sandbox.id)
      .is("archived_at", null);
    if (sourceError || !sources) return fail("unknown", "Sumber dana tidak dapat dibaca.");
    const own = sources.find((s) => s.owner_kind === "member" && s.owner_user_id === user.id);
    const joint = sources.find((s) => s.owner_kind === "joint");
    if (!own || !joint) return fail("unknown", "Sila tekan Segerak data dahulu untuk menyediakan sumber dana.");

    if (advanceMonths >= 2) {
      const perMonthSen = Math.round(amount / advanceMonths);
      if (perMonthSen <= 0 || perMonthSen * advanceMonths !== amount) {
        return fail(
          "invalid",
          `Amaun bayaran awal mesti boleh dibahagi tepat dengan ${advanceMonths} bulan (cth: RM ${((Math.max(1, perMonthSen) * advanceMonths) / 100).toFixed(2)}).`,
        );
      }
      const funding: Record<string, number> = {};
      if (personal > 0) funding[own.id] = personal;
      if (amount - personal > 0) funding[joint.id] = amount - personal;
      const { error: advErr } = await db.rpc("record_advance_bill_payment", {
        p_household_id: sandbox.id,
        p_instance_id: id,
        p_request_id: request,
        p_per_month_sen: perMonthSen,
        p_months: advanceMonths,
        p_occurred_on: todayKL(),
        p_paid_by: user.id,
        p_funding: funding,
      });
      if (advErr) return mapRpcError(advErr);
    } else {
      // Fasa 2: 1-Step Confirm + Pay for Estimate bills (auto-confirms bill to actual amount before paying)
      if (bal.is_estimate) {
        const confirmedTotalSen =
          explicitBillTotal !== null && explicitBillTotal >= amount ? explicitBillTotal : amount;
        const { error: confirmErr } = await db.rpc("confirm_uat_bill", {
          p_household: sandbox.id,
          p_instance: id,
          p_amount_sen: confirmedTotalSen,
        });
        if (confirmErr) return mapRpcError(confirmErr);
      } else {
        const outstanding = Number(bal.outstanding_sen);
        if (Number.isFinite(outstanding) && amount > outstanding) {
          const rmMax = new Intl.NumberFormat("ms-MY", {
            style: "currency",
            currency: "MYR",
          }).format(outstanding / 100);
          return fail("invalid", `Amaun bayaran tidak boleh melebihi baki bil semasa (${rmMax}).`);
        }
      }

      const funding: Record<string, number> = {};
      if (personal > 0) funding[own.id] = personal;
      if (amount - personal > 0) funding[joint.id] = amount - personal;
      const { error } = await db.rpc("record_payment", {
        p_household_id: sandbox.id,
        p_instance_id: id,
        p_request_id: request,
        p_amount_sen: amount,
        p_occurred_on: todayKL(),
        p_paid_by: user.id,
        p_funding: funding,
      });
      if (error) return mapRpcError(error);
    }

    const [{ data: prof }, { data: comm }] = await Promise.all([
      db.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
      bal.commitment_id
        ? db.from("commitments").select("name").eq("id", bal.commitment_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    await notifyPartnerPaymentPush(db, sandbox.id, {
      actorName: prof?.display_name,
      description:
        advanceMonths >= 2
          ? `${comm?.name || "bil komitmen"} (Bayaran Awal ${advanceMonths} bulan)`
          : comm?.name || "bayaran bil komitmen",
      amountSen: amount,
      categoryLabel: advanceMonths >= 2 ? "Bayaran Awal Bil" : "Bayaran Bil",
    });
    revalidateBillsAll();
    return okSaved(
      advanceMonths >= 2
        ? `Bayaran awal ${advanceMonths} bulan berjaya direkodkan dalam 1 transaksi.`
        : "Bayaran bil berjaya direkodkan & pasangan dimaklumkan.",
    );
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Gagal merekodkan bayaran bil. Cuba semula.");
  }
}

export async function createCommitmentState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    const request = form.get("request");
    const name = form.get("name");
    const amount = sen(form.get("amount"));
    const due = form.get("due");
    const frequency = form.get("frequency");
    const priority = Number(form.get("priority"));
    const provider = cleanOpt(form.get("provider"), 120);
    const accountRef = cleanOpt(form.get("account_ref"), 80);
    const notes = cleanOpt(form.get("notes"), 300);
    if (
      !sandbox ||
      !uuid(request) ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 120 ||
      amount === null ||
      amount <= 0 ||
      typeof due !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(due) ||
      typeof frequency !== "string" ||
      !ALLOWED_FREQUENCIES.includes(frequency) ||
      !Number.isInteger(priority) ||
      priority < 1 ||
      priority > 4 ||
      provider === "__INVALID__" ||
      accountRef === "__INVALID__" ||
      notes === "__INVALID__"
    ) {
      return fail("invalid", "Semak nama bil, amaun, Due Date, kekerapan, keutamaan dan panjang rujukan.");
    }
    const { error } = await db.rpc("create_uat_commitment", {
      p_household: sandbox.id,
      p_request: request,
      p_name: name.trim(),
      p_amount_sen: amount,
      p_due: due,
      p_frequency: frequency,
      p_variable: form.get("variable") === "on",
      p_debit: form.get("debit") === "on",
      p_priority: priority,
      p_provider: provider,
      p_account_ref: accountRef,
      p_notes: notes,
    });
    if (error) return mapRpcError(error);
    revalidateBillsAll();
    return okSaved("Komitmen baharu berjaya disimpan.");
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Gagal mencipta komitmen. Cuba semula.");
  }
}

export async function updateCommitmentMetaState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    const commitmentId = form.get("commitment");
    const instanceId = form.get("instance");
    const name = cleanOpt(form.get("name"), 120);
    const rawDue = form.get("due_on");
    const dueOn =
      typeof rawDue === "string" && rawDue.trim()
        ? /^\d{4}-\d{2}-\d{2}$/.test(rawDue.trim())
          ? rawDue.trim()
          : "__INVALID__"
        : null;
    const provider = cleanOpt(form.get("provider"), 120);
    const accountRef = cleanOpt(form.get("account_ref"), 80);
    const notes = cleanOpt(form.get("notes"), 300);
    if (
      !sandbox ||
      !uuid(commitmentId) ||
      (instanceId && !uuid(instanceId)) ||
      name === "__INVALID__" ||
      dueOn === "__INVALID__" ||
      provider === "__INVALID__" ||
      accountRef === "__INVALID__" ||
      notes === "__INVALID__"
    ) {
      return fail("invalid", "Semak nama bil, Due Date, pembekal, no. rujukan atau nota.");
    }
    const { error } = await db.rpc("update_uat_commitment_meta", {
      p_household: sandbox.id,
      p_commitment: commitmentId,
      p_provider: provider,
      p_account_ref: accountRef,
      p_notes: notes,
      p_name: name,
      p_due_on: dueOn,
      p_instance: uuid(instanceId) ? instanceId : null,
    });
    if (error) return mapRpcError(error);
    revalidateBillsAll();
    return okSaved("Maklumat fail bil & Due Date dikemaskini.");
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Gagal mengemaskini maklumat bil. Cuba semula.");
  }
}

export async function archiveCommitmentState(
  _prev: ActionState | null,
  form: FormData,
): Promise<ActionState> {
  try {
    const { db, sandbox } = await uatContext();
    const commitmentId = form.get("commitment");
    if (!sandbox || !uuid(commitmentId)) {
      return fail("invalid", "Komitmen tidak sah.");
    }
    const { error } = await db.rpc("archive_uat_commitment", {
      p_household: sandbox.id,
      p_commitment: commitmentId,
    });
    if (error) return mapRpcError(error);
    revalidateBillsAll();
    return okSaved("Komitmen telah diarkibkan dan bil belum bayar berkaitan dibuang.");
  } catch (err) {
    unstable_rethrow(err);
    return fail("unknown", "Gagal mengarkibkan komitmen. Cuba semula.");
  }
}

export type EbillKeyActionResult = {
  ok: boolean;
  message: string;
  plaintextToken?: string;
  enabled?: boolean;
  tokenPrefix?: string | null;
};

export async function manageEbillWebhookAction(
  _prev: EbillKeyActionResult | null,
  form: FormData,
): Promise<EbillKeyActionResult> {
  try {
    const { db, member, sandbox } = await uatContext();
    if (!sandbox || member.role !== "admin") {
      return { ok: false, message: "Hanya Admin keluarga boleh mengurus kunci automasi e-Bil." };
    }
    const op = form.get("op");
    if (op !== "rotate" && op !== "enable" && op !== "disable") {
      return { ok: false, message: "Tindakan tidak sah." };
    }

    const generated =
      op === "rotate" ? `zmu_ebill_${randomBytes(27).toString("base64url")}` : null;

    const { data, error } = await db.rpc("admin_manage_ebill_webhook", {
      p_household: sandbox.id,
      p_action: op,
      p_new_token: generated,
    });

    if (error || !data) {
      return { ok: false, message: "Gagal mengemas kini tetapan automasi e-Bil." };
    }

    revalidateBillsAll();
    const st = data as { enabled?: boolean; token_prefix?: string | null };
    return {
      ok: true,
      message:
        op === "rotate"
          ? "Kunci rahsia baharu dijana! Salin kunci atau skrip Gmail di bawah sekarang."
          : op === "enable"
            ? "Automasi e-Bil diaktifkan semula."
            : "Automasi e-Bil dijeda buat sementara.",
      plaintextToken: generated ?? undefined,
      enabled: Boolean(st.enabled),
      tokenPrefix: st.token_prefix ?? null,
    };
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, message: "Ralat semasa mengurus automasi e-Bil." };
  }
}

export type ParseBillPdfResult = {
  ok: boolean;
  message: string;
  needsPassword?: boolean;
  existingCommitmentName?: string;
  extracted?: {
    suggestedName: string;
    provider: string;
    accountRef: string;
    amountRm: string;
    dueOn: string;
    frequency: string;
    variable: boolean;
    priority: string;
  };
};

export async function parseBillPdfAction(form: FormData): Promise<ParseBillPdfResult> {
  try {
    const { db, sandbox } = await uatContext();
    if (!sandbox) {
      return { ok: false, message: "Ruang keluarga tidak ditemui." };
    }

    const file = form.get("pdf_file");
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, message: "Sila pilih fail PDF e-Bil terlebih dahulu." };
    }

    const pdfPassword = String(form.get("pdf_password") ?? "").trim();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const extractedPdf = await extractPdfTextFromBytes(bytes, pdfPassword || undefined);

    if (!extractedPdf.ok) {
      return {
        ok: false,
        needsPassword: extractedPdf.needsPassword,
        message: extractedPdf.error,
      };
    }

    const details = extractNewBillDetailsFromText(extractedPdf.text, file.name);

    // Check if account_ref already exists on an active commitment so user avoids accidental duplicates
    let existingCommitmentName: string | undefined;
    if (details.accountRef) {
      const candidateTokens = extractAccountTokens(details.accountRef);
      const { data: comms } = await db
        .from("commitments")
        .select("name,account_ref")
        .eq("household_id", sandbox.id)
        .is("archived_at", null)
        .not("account_ref", "is", null);

      for (const c of comms ?? []) {
        const existingTokens = extractAccountTokens(c.account_ref);
        if (existingTokens.some((t) => candidateTokens.includes(t))) {
          existingCommitmentName = c.name;
          break;
        }
      }
    }

    const capturedParts: string[] = [];
    if (details.provider) capturedParts.push(details.provider);
    if (details.accountRef) capturedParts.push(`Akaun ${details.accountRef}`);
    if (details.amountRm) capturedParts.push(`RM ${details.amountRm}`);
    if (details.dueOn) capturedParts.push(`Due Date ${details.dueOn}`);

    return {
      ok: true,
      existingCommitmentName,
      message: details.isReloadReceipt
        ? `Resit topup/prabayar dikesan (${capturedParts.join(" · ")}). Resit topup tiada no. akaun tetap — simpan sebagai komitmen bulanan tetap supaya muncul setiap bulan.`
        : capturedParts.length > 0
          ? `PDF dibaca (${capturedParts.join(" · ")}). Semak ruangan di bawah & klik Simpan.`
          : "PDF dibaca, tetapi maklumat bil tidak jelas. Sila semak & lengkapkan ruangan di bawah.",
      extracted: {
        suggestedName: details.suggestedName,
        provider: details.provider,
        accountRef: details.accountRef,
        amountRm: details.amountRm,
        dueOn: details.dueOn,
        frequency: details.frequency,
        variable: details.variable,
        priority: details.priority,
      },
    };
  } catch (err) {
    unstable_rethrow(err);
    return {
      ok: false,
      message: "Gagal memproses fail PDF e-Bil. Cuba fail lain atau isi secara manual.",
    };
  }
}


