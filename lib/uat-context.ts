import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { appOrigin, createClient, isCanonicalHost } from "./supabase/server";

/**
 * Memoized per-request household/auth context via React.cache() so layout.tsx and page.tsx
 * share a single own_uat_context RPC instead of calling it twice on every navigation.
 */
export const uatContext = cache(async function uatContext() {
  if (!isCanonicalHost((await headers()).get("host"))) redirect(appOrigin);
  const db = await createClient();
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user || user.app_metadata.provider !== "google") redirect("/?error=session");
  // One RLS-aware read replaces sequential membership and sandbox queries.
  const { data: ctx, error: ce } = await db.rpc("own_uat_context");
  if (ce) throw new Error("Ruang kerja tidak tersedia");
  if (!ctx || typeof ctx.household_id !== "string" || !["admin", "member"].includes(ctx.role)) {
    redirect("/?error=access");
  }
  if (ctx.sandbox_id !== null && typeof ctx.sandbox_id !== "string") {
    throw new Error("Ruang kerja tidak tersedia");
  }
  const member = { household_id: ctx.household_id as string, role: ctx.role as "admin" | "member" };
  const sandbox = ctx.sandbox_id === null ? null : { id: ctx.sandbox_id as string };
  return { db, user, member, sandbox };
});
