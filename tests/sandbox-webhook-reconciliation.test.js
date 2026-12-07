import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSandboxWebhook} from '../supabase/functions/_shared/sandbox-webhook-reconciliation.js';
test('disabled by default and live flag fail closed',async()=>{await assert.rejects(reconcileSandboxWebhook({}));await assert.rejects(reconcileSandboxWebhook({enabled:true}));});
test('invalid signature never reaches transport or database',async()=>{let calls=0;await assert.rejects(reconcileSandboxWebhook({enabled:true,liveCheckoutEnabled:false,raw:'{}',signature:'invalid',secret:'whsec_test',transport:{retrieveInvoice:()=>{calls++;}},loadBinding:()=>{calls++;},reconcile:()=>{calls++;}}));assert.equal(calls,0);});

import {createHmac} from 'node:crypto';
test('signed full initial invoice reconciles only against trusted binding',async()=>{
 const start=1796502486,end=1828038486,now=1796502701000,secret='whsec_test';
 const raw=JSON.stringify({id:'evt_test',livemode:false,type:'invoice.paid',data:{object:{id:'in_test',object:'invoice'}}});
 const ts=now/1000,signature='t='+ts+',v1='+createHmac('sha256',secret).update(ts+'.'+raw).digest('hex');
 const line={id:'il_test',amount:9900,quantity:1,period:{start,end:1799180886},parent:{type:'subscription_item_details',subscription_item_details:{subscription:'sub_test',proration:true,proration_details:{credited_items:null}}},pricing:{type:'price_details',price_details:{price:'price_test'}}};
 const invoice={id:'in_test',livemode:false,status:'paid',amount_due:9900,total:9900,amount_paid:9900,amount_remaining:0,currency:'cad',customer:'cus_test',billing_reason:'subscription_create',parent:{type:'subscription_details',subscription_details:{subscription:'sub_test'}},lines:{has_more:false,data:[line]}};
 const transport={retrieveInvoice:async()=>invoice,listInvoicePayments:async()=>({has_more:false,data:[{livemode:false,invoice:'in_test',status:'paid',amount_paid:9900,currency:'cad',payment:{type:'payment_intent',payment_intent:'pi_test'}}]}),retrievePaymentIntent:async()=>({id:'pi_test',livemode:false,customer:'cus_test',status:'succeeded',amount_received:9900,currency:'cad',latest_charge:'ch_test'}),retrieveCharge:async()=>({id:'ch_test',livemode:false,payment_intent:'pi_test',customer:'cus_test',status:'succeeded',paid:true,captured:true,currency:'cad',amount:9900,amount_refunded:0,refunded:false,disputed:false})};
 const binding={attemptId:'a',userId:'u',customerId:'cus_test',subscriptionId:'sub_test',scheduleId:'sub_sched_test',priceId:'price_test',start,end,version:3};
 let calls=0;
 const args={enabled:true,liveCheckoutEnabled:false,raw,signature,secret,now,transport,loadBinding:async id=>{assert.equal(id,'sub_test');return binding;},reconcile:async e=>{calls++;assert.equal(e.version,3);assert.equal(e.coverageEnd,1799180886);assert.equal(e.amount,9900);return true;}};
 assert.deepEqual(await reconcileSandboxWebhook(args),{status:'reconciled'});assert.equal(calls,1);
 await assert.rejects(reconcileSandboxWebhook({...args,loadBinding:async()=>null}));assert.equal(calls,1);
 await assert.rejects(reconcileSandboxWebhook({...args,loadBinding:async()=>({...binding,customerId:'cus_other'})}));assert.equal(calls,1);
 await assert.rejects(reconcileSandboxWebhook({...args,reconcile:async()=>false}));
 const metadata={orbital_attempt_id:'a',orbital_plan:'founding'};
 const schedule={id:'sub_sched_test',livemode:false,customer:'cus_test',status:'active',subscription:'sub_test',end_behavior:'cancel',current_phase:{start_date:start,end_date:end},phases:[{start_date:start,end_date:end,items:[{price:'price_test',quantity:1}]}]};
 const subscription={id:'sub_test',livemode:false,customer:'cus_test',status:'active',schedule:schedule.id,metadata,cancel_at:end,cancel_at_period_end:false,collection_method:'charge_automatically',items:{has_more:false,data:[{quantity:1,price:{id:'price_test',currency:'cad',unit_amount:9900,recurring:{interval:'month',interval_count:1}}}]}};
 let promotions=0;
 const pending={...args,transport:{...transport,retrieveSubscription:async()=>subscription,retrieveSchedule:async()=>schedule},loadBinding:async()=>null,
  loadPendingBinding:async(s,c)=>{assert.equal(s,schedule.id);assert.equal(c,'cus_test');return {...binding,subscriptionId:null};},
  reconcile:async e=>{assert.equal(e.pending,true);assert.equal(e.subscriptionId,'sub_test');promotions++;return true;}};
 assert.deepEqual(await reconcileSandboxWebhook(pending),{status:'reconciled'});
 subscription.metadata={...metadata,orbital_attempt_id:'wrong'};
 await assert.rejects(reconcileSandboxWebhook(pending),/Pending schedule evidence unavailable/);
 subscription.metadata=metadata;
 schedule.end_behavior='release';
 await assert.rejects(reconcileSandboxWebhook(pending),/Founding schedule requires review/);
 assert.equal(promotions,1);
});
