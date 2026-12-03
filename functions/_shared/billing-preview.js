import { apiReply, verifySameOrigin } from './security.js';
import { billingEntitlement } from './billing-entitlement.js';

export function previewConfig(env, request) {
  if (env.BILLING_PREVIEW_ENABLED !== 'true' || !env.BILLING_PREVIEW_ORIGIN || new URL(request.url).origin !== env.BILLING_PREVIEW_ORIGIN || !verifySameOrigin(request)) return null;
  const url = env.BILLING_STAGING_SUPABASE_URL;
  if (url !== 'https://clijflnmtyqjexocbjqq.supabase.co' || env.SUPABASE_URL !== url || env.VITE_SUPABASE_URL !== url) return null;
  if (!env.BILLING_STAGING_ANON_KEY || !env.BILLING_STAGING_SERVICE_ROLE_KEY) return null;
  return { url, anon: env.BILLING_STAGING_ANON_KEY, service: env.BILLING_STAGING_SERVICE_ROLE_KEY };
}
export async function authenticatePreview(request, config, fetcher = fetch) {
  const bearer = request.headers.get('authorization') || '';
  if (!/^Bearer [A-Za-z0-9._~-]{1,8192}$/.test(bearer)) return null;
  const res = await fetcher(config.url + '/auth/v1/user', { headers: { apikey: config.anon, Authorization: bearer }, signal: AbortSignal.timeout(7500) });
  if (!res.ok) return null;
  const user = await res.json();
  if (!(user.aud === 'authenticated' && user.email_confirmed_at && /^[0-9a-f-]{36}$/i.test(user.id || ''))) return null;
  const closure = await fetcher(config.url + '/rest/v1/manual_account_closures?select=user_id&user_id=eq.' + encodeURIComponent(user.id), {headers:{apikey:config.anon,Authorization:bearer},signal:AbortSignal.timeout(7500)});
  if (!closure.ok) throw Error('Closure verification unavailable');
  const markers = await closure.json();
  if (!Array.isArray(markers)) throw Error('Invalid closure response');
  return markers.length === 0 ? user.id : null;
}
export async function activateTrial(config, userId, fetcher = fetch) {
  const headers = { apikey: config.service, 'Content-Type': 'application/json' };
  // Legacy JWT keys require explicit bearer authorization for the REST role.
  if(config.url==='https://clijflnmtyqjexocbjqq.supabase.co' && /^eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(config.service)) headers.Authorization='Bearer '+config.service;
  const base = config.url + '/rest/v1/billing_accounts';
  const insert = await fetcher(base + '?on_conflict=user_id', { method:'POST', headers:{...headers, Prefer:'resolution=ignore-duplicates,return=minimal'}, body:JSON.stringify({user_id:userId}), signal:AbortSignal.timeout(7500) });
  if (!insert.ok) throw Error('T04-'+insert.status);
  const res = await fetcher(base + '?user_id=eq.' + encodeURIComponent(userId) + '&select=trial_started_at,trial_ends_at,subscription_status,paid_through,billing_hold', {headers, signal:AbortSignal.timeout(7500)});
  if (!res.ok) throw Error('T05-'+res.status);
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length !== 1) throw Error('T06');
  return {...rows[0], entitlement:billingEntitlement(rows[0])};
}
// Fixed diagnostic codes only; never return environment values or credentials.
function previewFailure(request,env) {
  if(new URL(request.url).origin!=='https://gate5-transactional-checkout.orbitalhr.pages.dev') return 'Billing preview unavailable';
  const expected='https://clijflnmtyqjexocbjqq.supabase.co';
  const code=env.BILLING_PREVIEW_ENABLED!=='true'?'P01':
    env.BILLING_PREVIEW_ORIGIN!==new URL(request.url).origin?'P02':
    !verifySameOrigin(request)?'P03':
    env.BILLING_STAGING_SUPABASE_URL!==expected?'P04':
    env.SUPABASE_URL!==expected?'P05':
    env.VITE_SUPABASE_URL!==expected?'P06':
    !env.BILLING_STAGING_ANON_KEY?'P07':
    !env.BILLING_STAGING_SERVICE_ROLE_KEY?'P08':'P00';
  return 'Billing preview unavailable [G5-'+code+']';
}
export async function handleTrial(request, env, fetcher = fetch) {
  let stage='T01';
  try {
    const config = new URL(request.url).origin === 'https://orbitalhr.pages.dev' ? productionBillingConfig(env,request) : previewConfig(env,request);
    if (!config) return apiReply({error:previewFailure(request,env)},503);
    stage='T02';
    const id = await authenticatePreview(request,config,fetcher);
    if (!id) return apiReply({error:'Verified sign-in required'},401);
    if (new URL(request.url).origin === 'https://orbitalhr.pages.dev') {
      const res=await fetcher(config.url+'/rest/v1/rpc/is_verified_billing_owner',{method:'POST',headers:{apikey:config.service,'Content-Type':'application/json'},body:JSON.stringify({p_user:id}),signal:AbortSignal.timeout(7500)});
      if(!res.ok)return apiReply({error:'Company verification unavailable'},503);
      if(await res.json()!==true)return apiReply({error:'Company verification required'},403);
    }
    stage='T03';
    return apiReply(await activateTrial(config,id,fetcher));
  } catch (error) { if(stage==='T03' && /^T(?:04|05)-[1-5][0-9]{2}$|^T06$/.test(error?.message||'')) stage=error.message; return apiReply({error:new URL(request.url).origin==='https://gate5-transactional-checkout.orbitalhr.pages.dev'?'Billing temporarily unavailable [G5-'+stage+']':'Billing temporarily unavailable'},503); }
}

// Production is opt-in and must never use the staging database.
export function productionBillingConfig(env,request) {
 const origin='https://orbitalhr.pages.dev';
 if(env.BILLING_LIVE_ENABLED!=='true'||new URL(request.url).origin!==origin||!verifySameOrigin(request))return null;
 const url=env.BILLING_PRODUCTION_SUPABASE_URL;
 if(url!=='https://icqxruzjlnykxvpgzoyh.supabase.co'||env.SUPABASE_URL!==url||env.VITE_SUPABASE_URL!==url)return null;
 if(!env.BILLING_PRODUCTION_ANON_KEY||!env.BILLING_PRODUCTION_SERVICE_ROLE_KEY)return null;
 return {url,anon:env.BILLING_PRODUCTION_ANON_KEY,service:env.BILLING_PRODUCTION_SERVICE_ROLE_KEY};
}
