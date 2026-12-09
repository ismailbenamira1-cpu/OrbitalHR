import {completeLiveFoundingSetup} from './founding-live-handler.js';
import {lifecycleTypes,reconcileLifecycle} from './stripe-lifecycle-reconciliation.js';
import {verifyStripeEvent} from './stripe-webhook-verify.js';
import {apiReply} from './security.js';
import {reconcileStripeInvoice} from './stripe-invoice-reconciliation.js';
export async function handleBillingWebhook(request,env) {
 const live=new URL(request.url).origin==='https://orbitalhr.pages.dev';
 if(live&&(env.BILLING_LIVE_WEBHOOK_ENABLED!=='true'||! /^(?:sk|rk)_live_/.test(env.STRIPE_LIVE_SECRET_KEY||'')||!env.STRIPE_LIVE_WEBHOOK_SECRET))return apiReply({error:'Webhook unavailable'},503);
 if(!live&&(env.BILLING_WEBHOOK_TEST_ENABLED!=='true'||env.BILLING_STAGING_SUPABASE_URL!=='https://clijflnmtyqjexocbjqq.supabase.co'||!/^sk_test_/.test(env.STRIPE_SECRET_KEY||'')||new URL(request.url).origin!==env.BILLING_PREVIEW_ORIGIN)) return apiReply({error:'Webhook unavailable'},503);
 try {
 const reader=request.body?.getReader();
 if(!reader) return apiReply({error:'Missing body'},400);
 const chunks=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();return apiReply({error:'Payload too large'},413);}chunks.push(value);}
 const raw=new Uint8Array(size);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.byteLength;}
 const event=await verifyStripeEvent(raw,request.headers.get('stripe-signature'),live?env.STRIPE_LIVE_WEBHOOK_SECRET:env.STRIPE_WEBHOOK_SECRET,Date.now(),live);
 if(!event||event.livemode!==live)return apiReply({error:'Invalid signature'},400);
 if(lifecycleTypes.includes(event.type)) {
 if((live?env.BILLING_LIVE_LIFECYCLE_ENABLED:env.BILLING_LIFECYCLE_TEST_ENABLED)!=='true')return apiReply({error:'Lifecycle disabled'},503);
 try{return apiReply({result:await reconcileLifecycle(event,env,fetch,live)});}catch{return apiReply({error:'Lifecycle requires retry'},503);}
 }
 if (live && ['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)) {
  try {return apiReply({result:await completeLiveFoundingSetup(event,env)});}
  catch {return apiReply({error:'Setup completion requires retry'},503);}
 }
 if(event.type!=='invoice.paid') return apiReply({result:'ignored'});
 if((live?env.BILLING_LIVE_RECONCILIATION_ENABLED:env.BILLING_RECONCILIATION_TEST_ENABLED)!=='true') return apiReply({error:'Reconciliation not enabled'},503);
 try {return apiReply({result:await reconcileStripeInvoice(event,env,fetch,live)});} catch {return apiReply({error:'Reconciliation requires retry'},503);}
 }catch{return apiReply({error:'Invalid webhook'},400);}
}
