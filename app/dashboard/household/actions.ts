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
