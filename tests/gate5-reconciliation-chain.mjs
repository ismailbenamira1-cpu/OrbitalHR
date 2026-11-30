import assert from 'node:assert/strict';
import {reconcileStripeInvoice} from '../functions/_shared/stripe-invoice-reconciliation.js';
import {BILLING_PRICES} from '../functions/_shared/billing-prices.js';
const base='https://clijflnmtyqjexocbjqq.supabase.co';
const env={BILLING_STAGING_SUPABASE_URL:base,STRIPE_SECRET_KEY:'sk_test_fixture',BILLING_STAGING_SERVICE_ROLE_KEY:'fixture'};
const event={id:'evt_Fixture',type:'invoice.paid',livemode:false,data:{object:{id:'in_Fixture',customer:'cus_Fixture'}}};
const start=Math.floor(Date.now()/1000)-60;
const customer='cus_Fixture',user='fixture-user',attemptId='fixture-attempt',sub='sub_Fixture',sessionId='cs_test_Fixture';
const line={id:'il_Fixture',price:{id:BILLING_PRICES.founding.id},quantity:1,proration:false,amount:9900,period:{start,end:start+30*86400}};
const rows={
'billing_accounts':[{user_id:user,stripe_customer_id:customer,offered_plan:'founding',reconciliation_version:4}],
'founding_reservations':[{attempt_id:attemptId,bound_customer_id:customer,stripe_session_id:sessionId}],
'invoices/in_Fixture':{id:'in_Fixture',customer,subscription:sub,charge:'ch_Fixture',paid_out_of_band:false,collection_method:'charge_automatically',post_payment_credit_notes_amount:0,livemode:false,status:'paid',paid:true,currency:'cad',amount_remaining:0,amount_paid:9900,billing_reason:'subscription_create',lines:{has_more:false,data:[line]}},
'subscriptions/sub_Fixture':{id:sub,customer,livemode:false,status:'active',metadata:{orbital_user_id:user,orbital_attempt_id:attemptId},cancel_at_period_end:false},
'checkout/sessions/cs_test_Fixture':{id:sessionId,customer,client_reference_id:user,mode:'subscription',status:'complete',payment_status:'paid',metadata:{orbital_attempt_id:attemptId,orbital_plan:'founding'},livemode:false,subscription:sub},
'charges/ch_Fixture':{id:'ch_Fixture',livemode:false,customer,invoice:'in_Fixture',status:'succeeded',paid:true,captured:true,refunded:false,disputed:false,amount_refunded:0,currency:'cad',amount_captured:9900,payment_method_details:{type:'card'}}
};
async function run({fail,refund=false,result='applied'}={}){
 let rpc=0;
 const fetcher=async(url,options)=>{
 const p=new URL(url);const key=p.pathname.replace(/^\/(rest\/v1|v1)\//,'');
 if(key===fail)return {ok:false};
 if(key==='rpc/apply_allocated_payment'){rpc++;const body=JSON.parse(options.body);assert.equal(body.p_event,event.id);assert.equal(body.p_user,user);assert.equal(body.p_version,4);assert.equal(body.p_plan,'founding');return {ok:true,json:async()=>result};}
 assert.ok(Object.hasOwn(rows,key),key);
 const data=structuredClone(rows[key]);if(refund&&key==='charges/ch_Fixture')data.refunded=true;
 return {ok:true,json:async()=>data};
 };
 if(fail||refund){await assert.rejects(reconcileStripeInvoice(event,env,fetcher));assert.equal(rpc,fail==='rpc/apply_allocated_payment'?0:0);}
 else {assert.equal(await reconcileStripeInvoice(event,env,fetcher),result);assert.equal(rpc,1);}
}
for(const result of ['applied','duplicate','duplicate_invoice'])await run({result});
for(const fail of Object.keys(rows))await run({fail});
await run({refund:true});
await run({fail:'rpc/apply_allocated_payment'});
console.log('11 reconciliation scenarios passed');
