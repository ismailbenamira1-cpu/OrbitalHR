import {foundingTermsVersion, liveFoundingCheckoutEnabled, verifyCompletedFounding} from './founding-live-handler.js';
import {openFoundingSetup} from './founding-live-schedule.js';
import {apiReply} from './security.js';
import {previewConfig,authenticatePreview,productionBillingConfig,liveStandardCheckoutEnabled} from './billing-preview.js';
import {createAllocatedCheckout,resumeAllocatedCheckout} from './allocated-checkout.js';
import {LIVE_BILLING_PRICES} from './billing-live-prices.js';
import {BILLING_PRICES} from './billing-prices.js';
const STAGING='https://clijflnmtyqjexocbjqq.supabase.co';
async function rpc(config,name,args,fetcher) {
 const r=await fetcher(config.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:config.service,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(7500)});
 if(!r.ok) throw Error('Database request failed');
 const value=await r.json();
 return Array.isArray(value)?value[0]:value;
}
export async function handleCheckout(request,env,fetcher=fetch) {
 try {
 const live=new URL(request.url).origin==='https://orbitalhr.pages.dev';
 const config=live?productionBillingConfig(env,request):previewConfig(env,request);
 const key=live?env.STRIPE_LIVE_SECRET_KEY:env.STRIPE_SECRET_KEY;
 const origin=live?'https://orbitalhr.pages.dev':env.BILLING_PREVIEW_ORIGIN;
 const prices=live?LIVE_BILLING_PRICES:BILLING_PRICES;
 if(!config||(live?!liveStandardCheckoutEnabled(env):config.url!==STAGING||env.BILLING_CHECKOUT_TEST_ENABLED!=='true'||!/^sk_test_/.test(key||''))) return apiReply({error:'Checkout unavailable'},503);
 const user=await authenticatePreview(request,config,fetcher);
 if(!user) return apiReply({error:'Verified sign-in required'},401);
 if(live&&await rpc(config,'is_verified_billing_owner',{p_user:user},fetcher)!==true)return apiReply({error:'Company verification required'},403);
 // Explicit consent to exact offered plan, including founding transition.
 const raw=await request.text();
 if(raw.length>1024) return apiReply({error:'Invalid request'},400);
 let body;try{body=JSON.parse(raw)}catch{return apiReply({error:'Invalid request'},400)}
 const founding = live && body?.plan === 'founding';
 const expectedTerms = founding ? foundingTermsVersion
   : (live || env.LEGAL_ACCEPTANCE_TEST_ENABLED === 'true') ? 'commercial-screening-v2' : 'founding-12-standard-v1';
 if (!body || body.accepted !== true || !Object.hasOwn(prices,body.plan) || body.termsVersion !== expectedTerms) {
  return apiReply({error:'Offer acceptance required'},400);
 }
 if (founding && !liveFoundingCheckoutEnabled(env)) return apiReply({error:'Founding Checkout unavailable'},503);
 // Opt-in rehearsal only; existing sandbox billing tests remain unaffected.
 if(!live&&env.LEGAL_ACCEPTANCE_TEST_ENABLED==='true'){
  if(await rpc(config,'has_current_legal_acceptance',{p_user:user},fetcher)!==true)return apiReply({error:'Current legal acceptance required'},403);
  if(await rpc(config,'has_current_dpa_execution',{p_user:user},fetcher)!==true)return apiReply({error:'Executed DPA required'},403);
 }
 const transactional=live||env.LEGAL_ACCEPTANCE_TEST_ENABLED==='true';
 const continuation = live && !founding && liveFoundingCheckoutEnabled(env)
  ? await rpc(config,'finite_founding_continuation',{p_user:user},fetcher) : null;
 if (continuation) await verifyCompletedFounding(continuation,key,fetcher);
 const checkoutFunction = founding ? 'prepare_finite_founding_checkout'
  : continuation ? 'prepare_standard_after_founding' : 'prepare_standard_legal_checkout';
 const liveArgs = {p_user:user,p_terms:body.termsVersion};
 if (continuation) {
  liveArgs.p_schedule=continuation.schedule_id;
  liveArgs.p_subscription=continuation.subscription_id;
 }
 const a=live
  ? await rpc(config,checkoutFunction,liveArgs,fetcher)
  : transactional
    ? await rpc(config,'prepare_legal_checkout',{p_user:user,p_plan:body.plan,p_terms:body.termsVersion},fetcher)
    : await rpc(config,'prepare_allocated_attempt',{p_user:user},fetcher);
 if(a?.plan==='waitlist') return apiReply({error:'Founding offers temporarily reserved'},409);
 if(!a||a.plan!==body.plan) return apiReply({error:'Offer changed; review before accepting',plan:a?.plan},409);
 if(a.state!=='reserved') return apiReply({error:'Existing checkout requires reconciliation'},409);
 if(!transactional&&await rpc(config,'record_billing_acceptance',{p_user:user,p_attempt:a.attempt_id,p_plan:a.plan,p_terms:body.termsVersion},fetcher)!==true)throw Error('Acceptance not recorded');
 if(a.stripe_session_id){
 if(a.checkout_origin!==origin) throw Error('Recovery origin mismatch');
 if (founding) {
  const resumed = await openFoundingSetup({attempt:{attemptId:a.attempt_id,userId:user,
    customerId:a.bound_customer_id,sessionId:a.stripe_session_id}, key,fetcher,
    paymentConfiguration:env.STRIPE_LIVE_FOUNDING_PAYMENT_CONFIGURATION});
  return apiReply({url:resumed.url});
 }
 const resumed=await resumeAllocatedCheckout({plan:a.plan,state:a.state,attemptId:a.attempt_id,sessionId:a.stripe_session_id,customerId:a.bound_customer_id,userId:user},key,fetcher,Date.now(),live);
 if(!resumed) return apiReply({error:'Existing checkout requires reconciliation'},409);
 return apiReply({url:resumed.url});
 }
 if(!Number.isFinite(Date.parse(a.created_at))||Date.now()-Date.parse(a.created_at)>=20*3600000) return apiReply({error:'Existing checkout requires reconciliation'},409);
 let customer=a.bound_customer_id;
 if(!customer){
 const form=new URLSearchParams({'metadata[orbital_user_id]':user});
 const r=await fetcher('https://api.stripe.com/v1/customers',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'orbital-customer-'+a.attempt_id},body:form.toString(),signal:AbortSignal.timeout(10000)});
 if(!r.ok) throw Error('Customer creation requires reconciliation');
 const c=await r.json();
 if(c.livemode!==live||!/^cus_[A-Za-z0-9]+$/.test(c.id||'')||c.metadata?.orbital_user_id!==user) throw Error('Unexpected customer');
 customer=c.id;
 }
 const name=a.plan==='founding'?'bind_founding_attempt':'bind_standard_attempt';
 const args={p_user:user,p_attempt:a.attempt_id,p_customer:customer,p_origin:origin};
 const bound=await rpc(config,name,args,fetcher);
 if(bound?.bound_customer_id!==customer||bound.checkout_origin!==args.p_origin||bound.stripe_session_id) throw Error('Binding mismatch');
 const session = founding
  ? await openFoundingSetup({attempt:{attemptId:a.attempt_id,userId:user,customerId:customer},
    key,fetcher,paymentConfiguration:env.STRIPE_LIVE_FOUNDING_PAYMENT_CONFIGURATION})
  : await createAllocatedCheckout({plan:a.plan,attemptId:a.attempt_id,createdAt:a.created_at,state:a.state,userId:user,customerId:customer,origin:args.p_origin},key,fetcher,Date.now(),live);
 const final=await rpc(config,name,{...args,p_session:session.sessionId},fetcher);
 if(final?.stripe_session_id!==session.sessionId) throw Error('Session binding failed');
 return apiReply({url:session.url});
 } catch {return apiReply({error:'Checkout temporarily unavailable; do not retry payment outside OrbitalHR'},503);}
}
