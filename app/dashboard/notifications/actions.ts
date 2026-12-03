"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { uatContext } from "../../../lib/uat-context";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function finish(status: string): never {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard/uat");
  redirect(`/dashboard/notifications?status=${status}`);
}

export async function markNotificationRead(form: FormData) {
  const { db, sandbox } = await uatContext();
  const id = form.get("notification");
  if (!sandbox || typeof id !== "string" || !UUID_RE.test(id)) finish("invalid");

  const { error } = await db.rpc("uat_mark_notifications_read", {
    p_household: sandbox.id,
    p_notification_id: id,
  });
  finish(error ? "error" : "read");
}

export async function markAllNotificationsRead() {
  const { db, sandbox } = await uatContext();
  if (!sandbox) finish("invalid");

  const { error } = await db.rpc("uat_mark_notifications_read", {
    p_household: sandbox.id,
    p_notification_id: null,
  });
  finish(error ? "error" : "read_all");
}
