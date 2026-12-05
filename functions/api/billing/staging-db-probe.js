import {apiReply,verifySameOrigin} from '../../_shared/security.js';
import {authenticatePreview} from '../../_shared/billing-preview.js';
export async function onRequestPost({request,env}) {
 const url='https://clijflnmtyqjexocbjqq.supabase.co';
 if(new URL(request.url).origin!=='https://gate5-restricted-db-runtime.orbitalhr.pages.dev'||!verifySameOrigin(request)||env.BILLING_SCHEDULE_DB_TEST_ENABLED!=='true')return apiReply({error:'Unavailable'},404);
 if(env.BILLING_LIVE_CHECKOUT_ENABLED!=='false'||env.BILLING_STAGING_SUPABASE_URL!==url||env.SUPABASE_URL!==url||!env.BILLING_STAGING_ANON_KEY)return apiReply({error:'Configuration unavailable'},503);
 try{
 const user=await authenticatePreview(request,{url,anon:env.BILLING_STAGING_ANON_KEY});
 if(!user)return apiReply({error:'Verified sign-in required'},401);
 const response=await fetch(url+'/functions/v1/orbital-schedule-db-probe',{method:'POST',headers:{Authorization:request.headers.get('Authorization'),apikey:env.BILLING_STAGING_ANON_KEY},signal:AbortSignal.timeout(30000)});
 const body=await response.json();
 if(response.ok&&body.verified===true&&body.independentConnections===true&&body.contentionRejected===true&&body.lockReleased===true)return apiReply({verified:true,independentConnections:true,contentionRejected:true,lockReleased:true},200);
 const allowed=['Restricted credential not configured','Verification failed','Verification unavailable','Wrong project','Verified sign-in required','Unavailable'];
 return apiReply({error:allowed.includes(body.error)?body.error:'Edge verification unavailable',upstream_status:response.status},503);
 }catch{return apiReply({error:'Edge request unavailable'},503);}
}
