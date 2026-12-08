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

export async function updateMemberDisplayName(form: FormData) {
  const { db, user, member } = await uatContext();

  const targetUserId = String(form.get("target_user_id") ?? "").trim();
  const displayName = String(form.get("display_name") ?? "").trim();

  if (!targetUserId || !/^[0-9a-f-]{36}$/i.test(targetUserId)) {
    finish("error");
  }
  if (!displayName || displayName.length > 80) {
    finish("invalid_name");
  }
  if (member.role !== "admin" && targetUserId !== user.id) {
    finish("denied");
  }

  const { error } = await db.rpc("update_member_display_name", {
    p_target_user_id: targetUserId,
    p_display_name: displayName,
  });

  if (error) finish("error");

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/bills");
  revalidatePath("/dashboard/transactions");
  revalidatePath("/dashboard/debts");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/notifications");
  finish("renamed");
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
