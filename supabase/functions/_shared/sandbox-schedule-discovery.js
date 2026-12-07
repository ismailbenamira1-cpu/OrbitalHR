import {hasFoundingPhase} from './pending-founding-schedule.js';
// Discovery never creates or cancels a schedule. Ambiguity requires manual reconciliation.
export async function discoverClosedSchedule({task,transport,enabled=false,liveCheckoutEnabled=true}){
 if(enabled!==true||liveCheckoutEnabled!==false||task?.closed!==true||!/^cus_[A-Za-z0-9]+$/.test(task.customerId||'')||! /^[0-9a-f-]{36}$/i.test(task.attemptId||''))throw Error('Verified closure evidence required');
 const schedules=await transport.listCustomerSchedules(task.customerId);
 const matches=[];
 for(const s of schedules){
  if(s.livemode!==false||s.customer!==task.customerId)throw Error('Schedule identity mismatch');
  if((s.status==='not_started'||s.status==='canceled')&&s.subscription===null&&hasFoundingPhase(s,task))matches.push(s.id);
  if(s.status!=='active'||!/^sub_[A-Za-z0-9]+$/.test(s.subscription||''))continue;
  const sub=await transport.retrieveSubscription(s.subscription);
  if(sub.livemode!==false||sub.customer!==task.customerId||sub.id!==s.subscription||sub.schedule!==s.id)throw Error('Subscription identity mismatch');
  if(sub.metadata?.orbital_attempt_id===task.attemptId&&sub.metadata?.orbital_plan==='founding')matches.push(s.id);
 }
 if(matches.length!==1||!/^sub_sched_[A-Za-z0-9]+$/.test(matches[0]))throw Error('Manual schedule reconciliation required');
 return matches[0];
}
