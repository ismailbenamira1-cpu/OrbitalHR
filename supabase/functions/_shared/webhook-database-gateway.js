// Dedicated webhook connection only; never reuse the customer gateway login.
export function webhookDatabaseGateway(sql){
 async function run(fn){return sql.begin(async tx=>{
  await tx`set local role orbital_webhook_executor`;
  const identity=await tx`select current_user as role, session_user as login`;
  if(identity.length!==1||identity[0].role!=='orbital_webhook_executor'||identity[0].login!=='orbital_webhook_server')throw Error('Webhook database identity rejected');
  return fn(tx);
 });}
 return Object.freeze({
  loadBinding:subscription=>run(async tx=>{
   if(!/^sub_[A-Za-z0-9]+$/.test(subscription||''))throw Error('Invalid subscription');
   const rows=await tx`select * from billing_schedule_private.load_webhook_binding(${subscription})`;
   if(rows.length!==1)throw Error('Binding unavailable');
   const b=rows[0];return {attemptId:b.attempt_id,userId:b.user_id,customerId:b.customer_id,subscriptionId:b.subscription_id,scheduleId:b.schedule_id,priceId:b.price_id,start:Number(b.start_epoch),end:Number(b.end_epoch),version:Number(b.version)};
  }),
  reconcile:e=>run(async tx=>{
   if(!Number.isSafeInteger(e.version)||!Number.isSafeInteger(e.coverageStart)||!Number.isSafeInteger(e.coverageEnd)||e.amount!==9900||e.currency!=='cad')throw Error('Invalid payment evidence');
   const rows=await tx`select billing_schedule_private.reconcile_scheduled_payment(${e.attemptId}::uuid,${e.userId}::uuid,${e.version}::bigint,${e.customerId},${e.subscriptionId},${e.scheduleId},${e.invoiceId},${e.chargeId},to_timestamp(${e.coverageStart}),to_timestamp(${e.coverageEnd})) as ok`;
   return rows.length===1&&rows[0].ok===true;
  })
 });
}
