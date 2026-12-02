import { NextRequest, NextResponse } from "next/server";
import { uatContext } from "../../../../lib/uat-context";
import { period, reportCsv, type FinanceReport } from "../../../../lib/finance-report";
import { reportXlsx, zipFiles } from "../../../../lib/report-archive";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const {db,sandbox}=await uatContext();const p=period(req.nextUrl.searchParams.get("period"));const format=req.nextUrl.searchParams.get("format");
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
 if(!sandbox||!["csv","json","xlsx","zip"].includes(format??""))return NextResponse.json({error:"Export unavailable"},{status:400,headers});
 const {data,error}=await db.rpc("uat_finance_report",{p_household:sandbox.id,p_from:p.from,p_to:p.to});
 if(error||!data)return NextResponse.json({error:"Export unavailable; choose a smaller period"},{status:400,headers});
 const report=data as FinanceReport;
 const json=JSON.stringify({schema_version:1,currency:"MYR",amount_unit:"sen",workspace:"UAT",period:p.period,report},null,2);
 const csv=reportCsv(report);
 const body=format==="xlsx"?reportXlsx(report):format==="zip"?zipFiles({"report.xlsx":reportXlsx(report),"report.csv":csv,"report.json":json}):Buffer.from(format==="csv"?csv:json);
 if(body.length>4000000)return NextResponse.json({error:"Export too large; choose a smaller period"},{status:413,headers});
 const mime=format==="xlsx"?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":format==="zip"?"application/zip":format==="csv"?"text/csv; charset=utf-8":"application/json; charset=utf-8";
 return new NextResponse(new Uint8Array(body),{headers:{...headers,"Content-Type":mime,"Content-Disposition":'attachment; filename="zaimu-uat-'+p.period+'.'+format+'"'}});
}
