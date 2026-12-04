"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { uatContext } from "../../../lib/uat-context";

function finish(status: string): never {
  revalidatePath("/dashboard/household");
  revalidatePath("/dashboard/more");
  redirect(`/dashboard/household?status=${status}`);
}

export async function invitePartner(form: FormData) {
  const { db, member } = await uatContext();
  if (member.role !== "admin") finish("denied");

  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const displayName = String(form.get("display_name") ?? "").trim();

  if (!email || email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    finish("invalid_email");
  }
  if (!displayName || displayName.length > 80) {
    finish("invalid_name");
  }

  const { error } = await db.rpc("admin_invite_partner", {
    p_email: email,
    p_display_name: displayName,
  });

  if (error) {
    if (error.code === "23505") finish("already_used");
    if (error.code === "22023") finish("limit");
    finish("error");
  }

  finish("invited");
}

export async function revokePendingInvite(form: FormData) {
  const { db, member } = await uatContext();
  if (member.role !== "admin") finish("denied");

  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email) finish("error");

  const { error } = await db.rpc("admin_revoke_pending_invite", {
    p_email: email,
  });

  finish(error ? "error" : "revoked");
}

export async function resetDummyData(form: FormData) {
  const { db, member, sandbox } = await uatContext();
  if (!sandbox || member.role !== "admin") finish("denied");

  const confirmed = form.get("confirm_reset") === "on";
  if (!confirmed) finish("invalid");

  const { error } = await db.rpc("admin_reset_sandbox_data", {
    p_household: sandbox.id,
    p_confirm: "RESET",
  });

  if (error) finish("error");

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/bills");
  revalidatePath("/dashboard/uat");
  revalidatePath("/dashboard/transactions");
  revalidatePath("/dashboard/calendar");
  revalidatePath("/dashboard/debts");
  revalidatePath("/dashboard/assets");
  revalidatePath("/dashboard/shopping");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/reminders");
  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard/opening");
  revalidatePath("/dashboard/backup");
  finish("reset");
}

export async function lockDummyReset(form: FormData) {
  const { db, member, sandbox } = await uatContext();
  if (!sandbox || member.role !== "admin") finish("denied");

  const confirmed = form.get("confirm_lock") === "on";
  if (!confirmed) finish("invalid");

  const { error } = await db.rpc("admin_lock_dummy_reset", {
    p_household: sandbox.id,
    p_confirm: "KUNCI",
  });

  if (error) finish("error");
  finish("locked");
}
