import {reconcileClosedCheckout} from './closed-checkout-reconciliation.js';
// Internal helper only; no public route. Database adapter must read persisted bindings
// and atomically compare the task and binding before recording a result.
export async function processClosureTask(attemptId,env,store,fetcher=fetch) {
 if(env.BILLING_STAGING_SUPABASE_URL!=='https://clijflnmtyqjexocbjqq.supabase.co'||env.CLOSURE_RECONCILIATION_TEST_ENABLED!=='true'||!/^sk_test_/.test(env.STRIPE_SECRET_KEY||'')||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(attemptId||''))throw Error('Closure processing unavailable');
 const task=await store.load(attemptId);
 if(!task||task.attemptId!==attemptId||task.closed!==true)throw Error('Closure task unavailable');
 if(task.status==='expired-unpaid'||task.status==='payment-review-required')return task.status;
 if(task.status!=='unresolved')throw Error('Unexpected task status');
 if(!task.sessionId||!task.customerId)return 'unresolved';
 const result=await reconcileClosedCheckout(task,env.STRIPE_SECRET_KEY,fetcher);
 if(result==='unresolved')return result;
 if(await store.compareAndRecord(task,result)!==true)throw Error('Closure task changed; review required');
 return result;
}
