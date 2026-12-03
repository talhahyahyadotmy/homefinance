"use server";
import { redirect, unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { uatContext } from "../../../lib/uat-context";
import {
  errInvalid,
  isIsoDate,
  isUuid,
  mapRpcError,
  okSaved,
  parseMyrToSen,
  validateTextLength,
  type ActionState,
} from "../../../lib/action-state";

const path="/dashboard/debts";
const MAX_DEBT_SEN = 1_000_000_000_000;
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
function sen(v:FormDataEntryValue|null){if(typeof v!=="string"||!/^\d{1,10}(\.\d{1,2})?$/.test(v))return null;const [w,f=""]=v.split(".");return Number(w)*100+Number(f.padEnd(2,"0"));}
function date(v:FormDataEntryValue|null):v is string{return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v);}
function finish(status:string):never{revalidatePath(path);redirect(path+"?status="+status);}
function todayMyt():string{
 return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}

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

export async function createDebtState(_prev:ActionState|null,form:FormData):Promise<ActionState>{
 const rawRequest=form.get("request");
 const validRequestId=isUuid(rawRequest)?rawRequest:undefined;

 let ctx:Awaited<ReturnType<typeof uatContext>>;
 try{
  ctx=await uatContext();
 }catch(err){
  unstable_rethrow(err);
  return mapRpcError(err,validRequestId,{unavailable:true});
 }
 const {db,sandbox}=ctx;
 if(!sandbox){
  return {
   ok:false,
   code:"denied",
   ...(validRequestId?{requestId:validRequestId}:{}),
   message:"Sandbox UAT belum aktif. Sila aktifkan sandbox melalui Bills terlebih dahulu.",
   retryable:false,
  };
 }

 const fieldErrors:Record<string,string>={};
 if(!validRequestId){
  fieldErrors.request="ID permintaan tidak sah. Muat semula halaman dan cuba lagi.";
 }

 const name=validateTextLength(form.get("name"),1,120);
 if(name===null){
  fieldErrors.name="Masukkan nama hutang antara 1 hingga 120 aksara.";
 }

 const rawDirection=form.get("direction");
 const direction=rawDirection==="payable"||rawDirection==="receivable"?rawDirection:null;
 if(direction===null){
  fieldErrors.direction="Pilih jenis hutang yang sah (payable atau receivable).";
 }

 const principal=parseMyrToSen(form.get("principal"));
 if(principal===null||principal<=0||principal>MAX_DEBT_SEN){
  fieldErrors.principal="Masukkan amaun prinsipal lebih daripada RM 0.00 (maksimum 2 tempat perpuluhan).";
 }

 const rawOpening=form.get("opening");
 const today=todayMyt();
 const opening=isIsoDate(rawOpening)?rawOpening:null;
 if(opening===null){
  fieldErrors.opening="Masukkan tarikh kalendar yang sah (YYYY-MM-DD).";
 }else if(opening>today){
  fieldErrors.opening="Tarikh baki pembukaan tidak boleh melebihi hari ini.";
 }

 if(Object.keys(fieldErrors).length>0||!validRequestId||name===null||direction===null||principal===null||opening===null){
  return errInvalid(fieldErrors,"Semak maklumat baki pembukaan hutang dan cuba lagi.",validRequestId);
 }

 try{
  const {error}=await db.rpc("create_uat_debt",{
   p_household:sandbox.id,
   p_request:validRequestId,
   p_name:name,
   p_direction:direction,
   p_principal:principal,
   p_opening:opening,
  });
  if(error){
   return mapRpcError(error,validRequestId,{
    allowConflict:true,
    invalidMessage:"Operasi ditolak. Semak amaun prinsipal dan tarikh baki pembukaan.",
    conflictMessage:"ID permintaan ini telah digunakan untuk rekod berbeza. Ubah borang atau muat semula halaman.",
   });
  }
 }catch(err){
  unstable_rethrow(err);
  return mapRpcError(err,validRequestId);
 }

 revalidatePath(path);
 revalidatePath("/dashboard");
 return okSaved(validRequestId,"Baki pembukaan hutang disimpan. Tiada aliran tunai dicipta.");
}

export async function settleDebtState(_prev:ActionState|null,form:FormData):Promise<ActionState>{
 const rawRequest=form.get("request");
 const validRequestId=isUuid(rawRequest)?rawRequest:undefined;

 let ctx:Awaited<ReturnType<typeof uatContext>>;
 try{
  ctx=await uatContext();
 }catch(err){
  unstable_rethrow(err);
  return mapRpcError(err,validRequestId,{unavailable:true});
 }
 const {db,sandbox}=ctx;
 if(!sandbox){
  return {
   ok:false,
   code:"denied",
   ...(validRequestId?{requestId:validRequestId}:{}),
   message:"Sandbox UAT belum aktif. Sila aktifkan sandbox melalui Bills terlebih dahulu.",
   retryable:false,
  };
 }

 const fieldErrors:Record<string,string>={};
 if(!validRequestId){
  fieldErrors.request="ID permintaan tidak sah. Muat semula halaman dan cuba lagi.";
 }

 const rawDebt=form.get("debt");
 const debtId=isUuid(rawDebt)?rawDebt:null;
 if(debtId===null){
  fieldErrors.debt="Akaun hutang tidak sah.";
 }

 const principal=parseMyrToSen(form.get("principal"));
 if(principal===null||principal>MAX_DEBT_SEN){
  fieldErrors.principal="Masukkan amaun prinsipal yang sah (RM 0.00 atau lebih, maksimum 2 tempat perpuluhan).";
 }

 const interest=parseMyrToSen(form.get("interest"));
 if(interest===null||interest>MAX_DEBT_SEN){
  fieldErrors.interest="Masukkan amaun faedah yang sah (RM 0.00 atau lebih, maksimum 2 tempat perpuluhan).";
 }

 const personal=parseMyrToSen(form.get("personal"));
 if(personal===null){
  fieldErrors.personal="Masukkan amaun dana peribadi yang sah (RM 0.00 atau lebih, maksimum 2 tempat perpuluhan).";
 }

 if(principal!==null&&interest!==null){
  const total=principal+interest;
  if(!Number.isSafeInteger(total)||total<=0){
   fieldErrors.principal="Jumlah prinsipal dan faedah mesti melebihi RM 0.00.";
  }else if(personal!==null&&personal>total){
   fieldErrors.personal="Dana peribadi tidak boleh melebihi jumlah prinsipal dan faedah.";
  }
 }

 const rawDate=form.get("date");
 const today=todayMyt();
 const occurred=isIsoDate(rawDate)?rawDate:null;
 if(occurred===null){
  fieldErrors.date="Masukkan tarikh kalendar yang sah (YYYY-MM-DD).";
 }else if(occurred>today){
  fieldErrors.date="Tarikh penyelesaian tidak boleh melebihi hari ini.";
 }

 if(
  Object.keys(fieldErrors).length>0||
  !validRequestId||
  debtId===null||
  principal===null||
  interest===null||
  personal===null||
  occurred===null
 ){
  return errInvalid(fieldErrors,"Semak amaun dan tarikh penyelesaian sebelum menyimpan.",validRequestId);
 }

 try{
  const {error}=await db.rpc("settle_uat_debt",{
   p_household:sandbox.id,
   p_debt:debtId,
   p_request:validRequestId,
   p_principal:principal,
   p_interest:interest,
   p_date:occurred,
   p_personal:personal,
  });
  if(error){
   return mapRpcError(error,validRequestId,{
    allowConflict:true,
    invalidMessage:"Operasi ditolak. Semak baki prinsipal, tarikh atau sumber dana.",
    conflictMessage:"ID permintaan ini telah digunakan untuk penyelesaian berbeza. Ubah borang atau muat semula halaman.",
   });
  }
  const [{data:debt},{data:prof}]=await Promise.all([
   db.from("debt_accounts").select("name,direction").eq("id",debtId).maybeSingle(),
   db.from("profiles").select("display_name").eq("user_id",ctx.user.id).maybeSingle(),
  ]);
  if(debt?.direction==="payable"){
   const {notifyPartnerPaymentPush}=await import("../../../lib/partner-notify");
   await notifyPartnerPaymentPush(db,sandbox.id,{
    actorName:prof?.display_name,
    description:debt.name||"bayaran hutang",
    amountSen:principal+interest,
    categoryLabel:"Bayaran Hutang",
   });
  }
 }catch(err){
  unstable_rethrow(err);
  return mapRpcError(err,validRequestId);
 }

 revalidatePath(path);
 revalidatePath("/dashboard");
 revalidatePath("/dashboard/notifications");
 return okSaved(validRequestId,"Bayaran atau kutipan hutang disimpan.");
}

export async function reconcileDebtStatement(form:FormData){
 const {db,sandbox}=await uatContext();
 const debtId=form.get("debt");
 const statementOn=form.get("statement_on");
 const balance=parseMyrToSen(form.get("statement_balance"));
 const note=validateTextLength(form.get("note"),0,240);
 const {redirect}=await import("next/navigation");
 if(!sandbox||!isUuid(debtId)||!isIsoDate(statementOn)||balance===null||balance<0||balance>MAX_DEBT_SEN){
  return redirect(path+"?status=invalid");
 }
 const {error}=await db.rpc("reconcile_uat_debt_statement",{
  p_household:sandbox.id,
  p_debt:debtId,
  p_statement_on:statementOn,
  p_statement_balance_sen:balance,
  p_note:note||null,
 });
 revalidatePath(path);
 return redirect(path+"?status="+(error?"error":"reconciled"));
}

