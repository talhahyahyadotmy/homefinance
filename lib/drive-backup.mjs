// Operator-side transport only; never import into client components.
import {createHash} from 'node:crypto';
import {decryptSnapshot} from './backup-crypto.ts';
const drive='https://www.googleapis.com/drive/v3';
const upload='https://www.googleapis.com/upload/drive/v3/files';
const fields='id,size,md5Checksum,appProperties,trashed';
const scope='https://www.googleapis.com/auth/drive.file';
const digest=(algorithm,bytes)=>createHash(algorithm).update(bytes).digest('hex');
async function request(fetcher,url,init){
 const r=await fetcher(url,{...init,redirect:'error',signal:AbortSignal.timeout(60000)});
 if(!r.ok)throw new Error(`Drive request failed (${r.status})`);
 return r;
}
export async function refreshDriveAccessToken({clientId,clientSecret,refreshToken,fetcher=fetch}){
 if(!clientId||!clientSecret||!refreshToken)throw new Error('Backup OAuth credentials missing');
 const r=await request(fetcher,'https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:refreshToken,grant_type:'refresh_token'})});
 const j=await r.json();
 if(typeof j.access_token!=='string'||!j.access_token||String(j.token_type).toLowerCase()!=='bearer')throw new Error('Invalid Drive access token response');
 if(j.scope!==undefined&&(!String(j.scope).split(' ').includes(scope)||String(j.scope).split(' ').some(x=>x.startsWith('https://www.googleapis.com/auth/drive')&&x!==scope)))throw new Error('Unexpected Drive OAuth scope');
 return j.access_token;
}
export async function uploadEncryptedBackup({envelope,passphrase,accessToken,expectedAccount,fetcher=fetch}){
 if(typeof envelope!=='string'||Buffer.byteLength(envelope)>21000000||!accessToken||typeof expectedAccount!=='string'||!expectedAccount.includes('@'))throw new Error('Invalid backup transport configuration');
 // Authenticate the existing encrypted snapshot locally before any network transmission.
 await decryptSnapshot(envelope,passphrase);
 const bytes=Buffer.from(envelope,'utf8'),sha=digest('sha256',bytes),md5=digest('md5',bytes);
 const auth={Authorization:`Bearer ${accessToken}`};
 const about=await (await request(fetcher,`${drive}/about?fields=user(emailAddress)`,{headers:auth})).json();
 if(typeof about?.user?.emailAddress!=='string'||about.user.emailAddress.toLowerCase()!==expectedAccount.trim().toLowerCase())throw new Error('Backup account mismatch');
 const q=`trashed = false and appProperties has { key='zaimu_sha256' and value='${sha}' }`;
 const search=new URLSearchParams({q,fields:`nextPageToken,files(${fields})`,spaces:'drive',pageSize:'10'});
 const prior=await (await request(fetcher,`${drive}/files?${search}`,{headers:auth})).json();
 function validate(file){
  if(!file||typeof file.id!=='string'||file.trashed===true||String(file.size)!==String(bytes.length)||file.md5Checksum!==md5||file.appProperties?.zaimu_sha256!==sha)throw new Error('Uploaded backup integrity check failed');
  return {fileId:file.id,sha256:sha,size:bytes.length};
 }
 if(!Array.isArray(prior.files)||prior.nextPageToken||prior.files.length>1)throw new Error('Backup identity ambiguous; operator review required');
 if(prior.files.length===1)return {...validate(prior.files[0]),reused:true};
 // Resumable upload handles encrypted snapshots above the 5 MB multipart limit.
 const meta={name:`zaimu-uat-${sha.slice(0,20)}.encrypted.json`,mimeType:'application/json',appProperties:{zaimu_sha256:sha,zaimu_format:'encrypted-uat-v1'}};
 const start=await request(fetcher,`${upload}?uploadType=resumable&fields=${encodeURIComponent(fields)}`,{method:'POST',headers:{...auth,'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':'application/json','X-Upload-Content-Length':String(bytes.length)},body:JSON.stringify(meta)});
 const location=start.headers.get('location');
 if(!location)throw new Error('Missing Drive upload session');
 const target=new URL(location);
 if(target.origin!=='https://www.googleapis.com'||target.username||target.password||target.pathname!=='/upload/drive/v3/files'||!target.searchParams.get('upload_id'))throw new Error('Unexpected Drive upload session');
 const complete=await (await request(fetcher,target.href,{method:'PUT',headers:{...auth,'Content-Type':'application/json','Content-Length':String(bytes.length)},body:bytes})).json();
 return {...validate(complete),reused:false};
}
