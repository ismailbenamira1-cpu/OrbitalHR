import test from 'node:test';
import assert from 'node:assert/strict';
import {restrictedScheduleGateway} from '../supabase/functions/_shared/restricted-schedule-gateway.js';
const user='11111111-1111-4111-8111-111111111111', attemptId='22222222-2222-4222-8222-222222222222';
function fixture(rows=[{ok:true}]){
 const calls=[]; let commits=0,rollbacks=0;
 const sql={begin:async fn=>{try{const result=await fn(async(strings,...values)=>{calls.push({query:strings.join('?'),values});return strings.join('').match(/ as (ok|claim)/)?rows:[];});commits++;return result;}catch(e){rollbacks++;throw e;}}};
 return {sql,calls,counts:()=>({commits,rollbacks})};
}
const cases=[
 ['recordSetupSession',{attemptId,sessionId:'cs_test_x'},'caller_record_setup_session',[attemptId,'cs_test_x']],
 ['consent',{attemptId,version:'v1',hash:'hash',priceId:'price_test'},'caller_consent',[user,attemptId,'v1','hash','price_test']],
 ['customer',{attemptId,customerId:'cus_test',origin:'test'},'caller_customer',[user,attemptId,'cus_test','test']],
 ['setup',{attemptId,customerId:'cus_test',setupSessionId:'cs_test_x',setupIntentId:'seti_x',paymentMethodId:'pm_x',start:100,end:200},'caller_setup',[user,attemptId,'cus_test','cs_test_x','seti_x','pm_x',100,200]],
 ['claimCreation',{attemptId},'caller_claim_creation',[user,attemptId]],
 ['schedule',{attemptId,scheduleId:'sub_sched_x',subscriptionId:'sub_x'},'caller_schedule',[user,attemptId,'sub_sched_x','sub_x']]
];
for(const [method,args,name,values] of cases){
 test('restricted gateway '+method+' binds identity and parameters transactionally',async()=>{
 const f=fixture(),g=restrictedScheduleGateway(f.sql,user);
 assert.equal(await g[method](args),true);
 assert.equal(f.calls.length,method==='claimCreation'?4:3);
 assert.equal(f.calls[0].query,'set local role orbital_schedule_caller');
 assert.match(f.calls[1].query,/set_config/);
 assert.deepEqual(f.calls[1].values,[user]);
 if(method==='claimCreation'){
  assert.match(f.calls[2].query,/caller_load_schedule_initialization/);
  assert.deepEqual(f.calls[2].values,[attemptId]);
 }
 assert.ok(f.calls.at(-1).query.includes('billing_schedule_private.'+name+'('));
 assert.deepEqual(f.calls.at(-1).values,values);
 assert.deepEqual(f.counts(),{commits:1,rollbacks:0});
 });
 test('restricted gateway '+method+' rejects ambiguous or denied result',async()=>{
 for(const rows of [[],[{ok:false}],[{ok:'true'}],[{ok:true},{ok:true}]]){
 const f=fixture(rows);await assert.rejects(restrictedScheduleGateway(f.sql,user)[method](args),/rejected/);
 assert.deepEqual(f.counts(),{commits:0,rollbacks:1});
 }
 });
}
test('restricted gateway rejects invalid identity and exposes only the restricted operations',()=>{
 const f=fixture();for(const id of ['',null,'not-a-uuid'])assert.throws(()=>restrictedScheduleGateway(f.sql,id),/identity/);
 const g=restrictedScheduleGateway(f.sql,user);assert.ok(Object.isFrozen(g));assert.deepEqual(Object.keys(g).sort(),['canBindPendingSchedule','claimCreation','claimSetupSession','consent','customer','loadCompletedSetup','loadInitialization','pendingSchedule','recordSetupSession','schedule','setup']);assert.equal(f.calls.length,0);
});

test('setup claim binds authenticated identity and validates result',async()=>{
 for(const claim of [{created:true,customer_id:'cus_test'},{created:false,session_id:'cs_test_x'},{created:false,session_id:null}]){
 const f=fixture([{claim}]);assert.deepEqual(await restrictedScheduleGateway(f.sql,user).claimSetupSession({attemptId}),claim);
 assert.deepEqual(f.calls[1].values,[user]);assert.deepEqual(f.calls[2].values,[attemptId]);assert.match(f.calls[2].query,/caller_claim_setup_session/);
 }
 for(const rows of [[],[{claim:{created:true,customer_id:'invalid'}}],[{claim:{created:false,session_id:'cs_live_x'}}]]){
 const f=fixture(rows);await assert.rejects(restrictedScheduleGateway(f.sql,user).claimSetupSession({attemptId}),/Invalid setup claim/);assert.equal(f.counts().rollbacks,1);
 }
});
