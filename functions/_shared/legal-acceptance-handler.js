import {apiReply,readLimitedJson} from './security.js';
import {previewConfig,authenticatePreview} from './billing-preview.js';

export async function handleLegalAcceptance(request,env,fetcher=fetch){
 try{
  const config=previewConfig(env,request);
  if(!config||env.LEGAL_ACCEPTANCE_TEST_ENABLED!=='true'||new URL(request.url).origin==='https://orbitalhr.pages.dev')return apiReply({error:'Legal acceptance unavailable'},503);
  const user=await authenticatePreview(request,config,fetcher);
  if(!user)return apiReply({error:'Verified sign-in required'},401);
  const parsed=await readLimitedJson(request,2048);
  if(parsed.error)return parsed.error;
  const b=parsed.body;
  if(!b||typeof b!=='object'||Array.isArray(b))return apiReply({error:'Invalid request'},400);
  let name,args;
  if(b.action==='status'){
   name='has_current_legal_acceptance';args={p_user:user};
  }else if(b.action==='accept'&&typeof b.release==='string'&&/^[a-zA-Z0-9._-]{1,100}$/.test(b.release)&&typeof b.termsSha==='string'&&/^[a-f0-9]{64}$/.test(b.termsSha)&&typeof b.privacySha==='string'&&/^[a-f0-9]{64}$/.test(b.privacySha)&&b.termsAccepted===true&&b.privacyAcknowledged===true){
   name='record_legal_acceptance';args={p_user:user,p_release:b.release,p_terms_sha:b.termsSha,p_privacy_sha:b.privacySha,p_terms:true,p_privacy:true};
  }else return apiReply({error:'Invalid legal acceptance'},400);
  const response=await fetcher(config.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:config.service,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(7500)});
  if(!response.ok)throw Error('Legal database unavailable');
  const accepted=await response.json();
  if(typeof accepted!=='boolean')throw Error('Invalid legal response');
  if(b.action==='accept'&&!accepted)return apiReply({error:'Approved release or verified company required'},409);
  return apiReply({accepted});
 }catch{return apiReply({error:'Legal acceptance temporarily unavailable'},503);}
}
