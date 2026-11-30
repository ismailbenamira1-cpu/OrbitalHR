// Mode-isolated lifecycle reconciliation. Fetch current Stripe state rather than trusting event snapshots.
const STAGING='https://clijflnmtyqjexocbjqq.supabase.co';
const valid=(x,p)=>typeof x==='string'&&new RegExp('^'+p+'_[A-Za-z0-9]+$').test(x);
export const lifecycleTypes=['customer.subscription.updated','customer.subscription.deleted','invoice.payment_failed','charge.refunded','charge.dispute.created'];
export async function reconcileLifecycle(event,env,fetcher=fetch,live=false){
 const url=live?env.BILLING_PRODUCTION_SUPABASE_URL:env.BILLING_STAGING_SUPABASE_URL;
 const key=live?env.STRIPE_LIVE_SECRET_KEY:env.STRIPE_SECRET_KEY;
 const service=live?env.BILLING_PRODUCTION_SERVICE_ROLE_KEY:env.BILLING_STAGING_SERVICE_ROLE_KEY;
 if(live&&(env.BILLING_LIVE_LIFECYCLE_ENABLED!=='true'||url!=='https://icqxruzjlnykxvpgzoyh.supabase.co'||url!==env.SUPABASE_URL||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url||'')))throw Error('Invalid production context');
 if((!live&&url!==STAGING)||!(live?/^(?:sk|rk)_live_/:/^sk_test_/).test(key||'')||!service||event.livemode!==live||!lifecycleTypes.includes(event.type))throw Error('Invalid lifecycle context');
 const headers={apikey:service,'Content-Type':'application/json'};
 async function get(url,options){const r=await fetcher(url,{...options,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Upstream unavailable');return r.json();}
 const stripe=path=>get('https://api.stripe.com/v1/'+path,{headers:{Authorization:'Bearer '+key,'Stripe-Version':'2024-10-28.acacia'}});
 const obj=event.data?.object;
 let customer=obj?.customer,sub=event.type.startsWith('customer.subscription.')?obj?.id:obj?.subscription;
 // Invoice event schemas vary by Stripe API version. Resolve using the pinned API.
 if(event.type==='invoice.payment_failed'){
 if(!valid(obj?.id,'in')||!valid(customer,'cus'))throw Error('Invalid invoice references');
 const invoice=await stripe('invoices/'+obj.id);
 if(invoice.id!==obj.id||invoice.livemode!==live||invoice.customer!==customer)throw Error('Invoice mismatch');
 sub=invoice.subscription;
 }
 let charge=null;
 if(event.type==='charge.refunded'||event.type==='charge.dispute.created'){
 const id=event.type==='charge.refunded'?obj?.id:obj?.charge;
 if(!valid(id,'ch'))throw Error('Invalid charge');
 charge=await stripe('charges/'+id);
 if(charge.id!==id||charge.livemode!==live||!valid(charge.invoice,'in'))throw Error('Unbound charge');
 const invoice=await stripe('invoices/'+charge.invoice);
 if(invoice.livemode!==live||invoice.id!==charge.invoice||invoice.customer!==charge.customer||invoice.charge!==id)throw Error('Invoice mismatch');
 customer=invoice.customer;sub=invoice.subscription;
 }
 if(!valid(customer,'cus')||!valid(sub,'sub'))throw Error('Invalid references');
 const rows=await get(url+'/rest/v1/billing_accounts?stripe_customer_id=eq.'+customer,{headers});
 if(!Array.isArray(rows)||rows.length!==1||rows[0].stripe_subscription_id!==sub)throw Error('Missing subscription binding');
 const a=rows[0];
 const current=await stripe('subscriptions/'+sub);
 if(current.id!==sub||current.customer!==customer||current.livemode!==live)throw Error('Subscription mismatch');
 let status=current.status;
 if(charge){
 // Re-fetch after capturing optimistic version; conservative hold on any refund/dispute.
 const latest=await stripe('charges/'+charge.id);
 if(latest.id!==charge.id||latest.customer!==customer||latest.livemode!==live)throw Error('Charge mismatch');
 if(latest.disputed===true||latest.amount_refunded>0){
 if(a.billing_hold===true)return 'already_suspended';
 const result=await get(url+'/rest/v1/rpc/hold_billing_access',{method:'POST',headers,body:JSON.stringify({p_user:a.user_id,p_subscription:sub,p_version:a.reconciliation_version})});
 if(result!=='suspended')throw Error('Hold failed');return result;
 }
 }
 if(status==='active'){
 if(typeof current.cancel_at_period_end!=='boolean')throw Error('Invalid cancellation state');
 const result=await get(url+'/rest/v1/rpc/sync_billing_cancellation',{method:'POST',headers,body:JSON.stringify({p_user:a.user_id,p_subscription:sub,p_version:a.reconciliation_version,p_cancel:current.cancel_at_period_end})});
 if(!['updated','unchanged'].includes(result))throw Error('Cancellation sync failed');
 return result;
 }
 if(!['past_due','unpaid','canceled','paused'].includes(status))return 'no_suspension';
 if(a.subscription_status===status&&a.paid_through===null)return 'already_suspended';
 const result=await get(url+'/rest/v1/rpc/suspend_billing_access',{method:'POST',headers,body:JSON.stringify({p_user:a.user_id,p_subscription:sub,p_version:a.reconciliation_version,p_status:status})});
 if(result!=='suspended')throw Error('Unexpected suspension result');
 return result;
}
