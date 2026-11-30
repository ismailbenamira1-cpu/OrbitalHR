import {runBillingMaintenance} from '../../functions/_shared/billing-maintenance.js';
export default {
 async scheduled(controller,env,ctx){
  if(controller.cron!=='*/15 * * * *')throw Error('Unexpected schedule');
  if(env.BILLING_LIVE_MAINTENANCE_ENABLED!=='true')return;
  ctx.waitUntil((async()=>{
   const report=await runBillingMaintenance(env,fetch,Date.now(),true);
   console.log('billing-maintenance-production',JSON.stringify(report));
   if(report.errors||report.needsReview||report.needsNotice)throw Error('Billing maintenance requires operator review');
  })());
 }
};
