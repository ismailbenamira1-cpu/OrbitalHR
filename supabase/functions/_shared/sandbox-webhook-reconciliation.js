import {verifySandboxInvoiceEvent} from './sandbox-invoice-webhook.js';
import {retrieveScheduledInvoiceEvidence} from './basil-invoice-evidence.js';
import {validateScheduledInvoice} from './scheduled-invoice-validation.js';
import {validateFoundingSchedule} from '../../../functions/_shared/founding-schedule-validation.js';
// Dormant orchestration only. Dependencies must be server-owned, never request supplied.
export async function reconcileSandboxWebhook({enabled=false,liveCheckoutEnabled=true,raw,signature,secret,transport,loadBinding,loadPendingBinding,reconcile,now=Date.now()}){
 if(enabled!==true||liveCheckoutEnabled!==false)throw Error('Sandbox reconciliation disabled');
 const event=await verifySandboxInvoiceEvent({raw,signature,secret,now});
 if(!event)return {status:'ignored'};
 const evidence=await retrieveScheduledInvoiceEvidence({invoiceId:event.invoiceId,transport});
 let binding=await loadBinding(evidence.invoice.subscription);
 let pending=false;
 if(!binding&&loadPendingBinding){
  const subscription=await transport.retrieveSubscription(evidence.invoice.subscription);
  if(subscription.id!==evidence.invoice.subscription||subscription.customer!==evidence.invoice.customer||!/^sub_sched_[A-Za-z0-9]+$/.test(subscription.schedule||''))throw Error('Subscription identity mismatch');
  const stored=await loadPendingBinding(subscription.schedule,subscription.customer);
  if(!stored||subscription.metadata?.orbital_attempt_id!==stored.attemptId||subscription.metadata?.orbital_plan!=='founding')throw Error('Pending schedule evidence unavailable');
  const schedule=await transport.retrieveSchedule(stored.scheduleId);
  if(schedule.id!==stored.scheduleId||schedule.customer!==stored.customerId)throw Error('Schedule identity mismatch');
  validateFoundingSchedule({schedule,subscription,priceId:stored.priceId,start:stored.start,end:stored.end,live:false});
  binding={...stored,subscriptionId:subscription.id};
  pending=true;
 }
 if(!binding||!Number.isSafeInteger(binding.version)||binding.version<0)throw Error('Binding requires reconciliation');
 const verified=validateScheduledInvoice({binding,...evidence,now});
 if(await reconcile({...verified,version:binding.version,...(pending?{pending}: {})})!==true)throw Error('Payment requires reconciliation');
 return {status:'reconciled'};
}
