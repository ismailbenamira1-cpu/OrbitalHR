import postgres from 'npm:postgres@3.4.7';
const url='https://clijflnmtyqjexocbjqq.supabase.co';
const reply=(status:number,body:object)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
Deno.serve(async(req)=>{
 if(req.method!=='POST')return reply(405,{error:'Unavailable'});
 const auth=req.headers.get('Authorization')||'';
 if(!/^Bearer [A-Za-z0-9._-]+$/.test(auth))return reply(401,{error:'Verified sign-in required'});
 if(Deno.env.get('SUPABASE_URL')!==url)return reply(503,{error:'Wrong project'});
 try{
 const headers={Authorization:auth,apikey:Deno.env.get('SUPABASE_ANON_KEY')||''};
 const res=await fetch(url+'/auth/v1/user',{headers,signal:AbortSignal.timeout(7500)});
 if(!res.ok)return reply(401,{error:'Verified sign-in required'});
 const user=await res.json();
 if(user.aud!=='authenticated'||!user.email_confirmed_at||!/^[0-9a-f-]{36}$/i.test(user.id))return reply(401,{error:'Verified sign-in required'});
 const closed=await fetch(url+'/rest/v1/manual_account_closures?select=user_id&user_id=eq.'+encodeURIComponent(user.id),{headers,signal:AbortSignal.timeout(7500)});
 if(!closed.ok||JSON.stringify(await closed.json())!=='[]')return reply(403,{error:'Unavailable'});
 const password=Deno.env.get('BILLING_STAGING_DB_PASSWORD');
 if(!password)return reply(503,{error:'Restricted credential not configured'});
 const sql=postgres({host:'aws-1-ca-central-1.pooler.supabase.com',port:6543,database:'postgres',username:'orbital_schedule_server.clijflnmtyqjexocbjqq',password,ssl:{rejectUnauthorized:true},prepare:false,max:1,connect_timeout:10,idle_timeout:5});
 try{
 const result=await sql.begin(async tx=>{
 await tx`set local role orbital_schedule_caller`;
 await tx`select set_config('request.jwt.claim.sub', ${user.id}, true)`;
 const [r]=await tx`select current_user='orbital_schedule_caller' as caller_ok,current_setting('request.jwt.claim.sub',true)=${user.id} as identity_ok,not has_column_privilege(current_user,'public.billing_accounts','stripe_customer_id','UPDATE') as direct_write_denied,has_function_privilege(current_user,'billing_schedule_private.caller_consent(uuid,uuid,text,text,text)','EXECUTE') as gateway_allowed,session_user='orbital_schedule_server' as session_ok,has_function_privilege(current_user,'billing_schedule_private.caller_claim_creation(uuid,uuid)','EXECUTE') as claim_allowed,not billing_schedule_private.caller_claim_creation(${user.id}::uuid,pg_catalog.gen_random_uuid()) as unknown_claim_denied,not has_table_privilege(current_user,'billing_schedule_private.schedule_creation_claims','INSERT') as claim_direct_denied`;
 return r;
 });
 if(Object.keys(result).length!==8||!Object.values(result).every(v=>v===true))return reply(503,{error:'Verification failed'});
 const second=postgres({host:'aws-1-ca-central-1.pooler.supabase.com',port:6543,database:'postgres',username:'orbital_schedule_server.clijflnmtyqjexocbjqq',password,ssl:{rejectUnauthorized:true},prepare:false,max:1,connect_timeout:10,idle_timeout:5});
 try{
 const key=crypto.getRandomValues(new Int32Array(1))[0];
 const contention=await sql.begin(async a=>{
 const [first]=await a`select pg_backend_pid() as pid,pg_try_advisory_xact_lock(724108,${key}::integer) as acquired`;
 const other=await second.begin(async b=>{const [v]=await b`select pg_backend_pid() as pid,pg_try_advisory_xact_lock(724108,${key}::integer) as acquired`;return v;});
 return first.acquired===true&&other.acquired===false&&first.pid!==other.pid;
 });
 const released=await second.begin(async b=>{const [v]=await b`select pg_try_advisory_xact_lock(724108,${key}::integer) as acquired`;return v.acquired===true;});
 return contention&&released?reply(200,{verified:true,independentConnections:true,contentionRejected:true,lockReleased:true}):reply(503,{error:'Concurrency verification failed'});
 }finally{await second.end({timeout:5});}
 }finally{await sql.end({timeout:5});}
 }catch{return reply(503,{error:'Verification unavailable'});}
});