import test from 'node:test';
import assert from 'node:assert/strict';
import {sandboxScheduleTransport} from '../supabase/functions/_shared/sandbox-schedule-transport.js';
test('sandbox setup uses fixed destination, identity and no subscription charge',async()=>{
 const attemptId='11111111-1111-4111-8111-111111111111',userId='22222222-2222-4222-8222-222222222222',customerId='cus_test';
 let calls=0;
 const transport=sandboxScheduleTransport({secret:'sk_test_fake',fetchImpl:async(url,opts)=>{
 calls++;assert.equal(url,'https://api.stripe.com/v1/checkout/sessions');
 const p=new URLSearchParams(opts.body);assert.equal(p.get('mode'),'setup');assert.equal(p.get('customer'),customerId);assert.equal(p.get('client_reference_id'),userId);assert.equal(p.has('line_items[0][price]'),false);assert.equal(opts.headers['Idempotency-Key'],'orbital-founding-setup-'+attemptId);
 return {ok:true,json:async()=>({id:'cs_test_abc',livemode:false,mode:'setup',customer:customerId,client_reference_id:userId,metadata:{orbital_attempt_id:attemptId,orbital_plan:'founding'},status:'open',subscription:null,payment_intent:null,url:'https://checkout.stripe.com/c/pay/cs_test_abc'})};
 }});
 assert.equal((await transport.createSetupSession({attemptId,userId,customerId})).sessionId,'cs_test_abc');
 await assert.rejects(transport.createSetupSession({attemptId:'bad',userId,customerId}));assert.equal(calls,1);
});
