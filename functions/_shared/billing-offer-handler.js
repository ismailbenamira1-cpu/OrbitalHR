import { billingServiceHeaders } from "./billing-preview.js";
import {FOUNDING_RECURRING_POLICY} from '../../supabase/functions/_shared/founding-recurring-policy.js';
import {apiReply} from './security.js';
import {previewConfig,productionBillingConfig,authenticatePreview,activateTrial,readBillingAccount} from './billing-preview.js';
export async function handleOffer(request,env,fetcher=fetch){
 try{
 const live=new URL(request.url).origin==='https://orbitalhr.pages.dev';
 const config=live?productionBillingConfig(env,request):previewConfig(env,request);
 if(!config||(live?env.BILLING_LIVE_OFFER_ENABLED:env.BILLING_OFFER_TEST_ENABLED)!=='true')return apiReply({error:'Offer unavailable'},503);
 const user=await authenticatePreview(request,config,fetcher);
 if(!user)return apiReply({error:'Verified sign-in required'},401);
 if(live){const v=await fetcher(config.url+'/rest/v1/rpc/is_verified_billing_owner',{method:'POST',headers:{...billingServiceHeaders(config),'Content-Type':'application/json'},body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500)});if(!v.ok||await v.json()!==true)return apiReply({error:'Company verification required'},403);}
 const legal = live || env.LEGAL_ACCEPTANCE_TEST_ENABLED === 'true';
 const schedulePreview = !live && env.BILLING_PREVIEW_ORIGIN === 'https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
 if (schedulePreview) {
  if (!legal) return apiReply({error:'Schedule offer unavailable'},503);
  for (const [name,message] of [
   ['has_current_legal_acceptance','Current legal acceptance required'],
   ['has_current_dpa_execution','Executed DPA required']
  ]) {
   const result=await fetcher(config.url+'/rest/v1/rpc/'+name,{
    method:'POST',headers:{...billingServiceHeaders(config),'Content-Type':'application/json'},
    body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500)
   });
   if (!result.ok) throw Error('Legal readiness unavailable');
   if (await result.json() !== true) return apiReply({error:message},403);
  }
 }
 const account=schedulePreview?await readBillingAccount(config,user,fetcher):await activateTrial(config,user,fetcher);
 if(!account)return apiReply({error:'Complete company setup before viewing an offer.'},403);
 if(schedulePreview&&account.entitlement==='trial')return apiReply({error:'Paid Checkout opens after your free trial ends.'},409);
 if(account.subscription_status!=='none')return apiReply({error:'Existing subscription'},409);
 const r=await fetcher(config.url+'/rest/v1/rpc/allocate_billing_plan',{method:'POST',headers:{...billingServiceHeaders(config),'Content-Type':'application/json'},body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500)});
 if(!r.ok)throw Error('Allocation unavailable');
 const plan=await r.json();
 if(!['founding','standard','waitlist'].includes(plan))throw Error('Invalid allocation');
 const schedule = schedulePreview && plan === 'founding';
 if (schedule && (env.BILLING_SETUP_SESSION_ENABLED !== 'true' || env.BILLING_LIVE_CHECKOUT_ENABLED !== 'false')) return apiReply({error:'Schedule offer unavailable'},503);
 return apiReply({
  plan,
  termsVersion: legal ? 'commercial-screening-v2' : 'founding-12-standard-v1',
  ...(schedule ? { recurringPolicy: FOUNDING_RECURRING_POLICY } : {})
 });
 }catch{return apiReply({error:'Offer temporarily unavailable'},503);}
}
