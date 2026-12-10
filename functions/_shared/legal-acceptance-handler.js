import {publishedCommercialLegal} from './published-commercial-legal.js';
import {apiReply,getInternalPilotStatus,hasCompanyServiceAccess,readLimitedJson,verifySameOrigin} from './security.js';
import {previewConfig,authenticatePreview} from './billing-preview.js';

const productionLegalRelease = {
  id: 'commercial-2026-12-07-v3',
  termsSha: 'f80bddf3d375b3341a42916c9059aaa6d637d04525dec19f9364223107d318fe',
  privacySha: '6bf726797950118be797a43c6cd66f1321610c8c8c626a5e1ca13577d3cf808b',
};

export async function handleLegalAcceptance(request,env,fetcher=fetch){
 try{
  const live=new URL(request.url).origin==='https://orbitalhr.pages.dev';
  const config=live?legalProductionConfig(env,request):previewConfig(env,request);
  if(!config||(live?env.LEGAL_ACCEPTANCE_PRODUCTION_ENABLED!=='true':env.LEGAL_ACCEPTANCE_TEST_ENABLED!=='true'))return apiReply({error:'Legal acceptance unavailable'},503);
  const user=await authenticatePreview(request,config,fetcher);
  if(!user)return apiReply({error:'Verified sign-in required'},401);
  const parsed=await readLimitedJson(request,2048);
  if(parsed.error)return parsed.error;
  const b=parsed.body;
  if(!b||typeof b!=='object'||Array.isArray(b))return apiReply({error:'Invalid request'},400);
  if(b.action==='release')return apiReply({release:await currentRelease(config,env,request,fetcher)});
  if(b.action==='onboarding'){
   if(live){
    const status=await getInternalPilotStatus(config.url,config.anon,request.headers.get('authorization'),fetcher);
    if(status!=='standard'){
     return apiReply({internalPilotStatus:status,legalReady:status==='active'});
    }
   }
   const checks=await Promise.all(['has_current_legal_acceptance','has_current_dpa_execution',...(live?['has_operator_clearance']:[])].map(async name=>{
    const res=await fetcher(config.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:config.service,'Content-Type':'application/json'},body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500)});
    if(!res.ok)throw Error('Onboarding verification unavailable');
    const value=await res.json();
    if(typeof value!=='boolean')throw Error('Invalid onboarding response');
    return value;
   }));
   const legalReady = checks.every(v=>v===true);
   const billingReady = live && legalReady && env.COMPANY_SELF_SERVICE_ENABLED === 'true'
     ? await hasCompanyServiceAccess(config.url,config.anon,request.headers.get('authorization'),fetcher) : undefined;
   return apiReply({legalAccepted:checks[0],dpaExecuted:checks[1],...(live?{operatorCleared:checks[2]}:{}),legalReady,billingReady});
  }
  let name,args;
  if(b.action==='status'){
   name='has_current_legal_acceptance';args={p_user:user};
  }else if(b.action==='accept'&&typeof b.release==='string'&&/^[a-zA-Z0-9._-]{1,100}$/.test(b.release)&&typeof b.termsSha==='string'&&/^[a-f0-9]{64}$/.test(b.termsSha)&&typeof b.privacySha==='string'&&/^[a-f0-9]{64}$/.test(b.privacySha)&&b.termsAccepted===true&&b.privacyAcknowledged===true){
   const release=await currentRelease(config,env,request,fetcher);
   if(!release||release.id!==b.release||release.termsSha!==b.termsSha||release.privacySha!==b.privacySha)return apiReply({error:'Approved published release required'},409);
   name='record_legal_acceptance';args={p_user:user,p_release:b.release,p_terms_sha:b.termsSha,p_privacy_sha:b.privacySha,p_terms:true,p_privacy:true};
  }else return apiReply({error:'Invalid legal acceptance'},400);
  const response=await fetcher(config.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:config.service,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(7500)});
  if(!response.ok)throw Error('Legal database unavailable');
  const accepted=await response.json();
  if(typeof accepted!=='boolean')throw Error('Invalid legal response');
  if(live&&!accepted) {
   const verification=await fetcher(config.url+'/rest/v1/rpc/is_verified_billing_owner',{method:'POST',headers:{apikey:config.service,'Content-Type':'application/json'},body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500)});
   if(!verification.ok)throw Error('Company verification unavailable');
   const canAccept=await verification.json();
   if(typeof canAccept!=='boolean')throw Error('Company verification unavailable');
   if(b.action==='status')return apiReply({accepted:false,canAccept});
   if(!canAccept)return apiReply({error:'Only a verified company owner can record legal acceptance.'},409);
  }
  if(b.action==='accept'&&!accepted)return apiReply({error:'The legal documents could not be verified. Refresh and review the current documents before trying again.'},409);
  return apiReply({accepted});
 }catch(e){const allowed=['Closure verification unavailable','Invalid closure response','Release lookup unavailable','Published manifest mismatch','Invalid release response','Invalid effective date','Published assets unavailable','Published document unavailable','Document too large','Published document fingerprint mismatch','Legal database unavailable','Invalid legal response','Company verification unavailable'];return apiReply({error:'Legal acceptance temporarily unavailable',diagnostic:allowed.includes(e?.message)?e.message:'Legal verification failed'},503);}
}

export async function currentRelease(config,env,request,fetcher){
   const res=await fetcher(config.url+'/rest/v1/legal_releases?select=release_id,terms_sha256,privacy_sha256,effective_at&approved=eq.true&limit=2',{headers:{apikey:config.service},signal:AbortSignal.timeout(7500)});
   if(!res.ok)throw Error('Release lookup unavailable');
   const rows=await res.json();
   if(!Array.isArray(rows)||rows.length>1)throw Error('Invalid release response');
   if(rows.length===0)return null;
   const r=rows[0];
   if(!r||!Number.isFinite(Date.parse(r.effective_at)))throw Error('Invalid effective date');
   if(Date.parse(r.effective_at)>Date.now())return null;
   // Both versions are available during the production registry switch.
   const production = new URL(request.url).origin === 'https://orbitalhr.pages.dev';
   let manifest;
   if (production && r.release_id === productionLegalRelease.id) manifest = productionLegalRelease;
   else if (production && r.release_id === publishedCommercialLegal.releaseId) {
    manifest = {...publishedCommercialLegal,id:publishedCommercialLegal.releaseId};
   } else manifest = JSON.parse(env.LEGAL_PUBLISHED_SNAPSHOT_JSON || 'null');
   if(!manifest||manifest.id!==r.release_id||manifest.termsSha!==r.terms_sha256||manifest.privacySha!==r.privacy_sha256||! /^[a-zA-Z0-9._-]{1,100}$/.test(r.release_id)||! /^[a-f0-9]{64}$/.test(r.terms_sha256)||! /^[a-f0-9]{64}$/.test(r.privacy_sha256))throw Error('Published manifest mismatch');
   const root='/legal/releases/'+encodeURIComponent(r.release_id)+'/';
   for(const [file,expected] of [['terms.html',r.terms_sha256],['privacy.html',r.privacy_sha256]]){
    if(!env.ASSETS?.fetch)throw Error('Published assets unavailable');
    const asset=await env.ASSETS.fetch(new Request(new URL(root+file.replace(/\.html$/,''),request.url)));
    if(!asset.ok||!asset.headers.get('content-type')?.includes('text/html'))throw Error('Published document unavailable');
    const bytes=await asset.arrayBuffer();
    if(bytes.byteLength>524288)throw Error('Document too large');
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(digest!==expected)throw Error('Published document fingerprint mismatch');
   }
   return {approved:true,id:r.release_id,termsSha:r.terms_sha256,privacySha:r.privacy_sha256,termsUrl:root+'terms.html',privacyUrl:root+'privacy.html'};
  }

export function legalProductionConfig(env,request){
 const url='https://icqxruzjlnykxvpgzoyh.supabase.co';
 if(!verifySameOrigin(request)||env.SUPABASE_URL!==url||env.VITE_SUPABASE_URL!==url||env.BILLING_PRODUCTION_SUPABASE_URL!==url||!env.BILLING_PRODUCTION_ANON_KEY||!env.BILLING_PRODUCTION_SERVICE_ROLE_KEY)return null;
 return {url,anon:env.BILLING_PRODUCTION_ANON_KEY,service:env.BILLING_PRODUCTION_SERVICE_ROLE_KEY};
}
