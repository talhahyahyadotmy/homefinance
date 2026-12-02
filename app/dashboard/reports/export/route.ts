import { NextRequest, NextResponse } from "next/server";
import { uatContext } from "../../../../lib/uat-context";
import { period, reportCsv, type FinanceReport } from "../../../../lib/finance-report";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const {db,sandbox}=await uatContext();const p=period(req.nextUrl.searchParams.get("period"));const format=req.nextUrl.searchParams.get("format");
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
 if(!sandbox||!["csv","json"].includes(format??""))return NextResponse.json({error:"Export unavailable"},{status:400,headers});
 const {data,error}=await db.rpc("uat_finance_report",{p_household:sandbox.id,p_from:p.from,p_to:p.to});
 if(error||!data)return NextResponse.json({error:"Export unavailable; choose a smaller period"},{status:400,headers});
 const report=data as FinanceReport;
 return new NextResponse(format==="csv"?reportCsv(report):JSON.stringify({schema_version:1,currency:"MYR",amount_unit:"sen",workspace:"UAT",period:p.period,report},null,2),{headers:{...headers,"Content-Type":format==="csv"?"text/csv; charset=utf-8":"application/json; charset=utf-8","Content-Disposition":'attachment; filename="zaimu-uat-'+p.period+'.'+format+'"'}});
}
