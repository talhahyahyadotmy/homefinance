"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uatContext } from "../../../lib/uat-context";
import { notifyPartnerPaymentPush } from "../../../lib/partner-notify";
const path="/dashboard/shopping";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
function sen(v:FormDataEntryValue|null){if(v===""||v===null)return null;if(typeof v!=="string"||!/^\d{1,7}(\.\d{1,2})?$/.test(v))return undefined;const [w,f=""]=v.split(".");return Number(w)*100+Number(f.padEnd(2,"0"));}
function date(v:unknown):v is string{return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v);}
function finish(status:string):never{revalidatePath(path);revalidatePath("/dashboard/calendar");revalidatePath("/dashboard/notifications");redirect(path+"?status="+status);}
export async function shoppingAction(form:FormData){
 const {db,user,sandbox}=await uatContext();
 const action=form.get("operation"),list=form.get("list");
 if(!sandbox||!uuid(list))finish("invalid");
 let payload:Record<string,unknown>={};
 if(action==="create_list"){
 const name=form.get("name"),d=form.get("date");
 if(typeof name!=="string"||!name.trim()||name.length>120||!date(d))finish("invalid");
 payload={name,date:d};
 }else if(action==="add_item"){
 const item=form.get("item"),name=form.get("name"),q=form.get("quantity"),unit=form.get("unit"),estimate=sen(form.get("estimate"));
 if(!uuid(item)||typeof name!=="string"||!name.trim()||name.length>120||typeof q!=="string"||!/^\d{1,7}(\.\d{1,3})?$/.test(q)||Number(q)<=0||Number(q)>1000000||typeof unit!=="string"||!["unit","kg","g","l","ml"].includes(unit)||estimate===undefined)finish("invalid");
 payload={item,name,quantity:Number(q),unit,estimated_sen:estimate};
 }else if(action==="check_item"){
 const item=form.get("item"),actual=sen(form.get("actual")),checked=form.get("checked")==="on";
 if(!uuid(item)||actual===undefined)finish("invalid");
 payload={item,actual_sen:actual,checked};
 }else if(action==="checkout"){
 const request=form.get("request"),d=form.get("date"),merchant=form.get("merchant"),personal=sen(form.get("personal")),revision=form.get("revision");
 if(!uuid(request)||!date(d)||typeof merchant!=="string"||!merchant.trim()||merchant.length>120||personal===null||personal===undefined||typeof revision!=="string"||!/^\d{1,15}$/.test(revision))finish("invalid");
 payload={request,date:d,merchant,personal_sen:personal,revision};
 }else finish("invalid");
 const {data:txId,error}=await db.rpc("shopping_uat",{p_household:sandbox.id,p_action:action,p_list:list,p_payload:payload});
 if(!error&&action==="checkout"&&txId){
  const [{data:prof},{data:tx}]=await Promise.all([
   db.from("profiles").select("display_name").eq("user_id",user.id).maybeSingle(),
   db.from("transactions").select("description,amount_sen").eq("id",txId).maybeSingle(),
  ]);
  if(tx&&Number(tx.amount_sen)>0){
   await notifyPartnerPaymentPush(db,sandbox.id,{
    actorName:prof?.display_name,
    description:tx.description||`Belian di ${String(payload.merchant??"kedai")}`,
    amountSen:Number(tx.amount_sen),
    categoryLabel:"Checkout Belian",
   });
  }
 }
 finish(error?"error":"saved");
}
