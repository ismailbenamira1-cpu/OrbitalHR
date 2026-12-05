// Dormant server-only sandbox transport. Never expose as a public proxy.
// No entitlement changes; caller must supply trusted, persisted setup evidence.
export function sandboxScheduleTransport({secret,fetchImpl=fetch}){
 if(!/^(sk|rk)_test_[A-Za-z0-9]+$/.test(secret||''))throw Error('Sandbox Stripe key required');
 async function request(path,options={}){
  const response=await fetchImpl('https://api.stripe.com/v1/'+path,{...options,headers:{Authorization:'Bearer '+secret,'Stripe-Version':'2025-06-30.basil',...options.headers},signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!response.ok)throw Error('Sandbox Stripe request requires reconciliation');
  const value=await response.json();
  if(value?.livemode!==false)throw Error('Sandbox Stripe evidence required');
  return value;
 }
 const id=(value,pattern)=>{if(!pattern.test(value||''))throw Error('Invalid Stripe identifier');return value;};
 return Object.freeze({
  retrieveSession:session=>request('checkout/sessions/'+id(session,/^cs_test_[A-Za-z0-9]+$/)),
  retrieveIntent:intent=>request('setup_intents/'+id(intent,/^seti_[A-Za-z0-9]+$/)),
  retrieveMethod:method=>request('payment_methods/'+id(method,/^pm_[A-Za-z0-9]+$/)),
  retrieveSchedule:schedule=>request('subscription_schedules/'+id(schedule,/^sub_sched_[A-Za-z0-9]+$/)),
  retrieveSubscription:subscription=>request('subscriptions/'+id(subscription,/^sub_[A-Za-z0-9]+$/))
 });
}
