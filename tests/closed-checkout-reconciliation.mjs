import assert from 'node:assert/strict';
import {reconcileClosedCheckout} from '../functions/_shared/closed-checkout-reconciliation.js';
import {BILLING_PRICES} from '../functions/_shared/billing-prices.js';
const a={plan:'founding',sessionId:'cs_test_fixture',customerId:'cus_fixture',userId:'fixture-user',attemptId:'fixture-attempt'};
const open={id:a.sessionId,livemode:false,customer:a.customerId,client_reference_id:a.userId,mode:'subscription',metadata:{orbital_attempt_id:a.attemptId,orbital_plan:a.plan},currency:'cad',amount_total:BILLING_PRICES.founding.amount,status:'open',payment_status:'unpaid',subscription:null};
const expired={...open,status:'expired'},paid={...open,status:'complete',payment_status:'paid',subscription:'sub_fixture'};
const response=x=>new Response(JSON.stringify(x));
async function run(sequence,expected,methods){const calls=[];const f=async(url,opts)=>{calls.push(opts.method||'GET');assert.equal(url,'https://api.stripe.com/v1/checkout/sessions/'+a.sessionId+(opts.method==='POST'?'/expire':''));if(opts.method==='POST')assert.equal(opts.headers['Idempotency-Key'],'orbital-close-'+a.attemptId);const x=sequence.shift();if(x instanceof Error)throw x;return x instanceof Response?x:response(x);};assert.equal(await reconcileClosedCheckout(a,'sk_test_fixture',f),expected);assert.deepEqual(calls,methods);assert.equal(sequence.length,0);}
await run([open,expired],'expired-unpaid',['GET','POST']);
await run([expired],'expired-unpaid',['GET']);
await run([paid],'payment-review-required',['GET']);
await run([open,new Response('',{status:400}),paid],'payment-review-required',['GET','POST','GET']);
await run([open,new Error('timeout'),expired],'expired-unpaid',['GET','POST','GET']);
await run([open,new Error('timeout'),open],'unresolved',['GET','POST','GET']);
await assert.rejects(()=>reconcileClosedCheckout(a,'sk_test_fixture',async()=>response({...open,customer:'cus_other'})),/binding mismatch/);
await assert.rejects(()=>reconcileClosedCheckout(a,'sk_live_fixture',async()=>{throw Error('Unexpected network');}),/Invalid closure binding/);
await assert.rejects(()=>reconcileClosedCheckout(a,'sk_test_fixture',async()=>new Response('',{status:503})),/status unknown/);
console.log('9 closure reconciliation scenarios passed');
