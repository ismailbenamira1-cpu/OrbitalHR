import assert from 'node:assert/strict';
import test from 'node:test';
import {FOUNDING_RECURRING_POLICY as policy} from '../supabase/functions/_shared/founding-recurring-policy.js';
import {parseSandboxSetupCheckout,runSandboxSetupCheckout} from '../supabase/functions/_shared/run-sandbox-setup-checkout.js';
import {handleCheckout} from '../functions/_shared/checkout-preview-handler.js';
import {handleOffer} from '../functions/_shared/billing-offer-handler.js';

const userId='11111111-1111-4111-8111-111111111111';
const attemptId='22222222-2222-4222-8222-222222222222';
const consent={accepted:true,version:policy.version,priceId:policy.priceId};
const sessionId='cs_test_Example';
const checkoutUrl='https://checkout.stripe.com/c/pay/'+sessionId;

function runtime({customerId=null,claim={created:true,customer_id:'cus_Example'}}={}){
 const calls=[];
 const args={userId,checkout:parseSandboxSetupCheckout({attemptId,...consent}),enabled:true,liveCheckoutEnabled:false,
  gateway:{
   loadInitialization:async()=>{calls.push('authorization');return {customer_id:customerId};},
   consent:async()=>{calls.push('consent');return true;},
   customer:async()=>{calls.push('bind');return true;},
   claimSetupSession:async()=>{calls.push('claim');return claim;},
   recordSetupSession:async()=>{calls.push('record');return true;}
  },
  transport:{
   verifyFoundingPrice:async()=>{calls.push('price');return true;},
   createCustomer:async()=>{calls.push('createCustomer');return {id:'cus_Example'};},
   retrieveCustomer:async()=>{calls.push('verifyCustomer');return {id:'cus_Example',object:'customer',livemode:false,metadata:{orbital_user_id:userId}};},
   createSetupSession:async()=>{calls.push('createSetup');return {sessionId};},
   retrieveSession:async()=>{calls.push('verifySetup');return {id:sessionId,customer:'cus_Example',mode:'setup',status:'open',livemode:false,client_reference_id:userId,subscription:null,payment_intent:null,metadata:{orbital_plan:'founding',orbital_attempt_id:attemptId},url:checkoutUrl};}
  }};
 return {args,calls};
}

test('direct setup request requires current explicit consent and excludes client customer evidence',()=>{
 assert.ok(parseSandboxSetupCheckout({attemptId,...consent}));
 for(const change of [{accepted:false},{version:'old'},{priceId:'price_other'},{customerId:'cus_Example'}]){
  assert.equal(parseSandboxSetupCheckout({attemptId,...consent,...change}),null);
 }
});

test('setup verifies eligibility and price, records consent, binds the customer and persists the validated session',async()=>{
 const {args,calls}=runtime();
 assert.deepEqual(await runSandboxSetupCheckout(args),{url:checkoutUrl});
 assert.deepEqual(calls,['authorization','price','consent','createCustomer','verifyCustomer','bind','claim','createSetup','verifySetup','verifyCustomer','record']);
});

test('authorization denial prevents provider access',async()=>{
 const {args,calls}=runtime();
 args.gateway.loadInitialization=async()=>{throw Error('Current checkout legal evidence required');};
 await assert.rejects(runSandboxSetupCheckout(args),/legal evidence/);
 assert.deepEqual(calls,[]);
});

test('setup replay reuses the trusted customer and persisted setup session',async()=>{
 const {args,calls}=runtime({customerId:'cus_Example',claim:{created:false,session_id:sessionId}});
 assert.deepEqual(await runSandboxSetupCheckout(args),{url:checkoutUrl});
 assert.ok(!calls.includes('createCustomer'));
 assert.ok(!calls.includes('createSetup'));
});

test('ambiguous or concurrent setup claim does not create a second session',async()=>{
 const {args,calls}=runtime({customerId:'cus_Example',claim:{created:false,session_id:null}});
 await assert.rejects(runSandboxSetupCheckout(args),/reconciliation/);
 assert.ok(!calls.includes('createSetup'));
 assert.ok(!calls.includes('record'));
});

const origin='https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
const staging='https://clijflnmtyqjexocbjqq.supabase.co';
const env={BILLING_PREVIEW_ENABLED:'true',BILLING_PREVIEW_ORIGIN:origin,BILLING_STAGING_SUPABASE_URL:staging,SUPABASE_URL:staging,VITE_SUPABASE_URL:staging,BILLING_STAGING_ANON_KEY:'anon',BILLING_STAGING_SERVICE_ROLE_KEY:'service',BILLING_CHECKOUT_TEST_ENABLED:'true',BILLING_LIVE_CHECKOUT_ENABLED:'false',BILLING_SETUP_SESSION_ENABLED:'true',LEGAL_ACCEPTANCE_TEST_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_fixture'};

function pages({path=null,checkoutStatus=200,redirect=checkoutUrl,verified=false,legal=true,dpa=true}={}){
 const calls=[];
 const request=new Request(origin+'/api/billing/checkout',{method:'POST',headers:{Origin:origin,Authorization:'Bearer token'},body:JSON.stringify({plan:'founding',termsVersion:'commercial-screening-v2',accepted:true,recurringVersion:policy.version,priceId:policy.priceId})});
 const fetcher=async(url,options)=>{
  if(url.endsWith('/auth/v1/user')) return Response.json({id:userId,aud:'authenticated',email_confirmed_at:'confirmed'});
  if(url.includes('/manual_account_closures')) return Response.json([]);
  calls.push(new URL(url).pathname);
  if(url.endsWith('/has_current_legal_acceptance')) return Response.json(legal);
  if(url.endsWith('/has_current_dpa_execution')) return Response.json(dpa);
  if(url.endsWith('/prepare_legal_checkout')) return Response.json({plan:'founding',state:'reserved',attempt_id:attemptId,checkout_path:path});
  if(url.endsWith('/orbital-sandbox-setup-create')){
   assert.deepEqual(JSON.parse(options.body),{attemptId,...consent});
   return Response.json(verified?{verified:true}:{url:redirect},{status:checkoutStatus});
  }
  throw Error('Unexpected upstream route');
 };
 return {request,fetcher,calls};
}

test('Pages routes an uninitialized founding attempt through setup',async()=>{
 const {request,fetcher,calls}=pages();
 const response=await handleCheckout(request,env,fetcher);
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{url:checkoutUrl});
 assert.equal(calls.length,4);
});

test('Pages accepts verified sandbox setup replay without exposing a session ID or redirect',async()=>{
 const {request,fetcher,calls}=pages({path:'schedule',verified:true});
 const response=await handleCheckout(request,env,fetcher);
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{verified:true});
 assert.equal(calls.length,4);
});

test('Pages stops after missing acceptance or DPA',async()=>{
 for(const setup of [{legal:false},{dpa:false}]){
  const {request,fetcher,calls}=pages(setup);
  assert.equal((await handleCheckout(request,env,fetcher)).status,403);
  assert.ok(!calls.some(path=>path.endsWith('prepare_legal_checkout')));
 }
});

test('Pages fails closed on a legacy allocation, an invalid redirect or an upstream setup error',async()=>{
 for(const setup of [{path:'legacy'},{redirect:'https://checkout.stripe.com.example.org/pay'},{checkoutStatus:503}]){
  const {request,fetcher,calls}=pages(setup);
  assert.equal((await handleCheckout(request,env,fetcher)).status,503);
  assert.ok(calls.every(path=>path.startsWith('/rest/')||path.startsWith('/functions/')));
 }
});

test('disabling setup on the schedule preview never exposes legacy founding checkout',async()=>{
 const {request,fetcher,calls}=pages();
 const disabled={...env,BILLING_SETUP_SESSION_ENABLED:'false'};
 assert.equal((await handleCheckout(request,disabled,fetcher)).status,503);
 assert.deepEqual(calls,[]);
});

test('schedule preview cannot allocate a founding seat before legal readiness',async()=>{
 const request=new Request(origin+'/api/billing/offer',{method:'POST',headers:{Origin:origin,Authorization:'Bearer token'}});
 const calls=[];
 const response=await handleOffer(request,{...env,BILLING_OFFER_TEST_ENABLED:'true'},async url=>{
  if(url.endsWith('/auth/v1/user')) return Response.json({id:userId,aud:'authenticated',email_confirmed_at:'confirmed'});
  if(url.includes('/manual_account_closures')) return Response.json([]);
  calls.push(new URL(url).pathname);
  if(url.endsWith('/has_current_legal_acceptance')) return Response.json(true);
  if(url.endsWith('/has_current_dpa_execution')) return Response.json(false);
  throw Error('Unexpected allocation');
 });
 assert.equal(response.status,403);
 assert.deepEqual(calls,['/rest/v1/rpc/has_current_legal_acceptance','/rest/v1/rpc/has_current_dpa_execution']);
});
