import {apiReply,verifySameOrigin} from '../../_shared/security.js';
import {authenticatePreview} from '../../_shared/billing-preview.js';
import {withStagingScheduleDb} from '../../_shared/staging-schedule-db.js';

export async function onRequestPost({request,env}) {
  if (new URL(request.url).origin !== 'https://gate5-restricted-db-runtime.orbitalhr.pages.dev' || !verifySameOrigin(request) ||
      env.BILLING_SCHEDULE_DB_TEST_ENABLED !== 'true') return apiReply({error:'Unavailable'},404);
  try {
    const url='https://clijflnmtyqjexocbjqq.supabase.co';
    const config=env.BILLING_STAGING_SUPABASE_URL===url && env.SUPABASE_URL===url && env.VITE_SUPABASE_URL===url && env.BILLING_STAGING_ANON_KEY ? {url,anon:env.BILLING_STAGING_ANON_KEY} : null;
    if(!config) return apiReply({error:'Unavailable'},503);
    const user=await authenticatePreview(request,config);
    if(!user) return apiReply({error:'Verified sign-in required'},401);
    const result=await withStagingScheduleDb(env,user,async tx=>{
      const [r]=await tx`select current_user = 'orbital_schedule_caller' as caller_ok,
        current_setting('request.jwt.claim.sub',true) = ${user} as identity_ok,
        not has_column_privilege(current_user,'public.billing_accounts','stripe_customer_id','UPDATE') as direct_write_denied,
        has_function_privilege(current_user,'billing_schedule_private.caller_consent(uuid,uuid,text,text,text)','EXECUTE') as gateway_allowed`;
      return r;
    });
    if(!result || !Object.values(result).every(v=>v===true)) return apiReply({error:'Verification failed'},503);
    return apiReply({verified:true});
  } catch { return apiReply({error:'Verification unavailable'},503); }
}
