"use client";
import { useRef,useState } from "react";
import { encryptSnapshot,decryptSnapshot } from "../../../lib/backup-crypto";
export default function BackupClient(){
 const [pass,setPass]=useState("");const [busy,setBusy]=useState(false);const [status,setStatus]=useState("");const [counts,setCounts]=useState<{table:string;count:number}[]>([]);const file=useRef<HTMLInputElement>(null);
 async function run(mode:"export"|"verify"){
 if(busy)return;
 setBusy(true);setStatus("");setCounts([]);
 try{
 if(pass.length<16||pass.length>256)throw new Error("Passphrase length");
 if(mode==="export"){
 const r=await fetch("/dashboard/backup/snapshot",{cache:"no-store",credentials:"same-origin",redirect:"error"});
 if(!r.ok)throw new Error("Snapshot unavailable");
 const encrypted=await encryptSnapshot(await r.text(),pass);
 const url=URL.createObjectURL(new Blob([encrypted],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="zaimu-uat-"+new Date().toISOString().slice(0,10)+".encrypted.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 setStatus("Fail encrypted disediakan untuk dimuat turun. Simpan passphrase secara berasingan.");
 }else{
 const f=file.current?.files?.[0];if(!f||f.size>21000000)throw new Error("Invalid file");
 const verified=await decryptSnapshot(await f.text(),pass);setCounts(verified.counts);setStatus("Decryption dan semakan struktur berjaya. Tiada rekod dipulihkan atau diubah.");
 }
 }catch{setStatus("Operasi gagal. Semak passphrase, format fail, akses dan sambungan.");}
 finally{setBusy(false);setPass("");}
 }
 return <section className="zaimu-card p-5 space-y-4"><label className="block text-sm font-semibold">Passphrase backup (16–256 aksara)<input type="password" autoComplete="new-password" value={pass} onChange={e=>setPass(e.target.value)} maxLength={256} className="mt-1 block w-full rounded-xl border p-3"/></label><p className="text-xs text-slate-600">Gunakan passphrase unik yang panjang. Ia hanya digunakan pada peranti ini, tidak dihantar ke server. Jika hilang, fail tidak dapat dibuka.</p><button type="button" disabled={busy||pass.length<16} onClick={()=>run("export")} className="zaimu-action disabled:opacity-50">Download encrypted snapshot</button><hr className="border-slate-200"/><label className="block text-sm">Verify encrypted file (read-only)<input ref={file} type="file" accept=".json,application/json" className="mt-2 block w-full text-xs"/></label><button type="button" disabled={busy||pass.length<16} onClick={()=>run("verify")} className="zaimu-secondary disabled:opacity-50">Verify backup</button><p role="status" className="text-sm">{busy?"Processing locally…":status}</p>{counts.map(c=><div key={c.table} className="zaimu-row text-xs"><span>{c.table}</span><b>{c.count}</b></div>)}</section>;
}
