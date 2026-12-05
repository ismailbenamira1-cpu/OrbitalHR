import test from 'node:test';
import assert from 'node:assert/strict';
import {sandboxScheduleTransport} from '../supabase/functions/_shared/sandbox-schedule-transport.js';
test('sandbox transport rejects live and missing keys',()=>{
 for(const secret of ['sk_live_x','rk_live_x','',undefined])assert.throws(()=>sandboxScheduleTransport({secret}),/Sandbox/);
});
test('sandbox transport retrieves only fixed Stripe resources',async()=>{
 const calls=[];const t=sandboxScheduleTransport({secret:'sk_test_x',fetchImpl:async(url,opts)=>{calls.push([url,opts]);return {ok:true,json:async()=>({livemode:false})};}});
 await t.retrieveSession('cs_test_x');await t.retrieveIntent('seti_x');await t.retrieveMethod('pm_x');await t.retrieveSchedule('sub_sched_x');await t.retrieveSubscription('sub_x');
 assert.deepEqual(calls.map(x=>x[0]),['checkout/sessions/cs_test_x','setup_intents/seti_x','payment_methods/pm_x','subscription_schedules/sub_sched_x','subscriptions/sub_x'].map(x=>'https://api.stripe.com/v1/'+x));
 assert.ok(calls.every(x=>x[1].headers.Authorization==='Bearer sk_test_x'&&x[1].redirect==='error'));
 assert.throws(()=>t.retrieveSession('cs_live_x'),/identifier/);
 assert.throws(()=>t.retrieveSchedule('../customers'),/identifier/);
});
test('sandbox transport fails closed on HTTP failure and live evidence',async()=>{
 for(const response of [{ok:false},{ok:true,json:async()=>({livemode:true})},{ok:true,json:async()=>({})}]){
 const t=sandboxScheduleTransport({secret:'sk_test_x',fetchImpl:async()=>response});
 await assert.rejects(t.retrieveSchedule('sub_sched_x'),/Sandbox/);
 }
});
