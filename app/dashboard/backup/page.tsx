import { ModuleHeader, SandboxEmpty } from "../module-ui";
import { uatContext } from "../../../lib/uat-context";
import BackupClient from "./backup-client";
export const dynamic="force-dynamic";
export const revalidate=0;
export default async function Backup(){
 const {member,sandbox}=await uatContext();
 return <main className="zaimu-module"><ModuleHeader title="Backup & Recovery"/><p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">UAT ONLY · Manual encrypted financial snapshot. Bukan full disaster recovery. Akaun, credential, notifikasi dan lampiran tidak termasuk. Tiada restore ke database atau auto backup Drive lagi.</p>{member.role==="admin"&&sandbox?<BackupClient/>:<p className="zaimu-empty">Admin dengan sandbox aktif sahaja.</p>}</main>;
}
