"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { uatContext } from "../../../lib/uat-context";

const HEX64 = /^[0-9a-f]{64}$/i;

function finish(status: string): never {
  revalidatePath("/dashboard/backup");
  redirect(`/dashboard/backup?status=${status}`);
}

export async function recordBackupRun(form: FormData) {
  const { db, member, sandbox } = await uatContext();
  if (!sandbox || member.role !== "admin") finish("denied");

  const trigger = form.get("trigger_kind");
  const status = form.get("run_status");
  const sha = String(form.get("artifact_sha256") ?? "").trim().toLowerCase();
  const envelopeRaw = String(form.get("envelope_bytes") ?? "").trim();
  const usedRaw = String(form.get("storage_used_bytes") ?? "").trim();
  const quotaRaw = String(form.get("storage_quota_bytes") ?? "").trim();
  const notes = String(form.get("notes") ?? "").trim().slice(0, 240);

  if (
    typeof trigger !== "string" ||
    !["monthly", "manual_pre_change", "manual"].includes(trigger) ||
    typeof status !== "string" ||
    !["verified", "failed"].includes(status)
  ) {
    finish("invalid");
  }

  const envelopeBytes = envelopeRaw === "" ? null : Number(envelopeRaw);
  const usedBytes = usedRaw === "" ? null : Number(usedRaw);
  const quotaBytes = quotaRaw === "" ? null : Number(quotaRaw);

  if (
    (sha !== "" && !HEX64.test(sha)) ||
    (envelopeBytes !== null && (!Number.isSafeInteger(envelopeBytes) || envelopeBytes < 0)) ||
    (usedBytes !== null && (!Number.isSafeInteger(usedBytes) || usedBytes < 0)) ||
    (quotaBytes !== null && (!Number.isSafeInteger(quotaBytes) || quotaBytes <= 0))
  ) {
    finish("invalid");
  }

  const { error } = await db.rpc("uat_record_backup_run", {
    p_household: sandbox.id,
    p_trigger_kind: trigger,
    p_status: status,
    p_snapshot_format: "zaimu-uat-financial-snapshot-v2",
    p_artifact_sha256: sha || null,
    p_envelope_bytes: envelopeBytes,
    p_storage_used_bytes: usedBytes,
    p_storage_quota_bytes: quotaBytes,
    p_notes: notes || null,
  });

  finish(error ? "error" : "recorded");
}
