import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { appOrigin, createClient, isCanonicalHost } from "./supabase/server";
export async function uatContext() {
  if (!isCanonicalHost((await headers()).get("host"))) redirect(appOrigin);
  const db = await createClient();
  const {data:{user},error}=await db.auth.getUser();
  if(error || !user || user.app_metadata.provider!=="google") redirect("/?error=session");
  // One RLS-aware read replaces sequential membership and sandbox queries.
  const {data:ctx,error:ce}=await db.rpc("own_uat_context");
  if(ce) throw new Error("UAT workspace unavailable");
  if(!ctx || typeof ctx.household_id!=="string" || !["admin","member"].includes(ctx.role)) redirect("/?error=access");
  if(ctx.sandbox_id!==null && typeof ctx.sandbox_id!=="string") throw new Error("UAT workspace unavailable");
  const member={household_id:ctx.household_id as string,role:ctx.role as "admin"|"member"};
  const sandbox=ctx.sandbox_id===null?null:{id:ctx.sandbox_id as string};
  return {db,user,member,sandbox};
}
