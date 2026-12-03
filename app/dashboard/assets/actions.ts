"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uatContext } from "../../../lib/uat-context";
import { notifyPartnerPaymentPush } from "../../../lib/partner-notify";

const path="/dashboard/assets";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
function date(v:unknown):v is string{return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v);}
function optDate(v:FormDataEntryValue|null){return v===""||v===null?null:date(v)?v:undefined;}
function integer(v:FormDataEntryValue|null,max:number){if(v===""||v===null)return null;if(typeof v!=="string"||!/^\d{1,8}$/.test(v)||Number(v)>max)return undefined;return Number(v);}
function sen(v:FormDataEntryValue|null){if(typeof v!=="string"||!/^\d{1,7}(\.\d{1,2})?$/.test(v))return null;const [w,f=""]=v.split(".");return Number(w)*100+Number(f.padEnd(2,"0"));}
function finish(status:string):never{revalidatePath(path);revalidatePath("/dashboard/notifications");redirect(path+"?status="+status);}
export async function createAsset(form:FormData){
 const {db,sandbox}=await uatContext();
 const req=form.get("request"),name=form.get("name"),type=form.get("type"),km=integer(form.get("km"),10000000),road=optDate(form.get("road")),insurance=optDate(form.get("insurance")),warranty=optDate(form.get("warranty"));
 if(!sandbox||!uuid(req)||typeof name!=="string"||!name.trim()||name.length>120||typeof type!=="string"||!["car","motorcycle","air_conditioner","appliance","property","other"].includes(type)||km===undefined||road===undefined||insurance===undefined||warranty===undefined)finish("invalid");
 const {error}=await db.rpc("create_uat_asset",{p_household:sandbox.id,p_request:req,p_name:name,p_type:type,p_km:km,p_road_tax:road,p_insurance:insurance,p_warranty:warranty});
 finish(error?"error":"asset");
}
export async function recordService(form:FormData){
 const {db,sandbox}=await uatContext();
 const req=form.get("request"),asset=form.get("asset"),serviced=form.get("date"),km=integer(form.get("km"),10000000),merchant=form.get("merchant");
 if(!sandbox||!uuid(req)||!uuid(asset)||!date(serviced)||km===undefined||typeof merchant!=="string"||merchant.length>120)finish("invalid");
 const items=[];
 for(let i=0;i<10;i++){
 const name=form.get("name"+i);
 if(typeof name!=="string"||!name.trim()){if(i===0)finish("invalid");continue;}
 const quantity=integer(form.get("qty"+i),1000),amount=sen(form.get("amount"+i)),days=integer(form.get("days"+i),36500),mileage=integer(form.get("mileage"+i),1000000);
 if(name.length>120||quantity===undefined||quantity===null||quantity<1||amount===null||days===undefined||days===0||mileage===undefined||mileage===0||(mileage!==null&&km===null))finish("invalid");
 items.push({name:name.trim(),quantity,amount_sen:amount,interval_days:days,interval_km:mileage});
 }
 const {error}=await db.rpc("record_uat_service",{p_household:sandbox.id,p_asset:asset,p_request:req,p_date:serviced,p_km:km,p_merchant:merchant,p_items:items});
 finish(error?"error":"service");
}
export async function payService(form:FormData){
 const {db,user,sandbox}=await uatContext();const req=form.get("request"),service=form.get("service"),paid=form.get("date"),personal=sen(form.get("personal"));
 if(!sandbox||!uuid(req)||!uuid(service)||!date(paid)||personal===null)finish("invalid");
 const {data:txId,error}=await db.rpc("pay_uat_service",{p_household:sandbox.id,p_service:service,p_request:req,p_date:paid,p_personal:personal});
 if(!error&&txId){
  const [{data:prof},{data:tx}]=await Promise.all([
   db.from("profiles").select("display_name").eq("user_id",user.id).maybeSingle(),
   db.from("transactions").select("description,amount_sen").eq("id",txId).maybeSingle(),
  ]);
  if(tx&&Number(tx.amount_sen)>0){
   await notifyPartnerPaymentPush(db,sandbox.id,{
    actorName:prof?.display_name,
    description:tx.description||"bayaran servis aset",
    amountSen:Number(tx.amount_sen),
    categoryLabel:"Bayaran Servis Aset",
   });
  }
 }
 finish(error?"error":"paid");
}
