import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {verifyStripeEvent} from '../functions/_shared/stripe-webhook-verify.js';
if (!globalThis.crypto) globalThis.crypto=webcrypto;
const secret='whsec_fixture_only', now=1700000000000;
async function fixture(live) {
 const raw=new TextEncoder().encode(JSON.stringify({id:'evt_fixture',type:'invoice.paid',livemode:live}));
 const t=now/1000;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(t+'.'+new TextDecoder().decode(raw)));
 return {raw,header:'t='+t+',v1='+Buffer.from(sig).toString('hex')};
}
test('signed webhook modes are isolated',async()=>{
 for(const live of [false,true]){
 const {raw,header}=await fixture(live);
 assert.equal((await verifyStripeEvent(raw,header,secret,now,live)).livemode,live);
 await assert.rejects(verifyStripeEvent(raw,header,secret,now,!live));
 await assert.rejects(verifyStripeEvent(raw,header,secret,now+301000,live));
 const altered=raw.slice();altered[0]=32;
 await assert.rejects(verifyStripeEvent(altered,header,secret,now,live));
 }
 const {raw,header}=await fixture(true);
 await assert.rejects(verifyStripeEvent(raw,header,secret,now));
});
