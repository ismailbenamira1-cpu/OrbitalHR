import { BILLING_PRICES, verifyBillingPrice } from './billing-prices.js';
import { LIVE_BILLING_PRICES, verifyLiveBillingPrice } from './billing-live-prices.js';
import { checkoutForm } from './stripe-preview.js';
// Internal only. Plan and attempt must come from a persisted server-owned record.
export async function createAllocatedCheckout(attempt,key,fetcher=fetch,now=Date.now(),live=false) {
 const prices=live?LIVE_BILLING_PRICES:BILLING_PRICES;
 const sessionPattern=live?/^cs_live_[A-Za-z0-9]+$/:/^cs_test_[A-Za-z0-9]+$/;
 if(!attempt || !Object.hasOwn(prices,attempt.plan) || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(attempt.attemptId||'') || attempt.state!=='reserved' || attempt.sessionId || attempt.subscriptionId) throw Error('Invalid allocated attempt');
 const created=Date.parse(attempt.createdAt);
 if(!Number.isFinite(now)||!Number.isFinite(created)||now<created||now-created>=20*3600000) throw Error('Attempt requires reconciliation');
 if(live&&attempt.plan==='founding') throw Error('Founding renewal protection required');
 const price=await (live?verifyLiveBillingPrice:verifyBillingPrice)(attempt.plan,key,fetcher);
 const form=checkoutForm(attempt);
 form.set('line_items[0][price]',price.id);
 for(const prefix of ['metadata','subscription_data[metadata]']) {
  form.set(prefix+'[orbital_attempt_id]',attempt.attemptId);
  form.set(prefix+'[orbital_plan]',attempt.plan);
 }
 const response=await fetcher('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:'Bearer '+key,'Stripe-Version':'2024-10-28.acacia','Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'orbital-allocated-'+attempt.attemptId},body:form.toString(),signal:AbortSignal.timeout(10000)});
 if(!response.ok) throw Error('Checkout requires reconciliation');
 const s=await response.json();
 if(s.livemode!==live||!sessionPattern.test(s.id||'')||s.customer!==attempt.customerId||s.client_reference_id!==attempt.userId||s.mode!=='subscription'||s.status!=='open'||s.metadata?.orbital_attempt_id!==attempt.attemptId||s.metadata?.orbital_plan!==attempt.plan) throw Error('Unexpected checkout response');
 const url=new URL(s.url);
 if(url.origin!=='https://checkout.stripe.com'||url.username||url.password) throw Error('Unexpected checkout URL');
 return {sessionId:s.id,url:url.href};
}

export async function resumeAllocatedCheckout(attempt,key,fetcher=fetch,now=Date.now(),live=false) {
 const prices=live?LIVE_BILLING_PRICES:BILLING_PRICES;
 const sessionPattern=live?/^cs_live_[A-Za-z0-9]+$/:/^cs_test_[A-Za-z0-9]+$/;
 if(!(live?/^(?:sk|rk)_live_/:/^sk_test_/).test(key||'')||attempt.state!=='reserved'||!Object.hasOwn(prices,attempt.plan)||!sessionPattern.test(attempt.sessionId||'')||!/^cus_[A-Za-z0-9]+$/.test(attempt.customerId||'')) throw Error('Invalid recovery binding');
 if(live&&attempt.plan==='founding') throw Error('Founding renewal protection required');
 const r=await fetcher('https://api.stripe.com/v1/checkout/sessions/'+attempt.sessionId,{headers:{Authorization:'Bearer '+key,'Stripe-Version':'2024-10-28.acacia'},signal:AbortSignal.timeout(10000)});
 if(!r.ok) throw Error('Recovery unavailable');
 const s=await r.json();
 if(s.id!==attempt.sessionId||s.livemode!==live||s.customer!==attempt.customerId||s.client_reference_id!==attempt.userId||s.mode!=='subscription'||s.metadata?.orbital_attempt_id!==attempt.attemptId||s.metadata?.orbital_plan!==attempt.plan||s.currency!=='cad'||s.amount_total!==prices[attempt.plan].amount) throw Error('Recovery binding mismatch');
 if(s.status!=='open'||s.payment_status!=='unpaid'||s.subscription!==null||!Number.isFinite(s.expires_at)||s.expires_at*1000<=now) return null;
 const url=new URL(s.url);
 if(url.origin!=='https://checkout.stripe.com'||url.username||url.password) throw Error('Unexpected checkout URL');
 return {sessionId:s.id,url:url.href};
}
