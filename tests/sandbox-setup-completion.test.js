import test from 'node:test';
import assert from 'node:assert/strict';
import {completeSandboxSetup} from '../supabase/functions/_shared/sandbox-setup-completion.js';
test('setup completion fails closed before external calls',async()=>{
 let calls=0;const transport={retrieveSession:async()=>{calls++;}};
 await assert.rejects(completeSandboxSetup({transport}));
 await assert.rejects(completeSandboxSetup({transport,enabled:true,liveCheckoutEnabled:false,attempt:{recurringConsent:false}}));
 assert.equal(calls,0);
});
test('verified setup persisted only for matching customer and attempt',async()=>{
 const attempt={attemptId:'a',userId:'u',customerId:'cus_test',plan:'founding',state:'reserved',recurringConsent:true};
 const session={id:'cs_test_abc',livemode:false,mode:'setup',status:'complete',customer:'cus_test',client_reference_id:'u',metadata:{orbital_attempt_id:'a',orbital_plan:'founding'},subscription:null,payment_intent:null,setup_intent:'seti_test'};
 const intent={id:'seti_test',livemode:false,status:'succeeded',customer:'cus_test',usage:'off_session',payment_method:'pm_test'};
 const method={id:'pm_test',livemode:false,customer:'cus_test',type:'card'};
 let calls=0;
 const customer={id:attempt.customerId,livemode:false,metadata:{orbital_user_id:attempt.userId}};
 const args={attempt,sessionId:session.id,start:1796502486,end:1828038486,enabled:true,liveCheckoutEnabled:false,transport:{retrieveCustomer:async()=>customer,retrieveSession:async()=>session,retrieveIntent:async()=>intent,retrieveMethod:async()=>method},gateway:{setup:async e=>{calls++;assert.equal(e.setupIntentId,intent.id);return true;}}};
 assert.deepEqual(await completeSandboxSetup(args),{verified:true});
 await assert.rejects(completeSandboxSetup({...args,attempt:{...attempt,customerId:'cus_other'}}));assert.equal(calls,1);
 for(const unusable of [{...customer,metadata:{orbital_user_id:'other'}},{...customer,livemode:true},{...customer,deleted:true}]){
  await assert.rejects(completeSandboxSetup({...args,transport:{retrieveCustomer:async()=>unusable}}),/Customer evidence mismatch/);
 }
 assert.equal(calls,1);
});
