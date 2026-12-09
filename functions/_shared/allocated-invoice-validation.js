import {BILLING_PRICES} from './billing-prices.js';
import {LIVE_BILLING_PRICES} from './billing-live-prices.js';
// Normalized Stripe objects must be fetched server-side, not taken from webhook payload.
export function validateAllocatedInvoice({account,attempt,session,subscription,invoice,line,finiteSchedule=null,now=Date.now()},live=false) {
 const prices=live?LIVE_BILLING_PRICES:BILLING_PRICES;
 if(!account||!attempt||!session||!subscription||!invoice||!line||!Number.isFinite(now)) throw Error('Missing reconciliation data');
 const customer=account.stripe_customer_id;
 const user=account.user_id;
 const scheduled = live && account.offered_plan === 'founding';
 if (scheduled && (!finiteSchedule || !/^sub_sched_[A-Za-z0-9]+$/.test(finiteSchedule.schedule_id || '') ||
     !Number.isSafeInteger(finiteSchedule.start_at) || !Number.isSafeInteger(finiteSchedule.end_at) ||
     finiteSchedule.end_at <= finiteSchedule.start_at)) throw Error('Founding schedule required');
 const checkoutMatches = scheduled
  ? session.mode === 'setup' && session.payment_status === 'no_payment_required' &&
    session.subscription === null && session.payment_intent === null &&
    subscription.schedule === finiteSchedule.schedule_id
  : session.mode === 'subscription' && session.payment_status === 'paid' && session.subscription === subscription.id;
 if(!customer||attempt.bound_customer_id!==customer||session.id!==attempt.stripe_session_id||session.customer!==customer||session.client_reference_id!==user||!checkoutMatches||session.status!=='complete'||session.metadata?.orbital_attempt_id!==attempt.attempt_id||session.metadata?.orbital_plan!==account.offered_plan) throw Error('Checkout mismatch');
 if([session,subscription,invoice].some(x=>x.livemode!==live)||subscription.customer!==customer||invoice.customer!==customer||invoice.subscription!==subscription.id||(account.stripe_subscription_id&&account.stripe_subscription_id!==subscription.id)||subscription.status!=='active'||subscription.metadata?.orbital_user_id!==user||subscription.metadata?.orbital_attempt_id!==attempt.attempt_id) throw Error('Subscription mismatch');
 const plan=Object.keys(prices).find(k=>prices[k].id===line.price?.id);
 const start=line.period?.start,end=line.period?.end;
 const initialMonthlyProration = scheduled && line.proration === true &&
  invoice.billing_reason === 'subscription_create' && start === finiteSchedule.start_at &&
  line.amount === prices.founding.amount && invoice.subtotal === prices.founding.amount &&
  line.proration_details?.credited_items === null;
 if (!plan || (scheduled && (plan !== 'founding' || start < finiteSchedule.start_at || end > finiteSchedule.end_at))) {
  throw Error('Invoice plan or schedule coverage mismatch');
 }
 if(invoice.status!=='paid'||invoice.paid!==true||invoice.currency!=='cad'||invoice.amount_remaining!==0||invoice.amount_paid<prices[plan].amount||!['subscription_create','subscription_cycle'].includes(invoice.billing_reason)||line.quantity!==1||(line.proration!==false&&!initialMonthlyProration)||line.amount!==prices[plan].amount||invoice.lines?.has_more!==false||invoice.lines?.data?.length!==1||invoice.lines.data[0].id!==line.id) throw Error('Invoice mismatch');
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end-start<27*86400||end-start>32*86400||start*1000>now||end*1000<=now||typeof subscription.cancel_at_period_end!=='boolean') throw Error('Invalid coverage');
 return {p_user:user,p_customer:customer,p_subscription:subscription.id,p_session:session.id,p_invoice:invoice.id,p_version:account.reconciliation_version,p_plan:plan,p_paid_through:new Date(end*1000).toISOString(),p_cancel:subscription.cancel_at_period_end};
}
