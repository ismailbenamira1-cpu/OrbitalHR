import {validateFiniteSchedule} from './founding-live-schedule.js';
import {validateAllocatedInvoice} from './allocated-invoice-validation.js';
const STAGING='https://clijflnmtyqjexocbjqq.supabase.co';
const valid=(id,prefix)=>typeof id==='string'&&new RegExp('^'+prefix+'_[A-Za-z0-9]+$').test(id);
export async function reconcileStripeInvoice(event,env,fetcher=fetch,live=false) {
 const url=live?env.BILLING_PRODUCTION_SUPABASE_URL:env.BILLING_STAGING_SUPABASE_URL;
 const key=live?env.STRIPE_LIVE_SECRET_KEY:env.STRIPE_SECRET_KEY;
 const service=live?env.BILLING_PRODUCTION_SERVICE_ROLE_KEY:env.BILLING_STAGING_SERVICE_ROLE_KEY;
 if(live&&(env.BILLING_LIVE_RECONCILIATION_ENABLED!=='true'||url!=='https://icqxruzjlnykxvpgzoyh.supabase.co'||url!==env.SUPABASE_URL||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url||'')))throw Error('Invalid production context');
 if((!live&&url!==STAGING)||!(live?/^(?:sk|rk)_live_/:/^sk_test_/).test(key||'')||!service||event.livemode!==live||event.type!=='invoice.paid'||!valid(event.id,'evt')) throw Error('Invalid reconciliation context');
 const id=event.data?.object?.id;
 const customer=event.data?.object?.customer;
 if(!valid(id,'in')||!valid(customer,'cus')) throw Error('Invalid event references');
 const dbHeaders={apikey:service,'Content-Type':'application/json'};
 async function json(url,options){const r=await fetcher(url,{...options,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Upstream unavailable');return r.json();}
 async function row(table,filter){const rows=await json(url+'/rest/v1/'+table+'?'+filter,{headers:dbHeaders});if(!Array.isArray(rows)||rows.length!==1)throw Error('Missing binding');return rows[0];}
 async function stripe(path){return json('https://api.stripe.com/v1/'+path,{headers:{Authorization:'Bearer '+key,'Stripe-Version':'2024-10-28.acacia'}});}
 // Capture optimistic version before retrieving current Stripe objects.
 const account=await row('billing_accounts','stripe_customer_id=eq.'+customer);
 if(!['founding','standard'].includes(account.offered_plan))throw Error('Missing allocation');
 const attempt=await row(account.offered_plan==='founding'?'founding_reservations':'standard_checkout_attempts','user_id=eq.'+encodeURIComponent(account.user_id));
 const invoice=await stripe('invoices/'+id);
 if(invoice.id!==id||invoice.customer!==customer||!valid(invoice.subscription,'sub')||!valid(invoice.charge,'ch')||invoice.paid_out_of_band!==false||invoice.collection_method!=='charge_automatically'||invoice.post_payment_credit_notes_amount!==0||!valid(attempt.stripe_session_id,live?'cs_live':'cs_test'))throw Error('Invoice not eligible');
 const subscription=await stripe('subscriptions/'+invoice.subscription);
 const session=await stripe('checkout/sessions/'+attempt.stripe_session_id);
 const charge=await stripe('charges/'+invoice.charge);
 if(charge.id!==invoice.charge||charge.livemode!==live||charge.customer!==customer||charge.invoice!==id||charge.status!=='succeeded'||charge.paid!==true||charge.captured!==true||charge.refunded!==false||charge.disputed!==false||charge.amount_refunded!==0||charge.currency!=='cad'||charge.amount_captured!==invoice.amount_paid||charge.payment_method_details?.type!=='card')throw Error('Charge not eligible');
 let finiteSchedule = null;
 if (live && account.offered_plan === 'founding') {
  finiteSchedule = await json(url + '/rest/v1/rpc/finite_founding_receipt',{
   method:'POST',headers:dbHeaders,body:JSON.stringify({p_user:account.user_id,p_attempt:attempt.attempt_id}),
  });
  if (!finiteSchedule || !valid(finiteSchedule.schedule_id,'sub_sched') ||
      subscription.schedule !== finiteSchedule.schedule_id || subscription.cancel_at !== finiteSchedule.end_at) {
   throw Error('Founding billing cap could not be verified');
  }
  const schedule = await stripe('subscription_schedules/' + finiteSchedule.schedule_id);
  if (schedule.id !== finiteSchedule.schedule_id || schedule.subscription !== subscription.id ||
      schedule.status !== 'active') throw Error('Unexpected Founding schedule');
  validateFiniteSchedule(schedule,{customerId:customer,attemptId:attempt.attempt_id},finiteSchedule);
 }
 const args=validateAllocatedInvoice({account,attempt,session,subscription,invoice,line:invoice.lines?.data?.[0],finiteSchedule},live);
 const result=await json(url+'/rest/v1/rpc/apply_allocated_payment',{method:'POST',headers:dbHeaders,body:JSON.stringify({...args,p_event:event.id})});
 if(!['applied','duplicate','duplicate_invoice'].includes(result))throw Error('Unexpected reconciliation result');
 // Run on duplicate delivery too: payment may have committed before a failed Stripe update.
 // The durable transition task is processed by maintenance after notice verification.
 return result;
}
