import test from 'node:test';
import assert from 'node:assert/strict';
import { handleTrial, activateTrial } from '../functions/_shared/billing-preview.js';
import { verifyTestPrice, checkoutForm, PRICE, PRODUCT } from '../functions/_shared/stripe-preview.js';
test('disabled preview never calls upstream', async()=> {
 const r=await handleTrial(new Request('https://preview.example/api/billing/trial',{method:'POST'}),{},()=>{throw Error('unexpected')});
 assert.equal(r.status,503);
});
test('activation ignores duplicate account instead of resetting trial',async()=>{
 const calls=[];const config={url:'https://staging.supabase.co',service:'fake'};
 const id='12345678-1234-1234-1234-123456789abc';
 const result=await activateTrial(config,id,async(url,opts)=>{calls.push({url,opts});return calls.length===1?new Response(null,{status:201}):Response.json([{trial_started_at:'2026-01-01T00:00:00Z',trial_ends_at:'2026-01-11T00:00:00Z',subscription_status:'none'}]);});
 assert.match(calls[0].opts.headers.Prefer,/ignore-duplicates/);
 assert.deepEqual(JSON.parse(calls[0].opts.body),{user_id:id});
 assert.equal(result.trial_started_at,'2026-01-01T00:00:00Z');
});
test('reject live keys and mismatched price',async()=>{
 await assert.rejects(verifyTestPrice('sk_live_fake',()=>{throw Error('unexpected')}));
 await assert.rejects(verifyTestPrice('sk_test_fake',async()=>Response.json({id:PRICE,product:PRODUCT,livemode:true})));
});
test('checkout form uses fixed price and no Stripe trial',()=>{
 const form=checkoutForm({userId:'12345678-1234-1234-1234-123456789abc',customerId:'cus_test',origin:'https://preview.example'});
 assert.equal(form.get('line_items[0][price]'),PRICE);
 assert.equal(form.get('mode'),'subscription');
 assert.equal(form.has('subscription_data[trial_period_days]'),false);
});

test('self-service staging checks trial status without creating a billing account before enrollment', async () => {
 const origin = 'https://preview.example';
 const database = 'https://clijflnmtyqjexocbjqq.supabase.co';
 const env = {
  COMPANY_SELF_SERVICE_TEST_ENABLED:'true', BILLING_OFFER_TEST_ENABLED:'true',
  BILLING_PREVIEW_ENABLED:'true', BILLING_PREVIEW_ORIGIN:origin,
  SUPABASE_URL:database, VITE_SUPABASE_URL:database, BILLING_STAGING_SUPABASE_URL:database,
  BILLING_STAGING_ANON_KEY:'anon', BILLING_STAGING_SERVICE_ROLE_KEY:'service',
 };
 const request = route => new Request(origin + '/api/billing/' + route, {
  method:'POST', headers:{Authorization:'Bearer fixture'},
 });
 const id = '12345678-1234-1234-1234-123456789abc';
 const fetcher = async (url, options) => {
  assert.ok(!options.method || options.method === 'GET', 'status must not create a billing account');
  if (url.endsWith('/auth/v1/user')) return Response.json({id,aud:'authenticated',email_confirmed_at:'2026-12-09'});
  if (url.includes('/manual_account_closures?') || url.includes('/billing_accounts?')) return Response.json([]);
  assert.fail('Unexpected upstream request ' + url);
 };
 const trial = await handleTrial(request('trial'),env,fetcher);
 assert.deepEqual(await trial.json(),{entitlement:null,subscription_status:null});
 const {handleOffer} = await import('../functions/_shared/billing-offer-handler.js');
 const offer = await handleOffer(request('offer'),env,fetcher);
 assert.equal(offer.status,403);
});
