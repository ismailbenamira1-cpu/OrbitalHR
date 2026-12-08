import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {handleLegalAcceptance} from '../functions/_shared/legal-acceptance-handler.js';
const origin='https://gate5-billing-foundation.orbitalhr.pages.dev';
const url='https://clijflnmtyqjexocbjqq.supabase.co';
const baseEnv={BILLING_PREVIEW_ENABLED:'true',BILLING_PREVIEW_ORIGIN:origin,BILLING_STAGING_SUPABASE_URL:url,SUPABASE_URL:url,VITE_SUPABASE_URL:url,BILLING_STAGING_ANON_KEY:'anon',BILLING_STAGING_SERVICE_ROLE_KEY:'service',LEGAL_ACCEPTANCE_TEST_ENABLED:'true'};
const user='00000000-0000-4000-8000-000000000051';
const req=(body,base=origin,token='Bearer test')=>new Request(base+'/api/billing/legal-acceptance',{method:'POST',headers:{Authorization:token,'Content-Type':'application/json'},body:JSON.stringify(body)});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
const terms='<html>Synthetic terms</html>',privacy='<html>Synthetic privacy</html>';
const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const termsSha=await sha(terms),privacySha=await sha(privacy);
const env={...baseEnv,LEGAL_PUBLISHED_SNAPSHOT_JSON:JSON.stringify({id:'synthetic-only',termsSha,privacySha}),ASSETS:{fetch:async req=>new Response(req.url.endsWith('/terms')?terms:req.url.endsWith('/privacy')?privacy:'unexpected path',{headers:{'Content-Type':'text/html'}})}};
const valid={action:'accept',release:'synthetic-only',termsSha,privacySha,termsAccepted:true,privacyAcknowledged:true};
function mock({closed=false,result=true,fail=false}={}){
 const calls=[];
 const fetcher=async (url,options)=>{
 calls.push({url,options});
 if(url.endsWith('/auth/v1/user'))return json({id:user,aud:'authenticated',email_confirmed_at:'2026-01-01'});
 if(url.includes('/manual_account_closures?'))return json(closed?[{user_id:user}]:[]);
 if(url.includes('/legal_releases?'))return json([{release_id:'synthetic-only',terms_sha256:termsSha,privacy_sha256:privacySha,effective_at:'2026-01-01T00:00:00Z'}]);
 if(url.includes('/rpc/'))return json(result,fail?500:200);
 throw Error('Unexpected request');
 };
 return {calls,fetcher};
}
test('disabled and production requests never reach database',async()=>{
 const m=mock();
 assert.equal((await handleLegalAcceptance(req(valid),{...env,LEGAL_ACCEPTANCE_TEST_ENABLED:'false'},m.fetcher)).status,503);
 assert.equal((await handleLegalAcceptance(req(valid,'https://orbitalhr.pages.dev'),env,m.fetcher)).status,503);
 assert.equal(m.calls.length,0);
});
test('missing authentication rejected',async()=>{
 const m=mock();
 assert.equal((await handleLegalAcceptance(req(valid,origin,''),env,m.fetcher)).status,401);
 assert.equal(m.calls.length,0);
});
test('closed account rejected before RPC',async()=>{
 const m=mock({closed:true});
 assert.equal((await handleLegalAcceptance(req(valid),env,m.fetcher)).status,401);
 assert.equal(m.calls.length,2);
});
test('missing consent rejected before RPC',async()=>{
 const m=mock();
 assert.equal((await handleLegalAcceptance(req({...valid,termsAccepted:false}),env,m.fetcher)).status,400);
 assert.equal(m.calls.length,2);
});
test('acceptance uses authenticated identity rather than client identity',async()=>{
 const m=mock();
 const r=await handleLegalAcceptance(req({...valid,p_user:'forged'}),env,m.fetcher);
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{accepted:true});
 assert.equal(JSON.parse(m.calls[3].options.body).p_user,user);
});
test('rejected release and database failure fail closed',async()=>{
 for(const [options,status] of [[{result:false},409],[{fail:true},503],[{result:{}},503]]){
 const m=mock(options);
 assert.equal((await handleLegalAcceptance(req(valid),env,m.fetcher)).status,status);
 }
});
test('status returns boolean for authenticated user',async()=>{
 const m=mock({result:false});
 const r=await handleLegalAcceptance(req({action:'status'}),env,m.fetcher);
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{accepted:false});
 assert.match(m.calls[2].url,/has_current_legal_acceptance$/);
});

test('onboarding requires both legal acceptance and executed DPA',async()=>{
 for(const [legal,dpa] of [[true,true],[true,false],[false,true],[false,false]]){
 const m=mock();
 const fetcher=async(url,opts)=>url.endsWith('/has_current_legal_acceptance')?json(legal):url.endsWith('/has_current_dpa_execution')?json(dpa):m.fetcher(url,opts);
 const r=await handleLegalAcceptance(req({action:'onboarding'}),env,fetcher);
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{legalAccepted:legal,dpaExecuted:dpa,legalReady:legal&&dpa});
 }
});
test('onboarding fails closed when DPA lookup fails',async()=>{
 const m=mock();
 const fetcher=async(url,opts)=>url.endsWith('/has_current_dpa_execution')?json({},503):m.fetcher(url,opts);
 assert.equal((await handleLegalAcceptance(req({action:'onboarding'}),env,fetcher)).status,503);
});

test('approved release returns verified document metadata',async()=>{
 const m=mock();
 const r=await handleLegalAcceptance(req({action:'release'}),env,m.fetcher);
 assert.equal(r.status,200);
 assert.equal((await r.json()).release.termsSha,termsSha);
});
test('altered or missing documents prevent acceptance before RPC',async()=>{
 for(const asset of [()=>new Response('altered',{headers:{'Content-Type':'text/html'}}),()=>new Response('',{status:404})]){
 const m=mock();
 const r=await handleLegalAcceptance(req(valid),{...env,ASSETS:{fetch:asset}},m.fetcher);
 assert.equal(r.status,503);
 assert.equal(m.calls.some(c=>c.url.includes('/rpc/')),false);
 }
});
test('missing published manifest prevents acceptance',async()=>{
 const m=mock();
 const r=await handleLegalAcceptance(req(valid),{...env,LEGAL_PUBLISHED_SNAPSHOT_JSON:''},m.fetcher);
 assert.equal(r.status,503);
 assert.equal((await r.json()).diagnostic,'Published manifest mismatch');
 assert.equal(m.calls.some(c=>c.url.includes('/rpc/')),false);
});

test('production serves the exact reviewed V3 assets when the registry selects V3', async () => {
  const productionOrigin = 'https://orbitalhr.pages.dev';
  const database = 'https://icqxruzjlnykxvpgzoyh.supabase.co';
  const id = 'commercial-2026-12-07-v3';
  const root = '/legal/releases/' + id + '/';
  const termsSha = 'f80bddf3d375b3341a42916c9059aaa6d637d04525dec19f9364223107d318fe';
  const privacySha = '6bf726797950118be797a43c6cd66f1321610c8c8c626a5e1ca13577d3cf808b';
  const m = mock();
  const fetcher = (url, options) => url.includes('/legal_releases?')
    ? json([{release_id: id, terms_sha256: termsSha, privacy_sha256: privacySha, effective_at: '2026-12-07T00:00:00Z'}])
    : m.fetcher(url, options);
  const production = {
    ...env,
    SUPABASE_URL: database,
    VITE_SUPABASE_URL: database,
    BILLING_PRODUCTION_SUPABASE_URL: database,
    BILLING_PRODUCTION_ANON_KEY: 'anon',
    BILLING_PRODUCTION_SERVICE_ROLE_KEY: 'service',
    LEGAL_ACCEPTANCE_PRODUCTION_ENABLED: 'true',
    ASSETS: {fetch: async request => {
      const asset = new URL(request.url).pathname;
      assert.ok(asset === root + 'terms' || asset === root + 'privacy');
      const bytes = await readFile(new URL('../public' + asset + '.html', import.meta.url));
      return new Response(bytes, {headers: {'Content-Type': 'text/html'}});
    }},
  };

  const response = await handleLegalAcceptance(req({action: 'release'}, productionOrigin), production, fetcher);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).release, {
    approved: true, id, termsSha, privacySha, termsUrl: root + 'terms.html', privacyUrl: root + 'privacy.html',
  });
  const altered = {...production, ASSETS: {fetch: async () => new Response('changed', {headers: {'Content-Type': 'text/html'}})}};
  assert.equal((await handleLegalAcceptance(req({action: 'release'}, productionOrigin), altered, fetcher)).status, 503);
});

import {handleCheckout} from '../functions/_shared/checkout-preview-handler.js';
test('checkout legal gate rejects missing or unavailable evidence before allocation',async()=>{
 for(const [legal,dpa,status] of [[false,true,403],[true,false,403],[null,true,503],[true,null,503]]){
  const m=mock();
  const calls=[];
  const fetcher=async(url,opts)=>{
   calls.push(url);
   if(url.endsWith('/has_current_legal_acceptance'))return json(legal,legal===null?503:200);
   if(url.endsWith('/has_current_dpa_execution'))return json(dpa,dpa===null?503:200);
   return m.fetcher(url,opts);
  };
  const request=new Request(origin+'/api/billing/checkout',{method:'POST',headers:{Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({plan:'founding',accepted:true,termsVersion:'commercial-screening-v2'})});
  const response=await handleCheckout(request,{...env,BILLING_CHECKOUT_TEST_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_synthetic'},fetcher);
  assert.equal(response.status,status);
  assert.equal(calls.some(u=>u.includes('prepare_allocated_attempt')||u.includes('prepare_legal_checkout')||u.includes('api.stripe.com')),false);
  assert.equal(calls.some(u=>u.endsWith('/has_current_legal_acceptance')),true);
 }
});

test('commercial checkout rejects obsolete acceptance before allocation',async()=>{
 const m=mock();
 const request=new Request(origin+'/api/billing/checkout',{method:'POST',headers:{Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({plan:'founding',accepted:true,termsVersion:'founding-12-standard-v1'})});
 const response=await handleCheckout(request,{...env,BILLING_CHECKOUT_TEST_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_synthetic'},m.fetcher);
 assert.equal(response.status,400);
 assert.equal(m.calls.some(c=>c.url.includes('/rpc/')||c.url.includes('api.stripe.com')),false);
});

test('production onboarding requires explicit operator clearance and fails closed',async()=>{
 const prod='https://orbitalhr.pages.dev', db='https://icqxruzjlnykxvpgzoyh.supabase.co';
 const production={...env,SUPABASE_URL:db,VITE_SUPABASE_URL:db,BILLING_PRODUCTION_SUPABASE_URL:db,BILLING_PRODUCTION_ANON_KEY:'anon',BILLING_PRODUCTION_SERVICE_ROLE_KEY:'service',LEGAL_ACCEPTANCE_PRODUCTION_ENABLED:'true'};
 for(const clearance of [true,false,null,{}]){
 const m=mock();
 const fetcher=async(u,o)=>u.endsWith('/internal_pilot_status')?json('standard'):u.endsWith('/has_operator_clearance')?json(clearance,clearance===null?503:200):m.fetcher(u,o);
 const response=await handleLegalAcceptance(req({action:'onboarding'},prod),production,fetcher);
 if(typeof clearance!=='boolean'){assert.equal(response.status,503);continue;}
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{legalAccepted:true,dpaExecuted:true,operatorCleared:clearance,legalReady:clearance});
 }
});

test('production returns the authenticated pilot status without consulting customer clearance', async () => {
 const prod='https://orbitalhr.pages.dev', db='https://icqxruzjlnykxvpgzoyh.supabase.co';
 const production={...env,SUPABASE_URL:db,VITE_SUPABASE_URL:db,BILLING_PRODUCTION_SUPABASE_URL:db,BILLING_PRODUCTION_ANON_KEY:'anon',BILLING_PRODUCTION_SERVICE_ROLE_KEY:'service',LEGAL_ACCEPTANCE_PRODUCTION_ENABLED:'true'};
 for (const status of ['active', 'blocked', 'unexpected']) {
  const m = mock();
  const fetcher = async (url, options) => {
   if (!url.includes('/rpc/')) return m.fetcher(url, options);
   assert.ok(url.endsWith('/internal_pilot_status'));
   assert.equal(options.headers.Authorization, 'Bearer test');
   assert.equal(options.headers.apikey, 'anon');
   return json(status);
  };
  const response = await handleLegalAcceptance(req({action:'onboarding'},prod),production,fetcher);
  if (status === 'unexpected') {
   assert.equal(response.status, 503);
  } else {
   assert.deepEqual(await response.json(), {internalPilotStatus:status,legalReady:status==='active'});
  }
 }
});

test('production distinguishes a verified owner from a signed-in user without company verification', async () => {
 const prod='https://orbitalhr.pages.dev', db='https://icqxruzjlnykxvpgzoyh.supabase.co';
 const production={...env,SUPABASE_URL:db,VITE_SUPABASE_URL:db,BILLING_PRODUCTION_SUPABASE_URL:db,BILLING_PRODUCTION_ANON_KEY:'anon',BILLING_PRODUCTION_SERVICE_ROLE_KEY:'service',LEGAL_ACCEPTANCE_PRODUCTION_ENABLED:'true'};
 for(const [verified,statusCode] of [[false,200],[true,200],[null,503]]){
  const m=mock();
  const fetcher=async (url,opts)=>{
   if(url.endsWith('/has_current_legal_acceptance'))return json(false);
   if(url.endsWith('/record_legal_acceptance'))return json(verified===true);
   if(url.endsWith('/is_verified_billing_owner')){
    assert.equal(JSON.parse(opts.body).p_user,user);
    assert.equal(opts.headers.apikey,'service');
    return json(verified,verified===null?503:200);
   }
   return m.fetcher(url,opts);
  };
  const status=await handleLegalAcceptance(req({action:'status'},prod),production,fetcher);
  assert.equal(status.status,statusCode);
  if(statusCode===200)assert.deepEqual(await status.json(),{accepted:false,canAccept:verified});
  const submitted=await handleLegalAcceptance(req(valid,prod),production,fetcher);
  if(verified===false){
   assert.equal(submitted.status,409);
   assert.match((await submitted.json()).error,/verified company owner/);
  }else if(verified===true){
   assert.equal(submitted.status,200);
   assert.deepEqual(await submitted.json(),{accepted:true});
  }else{
   assert.equal(submitted.status,503);
  }
 }
});
