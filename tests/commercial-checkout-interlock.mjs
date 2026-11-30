import assert from 'node:assert/strict';
import {handleCheckout} from '../functions/_shared/checkout-preview-handler.js';
const origin='https://commercial-preview.example',url='https://clijflnmtyqjexocbjqq.supabase.co',user='f5000000-0000-4000-8000-000000000001';
const env={BILLING_PREVIEW_ENABLED:'true',BILLING_PREVIEW_ORIGIN:origin,BILLING_STAGING_SUPABASE_URL:url,SUPABASE_URL:url,VITE_SUPABASE_URL:url,BILLING_STAGING_ANON_KEY:'fixture',BILLING_STAGING_SERVICE_ROLE_KEY:'fixture',BILLING_CHECKOUT_TEST_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_fixture',LEGAL_ACCEPTANCE_TEST_ENABLED:'true',COMMERCIAL_CHECKOUT_BINDING_TEST_ENABLED:'true'};
let calls=[], outcome='reject';
async function mock(input,opts){const u=new URL(input);calls.push(u.pathname);assert.equal(u.origin,url);
if(u.pathname==='/auth/v1/user')return Response.json({id:user,aud:'authenticated',email_confirmed_at:'2026-01-01'});
if(u.pathname==='/rest/v1/manual_account_closures')return Response.json([]);
if(u.pathname==='/rest/v1/rpc/prepare_legal_checkout'){assert.deepEqual(JSON.parse(opts.body),{p_user:user,p_plan:'founding',p_terms:'commercial-screening-v2'});return outcome==='reject'?Response.json({}, {status:400}):Response.json({plan:'waitlist'});}
throw Error('Unexpected request');}
async function run(body,settings,status){calls=[];const r=await handleCheckout(new Request(origin+'/api/billing/checkout',{method:'POST',headers:{authorization:'Bearer fixture',origin},body:JSON.stringify(body)}),settings,mock);assert.equal(r.status,status);return calls;}
const body={plan:'founding',accepted:true,termsVersion:'commercial-screening-v2'};
const auth=['/auth/v1/user','/rest/v1/manual_account_closures'];
assert.deepEqual(await run({...body,termsVersion:'founding-12-standard-v1'},env,400),auth);
assert.deepEqual(await run({...body,accepted:false},env,400),auth);
assert.deepEqual(await run(body,{...env,COMMERCIAL_CHECKOUT_BINDING_TEST_ENABLED:'false'},503),auth);
assert.deepEqual(await run(body,{...env,LEGAL_ACCEPTANCE_TEST_ENABLED:'false'},503),auth);
assert.deepEqual(await run(body,env,503),[...auth,'/rest/v1/rpc/prepare_legal_checkout']);
outcome='waitlist';
assert.deepEqual(await run(body,env,409),[...auth,'/rest/v1/rpc/prepare_legal_checkout']);
console.log('Commercial checkout interlock regression passed');
