import test from 'node:test';
import assert from 'node:assert/strict';
import {orchestrateSandboxSchedule} from '../supabase/functions/_shared/sandbox-schedule-orchestrator.js';
import {sandboxScheduleTransport} from '../supabase/functions/_shared/sandbox-schedule-transport.js';
function fixture(){
 const userId='11111111-1111-4111-8111-111111111111',attemptId='22222222-2222-4222-8222-222222222222',customerId='cus_x',setupSessionId='cs_test_x',setupIntentId='seti_x',paymentMethodId='pm_x',priceId='price_x',start=1798761600,end=1830297600;
 const metadata={orbital_attempt_id:attemptId,orbital_plan:'founding'};
 const session={id:setupSessionId,livemode:false,mode:'setup',status:'complete',customer:customerId,client_reference_id:userId,metadata,subscription:null,payment_intent:null,setup_intent:setupIntentId};
 const intent={id:setupIntentId,livemode:false,status:'succeeded',customer:customerId,usage:'off_session',payment_method:paymentMethodId};
 const method={id:paymentMethodId,livemode:false,customer:customerId,type:'card'};
 const schedule={id:'sub_sched_x',livemode:false,customer:customerId,status:'active',subscription:'sub_x',end_behavior:'cancel',current_phase:{start_date:start,end_date:end},phases:[{start_date:start,end_date:end,items:[{price:priceId,quantity:1}]}]};
 const subscription={id:'sub_x',livemode:false,customer:customerId,metadata,status:'active',schedule:schedule.id,cancel_at:end,cancel_at_period_end:false,collection_method:'charge_automatically',items:{has_more:false,data:[{quantity:1,price:{id:priceId,currency:'cad',unit_amount:9900,recurring:{interval:'month',interval_count:1}}}]}};
 const calls=[],objects={'checkout/sessions/cs_test_x':session,'setup_intents/seti_x':intent,'payment_methods/pm_x':method,'subscription_schedules':schedule,'subscription_schedules/sub_sched_x':schedule,'subscriptions/sub_x':subscription};
 const transport=sandboxScheduleTransport({secret:'sk_test_x',fetchImpl:async(url,opts)=>{const path=url.split('/v1/')[1];calls.push(path);return {ok:true,json:async()=>objects[path]};}});
 const gateway={setup:async()=>{calls.push('setup binding');return true;},schedule:async()=>{calls.push('schedule binding');return true;}};
 const args={attempt:{userId,attemptId,customerId,setupSessionId,plan:'founding',state:'reserved'},evidence:{userId,attemptId,customerId,setupSessionId,setupIntentId,paymentMethodId,priceId,start,end,recurringConsent:true},priceId,start,end,transport,gateway,claimCreation:async()=>{calls.push('creation claim');return true;},createSchedule:transport.createSchedule,enabled:true,liveCheckoutEnabled:false};
 return {args,calls,objects};
}
test('a future schedule is verified and bound before Stripe creates a subscription',async()=>{
 const f=fixture();
 const schedule=f.objects['subscription_schedules'];
 schedule.status='not_started';
 schedule.subscription=null;
 schedule.current_phase=null;
 schedule.default_settings={collection_method:'charge_automatically',default_payment_method:f.args.evidence.paymentMethodId};
 schedule.phases[0].metadata={orbital_attempt_id:f.args.attempt.attemptId,orbital_plan:'founding'};
 f.args.pendingEnabled=true;
 f.args.gateway.pendingSchedule=async evidence=>{
  assert.deepEqual(evidence,{attemptId:f.args.attempt.attemptId,scheduleId:schedule.id});
  f.calls.push('pending binding');return true;
 };
 assert.deepEqual(await orchestrateSandboxSchedule(f.args),{scheduleId:schedule.id,subscriptionId:null});
 assert.ok(!f.calls.some(path=>path.startsWith('subscriptions/')));
 assert.equal(f.calls.at(-1),'pending binding');
 for(const changes of [{pendingEnabled:false}, {phase:{start_date:1}}, {phase:{metadata:{}}}, {phase:{default_payment_method:'pm_other'}}]){
  const previous={...schedule.phases[0]};
  Object.assign(schedule.phases[0],changes.phase);
  await assert.rejects(orchestrateSandboxSchedule({...f.args,pendingEnabled:changes.pendingEnabled??true}),/Pending schedule evidence mismatch/);
  schedule.phases[0]=previous;
 }
 assert.equal(f.calls.filter(line=>line==='pending binding').length,1);
});
test('integrated mocked sandbox orchestration verifies before binding',async()=>{
 const f=fixture();assert.deepEqual(await orchestrateSandboxSchedule(f.args),{scheduleId:'sub_sched_x',subscriptionId:'sub_x'});
 assert.deepEqual(f.calls,['checkout/sessions/cs_test_x','setup_intents/seti_x','payment_methods/pm_x','setup binding','creation claim','subscription_schedules','subscription_schedules/sub_sched_x','subscriptions/sub_x','schedule binding']);
});
test('setup denial prevents Stripe creation',async()=>{
 const f=fixture();f.args.gateway.setup=async()=>false;
 await assert.rejects(orchestrateSandboxSchedule(f.args),/Setup binding rejected/);assert.ok(!f.calls.includes('subscription_schedules'));
});
test('wrong customer or cancellation drift prevents final binding',async()=>{
 for(const [path,key,value] of [['subscriptions/sub_x','customer','cus_other'],['subscriptions/sub_x','cancel_at',1],['subscription_schedules/sub_sched_x','end_behavior','release']]){
 const f=fixture();f.objects[path][key]=value;
 await assert.rejects(orchestrateSandboxSchedule(f.args));assert.ok(!f.calls.includes('schedule binding'));
 }
});
test('creation timeout prevents binding and does not retry automatically',async()=>{
 const f=fixture();let attempts=0;f.args.createSchedule=async()=>{attempts++;throw Error('timeout');};
 await assert.rejects(orchestrateSandboxSchedule(f.args),/timeout/);assert.equal(attempts,1);assert.ok(!f.calls.includes('schedule binding'));
});

test('durable claim denial prevents external creation',async()=>{const f=fixture();f.args.claimCreation=async()=>false;await assert.rejects(orchestrateSandboxSchedule(f.args),/claim requires reconciliation/);assert.ok(!f.calls.includes('subscription_schedules'));});
test('missing durable claim fails closed',async()=>{const f=fixture();delete f.args.claimCreation;await assert.rejects(orchestrateSandboxSchedule(f.args),/claim requires reconciliation/);assert.ok(!f.calls.includes('subscription_schedules'));});
