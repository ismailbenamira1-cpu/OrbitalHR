import {apiReply,readLimitedJson} from '../../_shared/security.js';
import {authenticatePreview,previewConfig} from '../../_shared/billing-preview.js';
const sandboxSwitches=new Set(['BILLING_SCHEDULE_CREATION_ENABLED','BILLING_PENDING_SCHEDULE_ENABLED','BILLING_SCHEDULE_WEBHOOK_ENABLED']);

export async function handleSandboxSchedule(request,env,fetcher=fetch){
 const origin='https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
 const config=previewConfig(env,request);
 if(new URL(request.url).origin!==origin||!config||env.BILLING_SETUP_SESSION_ENABLED!=='true'||env.BILLING_LIVE_CHECKOUT_ENABLED!=='false'){
  return apiReply({error:'Sandbox scheduling unavailable'},503);
 }
 let step='sign-in verification';
 try{
  if(!await authenticatePreview(request,config,fetcher))return apiReply({error:'Verified sign-in required'},401);
  step='request validation';
  const parsed=await readLimitedJson(request,1024);
  if(parsed.error)return parsed.error;
  const {attemptId}=parsed.body??{};
  if(Object.keys(parsed.body??{}).length!==1||typeof attemptId!=='string'||!(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(attemptId))){
   return apiReply({error:'Invalid sandbox billing attempt'},400);
  }
  step='schedule service request';
  const result=await fetcher(config.url+'/functions/v1/orbital-sandbox-schedule-create',{
   method:'POST',redirect:'manual',signal:AbortSignal.timeout(60000),
   headers:{Authorization:request.headers.get('authorization'),apikey:config.anon,'Content-Type':'application/json'},
   body:JSON.stringify({attemptId})
  });
  step='schedule service response';
  if(result.ok||result.status===503){
   const data=await result.json().catch(()=>null);
   if(result.ok&&/^sub_sched_[A-Za-z0-9]+$/.test(data?.scheduleId??'')&&
      (data.subscriptionId===null||/^sub_[A-Za-z0-9]+$/.test(data.subscriptionId??''))){
    return apiReply({scheduled:true});
   }
   if(result.status===503&&Array.isArray(data?.disabled)){
    const disabled=data.disabled.filter(name=>sandboxSwitches.has(name));
    if(disabled.length)return apiReply({error:'Disabled staging switches: '+disabled.join(', ')},503);
   }
  }
  return apiReply({error:'Sandbox schedule could not be confirmed (service HTTP '+result.status+').'},503);
 }catch{
  return apiReply({error:'Sandbox schedule could not be confirmed ('+step+').'},503);
 }
}

export const onRequestPost=({request,env})=>handleSandboxSchedule(request,env);
