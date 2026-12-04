import test from 'node:test';
import assert from 'node:assert/strict';
import {createAllocatedCheckout,resumeAllocatedCheckout} from '../functions/_shared/allocated-checkout.js';
const now=Date.now();
const attempt={plan:'founding',attemptId:'12345678-1234-1234-1234-123456789abc',state:'reserved',createdAt:new Date(now).toISOString(),customerId:'cus_fixture',userId:'fixture'};
for(const [name,fn,input] of [['creation',createAllocatedCheckout,attempt],['recovery',resumeAllocatedCheckout,{...attempt,sessionId:'cs_live_fixture'}]]) {
 test('live founding '+name+' fails before any Stripe request',async()=>{
  let calls=0;
  await assert.rejects(fn(input,'sk_live_fixture',async()=>{calls++;throw Error('Unexpected network call');},now,true),/Founding renewal protection required/);
  assert.equal(calls,0);
 });
}
