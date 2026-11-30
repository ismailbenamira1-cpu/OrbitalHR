import test from 'node:test';
import assert from 'node:assert/strict';
import {runBillingMaintenance} from '../functions/_shared/billing-maintenance.js';
import {BILLING_PRICES as P} from '../functions/_shared/billing-prices.js';
const now=1796000000000,end=now+30*86400000;
const env={BILLING_MAINTENANCE_TEST_ENABLED:'true',BILLING_STAGING_SUPABASE_URL:'https://clijflnmtyqjexocbjqq.supabase.co',BILLING_STAGING_SERVICE_ROLE_KEY:'sb_secret_fixture',STRIPE_SECRET_KEY:'sk_test_fixture'};
function fixture(){
 const task={user_id:'u',subscription_id:'sub_fixture',due_at:new Date(end).toISOString(),notice_sent_at:new Date(now-1000).toISOString()};
 const account={user_id:'u',offered_plan:'founding',subscription_status:'active',billing_hold:false,stripe_subscription_id:'sub_fixture',stripe_customer_id:'cus_fixture',paid_through:task.due_at};
 const sub={id:'sub_fixture',customer:'cus_fixture',livemode:false,status:'active',cancel_at_period_end:false,current_period_end:end/1000,billing_cycle_anchor:now/1000,items:{has_more:false,data:[{id:'si_fixture',quantity:1,price:{id:P.founding.id}}]}};
 const calls=[];
 const fetcher=async(url,o)=>{calls.push({url,o});let data;
 if(url.includes('supabase.co')){assert.equal(o.headers.apikey,'sb_secret_fixture');assert.equal(o.headers.Authorization,undefined);}
 if(url.includes('/founding_reservations?'))data=[];
 else if(url.includes('/billing_transition_tasks?'))data=o.method==='PATCH'?[task]:[task];
 else if(url.includes('/billing_accounts?'))data=[account];
 else if(url.includes('/billing_paid_invoices?'))data=Array.from({length:12},(_,i)=>({invoice_id:'in_'+i,user_id:'u',price_plan:'founding'}));
 else if(url.includes('/prices/'))data={id:P.standard.id,product:P.standard.productId,livemode:false,active:true,currency:'cad',unit_amount:14900,type:'recurring',billing_scheme:'per_unit',recurring:{interval:'month',interval_count:1,usage_type:'licensed'}};
 else if(url.includes('/subscriptions/'))data=o.method==='POST'?{...sub,items:{data:[{price:{id:P.standard.id}}]}}:sub;
 else throw Error('Unexpected URL');
 return {ok:true,json:async()=>data};};
 return {task,account,sub,calls,fetcher};
}
for(const [name,mutate,field] of [['missing notice',f=>f.task.notice_sent_at=null,'needsNotice'],['invalid notice',f=>f.task.notice_sent_at='invalid','needsReview'],['future notice',f=>f.task.notice_sent_at=new Date(now+1000).toISOString(),'needsReview'],['late renewal window',f=>f.task.due_at=new Date(now+1000).toISOString(),'needsReview'],['billing hold',f=>f.account.billing_hold=true,'needsReview'],['canceled renewal',f=>f.sub.cancel_at_period_end=true,'needsReview']])test(name+' blocks mutation',async()=>{const f=fixture();mutate(f);const r=await runBillingMaintenance(env,f.fetcher,now);assert.equal(r[field],1);assert.ok(!f.calls.some(c=>['POST','PATCH'].includes(c.o.method)));});
test('verified notice allows transition then task completion',async()=>{const f=fixture();const r=await runBillingMaintenance(env,f.fetcher,now);assert.equal(r.transitioned,1);assert.equal(r.errors,0);assert.equal(f.calls.at(-2).o.method,'POST');assert.equal(f.calls.at(-1).o.method,'PATCH');});
test('already transitioned completes task without another Stripe update',async()=>{const f=fixture();f.sub.items.data[0].price.id=P.standard.id;const r=await runBillingMaintenance(env,f.fetcher,now);assert.equal(r.transitioned,1);assert.ok(!f.calls.some(c=>c.o.method==='POST'));assert.equal(f.calls.at(-1).o.method,'PATCH');});
test('disabled worker fails before network access',async()=>{const f=fixture();await assert.rejects(runBillingMaintenance({...env,BILLING_MAINTENANCE_TEST_ENABLED:'false'},f.fetcher,now));assert.equal(f.calls.length,0);});

for(const [name,mutate] of [['stale task due date',f=>f.task.due_at=new Date(end+86400000).toISOString()],['mismatched Stripe renewal',f=>f.sub.current_period_end+=86400],['mismatched account coverage',f=>f.account.paid_through=new Date(end-86400000).toISOString()]])test(name+' blocks all mutations',async()=>{const f=fixture();mutate(f);const r=await runBillingMaintenance(env,f.fetcher,now);assert.equal(r.needsReview,1);assert.ok(!f.calls.some(c=>['POST','PATCH'].includes(c.o.method)));});
