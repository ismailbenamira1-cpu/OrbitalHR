import {discoverClosedSchedule} from './sandbox-schedule-discovery.js';
import {recoverClosedSchedule} from './sandbox-schedule-recovery.js';
// Dormant worker; task identity comes exclusively from trusted storage.
export async function processScheduleClosure({attemptId,loadTask,recordReceipt,transport,enabled=false,liveCheckoutEnabled=true}){
 if(enabled!==true||liveCheckoutEnabled!==false)throw Error('Closure worker disabled');
 if(typeof recordReceipt!=='function')throw Error('Receipt recorder required');
 const task=await loadTask(attemptId);
 if(task?.attemptId!==attemptId||task.closed!==true)throw Error('Verified closure task required');
 const options={task,transport,enabled,liveCheckoutEnabled};
 const scheduleId=task.scheduleId||await discoverClosedSchedule(options);
 const result=await recoverClosedSchedule({...options,task:{...task,scheduleId}});
 if(await recordReceipt({attemptId,scheduleId:result.scheduleId})!==true)throw Error('Cancellation receipt requires reconciliation');
 return result;
}
