import postgres from 'npm:postgres@3.4.7';
import {createAuthenticatedSandboxSchedule} from '../_shared/authenticated-sandbox-creation.js';
import {restrictedScheduleGateway} from '../_shared/restricted-schedule-gateway.js';
import {sandboxScheduleTransport} from '../_shared/sandbox-schedule-transport.js';
const url='https://clijflnmtyqjexocbjqq.supabase.co';
const reply=(status:number,body:object)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
Deno.serve(async(req)=>{
 if(req.method!=='POST')return reply(405,{error:'Unavailable'});
 if(Deno.env.get('SUPABASE_URL')!==url||Deno.env.get('BILLING_LIVE_CHECKOUT_ENABLED')!=='false')return reply(503,{error:'Unavailable'});
 const auth=req.headers.get('Authorization')||'';
 if(!/^Bearer [A-Za-z0-9._-]+$/.test(auth))return reply(401,{error:'Verified sign-in required'});
 try{
 const res=await fetch(url+'/auth/v1/user',{headers:{Authorization:auth,apikey:Deno.env.get('SUPABASE_ANON_KEY')||''},signal:AbortSignal.timeout(7500)});
 if(!res.ok)return reply(401,{error:'Verified sign-in required'});
 const user=await res.json();
 if(user.aud!=='authenticated'||!user.email_confirmed_at)return reply(401,{error:'Verified sign-in required'});
 const disabled=['BILLING_SCHEDULE_CREATION_ENABLED','BILLING_PENDING_SCHEDULE_ENABLED','BILLING_SCHEDULE_WEBHOOK_ENABLED']
  .filter(name=>Deno.env.get(name)!=='true');
 if(disabled.length)return reply(503,{error:'Staging schedule switches are disabled',disabled});
 const raw=await req.text();if(raw.length>1024)return reply(400,{error:'Invalid request'});
 const body=JSON.parse(raw);
 if(!body||Object.keys(body).length!==1||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.attemptId||''))return reply(400,{error:'Invalid request'});
 const password=Deno.env.get('BILLING_STAGING_DB_PASSWORD');
 const secret=Deno.env.get('BILLING_SCHEDULE_STRIPE_TEST_KEY');
 if(!password||!secret)return reply(503,{error:'Unavailable'});
 const transport=sandboxScheduleTransport({secret});
 const sql=postgres({host:'aws-1-ca-central-1.pooler.supabase.com',port:6543,database:'postgres',username:'orbital_schedule_server.clijflnmtyqjexocbjqq',password,ssl:{rejectUnauthorized:true},prepare:false,max:1,connect_timeout:10,idle_timeout:5});
 try{
 const result=await createAuthenticatedSandboxSchedule({sql,userId:user.id,attemptId:body.attemptId,transport,gateway:restrictedScheduleGateway(sql,user.id),enabled:true,liveCheckoutEnabled:false,pendingEnabled:true});
 return reply(200,result);
 }finally{await sql.end({timeout:5});}
 }catch{return reply(503,{error:'Creation requires reconciliation'});}
});
