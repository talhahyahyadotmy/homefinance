"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uatContext } from "../../../lib/uat-context";
import { notifyPartnerPaymentPush } from "../../../lib/partner-notify";

const path = "/dashboard/assets";
const MAX_PRICE_SEN = 1_000_000_000_000;
const ASSET_TYPES = new Set([
  "car",
  "motorcycle",
  "air_conditioner",
  "appliance",
  "gadget",
  "property",
  "other",
]);

const uuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);

function date(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function optDate(v: FormDataEntryValue | null) {
  return v === "" || v === null ? null : date(v) ? v : undefined;
}

function optText(v: FormDataEntryValue | null, maxLen: number) {
  if (v === "" || v === null) return null;
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLen) return undefined;
  return trimmed;
}

function integer(v: FormDataEntryValue | null, max: number) {
  if (v === "" || v === null) return null;
  if (typeof v !== "string" || !/^\d{1,8}$/.test(v) || Number(v) > max) return undefined;
  return Number(v);
}

function sen(v: FormDataEntryValue | null) {
  if (typeof v !== "string" || !/^\d{1,7}(\.\d{1,2})?$/.test(v.trim())) return null;
  const [w, f = ""] = v.trim().split(".");
  return Number(w) * 100 + Number(f.padEnd(2, "0"));
}

function optSen(v: FormDataEntryValue | null) {
  if (v === "" || v === null) return null;
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  if (!trimmed) return null;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(trimmed)) return undefined;
  const [w, f = ""] = trimmed.split(".");
  const val = Number(w) * 100 + Number(f.padEnd(2, "0"));
  if (!Number.isSafeInteger(val) || val > MAX_PRICE_SEN) return undefined;
  return val;
}

function finish(status: string): never {
  revalidatePath(path);
  revalidatePath("/dashboard/notifications");
  redirect(path + "?status=" + status);
}

export async function createAsset(form: FormData) {
  const { db, sandbox } = await uatContext();
  const req = form.get("request");
  const name = form.get("name");
  const type = form.get("type");
  const km = integer(form.get("km"), 10000000);
  const road = optDate(form.get("road"));
  const insurance = optDate(form.get("insurance"));
  const warranty = optDate(form.get("warranty"));
  const serialNo = optText(form.get("serial_no"), 120);
  const plateNo = optText(form.get("plate_no"), 40);
  const merchant = optText(form.get("merchant"), 120);
  const purchasePriceSen = optSen(form.get("purchase_price"));

  if (
    !sandbox ||
    !uuid(req) ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 120 ||
    typeof type !== "string" ||
    !ASSET_TYPES.has(type) ||
    km === undefined ||
    road === undefined ||
    insurance === undefined ||
    warranty === undefined ||
    serialNo === undefined ||
    plateNo === undefined ||
    merchant === undefined ||
    purchasePriceSen === undefined
  ) {
    finish("invalid");
  }

  const { error } = await db.rpc("create_uat_asset", {
    p_household: sandbox.id,
    p_request: req,
    p_name: name,
    p_type: type,
    p_km: km,
    p_road_tax: road,
    p_insurance: insurance,
    p_warranty: warranty,
    p_serial_no: serialNo,
    p_plate_no: plateNo,
    p_merchant: merchant,
    p_purchase_price_sen: purchasePriceSen,
  });
  finish(error ? "error" : "asset");
}

export async function updateAssetMeta(form: FormData) {
  const { db, sandbox } = await uatContext();
  const asset = form.get("asset");
  const name = form.get("name");
  const km = integer(form.get("km"), 10000000);
  const road = optDate(form.get("road"));
  const insurance = optDate(form.get("insurance"));
  const warranty = optDate(form.get("warranty"));
  const serialNo = optText(form.get("serial_no"), 120);
  const plateNo = optText(form.get("plate_no"), 40);
  const merchant = optText(form.get("merchant"), 120);

  if (
    !sandbox ||
    !uuid(asset) ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 120 ||
    km === undefined ||
    road === undefined ||
    insurance === undefined ||
    warranty === undefined ||
    serialNo === undefined ||
    plateNo === undefined ||
    merchant === undefined
  ) {
    finish("invalid");
  }

  const { error } = await db.rpc("update_uat_asset_meta", {
    p_household: sandbox.id,
    p_asset: asset,
    p_name: name.trim(),
    p_km: km,
    p_road_tax: road,
    p_insurance: insurance,
    p_warranty: warranty,
    p_plate_no: plateNo,
    p_serial_no: serialNo,
    p_merchant: merchant,
  });
  revalidatePath("/dashboard/calendar");
  revalidatePath("/dashboard");
  finish(error ? "error" : "asset_updated");
}

export async function recordService(form: FormData) {
  const { db, sandbox } = await uatContext();
  const req = form.get("request");
  const asset = form.get("asset");
  const serviced = form.get("date");
  const km = integer(form.get("km"), 10000000);
  const merchant = form.get("merchant");
  if (
    !sandbox ||
    !uuid(req) ||
    !uuid(asset) ||
    !date(serviced) ||
    km === undefined ||
    typeof merchant !== "string" ||
    merchant.length > 120
  ) {
    finish("invalid");
  }
  const items = [];
  for (let i = 0; i < 10; i++) {
    const name = form.get("name" + i);
    if (typeof name !== "string" || !name.trim()) {
      if (i === 0) finish("invalid");
      continue;
    }
    const quantity = integer(form.get("qty" + i), 1000);
    const amount = sen(form.get("amount" + i));
    const days = integer(form.get("days" + i), 36500);
    const mileage = integer(form.get("mileage" + i), 1000000);
    if (
      name.length > 120 ||
      quantity === undefined ||
      quantity === null ||
      quantity < 1 ||
      amount === null ||
      days === undefined ||
      days === 0 ||
      mileage === undefined ||
      mileage === 0 ||
      (mileage !== null && km === null)
    ) {
      finish("invalid");
    }
    items.push({
      name: name.trim(),
      quantity,
      amount_sen: amount,
      interval_days: days,
      interval_km: mileage,
    });
  }
  const isHistorical = form.get("is_historical") === "on";
  const { error } = await db.rpc("record_uat_service", {
    p_household: sandbox.id,
    p_asset: asset,
    p_request: req,
    p_date: serviced,
    p_km: km,
    p_merchant: merchant,
    p_items: items,
    p_is_historical: isHistorical,
  });
  finish(error ? "error" : "service");
}

export async function updateServiceMeta(form: FormData) {
  const { db, sandbox } = await uatContext();
  const service = form.get("service");
  const serviced = form.get("date");
  const km = integer(form.get("km"), 10000000);
  const merchant = form.get("merchant");
  if (
    !sandbox ||
    !uuid(service) ||
    !date(serviced) ||
    km === undefined ||
    typeof merchant !== "string" ||
    merchant.length > 120
  ) {
    finish("invalid");
  }
  const { error } = await db.rpc("update_uat_service_meta", {
    p_household: sandbox.id,
    p_service: service,
    p_date: serviced,
    p_km: km,
    p_merchant: merchant.trim(),
  });
  finish(error ? "error" : "service");
}

export async function payService(form: FormData) {
  const { db, user, sandbox } = await uatContext();
  const req = form.get("request");
  const service = form.get("service");
  const paid = form.get("date");
  const personal = sen(form.get("personal"));
  if (!sandbox || !uuid(req) || !uuid(service) || !date(paid) || personal === null) {
    finish("invalid");
  }
  const { data: txId, error } = await db.rpc("pay_uat_service", {
    p_household: sandbox.id,
    p_service: service,
    p_request: req,
    p_date: paid,
    p_personal: personal,
  });
  if (!error && txId) {
    const [{ data: prof }, { data: tx }] = await Promise.all([
      db.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
      db.from("transactions").select("description,amount_sen").eq("id", txId).maybeSingle(),
    ]);
    if (tx && Number(tx.amount_sen) > 0) {
      await notifyPartnerPaymentPush(db, sandbox.id, {
        actorName: prof?.display_name,
        description: tx.description || "bayaran servis aset",
        amountSen: Number(tx.amount_sen),
        categoryLabel: "Bayaran Servis Aset",
      });
    }
  }
  finish(error ? "error" : "paid");
}

export type ServicePdfParseResult = {
  ok: boolean;
  message: string;
  merchant?: string | null;
  serviceDate?: string | null;
  odometerKm?: number | null;
  totalRm?: string | null;
  items?: Array<{ name: string; qty: number; amountRm: string }>;
};

export async function parseServiceReceiptPdfAction(
  form: FormData,
): Promise<ServicePdfParseResult> {
  try {
    const { sandbox } = await uatContext();
    if (!sandbox) {
      return { ok: false, message: "Sila log masuk semula sebelum memuat naik PDF." };
    }
    const file = form.get("pdf");
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, message: "Pilih fail PDF invois atau resit servis dahulu." };
    }
    if (file.size > 4 * 1024 * 1024) {
      return { ok: false, message: "Saiz fail PDF melebihi had 4 MB." };
    }
    const isPdf =
      file.type.toLowerCase().includes("pdf") || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      return { ok: false, message: "Hanya fail format PDF (.pdf) disokong buat masa ini." };
    }

    const { extractPdfTextFromBytes } = await import("../../../lib/pdf-text");
    const { parseServiceReceiptText } = await import("../../../lib/service-receipt-parser.mjs");

    const bytes = new Uint8Array(await file.arrayBuffer());
    const extracted = await extractPdfTextFromBytes(bytes);
    if (!extracted.ok || !extracted.text || extracted.text.trim().length < 8) {
      return {
        ok: false,
        message: "PDF ini kelihatan seperti imbasan gambar tanpa teks. Sila isi butiran secara manual.",
      };
    }

    const parsed = parseServiceReceiptText(extracted.text);
    if (!parsed.ok) {
      return {
        ok: false,
        message: "Tiada butiran servis dapat dikesan daripada PDF ini. Sila isi secara manual.",
      };
    }

    const parts: string[] = [];
    if (parsed.merchant) parts.push(parsed.merchant);
    if (parsed.totalRm) parts.push(`RM ${parsed.totalRm}`);
    if (parsed.odometerKm !== null) parts.push(`${parsed.odometerKm.toLocaleString("ms-MY")} km`);

    return {
      ok: true,
      message: parts.length
        ? `Auto-isi berjaya: ${parts.join(" · ")}. Semak sebelum simpan.`
        : "Butiran PDF berjaya dibaca. Semak sebelum simpan.",
      merchant: parsed.merchant,
      serviceDate: parsed.serviceDate,
      odometerKm: parsed.odometerKm,
      totalRm: parsed.totalRm,
      items: parsed.items.map((it) => ({
        name: it.name,
        qty: it.qty,
        amountRm: it.amountRm,
      })),
    };
  } catch {
    return {
      ok: false,
      message: "Gagal membaca fail PDF ini. Pastikan fail tidak berkunci kata laluan.",
    };
  }
}

