import {hasFoundingPhase} from './pending-founding-schedule.js';
// Dormant recovery for a known schedule ID; unknown IDs require operator reconciliation.
export async function recoverClosedSchedule({task,transport,enabled=false,liveCheckoutEnabled=true}){
 if(enabled!==true||liveCheckoutEnabled!==false)throw Error('Recovery disabled');
 if(!task||task.closed!==true||!/^sub_sched_[A-Za-z0-9]+$/.test(task.scheduleId||'')||!/^cus_[A-Za-z0-9]+$/.test(task.customerId||'')||! /^[0-9a-f-]{36}$/i.test(task.attemptId||''))throw Error('Verified closure evidence required');
 const schedule=await transport.retrieveSchedule(task.scheduleId);
 if(schedule.livemode!==false||schedule.id!==task.scheduleId||schedule.customer!==task.customerId)throw Error('Schedule identity mismatch');
 if(schedule.status==='canceled'&&hasFoundingPhase(schedule,task))return {scheduleId:schedule.id,status:'canceled'};
 if(schedule.status==='not_started'){
  if(schedule.subscription!==null||!hasFoundingPhase(schedule,task))throw Error('Pending schedule identity mismatch');
 }else{
  if(schedule.status!=='active'||!/^sub_[A-Za-z0-9]+$/.test(schedule.subscription||''))throw Error('Manual reconciliation required');
  const sub=await transport.retrieveSubscription(schedule.subscription);
  if(sub.livemode!==false||sub.id!==schedule.subscription||sub.customer!==task.customerId||sub.schedule!==schedule.id||sub.metadata?.orbital_attempt_id!==task.attemptId||sub.metadata?.orbital_plan!=='founding')throw Error('Subscription identity mismatch');
 }
 const result=await transport.cancelSchedule(schedule.id);
 if(result.livemode!==false||result.id!==schedule.id||result.customer!==task.customerId||result.status!=='canceled')throw Error('Cancellation requires reconciliation');
 return {scheduleId:schedule.id,status:'canceled'};
}
