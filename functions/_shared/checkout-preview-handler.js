import {reconcileClosedCheckout} from './closed-checkout-reconciliation.js';
import {processClosureTask} from './closure-task-processor.js';
import {closureTaskStore} from './closure-task-store.js';
import {apiReply} from './security.js';
import {previewConfig,authenticatePreview,productionBillingConfig} from './billing-preview.js';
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
async function requireOpenAccount(config,user,fetcher) {
 const r=await fetcher(config.url+'/rest/v1/manual_account_closures?select=user_id&user_id=eq.'+encodeURIComponent(user),{headers:{apikey:config.service},signal:AbortSignal.timeout(7500)});
 if(!r.ok)throw Error('Closure verification unavailable');
 const rows=await r.json();
 if(!Array.isArray(rows)||rows.length!==0)throw Error('Account closed or closure verification invalid');
}
export async function handleCheckout(request,env,fetcher=fetch) {
 try {
 const live=new URL(request.url).origin==='https://orbitalhr.pages.dev';
 const config=live?productionBillingConfig(env,request):previewConfig(env,request);
 const key=live?env.STRIPE_LIVE_SECRET_KEY:env.STRIPE_SECRET_KEY;
 const origin=live?'https://orbitalhr.pages.dev':env.BILLING_PREVIEW_ORIGIN;
 const prices=live?LIVE_BILLING_PRICES:BILLING_PRICES;
 if(!config||(!live&&config.url!==STAGING)||(live?env.BILLING_LIVE_CHECKOUT_ENABLED:env.BILLING_CHECKOUT_TEST_ENABLED)!=='true'||!(live?/^(?:sk|rk)_live_/:/^sk_test_/).test(key||'')) return apiReply({error:'Checkout unavailable'},503);
 const user=await authenticatePreview(request,config,fetcher);
 if(!user) return apiReply({error:'Verified sign-in required'},401);
 if(live&&await rpc(config,'is_verified_billing_owner',{p_user:user},fetcher)!==true)return apiReply({error:'Company verification required'},403);
 // Temporary release interlock: approved legal acceptance is not deployed.
 if(live) return apiReply({error:'Commercial checkout pending legal approval'},503);
 // Explicit consent to exact offered plan, including founding transition.
 const raw=await request.text();
 if(raw.length>1024) return apiReply({error:'Invalid request'},400);
 let body;try{body=JSON.parse(raw)}catch{return apiReply({error:'Invalid request'},400)}
 if(!body||body.accepted!==true||!Object.hasOwn(prices,body.plan)||body.termsVersion!=='commercial-screening-v2') return apiReply({error:'Offer acceptance required'},400);
 // Commercial branch: never fall back to unbound legacy checkout.
 // The transactional RPC must be deployed and verified in staging first.
 if(env.LEGAL_ACCEPTANCE_TEST_ENABLED!=='true'||env.COMMERCIAL_CHECKOUT_BINDING_TEST_ENABLED!=='true')return apiReply({error:'Commercial checkout binding verification pending'},503);
 const a=await rpc(config,'prepare_legal_checkout',{p_user:user,p_plan:body.plan,p_terms:body.termsVersion},fetcher);
 if(a?.plan==='waitlist') return apiReply({error:'Founding offers temporarily reserved'},409);
 if(!a||a.plan!==body.plan||a.state!=='reserved'||!a.attempt_id)return apiReply({error:'Checkout requires legal reconciliation'},409);
 if(a.stripe_session_id){
 if(a.checkout_origin!==origin) throw Error('Recovery origin mismatch');
 await requireOpenAccount(config,user,fetcher);
 const resumed=await resumeAllocatedCheckout({plan:a.plan,state:a.state,attemptId:a.attempt_id,sessionId:a.stripe_session_id,customerId:a.bound_customer_id,userId:user},key,fetcher,Date.now(),live);
 if(!resumed) return apiReply({error:'Existing checkout requires reconciliation'},409);
 await requireOpenAccount(config,user,fetcher);
 return apiReply({url:resumed.url});
 }
 if(!Number.isFinite(Date.parse(a.created_at))||Date.now()-Date.parse(a.created_at)>=20*3600000) return apiReply({error:'Existing checkout requires reconciliation'},409);
 await requireOpenAccount(config,user,fetcher);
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
 await requireOpenAccount(config,user,fetcher);
 const session=await createAllocatedCheckout({plan:a.plan,attemptId:a.attempt_id,createdAt:a.created_at,state:a.state,userId:user,customerId:customer,origin:args.p_origin},key,fetcher,Date.now(),live);
 try {
  const final=await rpc(config,name,{...args,p_session:session.sessionId},fetcher);
  if(final?.stripe_session_id!==session.sessionId) throw Error('Session binding failed');
 } catch (error) {
  // Known remote session but uncertain database write: fail closed, never disclose URL.
  // Expire only a session whose exact server-owned binding Stripe confirms.
  try { await reconcileClosedCheckout({plan:a.plan,attemptId:a.attempt_id,userId:user,customerId:customer,sessionId:session.sessionId},key,fetcher); } catch { /* remote outcome unknown; operator reconciliation required */ }
  throw error;
 }
 try { await requireOpenAccount(config,user,fetcher); }
 catch (error) {
  // Persisted session is recoverable through the closure queue; never return its URL.
  try { await processClosureTask(a.attempt_id,env,closureTaskStore(env,fetcher),fetcher); } catch { /* unresolved task retained for operator review */ }
  throw error;
 }
 return apiReply({url:session.url});
 } catch {return apiReply({error:'Checkout temporarily unavailable; do not retry payment outside OrbitalHR'},503);}
}
