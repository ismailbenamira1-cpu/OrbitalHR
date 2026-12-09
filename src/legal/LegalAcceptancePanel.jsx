import React,{useEffect,useState} from 'react';
import LegalAcceptanceControls from './LegalAcceptanceControls.jsx';
import LegalDocumentLinks from './LegalDocumentLinks.jsx';
export default function LegalAcceptancePanel({accessToken}){
 const [release,setRelease]=useState(null),[accepted,setAccepted]=useState(false),[canAccept,setCanAccept]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 // The production API verifies eligibility and the release before enabling acceptance.
 const production=window.location.origin==='https://orbitalhr.pages.dev';
 const enabled=production||import.meta.env.VITE_LEGAL_ACCEPTANCE_TEST_ENABLED==='true'&&
  import.meta.env.VITE_SUPABASE_URL==='https://clijflnmtyqjexocbjqq.supabase.co';
 async function call(body,signal){
  const res=await fetch('/api/billing/legal-acceptance',{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  const data=await res.json();
  if(!res.ok){
   const failure=Error(data.diagnostic||data.error||'Legal acceptance unavailable');
   failure.status=res.status;
   throw failure;
  }
  return data;
 }
 useEffect(()=>{
  setRelease(null);setAccepted(false);setCanAccept(false);setError('');setBusy(false);
  if(!enabled||!accessToken)return;
  const controller=new AbortController();
  (async()=>{
   try{
    const data=await call({action:'release'},controller.signal);
    if(!data.release)throw Error('No verified release');
    const status=await call({action:'status'},controller.signal);
    if(!controller.signal.aborted){setRelease(data.release);setAccepted(status.accepted===true);setCanAccept(status.canAccept!==false);}
   }catch(e){if(!controller.signal.aborted)setError('Legal documents temporarily unavailable. '+e.message);}
  })();
  return ()=>controller.abort();
 },[enabled,accessToken]);
 if(!enabled||!accessToken)return null;
 async function accept(body){
  setBusy(true);setError('');
  try{const result=await call(body);if(result.accepted!==true)throw Error();setAccepted(true);}
  catch(e){
   if(e.status===401)setError('Your verified sign-in is no longer available. Sign in again to continue.');
   else if(e.status===409)setError(e.message);
   else setError('Legal acceptance is temporarily unavailable. Try again later.');
  }
  finally{setBusy(false);}
 }
 return <section className="space-y-2 rounded-xl border bg-white p-4">
  <h2 className="font-semibold">Legal documents</h2>
  {!release&&!error&&<p>Checking legal documents…</p>}
  {error&&<p role="alert">{error}</p>}
  {release&&accepted&&<>
   <p role="status">Legal acceptance recorded.</p>
   <LegalDocumentLinks release={release}/>
  </>}
  {release&&!accepted&&(canAccept
   ? <LegalAcceptanceControls release={release} onAccept={accept} busy={busy}/>
   : <>
    <LegalDocumentLinks release={release}/>
    <p role="status">Only a verified company owner can record legal acceptance. Complete company setup if your company verification is pending.</p>
   </>)}
 </section>;
}
