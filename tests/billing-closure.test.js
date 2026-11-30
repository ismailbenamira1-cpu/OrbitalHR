import test from 'node:test';
import assert from 'node:assert/strict';
import {authenticatePreview} from '../functions/_shared/billing-preview.js';
const id='e92b26f4-5dce-4b1b-92a0-4f5db369af01';
const config={url:'https://clijflnmtyqjexocbjqq.supabase.co',anon:'test'};
const request=new Request('https://example.invalid',{headers:{Authorization:'Bearer synthetic'}});
function mock(markers,status=200){
 return async (url,opts)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id,aud:'authenticated',email_confirmed_at:'2026-01-01'});
  assert.ok(url.includes('/rest/v1/manual_account_closures?'));
  assert.equal(opts.headers.Authorization,'Bearer synthetic');
  return Response.json(markers,{status});
 };
}
test('active account remains authorized',async()=>assert.equal(await authenticatePreview(request,config,mock([])),id));
test('closed account denied',async()=>assert.equal(await authenticatePreview(request,config,mock([{user_id:id}])),null));
test('closure lookup fails closed',async()=>assert.rejects(authenticatePreview(request,config,mock({},503))));
test('malformed closure response fails closed',async()=>assert.rejects(authenticatePreview(request,config,mock({}))));

import {handleTrial} from '../functions/_shared/billing-preview.js';
import {handleOffer} from '../functions/_shared/billing-offer-handler.js';
import {handleCheckout} from '../functions/_shared/checkout-preview-handler.js';
import {handleBillingPortal} from '../functions/_shared/billing-portal-handler.js';
const origin='https://closure-test.pages.dev';
const env={BILLING_PREVIEW_ENABLED:'true',BILLING_PREVIEW_ORIGIN:origin,BILLING_STAGING_SUPABASE_URL:config.url,SUPABASE_URL:config.url,VITE_SUPABASE_URL:config.url,BILLING_STAGING_ANON_KEY:'test',BILLING_STAGING_SERVICE_ROLE_KEY:'synthetic',BILLING_OFFER_TEST_ENABLED:'true',BILLING_CHECKOUT_TEST_ENABLED:'true',BILLING_PORTAL_TEST_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_synthetic',STRIPE_TEST_PORTAL_CONFIGURATION:'bpc_synthetic'};
for(const [name,handler] of Object.entries({trial:handleTrial,offer:handleOffer,checkout:handleCheckout,portal:handleBillingPortal})){
 test('closed account cannot invoke '+name,async()=>{
  let calls=0;
  const req=new Request(origin+'/api/billing/'+name,{method:'POST',headers:{Authorization:'Bearer synthetic',Origin:origin}});
  const res=await handler(req,env,async(url,opts)=>{calls++;return mock([{user_id:id}])(url,opts)});
  assert.equal(res.status,401);
  assert.equal(calls,2);
 });
}
