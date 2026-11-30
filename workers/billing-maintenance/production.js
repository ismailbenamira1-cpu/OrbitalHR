import {runBillingMaintenance} from '../../functions/_shared/billing-maintenance.js';
import {verifyLiveBillingPrice} from '../../functions/_shared/billing-live-prices.js';
async function verifyConnectivity(env){
 if(env.BILLING_PRODUCTION_SUPABASE_URL!=='https://icqxruzjlnykxvpgzoyh.supabase.co'||!env.BILLING_PRODUCTION_SERVICE_ROLE_KEY)throw Error('Production database configuration invalid');
 await verifyLiveBillingPrice('founding',env.STRIPE_LIVE_SECRET_KEY);
 await verifyLiveBillingPrice('standard',env.STRIPE_LIVE_SECRET_KEY);
 const r=await fetch(env.BILLING_PRODUCTION_SUPABASE_URL+'/rest/v1/billing_accounts?select=user_id&limit=0',{headers:{apikey:env.BILLING_PRODUCTION_SERVICE_ROLE_KEY},signal:AbortSignal.timeout(7500)});
 if(!r.ok)throw Error('Production database read check failed');
 console.log('production-connectivity: both live prices and billing database read passed');
}
export default {
 async scheduled(controller,env,ctx){
  if(controller.cron!=='*/15 * * * *')throw Error('Unexpected schedule');
  if(env.BILLING_LIVE_MAINTENANCE_ENABLED!=='true'){
   if(env.BILLING_LIVE_CONNECTIVITY_CHECK==='true')ctx.waitUntil(verifyConnectivity(env));
   return;
  }
  ctx.waitUntil((async()=>{
   const report=await runBillingMaintenance(env,fetch,Date.now(),true);
   console.log('billing-maintenance-production',JSON.stringify(report));
   if(report.errors||report.needsReview||report.needsNotice)throw Error('Billing maintenance requires operator review');
  })());
 }
};
