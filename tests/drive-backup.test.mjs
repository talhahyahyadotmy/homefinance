import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {encryptSnapshot} from '../lib/backup-crypto.ts';
import {uploadEncryptedBackup,refreshDriveAccessToken} from '../lib/drive-backup.mjs';
const passphrase='synthetic-fixture-only-password';
const tables=Object.fromEntries(['categories','commitments','commitment_instances','funding_sources','transactions','payment_allocations','contributions','audit_logs','debt_accounts','debt_settlements','assets','maintenance_services','maintenance_items','shopping_lists','shopping_items'].map(t=>[t,[]]));
tables.transactions.push({description:'SYNTHETIC PRIVATE FIXTURE'});
const envelope=await encryptSnapshot(JSON.stringify({format:'zaimu-uat-financial-snapshot-v1',currency:'MYR',tables}),passphrase);
const bytes=Buffer.from(envelope),sha=createHash('sha256').update(bytes).digest('hex'),md5=createHash('md5').update(bytes).digest('hex');
const account='backup@example.invalid',file={id:'file-fixture',size:String(bytes.length),md5Checksum:md5,appProperties:{zaimu_sha256:sha},trashed:false};
const json=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:{'Content-Type':'application/json'}});
function mock({owner=account,prior=[],location='https://www.googleapis.com/upload/drive/v3/files?upload_id=fixture',result=file}={}){
 const calls=[];
 const fetcher=async(url,init)=>{calls.push({url,init});assert.equal(init.redirect,'error');if(url.includes('/about?'))return json({user:{emailAddress:owner}});if(url.includes('/drive/v3/files?')&&init.method!=='POST'&&init.method!=='PUT')return json({files:prior});if(init.method==='POST')return new Response(null,{headers:{location}});if(init.method==='PUT'){assert.deepEqual(init.body,bytes);assert.ok(!init.body.toString().includes('SYNTHETIC PRIVATE FIXTURE'));return json(result);}throw Error('unexpected URL');};
 return {calls,fetcher};
}
const run=(m,overrides={})=>uploadEncryptedBackup({envelope,passphrase,accessToken:'synthetic-access-token',expectedAccount:account,fetcher:m.fetcher,...overrides});
test('verified encrypted bytes only, checksum matched',async()=>{const m=mock();const r=await run(m);assert.equal(r.sha256,sha);assert.equal(r.reused,false);assert.equal(m.calls.length,4);assert.ok(m.calls.every(c=>!String(c.init.body).includes(passphrase)));});
test('wrong account refused before upload',async()=>{const m=mock({owner:'wrong@example.invalid'});await assert.rejects(run(m),/account mismatch/);assert.equal(m.calls.length,1);});
test('wrong passphrase or tampering stops before network',async()=>{const m=mock();await assert.rejects(run(m,{passphrase:'incorrect-passphrase-fixture'}));const e=JSON.parse(envelope);const b=Buffer.from(e.ciphertext,'base64');b[0]^=1;e.ciphertext=b.toString('base64');await assert.rejects(run(m,{envelope:JSON.stringify(e)}));assert.equal(m.calls.length,0);});
test('plaintext refused before network',async()=>{const m=mock();await assert.rejects(run(m,{envelope:JSON.stringify({tables})}));assert.equal(m.calls.length,0);});
test('existing identical file reused',async()=>{const m=mock({prior:[file]});assert.equal((await run(m)).reused,true);assert.equal(m.calls.length,2);});
test('ambiguous duplicates refused',async()=>{const m=mock({prior:[file,file]});await assert.rejects(run(m),/ambiguous/);assert.equal(m.calls.length,2);});
test('mismatched checksum rejected',async()=>{const m=mock({result:{...file,md5Checksum:'wrong'}});await assert.rejects(run(m),/integrity/);});
test('foreign upload session rejected before data transmission',async()=>{const m=mock({location:'https://evil.example.invalid/upload/drive/v3/files?upload_id=fixture'});await assert.rejects(run(m),/Unexpected Drive/);assert.equal(m.calls.length,3);});
test('refresh uses fixed HTTPS endpoint and rejects broad scope',async()=>{const args={clientId:'fixture-client',clientSecret:'fixture-secret',refreshToken:'fixture-refresh'};const fetcher=async(url,init)=>{assert.equal(url,'https://oauth2.googleapis.com/token');assert.equal(init.body.get('grant_type'),'refresh_token');return json({access_token:'fixture',token_type:'Bearer',scope:'https://www.googleapis.com/auth/drive'});};await assert.rejects(refreshDriveAccessToken({...args,fetcher}),/scope/);});
