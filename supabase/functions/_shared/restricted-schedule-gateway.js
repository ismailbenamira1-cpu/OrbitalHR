// Internal server-only adapter. Never expose these methods as arbitrary HTTP actions.
// Caller must derive identity from verified Auth and Stripe evidence from trusted retrieval.
export function restrictedScheduleGateway(sql, userId) {
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId||''))throw Error('Verified identity required');
 async function withCaller(operation){
  return sql.begin(async tx=>{
   await tx`set local role orbital_schedule_caller`;
   await tx`select set_config('request.jwt.claim.sub', ${userId}, true)`;
   return operation(tx);
  });
 }
 const run=operation=>withCaller(async tx=>{
  const rows=await operation(tx);
  if(rows.length!==1||rows[0].ok!==true)throw Error('Billing gateway rejected operation');
  return true;
 });
 return Object.freeze({
  canBindPendingSchedule:()=>run(tx=>tx`select coalesce(has_function_privilege(current_user,to_regprocedure('billing_schedule_private.caller_bind_pending_schedule(uuid,text)'),'execute'),false) as ok`),
  pendingSchedule:({attemptId,scheduleId})=>run(tx=>tx`select billing_schedule_private.caller_bind_pending_schedule(${attemptId}::uuid,${scheduleId}) as ok`),
  loadCompletedSetup:({sessionId,version,priceId})=>withCaller(async tx=>{
   const rows=await tx`select billing_schedule_private.caller_load_completed_setup(${sessionId},${version},${priceId}) as evidence`;
   if(rows.length!==1||!rows[0]?.evidence)throw Error('Completed setup evidence unavailable');
   return rows[0].evidence;
  }),
  loadInitialization:({attemptId})=>withCaller(async tx=>{
   const rows=await tx`select billing_schedule_private.caller_load_schedule_initialization(${attemptId}::uuid) as evidence`;
   const evidence=rows[0]?.evidence;
   if(rows.length!==1||!evidence||(evidence.customer_id!==null&&!/^cus_[A-Za-z0-9]+$/.test(evidence.customer_id||'')))throw Error('Invalid initialization evidence');
   return evidence;
  }),
  claimSetupSession:({attemptId})=>withCaller(async tx=>{
   const rows=await tx`select billing_schedule_private.caller_claim_setup_session(${attemptId}::uuid) as claim`;
   const claim=rows[0]?.claim;
   if(rows.length!==1||!claim||typeof claim.created!=='boolean'||(claim.created&&!/^cus_[A-Za-z0-9]+$/.test(claim.customer_id||''))||(!claim.created&&claim.session_id!==null&&!/^cs_test_[A-Za-z0-9]+$/.test(claim.session_id||'')))throw Error('Invalid setup claim evidence');
   return claim;
  }),
  recordSetupSession:({attemptId,sessionId})=>run(tx=>tx`select billing_schedule_private.caller_record_setup_session(${attemptId}::uuid,${sessionId}) as ok`),
  consent:({attemptId,version,hash,priceId})=>run(tx=>tx`select billing_schedule_private.caller_consent(${userId}::uuid,${attemptId}::uuid,${version},${hash},${priceId}) as ok`),
  customer:({attemptId,customerId,origin})=>run(tx=>tx`select billing_schedule_private.caller_customer(${userId}::uuid,${attemptId}::uuid,${customerId},${origin}) as ok`),
  setup:({attemptId,customerId,setupSessionId,setupIntentId,paymentMethodId,start,end})=>run(tx=>tx`select billing_schedule_private.caller_setup(${userId}::uuid,${attemptId}::uuid,${customerId},${setupSessionId},${setupIntentId},${paymentMethodId},pg_catalog.to_timestamp(${start}::double precision),pg_catalog.to_timestamp(${end}::double precision)) as ok`),
  claimCreation:({attemptId})=>run(async tx=>{
   await tx`select billing_schedule_private.caller_load_schedule_initialization(${attemptId}::uuid)`;
   return tx`select billing_schedule_private.caller_claim_creation(${userId}::uuid,${attemptId}::uuid) as ok`;
  }),
  schedule:({attemptId,scheduleId,subscriptionId})=>run(tx=>tx`select billing_schedule_private.caller_schedule(${userId}::uuid,${attemptId}::uuid,${scheduleId},${subscriptionId}) as ok`)
 });
}
