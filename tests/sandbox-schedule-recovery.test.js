import test from 'node:test';import assert from 'node:assert/strict';import {recoverClosedSchedule} from '../supabase/functions/_shared/sandbox-schedule-recovery.js';
const attemptId='11111111-1111-4111-8111-111111111111';
function fixture(){let calls=0;const schedule={id:'sub_sched_x',customer:'cus_x',subscription:'sub_x',status:'active',livemode:false};const sub={id:'sub_x',customer:'cus_x',schedule:schedule.id,livemode:false,metadata:{orbital_attempt_id:attemptId,orbital_plan:'founding'}};return {schedule,sub,count:()=>calls,args:{enabled:true,liveCheckoutEnabled:false,task:{closed:true,attemptId,customerId:'cus_x',scheduleId:schedule.id},transport:{retrieveSchedule:async()=>schedule,retrieveSubscription:async()=>sub,cancelSchedule:async()=>{calls++;return {...schedule,status:'canceled'};}}}};}
test('verified closed schedule cancellation',async()=>{const f=fixture();assert.equal((await recoverClosedSchedule(f.args)).status,'canceled');assert.equal(f.count(),1);});
test('wrong identity and disabled recovery never cancel',async()=>{for(const change of [f=>f.sub.customer='cus_other',f=>f.args.enabled=false,f=>f.args.task.closed=false,f=>f.schedule.livemode=true]){const f=fixture();change(f);await assert.rejects(recoverClosedSchedule(f.args));assert.equal(f.count(),0);}});
test('pending cancellation and replay verify schedule ownership without a subscription',async()=>{
 const f=fixture();
 Object.assign(f.schedule,{status:'not_started',subscription:null,phases:[{metadata:{...f.sub.metadata}}]});
 f.args.transport.retrieveSubscription=()=>assert.fail('Pending schedule has no subscription');
 assert.equal((await recoverClosedSchedule(f.args)).status,'canceled');
 f.schedule.status='canceled';
 assert.equal((await recoverClosedSchedule(f.args)).status,'canceled');
 assert.equal(f.count(),1);
 f.schedule.status='not_started';
 f.schedule.phases[0].metadata.orbital_attempt_id='wrong';
 await assert.rejects(recoverClosedSchedule(f.args),/Pending schedule identity mismatch/);
 assert.equal(f.count(),1);
});
