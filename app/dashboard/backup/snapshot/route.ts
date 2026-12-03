import { NextRequest, NextResponse } from "next/server";
import { uatContext } from "../../../../lib/uat-context";
export const dynamic="force-dynamic";
export async function GET(request: NextRequest){
 const {db,sandbox,member}=await uatContext();
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
 if(!sandbox||member.role!=="admin")return NextResponse.json({error:"Unavailable"},{status:403,headers});
 const version=request.nextUrl.searchParams.get("version");
 if(version!==null&&version!=="1"&&version!=="2"){
  return NextResponse.json({error:"Unsupported snapshot version"},{status:400,headers});
 }
 const rpcName=version==="1"?"uat_backup_snapshot":"uat_backup_snapshot_v2";
 const {data,error}=await db.rpc(rpcName,{p_household:sandbox.id});
 if(error||!data)return NextResponse.json({error:"Snapshot failed"},{status:400,headers});
 return NextResponse.json(data,{headers});
}
