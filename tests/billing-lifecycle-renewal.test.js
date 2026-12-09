import {LIVE_BILLING_PRICES} from '../functions/_shared/billing-live-prices.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileLifecycle} from '../functions/_shared/stripe-lifecycle-reconciliation.js';
import {validateAllocatedInvoice} from '../functions/_shared/allocated-invoice-validation.js';
import {BILLING_PRICES} from '../functions/_shared/billing-prices.js';
const env={BILLING_STAGING_SUPABASE_URL:'https://clijflnmtyqjexocbjqq.supabase.co',STRIPE_SECRET_KEY:'sk_test_fixture',BILLING_STAGING_SERVICE_ROLE_KEY:'fixture'};
function lifecycle(status, overrides={}){
 const calls=[];
 const account={user_id:'fixture-user',stripe_subscription_id:'sub_fixture',reconciliation_version:7,subscription_status:'active',paid_through:'2026-12-16',...overrides};
 const fetcher=async(url,opts)=>{
 calls.push({url,body:opts.body?JSON.parse(opts.body):null});
 let data;
 if(url.endsWith('/invoices/in_fixture'))data={id:'in_fixture',customer:'cus_fixture',subscription:'sub_fixture',livemode:false};
 else if(url.includes('/billing_accounts?'))data=[account];
 else if(url.endsWith('/subscriptions/sub_fixture'))data={id:'sub_fixture',customer:'cus_fixture',livemode:false,status,cancel_at_period_end:false};
 else if(url.endsWith('/rpc/suspend_billing_access'))data='suspended';
 else if(url.endsWith('/rpc/sync_billing_cancellation'))data='unchanged';
 else throw Error('Unexpected URL '+url);
 return {ok:true,json:async()=>data};
 };
 return {calls,fetcher};
}
const event={type:'invoice.payment_failed',livemode:false,data:{object:{id:'in_fixture',customer:'cus_fixture'}}};
for(const status of ['past_due','unpaid','canceled','paused'])test('failed invoice resolves pinned invoice and suspends '+status,async()=>{
 const {calls,fetcher}=lifecycle(status);
 assert.equal(await reconcileLifecycle(event,env,fetcher),'suspended');
 assert.deepEqual(calls.at(-1).body,{p_user:'fixture-user',p_subscription:'sub_fixture',p_version:7,p_status:status});
});
test('delayed failure cannot suspend currently active subscription',async()=>{
 const {calls,fetcher}=lifecycle('active');
 assert.equal(await reconcileLifecycle(event,env,fetcher),'unchanged');
 assert.ok(!calls.some(c=>c.url.includes('suspend_billing_access')));
});
test('duplicate suspension is harmless',async()=>{
 const {calls,fetcher}=lifecycle('past_due',{subscription_status:'past_due',paid_through:null});
 assert.equal(await reconcileLifecycle(event,env,fetcher),'already_suspended');
 assert.ok(!calls.some(c=>c.url.includes('/rpc/')));
});
test('wrong subscription binding fails closed',async()=>{
 const {calls,fetcher}=lifecycle('past_due',{stripe_subscription_id:'sub_other'});
 await assert.rejects(reconcileLifecycle(event,env,fetcher),/binding/);
 assert.ok(!calls.some(c=>c.url.includes('/rpc/')));
});
function renewal(){
 const start=1797453527,end=start+31*86400;
 const line={id:'il_fixture',price:{id:BILLING_PRICES.founding.id},quantity:1,proration:false,amount:9900,period:{start,end}};
 return {now:(start+60)*1000,line,account:{user_id:'u',stripe_customer_id:'cus_fixture',stripe_subscription_id:'sub_fixture',offered_plan:'founding',reconciliation_version:8},attempt:{bound_customer_id:'cus_fixture',stripe_session_id:'cs_test_fixture',attempt_id:'a'},session:{id:'cs_test_fixture',customer:'cus_fixture',client_reference_id:'u',mode:'subscription',status:'complete',payment_status:'paid',metadata:{orbital_attempt_id:'a',orbital_plan:'founding'},subscription:'sub_fixture',livemode:false},subscription:{id:'sub_fixture',customer:'cus_fixture',status:'active',livemode:false,metadata:{orbital_user_id:'u',orbital_attempt_id:'a'},cancel_at_period_end:false},invoice:{id:'in_renewal',customer:'cus_fixture',subscription:'sub_fixture',livemode:false,status:'paid',paid:true,currency:'cad',amount_remaining:0,amount_paid:9900,billing_reason:'subscription_cycle',lines:{has_more:false,data:[line]}}};
}
test('valid paid renewal returns next coverage and version',()=>{
 const f=renewal(),r=validateAllocatedInvoice(f);
 assert.equal(r.p_paid_through,new Date(f.line.period.end*1000).toISOString());
 assert.equal(r.p_version,8);assert.equal(r.p_invoice,'in_renewal');
});
for(const [name,mutate] of [['unpaid invoice',f=>f.invoice.paid=false],['future coverage',f=>f.now=f.line.period.start*1000-1],['wrong customer',f=>f.invoice.customer='cus_other'],['incomplete checkout',f=>f.session.status='open'],['wrong price',f=>f.line.price.id='price_other'],['inactive subscription',f=>f.subscription.status='past_due'],['live invoice',f=>f.invoice.livemode=true]])test('reject '+name,()=>{const f=renewal();mutate(f);assert.throws(()=>validateAllocatedInvoice(f));});


test('a production Founding invoice can grant coverage only inside its verified schedule', () => {
 const f=renewal();
 Object.assign(f.attempt,{stripe_session_id:'cs_live_fixture'});
 Object.assign(f.session,{id:'cs_live_fixture',mode:'setup',livemode:true,
  payment_status:'no_payment_required',subscription:null,payment_intent:null});
 Object.assign(f.subscription,{livemode:true,schedule:'sub_sched_fixture'});
 f.invoice.livemode=true;
 f.line.price.id=LIVE_BILLING_PRICES.founding.id;
 f.finiteSchedule={schedule_id:'sub_sched_fixture',start_at:f.line.period.start,end_at:f.line.period.end};
 assert.equal(validateAllocatedInvoice(f,true).p_plan,'founding');
 assert.throws(()=>validateAllocatedInvoice({...f,finiteSchedule:null},true),/schedule required/);
 f.line.period.end++;
 assert.throws(()=>validateAllocatedInvoice(f,true),/schedule coverage/);
});
