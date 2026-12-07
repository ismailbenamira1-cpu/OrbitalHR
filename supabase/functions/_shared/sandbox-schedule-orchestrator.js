// Dormant sandbox-only orchestration. Not an HTTP handler.
// Trusted caller must load immutable reservation, consent and dates from storage.
// Creation is intentionally injected; no production transport or entitlement mutation.
import {buildFoundingScheduleRequest} from '../../../functions/_shared/founding-schedule-request.js';
import {validateFoundingSchedule} from '../../../functions/_shared/founding-schedule-validation.js';
import {isPendingFoundingSchedule} from './pending-founding-schedule.js';
export async function orchestrateSandboxSchedule({attempt,evidence,priceId,start,end,transport,gateway,claimCreation,createSchedule,enabled=false,liveCheckoutEnabled=true,pendingEnabled=false}){
 if(enabled!==true||liveCheckoutEnabled!==false)throw Error('Sandbox schedule disabled');
 if(!attempt||!evidence||attempt.userId!==evidence.userId||attempt.attemptId!==evidence.attemptId)throw Error('Persisted attempt evidence required');
 const session=await transport.retrieveSession(attempt.setupSessionId);
 const intent=await transport.retrieveIntent(session.setup_intent);
 const paymentMethod=await transport.retrieveMethod(intent.payment_method);
 const request=buildFoundingScheduleRequest({attempt,session,intent,paymentMethod,evidence,priceId,start,end,live:false});
 if(await gateway.setup({attemptId:attempt.attemptId,customerId:attempt.customerId,setupSessionId:session.id,setupIntentId:intent.id,paymentMethodId:paymentMethod.id,start,end})!==true)throw Error('Setup binding rejected');
 if(typeof claimCreation!=='function'||await claimCreation({attemptId:attempt.attemptId,userId:attempt.userId})!==true)throw Error('Schedule creation claim requires reconciliation');
 const created=await createSchedule(request);
 if(created?.livemode!==false||!/^sub_sched_[A-Za-z0-9]+$/.test(created.id||''))throw Error('Schedule creation requires reconciliation');
 const schedule=await transport.retrieveSchedule(created.id);
 if(schedule.id!==created.id||schedule.customer!==attempt.customerId)throw Error('Schedule identity mismatch');
 if(schedule.status==='not_started'){
  if(!pendingEnabled||!isPendingFoundingSchedule(schedule,{...attempt,priceId,start,end,paymentMethodId:paymentMethod.id}))throw Error('Pending schedule evidence mismatch');
  if(await gateway.pendingSchedule({attemptId:attempt.attemptId,scheduleId:schedule.id})!==true)throw Error('Pending schedule binding requires reconciliation');
  return {scheduleId:schedule.id,subscriptionId:null};
 }
 const subscription=await transport.retrieveSubscription(schedule.subscription);
 if(subscription.customer!==attempt.customerId||subscription.metadata?.orbital_attempt_id!==attempt.attemptId||subscription.metadata?.orbital_plan!=='founding')throw Error('Subscription identity mismatch');
 validateFoundingSchedule({schedule,subscription,priceId,start,end,live:false});
 if(await gateway.schedule({attemptId:attempt.attemptId,scheduleId:schedule.id,subscriptionId:subscription.id})!==true)throw Error('Schedule binding requires reconciliation');
 return {scheduleId:schedule.id,subscriptionId:subscription.id};
}
