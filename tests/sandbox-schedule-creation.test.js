import test from 'node:test';
import assert from 'node:assert/strict';
import {sandboxScheduleTransport} from '../supabase/functions/_shared/sandbox-schedule-transport.js';
const attempt='11111111-1111-4111-8111-111111111111',key='orbital-founding-schedule-'+attempt;
function body(){return new URLSearchParams({customer:'cus_x',start_date:'1798761600',end_behavior:'cancel','default_settings[collection_method]':'charge_automatically','default_settings[default_payment_method]':'pm_x','phases[0][items][0][price]':'price_x','phases[0][items][0][quantity]':'1','phases[0][end_date]':'1830297600','phases[0][metadata][orbital_attempt_id]':attempt,'phases[0][metadata][orbital_plan]':'founding'});}
test('sandbox creation uses fixed endpoint and stable idempotency key',async()=>{
 const calls=[];const t=sandboxScheduleTransport({secret:'sk_test_x',fetchImpl:async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>({livemode:false,id:'sub_sched_x'})};}});
 await t.createSchedule({body:body().toString(),idempotencyKey:key});
 assert.equal(calls[0].url,'https://api.stripe.com/v1/subscription_schedules');assert.equal(calls[0].opts.method,'POST');assert.equal(calls[0].opts.headers['Idempotency-Key'],key);
});
test('sandbox creation rejects extension, extra phase and mismatched key before network',()=>{
 const t=sandboxScheduleTransport({secret:'sk_test_x',fetchImpl:()=>{throw Error('Unexpected network');}});
 for(const [k,v] of [['end_behavior','release'],['phases[1][items][0][price]','price_y'],['phases[0][end_date]','1830297601']]){
 const p=body();p.set(k,v);assert.throws(()=>t.createSchedule({body:p.toString(),idempotencyKey:key}),/Invalid schedule/);
 }
 assert.throws(()=>t.createSchedule({body:body().toString(),idempotencyKey:'wrong'}),/Invalid schedule/);
});
