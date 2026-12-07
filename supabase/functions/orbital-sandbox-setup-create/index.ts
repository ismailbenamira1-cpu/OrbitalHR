import postgres from 'npm:postgres@3.4.7';
import {parseSandboxSetupCheckout,runSandboxSetupCheckout} from '../_shared/run-sandbox-setup-checkout.js';
import {restrictedScheduleGateway} from '../_shared/restricted-schedule-gateway.js';
import {sandboxScheduleTransport} from '../_shared/sandbox-schedule-transport.js';
const url='https://clijflnmtyqjexocbjqq.supabase.co';
const reply=(status:number,body:object)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
Deno.serve(async(req)=>{
 if(req.method!=='POST')return reply(405,{error:'Unavailable'});
 if(Deno.env.get('SUPABASE_URL')!==url||Deno.env.get('BILLING_LIVE_CHECKOUT_ENABLED')!=='false'||Deno.env.get('BILLING_SETUP_SESSION_ENABLED')!=='true')return reply(503,{error:'Unavailable'});
 const auth=req.headers.get('Authorization')||'';
 if(!/^Bearer [A-Za-z0-9._-]+$/.test(auth))return reply(401,{error:'Verified sign-in required'});
 try{
 const res=await fetch(url+'/auth/v1/user',{headers:{Authorization:auth,apikey:Deno.env.get('SUPABASE_ANON_KEY')||''},signal:AbortSignal.timeout(7500)});
 if(!res.ok)return reply(401,{error:'Verified sign-in required'});
 const user=await res.json();
 if(user.aud!=='authenticated'||!user.email_confirmed_at)return reply(401,{error:'Verified sign-in required'});
 const raw=await req.text();
 if(raw.length>1024)return reply(400,{error:'Invalid request'});
 let checkout;
 try{checkout=parseSandboxSetupCheckout(JSON.parse(raw));}catch{return reply(400,{error:'Invalid request'});}
 if(!checkout)return reply(400,{error:'Current recurring consent required'});
 const password=Deno.env.get('BILLING_STAGING_DB_PASSWORD');
 const secret=Deno.env.get('BILLING_SCHEDULE_STRIPE_TEST_KEY');
 if(!password||!secret)return reply(503,{error:'Unavailable'});
 const transport=sandboxScheduleTransport({secret});
 const sql=postgres({host:'aws-1-ca-central-1.pooler.supabase.com',port:6543,database:'postgres',username:'orbital_schedule_server.clijflnmtyqjexocbjqq',password,ssl:{rejectUnauthorized:true},prepare:false,max:1,connect_timeout:10,idle_timeout:5});
 try{
 const result=await runSandboxSetupCheckout({userId:user.id,checkout,transport,gateway:restrictedScheduleGateway(sql,user.id),enabled:true,liveCheckoutEnabled:false});
 return reply(200,result);
 }finally{await sql.end({timeout:5});}
 }catch{return reply(503,{error:'Setup requires reconciliation'});}
});
