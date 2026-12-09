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
export function billingServiceHeaders(config) {
  const key = config.service.trim();
  const staging = config.url === 'https://clijflnmtyqjexocbjqq.supabase.co';
  const legacyJwt = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key);
  return { apikey: key, ...(staging && legacyJwt ? { Authorization: 'Bearer ' + key } : {}) };
}
export async function activateTrial(config, userId, fetcher = fetch) {
  const headers = { ...billingServiceHeaders(config), 'Content-Type': 'application/json' };
  const base = config.url + '/rest/v1/billing_accounts';
  const insert = await fetcher(base + '?on_conflict=user_id', { method:'POST', headers:{...headers, Prefer:'resolution=ignore-duplicates,return=minimal'}, body:JSON.stringify({user_id:userId}), signal:AbortSignal.timeout(7500) });
  if (!insert.ok) throw Error('activation failed');
  const account = await readBillingAccount(config,userId,fetcher);
  if (!account) throw Error('account missing');
  return account;
}

export async function readBillingAccount(config,userId,fetcher) {
  const headers = billingServiceHeaders(config);
  const base = config.url + '/rest/v1/billing_accounts';
  const res = await fetcher(base + '?user_id=eq.' + encodeURIComponent(userId) + '&select=trial_started_at,trial_ends_at,subscription_status,paid_through,billing_hold', {headers, signal:AbortSignal.timeout(7500)});
  if (!res.ok) throw Error('lookup failed');
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length > 1) throw Error('account lookup failed');
  if (!rows.length) return null;
  return {...rows[0], entitlement:billingEntitlement(rows[0])};
}
export async function handleTrial(request, env, fetcher = fetch) {
  try {
    const config = new URL(request.url).origin === 'https://orbitalhr.pages.dev' ? productionBillingConfig(env,request) : previewConfig(env,request);
    if (!config) {
      if (new URL(request.url).origin === 'https://gate5-restricted-db-runtime.orbitalhr.pages.dev') {
        const staging = 'https://clijflnmtyqjexocbjqq.supabase.co';
        const missing = [
          [env.BILLING_PREVIEW_ENABLED === 'true', 'preview flag'],
          [env.BILLING_PREVIEW_ORIGIN === new URL(request.url).origin, 'preview origin'],
          [verifySameOrigin(request), 'request origin'],
          [env.BILLING_STAGING_SUPABASE_URL === staging, 'billing database URL'],
          [env.SUPABASE_URL === staging, 'server database URL'],
          [env.VITE_SUPABASE_URL === staging, 'frontend database URL'],
          [Boolean(env.BILLING_STAGING_ANON_KEY), 'billing anonymous key binding'],
          [Boolean(env.BILLING_STAGING_SERVICE_ROLE_KEY), 'billing service key binding']
        ].filter(([valid]) => !valid).map(([, label]) => label);
        return apiReply({error:'Billing preview unavailable (' + missing.join(', ') + ')'},503);
      }
      return apiReply({error:'Billing preview unavailable'},503);
    }
    const id = await authenticatePreview(request,config,fetcher);
    if (!id) return apiReply({error:'Verified sign-in required'},401);
    if (new URL(request.url).origin === 'https://orbitalhr.pages.dev') {
      const res=await fetcher(config.url+'/rest/v1/rpc/is_verified_billing_owner',{method:'POST',headers:{...billingServiceHeaders(config),'Content-Type':'application/json'},body:JSON.stringify({p_user:id}),signal:AbortSignal.timeout(7500)});
      if(!res.ok)return apiReply({error:'Company verification unavailable'},503);
      if(await res.json()!==true)return apiReply({error:'Company verification required'},403);
    }
    if (new URL(request.url).origin === 'https://gate5-restricted-db-runtime.orbitalhr.pages.dev') {
      const fixture = await fetcher(config.url+'/rest/v1/rpc/is_company_rehearsal_user',{
       method:'POST',headers:{...billingServiceHeaders(config),'Content-Type':'application/json'},
       body:JSON.stringify({p_user:id}),signal:AbortSignal.timeout(7500),
      });
      if(!fixture.ok)throw Error('Staging trial eligibility unavailable');
      if(await fixture.json()===true){
       return apiReply(await readBillingAccount(config,id,fetcher)??{subscription_status:null,entitlement:null});
      }
    }
    return apiReply(await activateTrial(config,id,fetcher));
  } catch { return apiReply({error:'Billing temporarily unavailable'},503); }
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
