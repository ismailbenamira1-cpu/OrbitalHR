import {discoverClosedSchedule} from './sandbox-schedule-discovery.js';
import {recoverClosedSchedule} from './sandbox-schedule-recovery.js';
// Dormant worker; task identity comes exclusively from trusted storage.
export async function processScheduleClosure({attemptId,loadTask,transport,enabled=false,liveCheckoutEnabled=true}){
 if(enabled!==true||liveCheckoutEnabled!==false)throw Error('Closure worker disabled');
 const task=await loadTask(attemptId);
 if(task?.attemptId!==attemptId||task.closed!==true)throw Error('Verified closure task required');
 const options={task,transport,enabled,liveCheckoutEnabled};
 const scheduleId=task.scheduleId||await discoverClosedSchedule(options);
 return recoverClosedSchedule({...options,task:{...task,scheduleId}});
}
