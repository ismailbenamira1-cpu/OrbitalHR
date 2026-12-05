import test from 'node:test';
import assert from 'node:assert/strict';
import {restrictedScheduleGateway} from '../supabase/functions/_shared/restricted-schedule-gateway.js';
const user='11111111-1111-4111-8111-111111111111', attemptId='22222222-2222-4222-8222-222222222222';
function fixture(rows=[{ok:true}]){
 const calls=[]; let commits=0,rollbacks=0;
 const sql={begin:async fn=>{try{const result=await fn(async(strings,...values)=>{calls.push({query:strings.join('?'),values});return strings.join('').includes(' as ok')?rows:[];});commits++;return result;}catch(e){rollbacks++;throw e;}}};
 return {sql,calls,counts:()=>({commits,rollbacks})};
}
const cases=[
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
 assert.equal(f.calls.length,3);
 assert.equal(f.calls[0].query,'set local role orbital_schedule_caller');
 assert.match(f.calls[1].query,/set_config/);
 assert.deepEqual(f.calls[1].values,[user]);
 assert.ok(f.calls[2].query.includes('billing_schedule_private.'+name+'('));
 assert.deepEqual(f.calls[2].values,values);
 assert.deepEqual(f.counts(),{commits:1,rollbacks:0});
 });
 test('restricted gateway '+method+' rejects ambiguous or denied result',async()=>{
 for(const rows of [[],[{ok:false}],[{ok:'true'}],[{ok:true},{ok:true}]]){
 const f=fixture(rows);await assert.rejects(restrictedScheduleGateway(f.sql,user)[method](args),/rejected/);
 assert.deepEqual(f.counts(),{commits:0,rollbacks:1});
 }
 });
}
test('restricted gateway rejects invalid identity and exposes only five operations',()=>{
 const f=fixture();for(const id of ['',null,'not-a-uuid'])assert.throws(()=>restrictedScheduleGateway(f.sql,id),/identity/);
 const g=restrictedScheduleGateway(f.sql,user);assert.ok(Object.isFrozen(g));assert.deepEqual(Object.keys(g).sort(),['claimCreation','consent','customer','schedule','setup']);assert.equal(f.calls.length,0);
});
