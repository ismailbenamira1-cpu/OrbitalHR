import { BILLING_PRICES } from './billing-prices.js';
// Test-mode only. Caller must supply a persisted, server-owned attempt.
export async function reconcileClosedCheckout(attempt,key,fetcher=fetch) {
 if(!/^sk_test_/.test(key||'')||!attempt||!Object.hasOwn(BILLING_PRICES,attempt.plan)||!/^cs_test_[A-Za-z0-9]+$/.test(attempt.sessionId||'')||!/^cus_[A-Za-z0-9]+$/.test(attempt.customerId||'')||!attempt.userId||!attempt.attemptId) throw Error('Invalid closure binding');
 const url='https://api.stripe.com/v1/checkout/sessions/'+attempt.sessionId;
 const headers={Authorization:'Bearer '+key,'Stripe-Version':'2024-10-28.acacia'};
 const verify=s=>{if(s.id!==attempt.sessionId||s.livemode!==false||s.customer!==attempt.customerId||s.client_reference_id!==attempt.userId||s.mode!=='subscription'||s.metadata?.orbital_attempt_id!==attempt.attemptId||s.metadata?.orbital_plan!==attempt.plan||s.currency!=='cad'||s.amount_total!==BILLING_PRICES[attempt.plan].amount)throw Error('Closure binding mismatch');return s;};
 const read=async()=>{const r=await fetcher(url,{headers,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Closure status unknown');return verify(await r.json());};
 const classify=s=>s.status==='expired'&&s.payment_status==='unpaid'&&s.subscription===null?'expired-unpaid':s.status==='complete'||s.payment_status==='paid'||s.subscription?'payment-review-required':'unresolved';
 const s=await read();
 if(s.status!=='open'||s.payment_status!=='unpaid'||s.subscription!==null)return classify(s);
 try {
 const r=await fetcher(url+'/expire',{method:'POST',headers:{...headers,'Idempotency-Key':'orbital-close-'+attempt.attemptId},signal:AbortSignal.timeout(10000)});
 if(r.ok)return classify(verify(await r.json()));
 } catch { /* Remote outcome unknown; retrieve again. */ }
 return classify(await read());
}
