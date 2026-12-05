import test from 'node:test';import assert from 'node:assert/strict';import {discoverClosedSchedule} from '../supabase/functions/_shared/sandbox-schedule-discovery.js';
const attemptId='11111111-1111-4111-8111-111111111111';
function fixture(n){const schedules=Array.from({length:n},(_,i)=>({id:'sub_sched_'+i,customer:'cus_x',subscription:'sub_'+i,status:'active',livemode:false}));return {enabled:true,liveCheckoutEnabled:false,task:{closed:true,customerId:'cus_x',attemptId},transport:{listCustomerSchedules:async()=>schedules,retrieveSubscription:async id=>({id,customer:'cus_x',schedule:'sub_sched_'+id.slice(4),livemode:false,metadata:{orbital_attempt_id:attemptId,orbital_plan:'founding'}})}};}
test('discovers exactly one matching active schedule',async()=>assert.equal(await discoverClosedSchedule(fixture(1)),'sub_sched_0'));
test('zero or multiple matches require manual reconciliation',async()=>{for(const n of [0,2])await assert.rejects(discoverClosedSchedule(fixture(n)),/Manual/);});
