import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileLifecycle} from '../functions/_shared/stripe-lifecycle-reconciliation.js';
const env={BILLING_STAGING_SUPABASE_URL:'https://clijflnmtyqjexocbjqq.supabase.co',STRIPE_SECRET_KEY:'sk_test_fixture',BILLING_STAGING_SERVICE_ROLE_KEY:'fixture'};
function fixture({amount=0,disputed=false,hold=false,status='active',wrong=false}={}){
 const calls=[];
 const fetcher=async(url,opts)=>{
 calls.push({url,body:opts.body?JSON.parse(opts.body):null});
 let data;
 if(url.endsWith('/charges/ch_fixture'))data={id:'ch_fixture',invoice:'in_fixture',customer:'cus_fixture',livemode:false,amount_refunded:amount,disputed};
 else if(url.endsWith('/invoices/in_fixture'))data={id:'in_fixture',customer:'cus_fixture',subscription:'sub_fixture',charge:wrong?'ch_other':'ch_fixture',livemode:false};
 else if(url.includes('/billing_accounts?'))data=[{user_id:'u',stripe_subscription_id:'sub_fixture',reconciliation_version:4,billing_hold:hold,subscription_status:'active'}];
 else if(url.endsWith('/subscriptions/sub_fixture'))data={id:'sub_fixture',customer:'cus_fixture',livemode:false,status,cancel_at_period_end:false};
 else if(url.endsWith('/rpc/hold_billing_access')||url.endsWith('/rpc/suspend_billing_access'))data='suspended';
 else if(url.endsWith('/rpc/sync_billing_cancellation'))data='unchanged';
 else throw Error('Unexpected URL');
 return {ok:true,json:async()=>data};
 };return {calls,fetcher};
}
const refund={type:'charge.refunded',livemode:false,data:{object:{id:'ch_fixture'}}};
const dispute={type:'charge.dispute.created',livemode:false,data:{object:{charge:'ch_fixture'}}};
for(const [name,event,options] of [['full refund',refund,{amount:9900}],['partial refund',refund,{amount:1}],['dispute',dispute,{disputed:true}]])test(name+' places hold',async()=>{
 const {calls,fetcher}=fixture(options);
 assert.equal(await reconcileLifecycle(event,env,fetcher),'suspended');
 assert.ok(calls.at(-1).url.endsWith('/rpc/hold_billing_access'));
 assert.deepEqual(calls.at(-1).body,{p_user:'u',p_subscription:'sub_fixture',p_version:4});
});
test('existing hold is not overwritten',async()=>{
 const {calls,fetcher}=fixture({amount:1,hold:true});
 assert.equal(await reconcileLifecycle(refund,env,fetcher),'already_suspended');
 assert.ok(!calls.some(c=>c.url.includes('/rpc/')));
});
test('mismatched charge invoice rejected',async()=>{
 const {calls,fetcher}=fixture({amount:1,wrong:true});
 await assert.rejects(reconcileLifecycle(refund,env,fetcher),/Invoice mismatch/);
 assert.ok(!calls.some(c=>c.url.includes('/rpc/')));
});
test('immediate cancellation suspends access',async()=>{
 const {calls,fetcher}=fixture({status:'canceled'});
 assert.equal(await reconcileLifecycle({type:'customer.subscription.deleted',livemode:false,data:{object:{id:'sub_fixture',customer:'cus_fixture'}}},env,fetcher),'suspended');
 assert.equal(calls.at(-1).body.p_status,'canceled');
 assert.ok(calls.at(-1).url.endsWith('/rpc/suspend_billing_access'));
});
