import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptSnapshot, decryptSnapshot } from '../lib/backup-crypto.ts';
const passphrase = 'synthetic-test-passphrase-only';
const tables = Object.fromEntries(['categories','commitments','commitment_instances','funding_sources','transactions','payment_allocations','contributions','audit_logs','debt_accounts','debt_settlements','assets','maintenance_services','maintenance_items','shopping_lists','shopping_items'].map(t=>[t, []]));
tables.transactions.push({description:'Synthetic fixture — ujian',amount_sen:12345});
const snapshot = {format:'zaimu-uat-financial-snapshot-v1',currency:'MYR',created_at:'2026-12-03T00:00:00Z',tables};
const plaintext = JSON.stringify(snapshot);
const encrypted = await encryptSnapshot(plaintext, passphrase);
test('roundtrip and no plaintext in envelope', async()=>{
 assert.ok(!encrypted.includes('Synthetic fixture'));
 const result=await decryptSnapshot(encrypted,passphrase);
 assert.equal(result.createdAt,snapshot.created_at);
 assert.deepEqual(result.counts,Object.entries(tables).map(([table,rows])=>({table,count:rows.length})));
 // Independently recover exact bytes, not only table counts.
 const e=JSON.parse(encrypted);
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:Buffer.from(e.salt,'base64'),iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt']);
 const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(e.iv,'base64'),additionalData:new TextEncoder().encode(e.format)},key,Buffer.from(e.ciphertext,'base64'));
 assert.equal(new TextDecoder().decode(decoded),plaintext);
});
test('random salt and IV',async()=>{const a=JSON.parse(encrypted),b=JSON.parse(await encryptSnapshot(plaintext,passphrase));assert.notEqual(a.salt,b.salt);assert.notEqual(a.iv,b.iv);assert.notEqual(a.ciphertext,b.ciphertext);});
test('wrong passphrase rejected',async()=>{await assert.rejects(decryptSnapshot(encrypted,'wrong-test-passphrase-only'));});
for(const field of ['ciphertext','salt','iv'])test(`tampered ${field} rejected`,async()=>{const e=JSON.parse(encrypted),b=Buffer.from(e[field],'base64');b[0]^=1;e[field]=b.toString('base64');await assert.rejects(decryptSnapshot(JSON.stringify(e),passphrase));});
test('modified KDF parameters rejected',async()=>{const e=JSON.parse(encrypted);e.iterations=1;await assert.rejects(decryptSnapshot(JSON.stringify(e),passphrase));});
test('incomplete snapshot rejected',async()=>{const e=await encryptSnapshot(JSON.stringify({...snapshot,tables:{}}),passphrase);await assert.rejects(decryptSnapshot(e,passphrase));});
test('short passphrase rejected',async()=>{await assert.rejects(encryptSnapshot(plaintext,'short'));});
test('oversize input rejected',async()=>{await assert.rejects(encryptSnapshot('x'.repeat(15000001),passphrase));await assert.rejects(decryptSnapshot('x'.repeat(21000001),passphrase));});
