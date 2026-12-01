// Internal staging adapter; no browser import or public route.
export function closureTaskStore(env,fetcher=fetch) {
 const url='https://clijflnmtyqjexocbjqq.supabase.co';
 if(env.BILLING_STAGING_SUPABASE_URL!==url||env.SUPABASE_URL!==url||env.CLOSURE_RECONCILIATION_TEST_ENABLED!=='true'||!env.BILLING_STAGING_SUPABASE_SERVICE_KEY)throw Error('Closure store unavailable');
 async function rpc(name,args){
 const r=await fetcher(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:env.BILLING_STAGING_SUPABASE_SERVICE_KEY,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(7500)});
 if(!r.ok)throw Error('Closure database unavailable');
 return await r.json();
 }
 return {
 load:attemptId=>rpc('load_closure_checkout_task',{p_attempt:attemptId}),
 compareAndRecord:(task,result)=>rpc('record_closure_checkout_result',{p_attempt:task.attemptId,p_user:task.userId,p_plan:task.plan,p_session:task.sessionId,p_customer:task.customerId,p_result:result})
 };
}
