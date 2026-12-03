"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uatContext } from "../../../lib/uat-context";
import { isUuid, mapRpcError, validateTextLength } from "../../../lib/action-state";
import {
  isValidSha256,
  LEGACY_ARCHIVE_FORMATS,
  OPENING_ENTITY_TYPES,
  type LegacyArchiveFormat,
  type OpeningEntityType,
} from "../../../lib/opening-readiness.mjs";

const OPENING_PATH = "/dashboard/opening";
const MAX_RECORD_COUNT = 2_147_483_647;

function fail(status: string): never {
  redirect(`${OPENING_PATH}?status=${status}`);
}

function succeed(status: string): never {
  revalidatePath(OPENING_PATH);
  redirect(`${OPENING_PATH}?status=${status}`);
}

function parseEntityType(value: FormDataEntryValue | null): OpeningEntityType | null {
  if (typeof value !== "string") return null;
  return (OPENING_ENTITY_TYPES as readonly string[]).includes(value)
    ? (value as OpeningEntityType)
    : null;
}

function parseSourceFormat(value: FormDataEntryValue | null): LegacyArchiveFormat | null {
  if (typeof value !== "string") return null;
  return (LEGACY_ARCHIVE_FORMATS as readonly string[]).includes(value)
    ? (value as LegacyArchiveFormat)
    : null;
}

function parseOptionalRecordCount(value: FormDataEntryValue | null): number | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (!/^\d{1,10}$/.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_RECORD_COUNT) {
    return undefined;
  }
  return parsed;
}

function parseOptionalNotes(value: FormDataEntryValue | null): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > 300) return undefined;
  return trimmed;
}

export async function toggleCompleteness(form: FormData) {
  const { db, sandbox } = await uatContext();
  if (!sandbox) fail("denied");

  const entityType = parseEntityType(form.get("entity_type"));
  const rawEntityId = form.get("entity_id");
  const entityId = isUuid(rawEntityId) ? rawEntityId : null;
  const rawIncomplete = form.get("incomplete");
  const incomplete =
    rawIncomplete === "true" ? true : rawIncomplete === "false" ? false : null;

  if (entityType === null || entityId === null || incomplete === null) {
    fail("invalid");
  }

  let note: string | null = null;
  if (incomplete) {
    note = validateTextLength(form.get("note"), 1, 240);
    if (note === null) {
      fail("invalid");
    }
  }

  const { error } = await db.rpc("uat_set_record_completeness", {
    p_household: sandbox.id,
    p_entity_type: entityType,
    p_entity_id: entityId,
    p_incomplete: incomplete,
    p_note: note,
  });

  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === "denied") fail("denied");
    if (mapped.code === "invalid") fail("invalid");
    fail("error");
  }

  succeed(incomplete ? "flagged" : "cleared");
}

export async function registerLegacyArchive(form: FormData) {
  const { db, member, sandbox } = await uatContext();
  if (!sandbox || member.role !== "admin") {
    fail("denied");
  }

  const label = validateTextLength(form.get("label"), 1, 140);
  const periodCovered = validateTextLength(form.get("period_covered"), 1, 80);
  const sourceFormat = parseSourceFormat(form.get("source_format"));
  const rawChecksum = form.get("checksum_sha256");
  const checksum = typeof rawChecksum === "string" ? rawChecksum.trim() : "";
  const recordCount = parseOptionalRecordCount(form.get("record_count"));
  const storageLocation = validateTextLength(form.get("storage_location"), 1, 200);
  const notes = parseOptionalNotes(form.get("notes"));

  if (
    label === null ||
    periodCovered === null ||
    sourceFormat === null ||
    !isValidSha256(checksum) ||
    recordCount === undefined ||
    storageLocation === null ||
    notes === undefined
  ) {
    fail("invalid");
  }

  const { error } = await db.rpc("uat_register_legacy_archive", {
    p_household: sandbox.id,
    p_label: label,
    p_period_covered: periodCovered,
    p_source_format: sourceFormat,
    p_checksum_sha256: checksum,
    p_record_count: recordCount,
    p_storage_location: storageLocation,
    p_notes: notes,
  });

  if (error) {
    const mapped = mapRpcError(error, undefined, { allowConflict: true });
    if (mapped.code === "denied") fail("denied");
    if (mapped.code === "conflict") fail("duplicate");
    if (mapped.code === "invalid") fail("invalid");
    fail("error");
  }

  succeed("archived");
}
