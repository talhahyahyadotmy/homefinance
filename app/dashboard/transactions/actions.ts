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
    let partnerUserId: string | null = null;
    let partnerSen = 0;
    let payload: Record<string, unknown> = {};
    if (operation === "create" || operation === "edit") {
      const description = validateTextLength(form.get("description"), 1, 240);
      const kind = form.get("kind");
      const date = form.get("date");
      const amount = parseMyrToSen(form.get("amount"), 7);
      const personal = parseMyrToSen(form.get("personal"), 7);
      const external = optionalSen(form.get("external"));
      const rawPartnerUser = form.get("partner_user_id");
      const rawPartnerSen = optionalSen(form.get("partner_amount"));
      const revision = form.get("revision");
      if (
        description === null ||
        (kind !== "expense" && kind !== "income") ||
        !isIsoDate(date) ||
        amount === null ||
        amount <= 0 ||
        personal === null ||
        external === null ||
        rawPartnerSen === null ||
        personal + external + rawPartnerSen > amount ||
        (kind === "income" && (personal !== 0 || external !== 0 || rawPartnerSen !== 0)) ||
        (operation === "edit" && (typeof revision !== "string" || !/^\d{1,15}$/.test(revision)))
      ) {
        return fail("invalid", "Semak butiran, amaun, tarikh dan pecahan sumber dana.");
      }
      if ((operation === "create" || operation === "edit") && rawPartnerSen > 0 && isUuid(rawPartnerUser)) {
        partnerUserId = rawPartnerUser;
        partnerSen = rawPartnerSen;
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
    const rawScope = form.get("expense_scope");
    if (
      (operation === "create" || operation === "edit") &&
      (rawScope === "household" || rawScope === "business")
    ) {
      await db.rpc("uat_set_transaction_scope", {
        p_household: sandbox.id,
        p_transaction: targetTxId,
        p_scope: rawScope,
      });
    }
    if ((operation === "create" || operation === "edit") && partnerUserId && partnerSen > 0) {
      const { error: splitErr } = await db.rpc("uat_apply_partner_split", {
        p_household: sandbox.id,
        p_transaction: targetTxId,
        p_partner_user_id: partnerUserId,
        p_partner_sen: partnerSen,
      });
      if (splitErr) return mapRpcError(splitErr);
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

export type ExpenseReceiptParseResult = {
  ok: boolean;
  message: string;
  description?: string | null;
  amount?: string | null;
  date?: string | null;
  source?: "pdf" | "gemini";
};

function sanitizeReceiptDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return null;
}

function sanitizeReceiptAmount(raw: unknown): string | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0 && raw < 10_000_000) {
    return raw.toFixed(2);
  }
  if (typeof raw === "string") {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    const n = Number.parseFloat(cleaned);
    if (Number.isFinite(n) && n > 0 && n < 10_000_000) {
      return n.toFixed(2);
    }
  }
  return null;
}

export async function parseExpenseReceiptAction(
  form: FormData,
): Promise<ExpenseReceiptParseResult> {
  try {
    const { sandbox } = await uatContext();
    if (!sandbox) {
      return { ok: false, message: "Sila log masuk dahulu." };
    }
    const file = form.get("receipt");
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, message: "Sila pilih gambar atau fail PDF resit." };
    }
    if (file.size > 8 * 1024 * 1024) {
      return { ok: false, message: "Saiz fail terlalu besar (maksimum 8 MB)." };
    }

    const mime = (file.type || "").toLowerCase();
    const isPdf = mime === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

    // 1) Zero-cost local PDF parser (RM0, zero API quota!)
    if (isPdf) {
      const [{ extractPdfTextFromBytes }, { parseIncomingExpense }, { parseServiceReceiptText }] =
        await Promise.all([
          import("../../../lib/pdf-text"),
          import("../../../lib/expense-parser.mjs"),
          import("../../../lib/service-receipt-parser.mjs"),
        ]);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const extracted = await extractPdfTextFromBytes(bytes);
      if (!extracted.ok || !extracted.text.trim()) {
        return {
          ok: false,
          message: "PDF ini adalah imbasan gambar tanpa teks. Tangkap gambar resit untuk bacaan automatik.",
        };
      }
      const exp = parseIncomingExpense({ subject: file.name, body: extracted.text });
      const expDraft = !exp.ignored ? exp.draft : null;
      const svc = parseServiceReceiptText(extracted.text);
      const description =
        (expDraft?.merchant && expDraft.merchant.trim()) ||
        (svc?.merchant && svc.merchant.trim()) ||
        null;
      const amountSen =
        (expDraft?.amountSen && Number(expDraft.amountSen) > 0 ? Number(expDraft.amountSen) : null) ??
        (svc?.totalSen && svc.totalSen > 0 ? svc.totalSen : null);
      const parsedDate = sanitizeReceiptDate(expDraft?.occurredOn ?? svc?.serviceDate ?? null);

      if (!description && !amountSen) {
        return {
          ok: false,
          message: "Teks PDF dibaca tetapi jumlah/nama kedai tidak jelas. Sila isi manual.",
        };
      }
      return {
        ok: true,
        source: "pdf",
        description,
        amount: amountSen ? (amountSen / 100).toFixed(2) : null,
        date: parsedDate,
        message: "Resit PDF berjaya dibaca (RM0) — semak butiran sebelum simpan.",
      };
    }

    // 2) Camera / Gallery Image via Gemini 2.5 Flash Vision (Google AI Studio Free Tier)
    const allowedImages = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"]);
    if (!allowedImages.has(mime) && !mime.startsWith("image/")) {
      return { ok: false, message: "Format tidak disokong. Guna gambar (JPG/PNG/WebP) atau PDF." };
    }

    const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
    if (!apiKey) {
      return {
        ok: false,
        message:
          "Gambar resit diterima, tetapi GEMINI_API_KEY belum dipasang di Vercel. Pasang kunci percuma Google AI Studio untuk imbasan gambar automatik (PDF sudah berfungsi RM0).",
      };
    }

    const cleanKey = apiKey.replace(/^["']|["']$/g, "").trim();
    const base64Data = Buffer.from(await file.arrayBuffer()).toString("base64");
    const safeMime = mime === "image/jpg" ? "image/jpeg" : mime || "image/jpeg";
    const prompt =
      'Extract Malaysian receipt details and reply ONLY with valid JSON: {"merchant":"short store or item name max 80 chars","amount":12.50,"date":"YYYY-MM-DD or null"}. Use the final total paid in MYR (Total / Grand Total / Jumlah). No markdown, no extra text.';

    const requestBody = JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType: safeMime, data: base64Data } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    });

    const callModel = async (modelPath: string) => {
      const normalized = modelPath.startsWith("models/") ? modelPath : `models/${modelPath}`;
      return fetch(
        `https://generativelanguage.googleapis.com/v1beta/${normalized}:generateContent?key=${encodeURIComponent(cleanKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestBody,
        },
      );
    };

    const candidateModels: string[] = [
      "gemini-flash-latest",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
    ];
    let res: Response | null = null;
    let lastErrBody = "";
    let discovered = false;

    for (let i = 0; i < candidateModels.length; i++) {
      const attempt = await callModel(candidateModels[i]);
      res = attempt;
      if (attempt.ok) break;
      lastErrBody = await attempt.text().catch(() => "");

      // On 404, dynamically discover live generateContent Flash models from Google's models endpoint
      if (attempt.status === 404 && !discovered) {
        discovered = true;
        try {
          const listRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`,
          );
          if (listRes.ok) {
            const listJson = (await listRes.json()) as {
              models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
            };
            const liveFlash = (listJson.models ?? [])
              .filter(
                (m) =>
                  typeof m.name === "string" &&
                  Array.isArray(m.supportedGenerationMethods) &&
                  m.supportedGenerationMethods.includes("generateContent") &&
                  /gemini/i.test(m.name) &&
                  !/embedding|aqa|tts|imagen|veo/i.test(m.name),
              )
              .map((m) => m.name as string)
              .sort((a, b) => {
                const score = (n: string) =>
                  (/flash/i.test(n) ? 10 : 0) + (/lite/i.test(n) ? 2 : 0) + (/latest/i.test(n) ? 5 : 0);
                return score(b) - score(a) || b.localeCompare(a);
              });
            for (const mName of liveFlash.slice(0, 4)) {
              const short = mName.replace(/^models\//, "");
              if (!candidateModels.includes(short) && !candidateModels.includes(mName)) {
                candidateModels.push(mName);
              }
            }
          }
        } catch {
          // ignore discovery error and continue remaining candidates
        }
      }

      if (attempt.status !== 404 && attempt.status !== 503 && attempt.status !== 500) {
        break;
      }
    }

    if (!res) {
      return {
        ok: false,
        message: "Gagal menghubungi enjin imbasan resit buat masa ini. Sila isi manual.",
      };
    }
    if (res.status === 429) {
      return {
        ok: false,
        message: "Had kuota percuma harian Gemini dicapai. Sila isi manual dahulu (direset esok).",
      };
    }
    if (!res.ok) {
      const keyErr =
        res.status === 401 ||
        res.status === 403 ||
        /API_KEY_INVALID|API key not valid/i.test(lastErrBody);
      if (keyErr) {
        return {
          ok: false,
          message:
            "Kunci GEMINI_API_KEY di Vercel tidak sah atau disekat. Semak semula kunci di Google AI Studio & Vercel.",
        };
      }
      return {
        ok: false,
        message: `Gagal menghubungi enjin imbasan resit (HTTP ${res.status}). Sila isi manual.`,
      };
    }

    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { ok: false, message: "Resit kurang jelas untuk dibaca. Sila isi manual." };
    }
    const parsed = JSON.parse(jsonMatch[0]) as {
      merchant?: unknown;
      amount?: unknown;
      date?: unknown;
    };
    const description =
      typeof parsed.merchant === "string" && parsed.merchant.trim()
        ? parsed.merchant.trim().slice(0, 120)
        : null;
    const amount = sanitizeReceiptAmount(parsed.amount);
    const parsedDate = sanitizeReceiptDate(parsed.date);

    if (!description && !amount) {
      return { ok: false, message: "Butiran resit tidak dapat dikenal pasti. Sila cuba gambar lebih jelas." };
    }

    return {
      ok: true,
      source: "gemini",
      description,
      amount,
      date: parsedDate,
      message: "Resit berjaya diimbas — semak butiran & kategori sebelum simpan.",
    };
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, message: "Gagal membaca resit. Cuba semula atau isi manual." };
  }
}

