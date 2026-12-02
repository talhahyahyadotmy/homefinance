import { uatContext } from "../../../lib/uat-context";
import BackupClient from "./backup-client";
export const dynamic="force-dynamic";
export const revalidate=0;
export default async function Backup(){
 const {member,sandbox}=await uatContext();
 return <main className="mx-auto min-h-screen max-w-3xl space-y-5 px-5 py-8"><header className="flex justify-between"><h1 className="text-2xl font-bold">Backup &amp; Recovery</h1><a href="/dashboard" className="text-sm text-blue-700 underline">Home</a></header><p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">UAT ONLY · Manual encrypted financial snapshot. Bukan full disaster recovery. Akaun, credential, notifikasi dan lampiran tidak termasuk. Tiada restore ke database atau auto backup Drive lagi.</p>{member.role==="admin"&&sandbox?<BackupClient/>:<p>Admin dengan sandbox aktif sahaja.</p>}</main>;
}
