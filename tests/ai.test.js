import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest as copilot } from '../functions/api/compliance-assistant.js';
import { onRequest as brief } from '../functions/api/employee-summary.js';
import { onRequest as diagnostic } from '../functions/api/ai-diagnostic.js';

const ID='123e4567-e89b-12d3-a456-426614174000';
const API='https://demo.supabase.co';
const env={SUPABASE_URL:API,SUPABASE_ANON_KEY:'public-test-key',ANTHROPIC_API_KEY:'mock'};
const row={id:ID,employee_name:'Server-owned employee',home_country:'United States',host_region:'United Kingdom',role_level:'Individual Contributor',days_used:46,current_setup:'Home Payroll',certificate_status:'Issued',visa_authorized_days:180,visa_extension_status:'Not approved',visa_extended_days:null};
function req(body,{token=true,origin=null,method='POST'}={}){
  const headers={'Content-Type':'application/json'};
  if(token)headers.Authorization='Bearer valid-token';
  if(origin)headers.Origin=origin;
  return new Request('https://app.example.test/api/ai',{method,headers,body:JSON.stringify(body)});
}
function mockNetwork({approved=true,valid=true}={}){
  const requested=[];
  const fake=async(url,options={})=>{
    requested.push({url:String(url),options});
    if(!String(url).startsWith(API+'/'))throw Error('External provider call prohibited');
    if(String(url).endsWith('/auth/v1/user'))return Response.json(valid?{id:'user-1',aud:'authenticated'}:{}, {status:valid?200:401});
    if(String(url).includes('consume_ai_daily_quota'))return Response.json(approved);
    if(String(url).includes('employee_rosters'))return Response.json([row]);
    throw Error('Unexpected network call: '+url);
  };
  return {fake,requested};
}
test('server-owned roster and authenticated structured screening contract',async()=>{
  const previous=globalThis.fetch;
  try{
    for(const [handler,body,textField] of [
      [copilot,{query:'Which employees in my saved roster require compliance review?',roster:[{name:'Forged employee',hostRegion:'Mexico'}]},'answer'],
      [brief,{employeeId:ID,employee:{name:'Forged employee'}},'summary']
    ]){
      const net=mockNetwork();globalThis.fetch=net.fake;
      const result=await handler({request:req(body),env});
      assert.equal(result.status,200);
      const json=await result.json();
      assert.equal(json.success,true);
      assert.equal(json.mode,'structured-screening');
      assert.equal(json.providerAvailable,false);
      assert.match(json[textField],/Server-owned employee/);
      assert.doesNotMatch(json[textField],/Forged employee/);
      assert.equal(net.requested.filter(x=>x.url.includes('/auth/v1/user')).length,1);
      assert.equal(net.requested.filter(x=>x.url.includes('consume_ai_daily_quota')).length,1);
      assert.equal(net.requested.filter(x=>x.url.includes('employee_rosters')).length,1);
      assert.ok(net.requested.every(x=>x.url.startsWith(API+'/')));
    }
  }finally{globalThis.fetch=previous;}
});
test('unauthenticated, cross-site, expired, quota denied and wrong employee fail closed',async()=>{
  const previous=globalThis.fetch;
  try{
    const net=mockNetwork();globalThis.fetch=net.fake;
    let r=await copilot({request:req({query:'hello'},{token:false}),env});
    assert.equal(r.status,401);assert.equal(net.requested.length,0);
    r=await copilot({request:req({query:'hello'},{origin:'https://evil.example'}),env});
    assert.equal(r.status,403);assert.equal(net.requested.length,0);
    globalThis.fetch=mockNetwork({valid:false}).fake;
    r=await copilot({request:req({query:'hello'}),env});assert.equal(r.status,401);
    globalThis.fetch=mockNetwork({approved:false}).fake;
    r=await copilot({request:req({query:'hello'}),env});assert.equal(r.status,429);
    globalThis.fetch=mockNetwork().fake;
    r=await brief({request:req({employeeId:'123e4567-e89b-12d3-a456-426614174999'}),env});
    assert.equal(r.status,404);
    r=await copilot({request:req({query:'hello'}),env:{}});assert.equal(r.status,503);
    r=await brief({request:req({employeeId:'demo-1'}),env});assert.equal(r.status,400);
  }finally{globalThis.fetch=previous;}
});

test('incomplete employee AI output falls back to a comprehensive, source-grounded brief',async()=>{
  const previous=globalThis.fetch;
  try{
    const net=mockNetwork();globalThis.fetch=net.fake;
    const response=await brief({request:req({employeeId:ID}),env});
    assert.equal(response.status,200);
    const data=await response.json();
    assert.equal(data.mode,'structured-screening');
    assert.equal(data.success,true);
    for(const heading of ['IMMIGRATION & WORK PERMISSION','EMPLOYER PERMANENT ESTABLISHMENT','INDIVIDUAL TAX RESIDENCY','SOCIAL SECURITY','PRIORITIZED NEXT STEPS','PAYROLL & EOR FEASIBILITY','INFORMATION STILL NEEDED']){
      assert.ok(data.summary.includes(heading),'Missing '+heading);
    }
    assert.match(data.summary,/Server-owned employee/);
    assert.match(data.summary,/Certificate status:/);
    assert.match(data.summary,/HOLD:/);
    assert.doesNotMatch(data.summary,/forged employee/i);
  }finally{globalThis.fetch=previous;}
});
test('a generic roster answer is replaced with each saved employee and all four screening tracks',async()=>{
  const previous=globalThis.fetch;
  try{
    const net=mockNetwork();globalThis.fetch=net.fake;
    const response=await copilot({request:req({query:'Which employees in my saved roster require compliance review? Explain immigration, employer PE, individual tax residency and social security separately.'}),env});
    const data=await response.json();
    assert.equal(data.success,true);
    assert.equal(data.mode,'structured-screening');
    for(const label of ['Server-owned employee','Immigration:','Employer PE:','Individual tax residency:','Social security:','Next action:','Payroll:','MISSING INFORMATION']){
      assert.ok(data.answer.includes(label),'Missing '+label);
    }
    assert.ok(data.answer.length>1200,'Roster assessment should be substantive');
    assert.doesNotMatch(data.answer,/forged employee/i);
  }finally{globalThis.fetch=previous;}
});

test('provider keys and model overrides do not enable external AI generation',async()=>{
  const previous=globalThis.fetch;
  try{
    const net=mockNetwork();globalThis.fetch=net.fake;
    const configured={...env,GEMINI_API_KEY:'fixture',API_KEY:'fixture',GEMINI_MODEL:'gemini-2.5-flash',CLAUDE_MODEL:'fixture'};
    for(const [handler,body] of [
      [copilot,{query:'saved roster',enableAI:true}],
      [brief,{employeeId:ID,enableAI:true}]
    ]){
      const response=await handler({request:req(body),env:configured});
      assert.equal(response.status,200);
      const answer=await response.json();
      assert.equal(answer.mode,'structured-screening');
      assert.equal(answer.providerAvailable,false);
      assert.match(answer.notice,/not external AI/i);
    }
    assert.ok(net.requested.every(x=>x.url.startsWith(API+'/')));
  }finally{globalThis.fetch=previous;}
});

test('free-form questions are rejected rather than answered with misleading screening output',async()=>{
  const previous=globalThis.fetch;
  try{
    const net=mockNetwork();globalThis.fetch=net.fake;
    const response=await copilot({request:req({query:'What do I review next?',history:[{role:'user',content:'Confidential notes'}]}),env});
    assert.equal(response.status,422);
    const data=await response.json();
    assert.equal(data.mode,'structured-screening');
    assert.equal(data.providerAvailable,false);
    assert.match(data.error,/Free-form AI questions are unavailable/);
    assert.equal(net.requested.some(x=>x.url.includes('/employee_rosters')),false);
    assert.ok(net.requested.every(x=>x.url.startsWith(API+'/')));
  }finally{globalThis.fetch=previous;}
});

test('disabled diagnostic cannot contact external providers or reveal credentials',async()=>{
  const previous=globalThis.fetch;
  let calls=0;
  try{
    globalThis.fetch=async()=>{calls++;throw Error('Unexpected diagnostic network call');};
    for(const method of ['GET','POST']){
      for(const url of ['https://app.example.test/api/ai-diagnostic','https://app.example.test/api/ai-diagnostic?model=gemini-3.5-flash-lite']){
        const response=await diagnostic({request:new Request(url,{method}),env:{...env,GEMINI_API_KEY:'do-not-expose'}});
        assert.equal(response.status,410);
        const text=await response.text();
        assert.match(text,/disabled/i);
        assert.doesNotMatch(text,/do-not-expose|private credential/i);
      }
    }
    assert.equal(calls,0);
  }finally{globalThis.fetch=previous;}
});

test('screening does not forward identifiable employee data or arbitrary history to a provider',async()=>{
  const previous=globalThis.fetch;
  const sensitiveRow={...row,employee_name:'Alex Privacy-Test'};
  try{
    const requests=[];
    globalThis.fetch=async(url,options={})=>{
      requests.push({url:String(url),options});
      assert.ok(String(url).startsWith(API+'/'),'Only Supabase may receive roster access requests');
      if(String(url).endsWith('/auth/v1/user'))return Response.json({id:'user-1',aud:'authenticated'});
      if(String(url).includes('consume_ai_daily_quota'))return Response.json(true);
      if(String(url).includes('employee_rosters'))return Response.json([sensitiveRow]);
      throw Error('Unexpected '+url);
    };
    for(const [handler,body] of [
      [copilot,{query:'Which employees in my saved roster require compliance review?',history:[{role:'user',content:'Alex Privacy-Test called +1 202 555 0148'}]}],
      [brief,{employeeId:ID}]
    ]){
      const response=await handler({request:req(body),env:{...env,GEMINI_API_KEY:'fixture'}});
      assert.equal(response.status,200);
      const result=await response.json();
      assert.match(result.answer??result.brief,/Alex Privacy-Test/);
    }
    assert.ok(requests.every(x=>x.url.startsWith(API+'/')));
    for(const {url,options} of requests){
      const outbound=url+' '+String(options.body||'');
      assert.doesNotMatch(outbound,/Alex Privacy-Test|202 555 0148|123e4567-e89b-12d3-a456-426614174000/);
    }
  }finally{globalThis.fetch=previous;}
});

test('commercial UI contains no active external AI diagnostics or freeform prompt workflow',()=>{
 const source=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(source,/Generate roster overview/);
 assert.match(source,/no external AI/i);
 assert.doesNotMatch(source,/checkAiGeneration\(/);
 assert.doesNotMatch(source,/onClick=\{\(\) => checkAiGeneration/);
});
