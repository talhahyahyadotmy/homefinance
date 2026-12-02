const iterations=600000;
const encoder=new TextEncoder();
function encode(a:Uint8Array){let s="";for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));return btoa(s);}
function decode(s:string){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
async function key(passphrase:string,salt:Uint8Array<ArrayBuffer>){
 if(passphrase.length<16||passphrase.length>256)throw new Error("Use a passphrase of 16–256 characters.");
 const material=await crypto.subtle.importKey("raw",encoder.encode(passphrase),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
const aad=encoder.encode("zaimu-encrypted-uat-v1");
export async function encryptSnapshot(snapshot:string,passphrase:string){
 const bytes=encoder.encode(snapshot);if(bytes.length>15000000)throw new Error("Snapshot too large.");
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad},await key(passphrase,salt),bytes);
 return JSON.stringify({format:"zaimu-encrypted-uat-v1",kdf:"PBKDF2-SHA256",iterations,cipher:"AES-256-GCM",salt:encode(salt),iv:encode(iv),ciphertext:encode(new Uint8Array(encrypted))});
}
export async function decryptSnapshot(envelope:string,passphrase:string){
 if(envelope.length>21000000)throw new Error("File too large.");
 const e=JSON.parse(envelope);if(e?.format!=="zaimu-encrypted-uat-v1"||e.kdf!=="PBKDF2-SHA256"||e.iterations!==iterations||e.cipher!=="AES-256-GCM"||typeof e.salt!=="string"||typeof e.iv!=="string"||typeof e.ciphertext!=="string")throw new Error("Unsupported backup format.");
 const salt=decode(e.salt),iv=decode(e.iv),ciphertext=decode(e.ciphertext);
 if(salt.length!==16||iv.length!==12||ciphertext.length<16||ciphertext.length>15000016)throw new Error("Invalid backup.");
 const bytes=await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad},await key(passphrase,salt),ciphertext);
 const snapshot=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
 if(snapshot?.format!=="zaimu-uat-financial-snapshot-v1"||snapshot.currency!=="MYR"||!snapshot.tables||typeof snapshot.tables!=="object")throw new Error("Invalid snapshot.");
 const required=["categories","commitments","commitment_instances","funding_sources","transactions","payment_allocations","contributions","audit_logs","debt_accounts","debt_settlements","assets","maintenance_services","maintenance_items","shopping_lists","shopping_items"];
 if(!required.every(t=>Array.isArray(snapshot.tables[t])))throw new Error("Incomplete snapshot.");
 return {createdAt:String(snapshot.created_at),counts:required.map(t=>({table:t,count:snapshot.tables[t].length}))};
}
