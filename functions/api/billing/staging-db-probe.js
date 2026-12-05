import {apiReply,verifySameOrigin} from '../../_shared/security.js';
import {authenticatePreview} from '../../_shared/billing-preview.js';
import {withStagingScheduleDb} from '../../_shared/staging-schedule-db.js';

export async function onRequestPost({request,env}) {
  if (new URL(request.url).origin !== 'https://gate5-restricted-db-runtime.orbitalhr.pages.dev' || !verifySameOrigin(request) ||
      env.BILLING_SCHEDULE_DB_TEST_ENABLED !== 'true') return apiReply({error:'Unavailable'},404);
  let stage='configuration';
  try {
    const url='https://clijflnmtyqjexocbjqq.supabase.co';
    const config=env.BILLING_STAGING_SUPABASE_URL===url && env.SUPABASE_URL===url && env.VITE_SUPABASE_URL===url && env.BILLING_STAGING_ANON_KEY ? {url,anon:env.BILLING_STAGING_ANON_KEY} : null;
    if(!config) return apiReply({error:'Unavailable'},503);
    stage='authentication';
    const user=await authenticatePreview(request,config);
    if(!user) return apiReply({error:'Verified sign-in required'},401);
    stage='database';
    const result=await withStagingScheduleDb(env,user,async tx=>{
      const [r]=await tx`select current_user = 'orbital_schedule_caller' as caller_ok,
        current_setting('request.jwt.claim.sub',true) = ${user} as identity_ok,
        not has_column_privilege(current_user,'public.billing_accounts','stripe_customer_id','UPDATE') as direct_write_denied,
        has_function_privilege(current_user,'billing_schedule_private.caller_consent(uuid,uuid,text,text,text)','EXECUTE') as gateway_allowed`;
      return r;
    });
    if(!result || !Object.values(result).every(v=>v===true)) return apiReply({error:'Verification failed'},503);
    return apiReply({verified:true});
  } catch (error) { const allowed=['PROBE_FLAG','LIVE_FLAG','PASSWORD_MISSING','STAGING_URL','IDENTITY_FORMAT','ERR_NOT_IMPLEMENTED','ERR_INVALID_ARG_TYPE','ERR_SSL_WRONG_VERSION_NUMBER','ERR_TLS_CERT_ALTNAME_INVALID','CONNECT_TIMEOUT','CONNECTION_CLOSED','CONNECTION_ENDED','ECONNREFUSED','ENOTFOUND','ETIMEDOUT','28P01','42501','28000','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','ERR_TLS_CERT_ALTNAME_INVALID']; const code=allowed.includes(error?.code)?error.code:'UNCLASSIFIED'; return apiReply({error:'Verification unavailable',stage,code},503); }
}
