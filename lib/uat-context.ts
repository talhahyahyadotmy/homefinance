import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { appOrigin, createClient } from "./supabase/server";

export async function uatContext() {
  if ((await headers()).get("host") !== "myzaimu.vercel.app") redirect(appOrigin);
  const db = await createClient();
  const {data:{user},error}=await db.auth.getUser();
  if(error || !user || user.app_metadata.provider!=="google") redirect("/?error=session");
  const {data:member,error:me}=await db.from("household_members").select("household_id,role,households!inner(is_uat)").eq("user_id",user.id).eq("active",true).eq("households.is_uat",false).maybeSingle();
  if(me || !member) redirect("/?error=access");
  const {data:sandbox,error:se}=await db.from("households").select("id").eq("uat_parent_id",member.household_id).maybeSingle();
  if(se) throw new Error("UAT workspace unavailable");
  return {db,user,member,sandbox};
}
