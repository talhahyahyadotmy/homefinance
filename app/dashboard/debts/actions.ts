"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uatContext } from "../../../lib/uat-context";

const path="/dashboard/debts";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
function sen(v:FormDataEntryValue|null){if(typeof v!=="string"||!/^\d{1,10}(\.\d{1,2})?$/.test(v))return null;const [w,f=""]=v.split(".");return Number(w)*100+Number(f.padEnd(2,"0"));}
function date(v:FormDataEntryValue|null):v is string{return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v);}
function finish(status:string):never{revalidatePath(path);redirect(path+"?status="+status);}
export async function createDebt(form:FormData){
 const {db,sandbox}=await uatContext();
 const request=form.get("request"),name=form.get("name"),direction=form.get("direction"),principal=sen(form.get("principal")),opening=form.get("opening");
 if(!sandbox||!uuid(request)||typeof name!=="string"||!name.trim()||name.length>120||(direction!=="payable"&&direction!=="receivable")||principal===null||principal<=0||!date(opening))finish("invalid");
 const {error}=await db.rpc("create_uat_debt",{p_household:sandbox.id,p_request:request,p_name:name,p_direction:direction,p_principal:principal,p_opening:opening});
 finish(error?"error":"created");
}
export async function settleDebt(form:FormData){
 const {db,sandbox}=await uatContext();
 const request=form.get("request"),debt=form.get("debt"),principal=sen(form.get("principal")),interest=sen(form.get("interest")),personal=sen(form.get("personal")),occurred=form.get("date");
 if(!sandbox||!uuid(request)||!uuid(debt)||principal===null||interest===null||personal===null||principal+interest<=0||personal>principal+interest||!date(occurred))finish("invalid");
 const {error}=await db.rpc("settle_uat_debt",{p_household:sandbox.id,p_debt:debt,p_request:request,p_principal:principal,p_interest:interest,p_date:occurred,p_personal:personal});
 finish(error?"error":"settled");
}
