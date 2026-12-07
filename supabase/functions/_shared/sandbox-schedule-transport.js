import {FOUNDING_RECURRING_POLICY} from './founding-recurring-policy.js';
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
  verifyFoundingPrice:async ()=>{
   const {priceId}=FOUNDING_RECURRING_POLICY;
   const price=await request('prices/'+priceId);
   if(price.id!==priceId||price.object!=='price'||price.product!=='prod_VdhlAIflvgb65d'||price.active!==true||
      price.currency!=='cad'||price.unit_amount!==9900||price.type!=='recurring'||price.billing_scheme!=='per_unit'||
      price.recurring?.interval!=='month'||price.recurring?.interval_count!==1||price.recurring?.usage_type!=='licensed'){
    throw Error('Unexpected founding price');
   }
   return true;
  },
  createCustomer:async ({attemptId,userId})=>{
   const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
   if(!uuid.test(attemptId||'')||!uuid.test(userId||''))throw Error('Invalid customer identity');
   const body=new URLSearchParams({'metadata[orbital_user_id]':userId});
   const c=await request('customers',{method:'POST',body:body.toString(),headers:{'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'orbital-customer-'+attemptId}});
   if(c.object!=='customer'||c.deleted||c.metadata?.orbital_user_id!==userId)throw Error('Customer evidence mismatch');
   id(c.id,/^cus_[A-Za-z0-9]+$/);
   return c;
  },
  retrieveCustomer:async ({customerId,userId})=>{
   const c=await request('customers/'+id(customerId,/^cus_[A-Za-z0-9]+$/));
   if(c.object!=='customer'||c.deleted||c.id!==customerId||c.metadata?.orbital_user_id!==userId)throw Error('Customer evidence mismatch');
   return c;
  },
  createSetupSession:async ({attemptId,userId,customerId})=>{
   const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
   if(!uuid.test(attemptId||'')||!uuid.test(userId||''))throw Error('Invalid setup identity');
   id(customerId,/^cus_[A-Za-z0-9]+$/);
   const origin='https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
   const body=new URLSearchParams({mode:'setup',currency:'cad',customer:customerId,client_reference_id:userId,'payment_method_types[0]':'card','metadata[orbital_attempt_id]':attemptId,'metadata[orbital_plan]':'founding',success_url:origin+'/?setup_session={CHECKOUT_SESSION_ID}',cancel_url:origin+'/?setup_cancelled=1'});
   const result=await request('checkout/sessions',{method:'POST',body:body.toString(),headers:{'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'orbital-founding-setup-'+attemptId}});
   if(!/^cs_test_[A-Za-z0-9]+$/.test(result.id||'')||result.mode!=='setup'||result.customer!==customerId||result.client_reference_id!==userId||result.metadata?.orbital_attempt_id!==attemptId||result.metadata?.orbital_plan!=='founding'||result.status!=='open'||result.subscription!==null||result.payment_intent!==null)throw Error('Setup session requires reconciliation');
   const url=new URL(result.url);if(url.origin!=='https://checkout.stripe.com'||url.username||url.password)throw Error('Invalid checkout destination');
   return {sessionId:result.id,url:url.href};
  },
  createSchedule:({body,idempotencyKey})=>{
   if(typeof body!=='string'||!/^orbital-founding-schedule-[0-9a-f-]{36}$/i.test(idempotencyKey||''))throw Error('Invalid schedule request');
   const p=new URLSearchParams(body);
   const keys=['customer','start_date','end_behavior','default_settings[collection_method]','default_settings[default_payment_method]','phases[0][items][0][price]','phases[0][items][0][quantity]','phases[0][end_date]','phases[0][metadata][orbital_attempt_id]','phases[0][metadata][orbital_plan]'];
   if([...p.keys()].length!==keys.length||keys.some(k=>p.getAll(k).length!==1)||p.get('end_behavior')!=='cancel'||p.get('default_settings[collection_method]')!=='charge_automatically'||p.get('phases[0][items][0][quantity]')!=='1'||p.get('phases[0][metadata][orbital_plan]')!=='founding'||idempotencyKey!=='orbital-founding-schedule-'+p.get('phases[0][metadata][orbital_attempt_id]'))throw Error('Invalid schedule request');
   id(p.get('customer'),/^cus_[A-Za-z0-9]+$/);id(p.get('default_settings[default_payment_method]'),/^pm_[A-Za-z0-9]+$/);id(p.get('phases[0][items][0][price]'),/^price_[A-Za-z0-9]+$/);
   const start=Number(p.get('start_date')),end=Number(p.get('phases[0][end_date]')),date=new Date(start*1000);
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<=0||!Number.isFinite(date.getTime())||(date.getUTCMonth()===1&&date.getUTCDate()===29))throw Error('Invalid schedule duration');
   date.setUTCFullYear(date.getUTCFullYear()+1);if(date.getTime()/1000!==end)throw Error('Invalid schedule duration');
   return request('subscription_schedules',{method:'POST',body:p.toString(),headers:{'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':idempotencyKey}});
  },
  retrieveInvoice:invoice=>request('invoices/'+id(invoice,/^in_[A-Za-z0-9]+$/)),
  listInvoicePayments:async invoice=>{
   const response=await fetchImpl('https://api.stripe.com/v1/invoice_payments?'+new URLSearchParams({invoice:id(invoice,/^in_[A-Za-z0-9]+$/),limit:'2'}),{headers:{Authorization:'Bearer '+secret,'Stripe-Version':'2025-06-30.basil'},signal:AbortSignal.timeout(15000),redirect:'error'});
   if(!response.ok)throw Error('Invoice payments unavailable');
   const value=await response.json();
   if(value.object!=='list'||!Array.isArray(value.data)||value.data.some(p=>p.livemode!==false))throw Error('Sandbox payment list required');
   return value;
  },
  retrievePaymentIntent:intent=>request('payment_intents/'+id(intent,/^pi_[A-Za-z0-9]+$/)),
  retrieveCharge:charge=>request('charges/'+id(charge,/^ch_[A-Za-z0-9]+$/)),
  retrieveSession:session=>request('checkout/sessions/'+id(session,/^cs_test_[A-Za-z0-9]+$/)),
  retrieveIntent:intent=>request('setup_intents/'+id(intent,/^seti_[A-Za-z0-9]+$/)),
  retrieveMethod:method=>request('payment_methods/'+id(method,/^pm_[A-Za-z0-9]+$/)),
  listCustomerSchedules:async customer=>{
   const response=await fetchImpl('https://api.stripe.com/v1/subscription_schedules?'+new URLSearchParams({customer:id(customer,/^cus_[A-Za-z0-9]+$/),limit:'100'}),{headers:{Authorization:'Bearer '+secret,'Stripe-Version':'2025-06-30.basil'},signal:AbortSignal.timeout(15000),redirect:'error'});
   if(!response.ok)throw Error('Schedule discovery unavailable');
   const value=await response.json();
   if(value.object!=='list'||value.has_more!==false||!Array.isArray(value.data)||value.data.some(s=>s.livemode!==false||s.customer!==customer))throw Error('Manual schedule reconciliation required');
   return value.data;
  },
  cancelSchedule:schedule=>request('subscription_schedules/'+id(schedule,/^sub_sched_[A-Za-z0-9]+$/)+'/cancel',{method:'POST',body:'invoice_now=false&prorate=false',headers:{'Content-Type':'application/x-www-form-urlencoded'}}),
  retrieveSchedule:schedule=>request('subscription_schedules/'+id(schedule,/^sub_sched_[A-Za-z0-9]+$/)),
  retrieveSubscription:subscription=>request('subscriptions/'+id(subscription,/^sub_[A-Za-z0-9]+$/))
 });
}
