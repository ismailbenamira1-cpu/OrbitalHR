// Internal only; dedicated dormant login, no customer credentials.
export function closureDatabaseGateway(sql){
 async function run(fn){return sql.begin(async tx=>{
 await tx`set local role orbital_closure_executor`;
 const identity=await tx`select current_user as role,session_user as login`;
 if(identity.length!==1||identity[0].role!=='orbital_closure_executor'||identity[0].login!=='orbital_closure_server')throw Error('Closure identity rejected');
 return fn(tx);
 });}
 return Object.freeze({
 loadTask:attemptId=>run(async tx=>{const rows=await tx`select * from billing_schedule_private.load_schedule_closure_task(${attemptId}::uuid)`;if(rows.length!==1)throw Error('Closure task unavailable');const r=rows[0];return {attemptId:r.attempt_id,customerId:r.customer_id,scheduleId:r.schedule_id,closed:r.closed};}),
 recordReceipt:({attemptId,scheduleId})=>run(async tx=>{const rows=await tx`select billing_schedule_private.record_schedule_closure(${attemptId}::uuid,${scheduleId}) as ok`;return rows.length===1&&rows[0].ok===true;})
 });
}
