import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSandboxSchedule} from '../functions/api/billing/schedule.js';

const origin='https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
const staging='https://clijflnmtyqjexocbjqq.supabase.co';
const userId='11111111-1111-4111-8111-111111111111';
const attemptId='22222222-2222-4222-8222-222222222222';
const env={BILLING_PREVIEW_ENABLED:'true',BILLING_PREVIEW_ORIGIN:origin,BILLING_STAGING_SUPABASE_URL:staging,
 SUPABASE_URL:staging,VITE_SUPABASE_URL:staging,BILLING_STAGING_ANON_KEY:'anon',BILLING_STAGING_SERVICE_ROLE_KEY:'service',
 BILLING_LIVE_CHECKOUT_ENABLED:'false',BILLING_SETUP_SESSION_ENABLED:'true'};
const request=({host=origin,token='fixture',body={attemptId}}={})=>new Request(host+'/api/billing/schedule',{
 method:'POST', headers:{Origin:host,Authorization:token?'Bearer '+token:'','Content-Type':'application/json'},body:JSON.stringify(body)
});
const noNetwork=()=>assert.fail('No upstream request expected');
const fetcher=({upstream={scheduleId:'sub_sched_fixture',subscriptionId:null},status=200,reached=()=>{}}={})=>async (url,options)=>{
 if(url===staging+'/auth/v1/user')return Response.json({id:userId,aud:'authenticated',email_confirmed_at:'confirmed'});
 if(url.startsWith(staging+'/rest/v1/manual_account_closures?'))return Response.json([]);
 assert.equal(url,staging+'/functions/v1/orbital-sandbox-schedule-create');
 assert.equal(options.headers.Authorization,'Bearer fixture');
 assert.equal(options.redirect,'manual');
 assert.deepEqual(JSON.parse(options.body),{attemptId});
 reached();
 return Response.json(upstream,{status});
};
test('schedule route denies production, live flags and missing company sign-in',async()=>{
 assert.equal((await handleSandboxSchedule(request({host:'https://orbitalhr.pages.dev'}),env,noNetwork)).status,503);
 assert.equal((await handleSandboxSchedule(request(),{...env,BILLING_LIVE_CHECKOUT_ENABLED:'true'},noNetwork)).status,503);
 assert.equal((await handleSandboxSchedule(request({token:''}),env,noNetwork)).status,401);
});
test('schedule route forwards only the valid attempt and returns a confirmation',async()=>{
 const invalid=await handleSandboxSchedule(request({body:{attemptId,customerId:'cus_client'}}),env,fetcher({reached:noNetwork}));
 assert.equal(invalid.status,400);
 const result=await handleSandboxSchedule(request(),env,fetcher());
 assert.equal(result.status,200);
 assert.deepEqual(await result.json(),{scheduled:true});
 for(const options of [{status:503},{upstream:{scheduleId:'wrong',subscriptionId:null}}]){
  assert.equal((await handleSandboxSchedule(request(),env,fetcher(options))).status,503);
 }
 const disabled=await handleSandboxSchedule(request(),env,fetcher({status:503,upstream:{disabled:['BILLING_SCHEDULE_WEBHOOK_ENABLED','UNEXPECTED']}}));
 assert.deepEqual(await disabled.json(),{error:'Disabled staging switches: BILLING_SCHEDULE_WEBHOOK_ENABLED'});
 const rejected=await handleSandboxSchedule(request(),env,fetcher({status:401}));
 assert.deepEqual(await rejected.json(),{error:'Sandbox schedule could not be confirmed (service HTTP 401).'});
});
