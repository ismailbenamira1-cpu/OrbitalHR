import {apiReply,readLimitedJson} from '../../_shared/security.js';
import {authenticatePreview,previewConfig} from '../../_shared/billing-preview.js';

export const onRequestPost=async({request,env})=>{
 const origin='https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
 const config=previewConfig(env,request);
 if(new URL(request.url).origin!==origin||!config||env.BILLING_SETUP_SESSION_ENABLED!=='true'||env.BILLING_LIVE_CHECKOUT_ENABLED!=='false'){
  return apiReply({error:'Sandbox setup verification unavailable'},503);
 }
 try{
  if(!await authenticatePreview(request,config))return apiReply({error:'Verified sign-in required'},401);
  const parsed=await readLimitedJson(request,1024);
  if(parsed.error)return parsed.error;
  const sessionId=parsed.body?.setupSessionId;
  if(typeof sessionId!=='string'||!/^cs_test_[A-Za-z0-9]+$/.test(sessionId))return apiReply({error:'Invalid setup session'},400);
  const result=await fetch(config.url+'/functions/v1/orbital-sandbox-setup-create',{
   method:'POST',headers:{Authorization:request.headers.get('authorization'),apikey:config.anon,'Content-Type':'application/json'},
   body:JSON.stringify({setupSessionId:sessionId}),redirect:'error',signal:AbortSignal.timeout(60000)
  });
  if(result.ok&&(await result.json())?.verified===true)return apiReply({verified:true});
 }catch{}
 return apiReply({error:'Sandbox card setup could not be verified'},503);
};
