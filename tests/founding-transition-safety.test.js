import test from 'node:test';
import assert from 'node:assert/strict';
import {transitionFoundingPrice} from '../functions/_shared/founding-price-transition.js';
import {BILLING_PRICES as P} from '../functions/_shared/billing-prices.js';
const now=1796000000000,end=now/1000+30*86400,key='sk_test_fixture';
function fixture(){
 const account={user_id:'u',offered_plan:'founding',subscription_status:'active',billing_hold:false,stripe_subscription_id:'sub_fixture',stripe_customer_id:'cus_fixture',paid_through:new Date(end*1000).toISOString()};
 const subscription={id:'sub_fixture',customer:'cus_fixture',livemode:false,status:'active',cancel_at_period_end:false,current_period_end:end,billing_cycle_anchor:now/1000,items:{has_more:false,data:[{id:'si_fixture',quantity:1,price:{id:P.founding.id}}]}};
 const paidInvoices=Array.from({length:12},(_,i)=>({invoice_id:'in_'+i,user_id:'u',price_plan:'founding'}));
 const calls=[];
 const fetcher=async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>url.includes('/prices/')?{id:P.standard.id,product:P.standard.productId,livemode:false,active:true,currency:'cad',unit_amount:14900,type:'recurring',billing_scheme:'per_unit',recurring:{interval:'month',interval_count:1,usage_type:'licensed'}}:{...subscription,items:{data:[{price:{id:P.standard.id}}]}}};};
 return {account,subscription,paidInvoices,calls,fetcher};
}
test('12 distinct payments transition without proration or cycle reset',async()=>{
 const f=fixture();assert.equal(await transitionFoundingPrice(f,key,f.fetcher,now),'transitioned');
 assert.equal(f.calls.length,2);const p=new URLSearchParams(f.calls[1].opts.body);
 assert.equal(p.get('items[0][price]'),P.standard.id);assert.equal(p.get('proration_behavior'),'none');assert.equal(p.get('billing_cycle_anchor'),'unchanged');assert.equal(p.get('payment_behavior'),'error_if_incomplete');assert.equal(f.calls[1].opts.headers['Idempotency-Key'],'orbital-transition-sub_fixture');
});
for(const [name,mutate] of [['11 payments',f=>f.paidInvoices.pop()],['duplicate invoice',f=>f.paidInvoices[11]=f.paidInvoices[0]],['foreign invoice',f=>f.paidInvoices[0].user_id='other'],['billing hold',f=>f.account.billing_hold=true],['missing hold flag',f=>delete f.account.billing_hold],['scheduled cancellation',f=>f.subscription.cancel_at_period_end=true],['wrong customer',f=>f.subscription.customer='cus_other'],['wrong price',f=>f.subscription.items.data[0].price.id='price_other'],['unsafe window',f=>{f.subscription.current_period_end=now/1000+3600;f.account.paid_through=new Date(now+3600000).toISOString();}]])test('reject '+name+' without Stripe mutation',async()=>{const f=fixture();mutate(f);await assert.rejects(transitionFoundingPrice(f,key,f.fetcher,now));assert.equal(f.calls.length,0);});
test('already transitioned does not call Stripe',async()=>{const f=fixture();f.subscription.items.data[0].price.id=P.standard.id;assert.equal(await transitionFoundingPrice(f,key,f.fetcher,now),'already_transitioned');assert.equal(f.calls.length,0);});
