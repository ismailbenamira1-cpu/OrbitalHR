import assert from 'node:assert/strict';
import {onRequest as brief} from '../functions/api/employee-summary.js';
import {onRequest as overview} from '../functions/api/compliance-assistant.js';
const base='https://clijflnmtyqjexocbjqq.supabase.co';
const stagingOrigin='https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
const env={SUPABASE_URL:base,SUPABASE_ANON_KEY:'fixture',BILLING_ENFORCEMENT_TEST_ENABLED:'false',SCREENING_STAGING_ENTITLEMENT_ENABLED:'true',GEMINI_API_KEY:'fixture',ANTHROPIC_API_KEY:'fixture'};
const id='f5000000-0000-4000-8000-000000000001';
let entitlement=true,quota=true,external=0;
globalThis.fetch=async (url,opts)=>{
 const u=new URL(url);
 if(u.origin!==base){external++;throw Error('Unexpected outbound request');}
 let data;
 if(u.pathname==='/auth/v1/user')data={id:'fixture',aud:'authenticated',email_confirmed_at:'2026-01-01'};
 else if(u.pathname.endsWith('/has_billing_entitlement'))data=entitlement;
 else if(u.pathname.endsWith('/consume_ai_daily_quota'))data=quota;
 else if(u.pathname==='/rest/v1/employee_rosters'){assert.equal(opts.headers.authorization,'Bearer fixture');data=[{id,employee_name:'Synthetic Employee',home_country:'Canada',host_region:'US',role_level:'Individual Contributor',days_used:10,current_setup:'Home Payroll'}];}
 else throw Error('Unexpected Supabase path '+u.pathname);
 return Response.json(data);
};
async function run(handler,body,status,token=true,origin=stagingOrigin){
 const request=new Request(`${origin}/api/test`,{method:'POST',headers:token?{authorization:'Bearer fixture'}:{},body:JSON.stringify(body)});
 const r=await handler({request,env});assert.equal(r.status,status);return r.json();
}
await run(brief,{employeeId:id},401,false);
await run(brief,{employeeId:id},503,true,'https://preview.example');
await run(brief,{employeeId:'f5000000-0000-4000-8000-000000000002'},404);
entitlement=false;await run(brief,{employeeId:id},402);entitlement=true;
quota=false;await run(overview,{query:'saved roster'},429);quota=true;
const b=await run(brief,{employeeId:id,enableAI:true},200);assert.equal(b.mode,'structured-screening');assert.match(b.summary,/Synthetic Employee/);
const o=await run(overview,{query:'saved roster',history:[{role:'user',content:'private fixture'}],enableAI:true},200);assert.equal(o.mode,'structured-screening');assert.match(o.answer,/Synthetic Employee/);
await run(overview,{query:'What is tax?'},422);
const {onRequest:diagnostic}=await import('../functions/api/ai-diagnostic.js');
for(const method of ['GET','POST']) {
 const response=await diagnostic({request:new Request('https://preview.example/api/ai-diagnostic?model=gemini-3.5-flash-lite',{method}),env});
 assert.equal(response.status,410);
}
assert.equal(external,0);
console.log('Commercial screening regression passed');
