import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeSandboxSchedule} from '../supabase/functions/_shared/initialize-sandbox-schedule.js';
const userId='11111111-1111-4111-8111-111111111111',attemptId='22222222-2222-4222-8222-222222222222';
function fixture(){
 const calls=[];
 const args={userId,attemptId,enabled:true,liveCheckoutEnabled:false,acceptance:{accepted:true,version:'test-v1'},policy:{version:'test-v1',text:'Test fixture only',priceId:'price_1UcQMJIEs4l1GGbeywZzSdL9'},gateway:{consent:async x=>{calls.push(['consent',x]);return true;},customer:async x=>{calls.push(['bind',x]);return true;}},transport:{createCustomer:async()=>{calls.push(['create']);return {id:'cus_test'};},retrieveCustomer:async()=>{calls.push(['retrieve']);return {id:'cus_test',object:'customer',livemode:false,metadata:{orbital_user_id:userId}};}}};
 return {args,calls};
}
test('consent precedes customer creation and binding',async()=>{const {args,calls}=fixture();assert.deepEqual(await initializeSandboxSchedule(args),{initialized:true});assert.deepEqual(calls.map(x=>x[0]),['consent','create','retrieve','bind']);assert.match(calls[0][1].hash,/^[a-f0-9]{64}$/);});
test('existing customer is retrieved rather than created',async()=>{const {args,calls}=fixture();args.existingCustomerId='cus_test';await initializeSandboxSchedule(args);assert.deepEqual(calls.map(x=>x[0]),['consent','retrieve','bind']);});
for(const change of [a=>a.acceptance.accepted=false,a=>a.acceptance.version='old',a=>a.policy.priceId='price_wrong',a=>a.liveCheckoutEnabled=true]){
 test('invalid initialization rejected before side effects '+change.toString(),async()=>{const {args,calls}=fixture();change(args);await assert.rejects(initializeSandboxSchedule(args));assert.equal(calls.length,0);});
}
test('database consent rejection prevents Stripe calls',async()=>{const {args,calls}=fixture();args.gateway.consent=async()=>false;await assert.rejects(initializeSandboxSchedule(args),/Consent rejected/);assert.equal(calls.length,0);});
test('foreign customer cannot be bound',async()=>{const {args,calls}=fixture();args.transport.retrieveCustomer=async()=>({id:'cus_test',object:'customer',livemode:false,metadata:{orbital_user_id:'other'}});await assert.rejects(initializeSandboxSchedule(args),/Customer evidence mismatch/);assert.equal(calls.some(x=>x[0]==='bind'),false);});
