import { NextResponse } from "next/server";
import { uatContext } from "../../../../lib/uat-context";
export const dynamic="force-dynamic";
export async function GET(){
 const {db,sandbox,member}=await uatContext();
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
 if(!sandbox||member.role!=="admin")return NextResponse.json({error:"Unavailable"},{status:403,headers});
 const {data,error}=await db.rpc("uat_backup_snapshot",{p_household:sandbox.id});
 if(error||!data)return NextResponse.json({error:"Snapshot failed"},{status:400,headers});
 return NextResponse.json(data,{headers});
}
