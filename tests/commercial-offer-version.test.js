import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleOffer} from '../functions/_shared/billing-offer-handler.js';
const origin='https://gate5-billing-foundation.orbitalhr.pages.dev';
const url='https://clijflnmtyqjexocbjqq.supabase.co';
const env={BILLING_PREVIEW_ENABLED:'true',BILLING_PREVIEW_ORIGIN:origin,BILLING_STAGING_SUPABASE_URL:url,SUPABASE_URL:url,VITE_SUPABASE_URL:url,BILLING_STAGING_ANON_KEY:'anon',BILLING_STAGING_SERVICE_ROLE_KEY:'service',BILLING_OFFER_TEST_ENABLED:'true'};
const user='00000000-0000-4000-8000-000000000051';
test('offer advertises the exact checkout terms in each staging mode',async()=>{
 for(const flag of ['true','false'])for(const plan of ['founding','standard','waitlist']){
 const fetcher=async(u,o)=>{
 if(u.endsWith('/auth/v1/user'))return Response.json({id:user,aud:'authenticated',email_confirmed_at:'2026-01-01'});
 if(u.includes('/manual_account_closures?'))return Response.json([]);
 if(u.includes('/billing_accounts?'))return o.method==='POST'?new Response(null,{status:201}):Response.json([{subscription_status:'none',trial_ends_at:'2027-01-01T00:00:00Z'}]);
 if(u.endsWith('/allocate_billing_plan'))return Response.json(plan);
 throw Error('Unexpected upstream');
 };
 const r=await handleOffer(new Request(origin+'/api/billing/offer',{method:'POST',headers:{Authorization:'Bearer test'}}),{...env,LEGAL_ACCEPTANCE_TEST_ENABLED:flag},fetcher);
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{plan,termsVersion:flag==='true'?'commercial-screening-v2':'founding-12-standard-v1'});
 }
});
test('billing panel submits offered version and keeps live checkout disabled',()=>{
 const source=readFileSync(new URL('../src/BillingPanel.jsx',import.meta.url),'utf8');
 assert.match(source,/termsVersion:offer\.termsVersion/);
 assert.match(source,/disabled=\{live\|\|!accepted\|\|busy\|\|!/);
});
