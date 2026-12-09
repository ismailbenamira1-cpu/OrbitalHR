import {foundingTermsVersion, liveFoundingCheckoutEnabled} from './founding-live-handler.js';
import {apiReply} from './security.js';
import {previewConfig,productionBillingConfig,authenticatePreview,activateTrial,readBillingAccount,liveStandardCheckoutEnabled} from './billing-preview.js';
export async function handleOffer(request,env,fetcher=fetch){
 try{
 const live=new URL(request.url).origin==='https://orbitalhr.pages.dev';
 const config=live?productionBillingConfig(env,request):previewConfig(env,request);
 if(!config||(live?!liveStandardCheckoutEnabled(env):env.BILLING_OFFER_TEST_ENABLED!=='true'))return apiReply({error:'Offer unavailable'},503);
 const user=await authenticatePreview(request,config,fetcher);
 if(!user)return apiReply({error:'Verified sign-in required'},401);
 if(live){const v=await fetcher(config.url+'/rest/v1/rpc/is_verified_billing_owner',{method:'POST',headers:{apikey:config.service,'Content-Type':'application/json'},body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500)});if(!v.ok||await v.json()!==true)return apiReply({error:'Company verification required'},403);}
 if(live){
  const checks=await Promise.all(['has_current_legal_acceptance','has_current_dpa_execution','has_operator_clearance'].map(async name=>{
   const response=await fetcher(config.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:config.service,'Content-Type':'application/json'},body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500)});
   return response.ok&&await response.json()===true;
  }));
  if(!checks.every(Boolean))return apiReply({error:'Current acceptance, signed DPA, and company clearance required'},403);
  const response=await fetcher(config.url+'/rest/v1/billing_accounts?user_id=eq.'+encodeURIComponent(user)+'&select=subscription_status,stripe_subscription_id,offered_plan,billing_hold,trial_ends_at',{headers:{apikey:config.service},signal:AbortSignal.timeout(7500)});
  if(!response.ok)throw Error('Billing account unavailable');
  const accounts=await response.json();
  const account=Array.isArray(accounts)&&accounts.length===1?accounts[0]:null;
  if (account?.subscription_status === 'canceled' && account.offered_plan === 'founding' &&
      liveFoundingCheckoutEnabled(env)) {
   const response = await fetcher(config.url + '/rest/v1/rpc/finite_founding_continuation',{
    method:'POST',headers:{apikey:config.service,'Content-Type':'application/json'},
    body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500),
   });
   if (!response.ok) throw Error('Founding completion unavailable');
   const receipt = await response.json();
   if (receipt) return apiReply({plan:'standard',termsVersion:'commercial-screening-v2'});
  }
  if(!account||account.subscription_status!=='none'||account.stripe_subscription_id!==null||account.billing_hold!==false)return apiReply({error:'Account is not eligible for Standard Checkout'},409);
  if (account.offered_plan === 'founding') {
   const trialEnd = Date.parse(account.trial_ends_at);
   const checkoutAvailable = liveFoundingCheckoutEnabled(env) && Number.isFinite(trialEnd) && trialEnd <= Date.now();
   return apiReply({plan:'founding',termsVersion:foundingTermsVersion,checkoutAvailable});
  }
  return apiReply({plan:'standard',termsVersion:'commercial-screening-v2'});
 }
 const account=env.COMPANY_SELF_SERVICE_TEST_ENABLED==='true'
   ? await readBillingAccount(config,user,fetcher)
   : await activateTrial(config,user,fetcher);
 if(!account)return apiReply({error:'Complete company setup before viewing an offer'},403);
 if(account.subscription_status!=='none')return apiReply({error:'Existing subscription'},409);
 const r=await fetcher(config.url+'/rest/v1/rpc/allocate_billing_plan',{method:'POST',headers:{apikey:config.service,'Content-Type':'application/json'},body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500)});
 if(!r.ok)throw Error('Allocation unavailable');
 const plan=await r.json();
 if(!['founding','standard','waitlist'].includes(plan))throw Error('Invalid allocation');
 return apiReply({plan,termsVersion:'founding-12-standard-v1'});
 }catch{return apiReply({error:'Offer temporarily unavailable'},503);}
}
