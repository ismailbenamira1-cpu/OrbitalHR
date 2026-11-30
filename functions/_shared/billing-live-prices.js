// Production catalogue only. Importing this module does not enable live checkout.
export const LIVE_BILLING_PRICES = Object.freeze({
 founding: Object.freeze({id:'price_1UhPpII6CEY1gGa7UjKEyfie',productId:'prod_VirYjFh6ehFhDi',amount:9900}),
 standard: Object.freeze({id:'price_1UhPqOI6CEY1gGa7SUbx7Gap',productId:'prod_VirZTj2aVbG5BY',amount:14900})
});
export async function verifyLiveBillingPrice(plan,key,fetcher=fetch){
 const expected=Object.hasOwn(LIVE_BILLING_PRICES,plan)?LIVE_BILLING_PRICES[plan]:null;
 if(!expected||typeof key!=='string'||!/^(?:sk|rk)_live_/.test(key))throw Error('Invalid live billing configuration');
 const response=await fetcher('https://api.stripe.com/v1/prices/'+expected.id,{headers:{Authorization:'Bearer '+key,'Stripe-Version':'2024-10-28.acacia'},signal:AbortSignal.timeout(7500)});
 if(!response.ok)throw Error('Live price verification failed: '+plan+' HTTP '+response.status);
 const p=await response.json();
 if(p.id!==expected.id||p.product!==expected.productId||p.livemode!==true||p.active!==true||p.currency!=='cad'||p.unit_amount!==expected.amount||p.type!=='recurring'||p.billing_scheme!=='per_unit'||p.recurring?.interval!=='month'||p.recurring?.interval_count!==1||p.recurring?.usage_type!=='licensed')throw Error('Unexpected live price');
 return expected;
}
