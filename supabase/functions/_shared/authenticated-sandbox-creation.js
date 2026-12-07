// Internal authenticated creation adapter. Identity must originate from verified Auth.
import {orchestrateSandboxSchedule} from './sandbox-schedule-orchestrator.js';
export async function createAuthenticatedSandboxSchedule({sql,userId,attemptId,transport,gateway,enabled=false,liveCheckoutEnabled=true,pendingEnabled=false}){
 if(enabled!==true||liveCheckoutEnabled!==false)throw Error('Sandbox creation disabled');
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!uuid.test(userId||'')||!uuid.test(attemptId||''))throw Error('Verified identity required');
 const row=await sql.begin(async tx=>{
 await tx`set local role orbital_schedule_caller`;
 await tx`select set_config('request.jwt.claim.sub', ${userId}, true)`;
 const rows=await tx`select * from billing_schedule_private.load_creation_evidence(${userId}::uuid,${attemptId}::uuid)`;
 if(rows.length!==1)throw Error('Creation evidence unavailable');
 return rows[0];
 });
 if(row.user_id!==userId||row.attempt_id!==attemptId)throw Error('Creation identity mismatch');
 const start=Number(row.start_epoch),end=Number(row.end_epoch),priceId=row.price_id;
 if(pendingEnabled&&start<=Math.floor(Date.now()/1000))throw Error('Schedule start has passed; reconciliation required');
 if(start>Math.floor(Date.now()/1000)){
  if(!pendingEnabled||await gateway.canBindPendingSchedule()!==true)throw Error('Future schedule binding is unavailable');
 }
 const attempt={userId,attemptId,plan:'founding',state:'reserved',customerId:row.customer_id,setupSessionId:row.setup_session_id};
 const evidence={userId,attemptId,recurringConsent:true,customerId:row.customer_id,setupSessionId:row.setup_session_id,setupIntentId:row.setup_intent_id,paymentMethodId:row.payment_method_id,priceId,start,end};
 return orchestrateSandboxSchedule({attempt,evidence,priceId,start,end,transport,gateway,claimCreation:gateway.claimCreation,createSchedule:transport.createSchedule,enabled,liveCheckoutEnabled,pendingEnabled});
}
