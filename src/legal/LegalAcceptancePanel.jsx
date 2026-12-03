import React,{useEffect,useState} from 'react';
import LegalAcceptanceControls from './LegalAcceptanceControls.jsx';
export default function LegalAcceptancePanel({accessToken}){
 const [release,setRelease]=useState(null),[accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const production=import.meta.env.VITE_LEGAL_ACCEPTANCE_PRODUCTION_ENABLED==='true'&&import.meta.env.VITE_SUPABASE_URL==='https://icqxruzjlnykxvpgzoyh.supabase.co'&&window.location.origin==='https://orbitalhr.pages.dev';
 const enabled=production||(import.meta.env.VITE_BILLING_PREVIEW_ENABLED==='true'&&import.meta.env.VITE_SUPABASE_URL==='https://clijflnmtyqjexocbjqq.supabase.co'&&window.location.origin==='https://gate5-transactional-checkout.orbitalhr.pages.dev')||import.meta.env.VITE_LEGAL_ACCEPTANCE_TEST_ENABLED==='true'&&window.location.origin==='https://gate5-billing-foundation.orbitalhr.pages.dev';
 async function call(body,signal){
  const res=await fetch('/api/billing/legal-acceptance',{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  const data=await res.json();
  if(!res.ok)throw Error(data.diagnostic||data.error||'Legal acceptance unavailable');
  return data;
 }
 useEffect(()=>{
  setRelease(null);setAccepted(false);setError('');setBusy(false);
  if(!enabled||!accessToken)return;
  const controller=new AbortController();
  (async()=>{
   try{
    const data=await call({action:'release'},controller.signal);
    if(!data.release)throw Error('No verified release');
    const status=await call({action:'status'},controller.signal);
    if(!controller.signal.aborted){setRelease(data.release);setAccepted(status.accepted===true);}
   }catch(e){if(!controller.signal.aborted)setError('Legal documents temporarily unavailable. '+e.message);}
  })();
  return ()=>controller.abort();
 },[enabled,accessToken]);
 if(!enabled||!accessToken)return null;
 async function accept(body){
  setBusy(true);setError('');
  try{const result=await call(body);if(result.accepted!==true)throw Error();setAccepted(true);}
  catch{setError('Acceptance could not be recorded. Refresh and try again.');}
  finally{setBusy(false);}
 }
 return <section className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Legal documents</h2>{!release&&!error&&<p>Checking legal documents…</p>}{error&&<p role="alert">{error}</p>}{release&&(accepted?<p role="status">Legal acceptance recorded.</p>:<LegalAcceptanceControls release={release} onAccept={accept} busy={busy}/>)}</section>;
}
