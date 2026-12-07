import test from 'node:test';
import assert from 'node:assert/strict';
import {initiateAuthenticatedSandboxSetup} from '../supabase/functions/_shared/authenticated-sandbox-setup.js';
const userId='11111111-1111-4111-8111-111111111111',attemptId='22222222-2222-4222-8222-222222222222';
function fixture({owner=userId,live=false,replay=false,status='open'}={}){
 let recorded=0;
 const session={id:'cs_test_abc',livemode:false,mode:'setup',status,client_reference_id:userId,metadata:{orbital_attempt_id:attemptId,orbital_plan:'founding'},subscription:null,payment_intent:null,customer:'cus_abc',url:status==='open'?'https://checkout.stripe.com/c/pay/test':null};
 return {args:{userId,attemptId,enabled:true,liveCheckoutEnabled:false,gateway:{claimSetupSession:async()=>({created:!replay,customer_id:'cus_abc',session_id:replay?session.id:null}),recordSetupSession:async()=>{recorded++;return true;}},transport:{createSetupSession:async()=>({sessionId:session.id}),retrieveSession:async()=>session,retrieveCustomer:async()=>({id:'cus_abc',livemode:live,metadata:{orbital_user_id:owner}})}},recorded:()=>recorded};
}
test('durable completed setup replays without another Checkout link or session write',async()=>{
 const f=fixture({replay:true,status:'complete'});
 assert.deepEqual(await initiateAuthenticatedSandboxSetup(f.args),{completedSessionId:'cs_test_abc'});
 assert.equal(f.recorded(),0);
 for(const args of [{replay:true,status:'complete',owner:'other'},{replay:true,status:'expired'},{status:'complete'}]){
  const rejected=fixture(args);
  await assert.rejects(initiateAuthenticatedSandboxSetup(rejected.args),/evidence mismatch/i);
  assert.equal(rejected.recorded(),0);
 }
});
for(const replay of [false,true]){
 test('verified customer accepted, replay='+replay,async()=>{const f=fixture({replay});assert.equal((await initiateAuthenticatedSandboxSetup(f.args)).url,'https://checkout.stripe.com/c/pay/test');assert.equal(f.recorded(),1);});
 test('foreign customer rejected, replay='+replay,async()=>{const f=fixture({replay,owner:'other'});await assert.rejects(initiateAuthenticatedSandboxSetup(f.args),/Customer evidence mismatch/);assert.equal(f.recorded(),0);});
 test('live customer rejected, replay='+replay,async()=>{const f=fixture({replay,live:true});await assert.rejects(initiateAuthenticatedSandboxSetup(f.args),/Customer evidence mismatch/);assert.equal(f.recorded(),0);});
}
