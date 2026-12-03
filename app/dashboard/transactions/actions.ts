"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uatContext } from "../../../lib/uat-context";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
function sen(v:FormDataEntryValue|null){if(typeof v!=="string"||!/^\d{1,7}(\.\d{1,2})?$/.test(v))return null;const [w,f=""]=v.split(".");return Number(w)*100+Number(f.padEnd(2,"0"));}
function finish(status:string):never{revalidatePath("/dashboard");redirect("/dashboard/transactions?status="+status);}
export async function manageTransaction(form:FormData){
 const {db,member,sandbox}=await uatContext();const id=form.get("id"),operation=form.get("operation");
 if(!sandbox||!uuid(id)||typeof operation!=="string"||!["create","edit","soft_delete","restore"].includes(operation))finish("invalid");
 if(operation==="restore"&&member.role!=="admin")finish("error");
 let payload:Record<string,unknown>={};
 if(operation==="create"||operation==="edit"){
 const description=form.get("description"),kind=form.get("kind"),date=form.get("date"),amount=sen(form.get("amount")),personal=sen(form.get("personal")),revision=form.get("revision");
 if(typeof description!=="string"||!description.trim()||description.length>240||(kind!=="expense"&&kind!=="income")||typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||amount===null||amount<=0||personal===null||personal>amount||(kind==="income"&&personal!==0)||(operation==="edit"&&(typeof revision!=="string"||!/^\d{1,15}$/.test(revision))))finish("invalid");
 payload={description,kind,date,amount_sen:amount,personal_sen:personal,revision};
 }
 const {error}=await db.rpc("manual_uat_transaction",{p_household:sandbox.id,p_id:id,p_action:operation,p_payload:payload});
 finish(error?"error":"saved");
}
