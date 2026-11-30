import test from 'node:test';
import assert from 'node:assert/strict';
import {handleLegalAcceptance} from '../functions/_shared/legal-acceptance-handler.js';
const origin='https://gate5-billing-foundation.orbitalhr.pages.dev';
const url='https://clijflnmtyqjexocbjqq.supabase.co';
const env={BILLING_PREVIEW_ENABLED:'true',BILLING_PREVIEW_ORIGIN:origin,BILLING_STAGING_SUPABASE_URL:url,SUPABASE_URL:url,VITE_SUPABASE_URL:url,BILLING_STAGING_ANON_KEY:'anon',BILLING_STAGING_SERVICE_ROLE_KEY:'service',LEGAL_ACCEPTANCE_TEST_ENABLED:'true'};
const user='00000000-0000-4000-8000-000000000051';
const req=(body,base=origin,token='Bearer test')=>new Request(base+'/api/billing/legal-acceptance',{method:'POST',headers:{Authorization:token,'Content-Type':'application/json'},body:JSON.stringify(body)});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
const valid={action:'accept',release:'synthetic-only',termsSha:'a'.repeat(64),privacySha:'b'.repeat(64),termsAccepted:true,privacyAcknowledged:true};
function mock({closed=false,result=true,fail=false}={}){
 const calls=[];
 const fetcher=async (url,options)=>{
 calls.push({url,options});
 if(url.endsWith('/auth/v1/user'))return json({id:user,aud:'authenticated',email_confirmed_at:'2026-01-01'});
 if(url.includes('/manual_account_closures?'))return json(closed?[{user_id:user}]:[]);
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
 assert.equal(JSON.parse(m.calls[2].options.body).p_user,user);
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
