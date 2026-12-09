import React,{useState,useEffect,useRef} from 'react';
import CompanyEnrollmentPanel from './legal/CompanyEnrollmentPanel.jsx';
import LegalAcceptancePanel from './legal/LegalAcceptancePanel.jsx';
const live=import.meta.env.VITE_BILLING_LIVE_ENABLED==='true'&&import.meta.env.VITE_SUPABASE_URL==='https://icqxruzjlnykxvpgzoyh.supabase.co'&&window.location.origin==='https://orbitalhr.pages.dev';
const enabled=live||import.meta.env.VITE_BILLING_PREVIEW_ENABLED==='true'&&import.meta.env.VITE_SUPABASE_URL==='https://clijflnmtyqjexocbjqq.supabase.co';
export default function BillingPanel({session}){
 if(!enabled||!session?.user?.id)return null;
 return <React.Fragment key={session.user.id}>
  {window.location.origin==='https://gate5-restricted-db-runtime.orbitalhr.pages.dev'&&
   <CompanyEnrollmentPanel accessToken={session.access_token}/>}
  <BillingAccount session={session}/>
 </React.Fragment>;
}
function BillingAccount({session}){
 const [account,setAccount]=useState(null),[offer,setOffer]=useState(null),[accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [checkoutLink,setCheckoutLink]=useState(null);
 const [setupStatus,setSetupStatus]=useState(null);
 const [scheduleAttempt,setScheduleAttempt]=useState(null);
 const pending=useRef(false);
 const token=session.access_token;
 async function call(path,body,signal){
 const res=await fetch('/api/billing/'+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body||{}),signal});
 const data=await res.json();
 if(!res.ok)throw Error(data.error||'Billing unavailable');
 return data;
 }
 useEffect(()=>{const controller=new AbortController();setAccount(null);setOffer(null);setAccepted(false);setCheckoutLink(null);setScheduleAttempt(null);call('trial',{},controller.signal).then(setAccount).catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort();},[token]);
 useEffect(()=>{
  if(window.location.origin!=='https://gate5-restricted-db-runtime.orbitalhr.pages.dev')return;
  const sessionId=new URLSearchParams(window.location.search).get('setup_session');
  if(!sessionId)return;
  const controller=new AbortController();
  setSetupStatus('Verifying your sandbox card setup…');
  call('setup-complete',{setupSessionId:sessionId},controller.signal).then(result=>{
   if(controller.signal.aborted)return;
   setSetupStatus(result.verified===true?'Sandbox card setup verified.':'Sandbox card setup could not be verified.');
   if(result.verified===true)setScheduleAttempt(result.attemptId??null);
  }).catch(e=>{if(!controller.signal.aborted)setSetupStatus(e.message);});
  return()=>controller.abort();
 },[token]);
 async function action(kind){
 if(pending.current)return;pending.current=true;setBusy(true);setError('');setCheckoutLink(null);
 try{
 if(kind==='offer'){setAccepted(false);setOffer(await call('offer'));}
 else if(kind==='schedule'){
  const result=await call('schedule',{attemptId:scheduleAttempt});
  if(result.scheduled!==true)throw Error('Sandbox schedule could not be confirmed');
  setScheduleAttempt(null);
  setSetupStatus('Sandbox schedule created. Paid access requires a verified invoice.');
 }
 else {
 const data=await call(kind,kind==='checkout'?{plan:offer.plan,accepted,termsVersion:offer.termsVersion,...(offer.recurringPolicy ? {recurringVersion:offer.recurringPolicy.version,priceId:offer.recurringPolicy.priceId} : {})}:{});
 if(kind==='checkout'&&offer.recurringPolicy&&data.verified===true){
  setSetupStatus('Sandbox card setup verified.');
  setScheduleAttempt(data.attemptId??null);
  return;
 }
 const url=new URL(data.url);
 if(url.origin!==(kind==='checkout'?'https://checkout.stripe.com':'https://billing.stripe.com')||url.username||url.password)throw Error('Invalid billing link');
 if(kind==='checkout'&&!live) setCheckoutLink({href:url.href,token});
 else window.location.assign(url.href);
 }
 }catch(e){setError(e.message);}finally{pending.current=false;setBusy(false);}
 }
 const days=account?Math.max(0,Math.ceil((Date.parse(account.trial_ends_at)-Date.now())/86400000)):0;
 return <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Billing preview">
 <p className="text-xs font-semibold uppercase text-indigo-700">{live?'Billing':'Billing · Test preview'}</p>
 <h2 className="mt-1 text-lg font-bold text-slate-900">{!account||account.subscription_status===null?'Subscription':account.entitlement==='trial'?'Free trial — '+days+' days remaining':account.entitlement==='paid'?'Active subscription':'Subscription inactive'}</h2>
 <p className="mt-2 text-sm text-slate-600">10-day free trial. No card required or automatic conversion. Monthly subscription in CAD; cancel before renewal.</p>
 {!live&&<LegalAcceptancePanel key={token} accessToken={token}/>}
 {account?.subscription_status==='none'&&<button disabled={busy} onClick={()=>action('offer')} className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">View subscription offer</button>}
 {offer?.plan==='waitlist'&&<p className="mt-3 text-sm">Founding offers are temporarily reserved. Please check again later.</p>}
 {['founding','standard'].includes(offer?.plan)&&<div className="mt-3 space-y-3 rounded-lg border p-4">
 <p className="font-semibold">{offer.plan==='founding'?offer.recurringPolicy?'CAD $99/month founding subscription':'CAD $99/month for the first 12 paid months, then CAD $149/month':'CAD $149/month'}</p>
 {live&&<p className="text-sm text-slate-600">Up to 50 employee records. No setup fee or annual commitment. Cancel before renewal; access continues through the paid period. No routine refunds for used subscription periods, except where legally required or for billing errors.</p>}
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={accepted} disabled={busy} onChange={e=>{setAccepted(e.target.checked);setCheckoutLink(null);}}/>{offer.recurringPolicy?.text || 'I agree to this recurring monthly price, including the stated price transition where applicable, and understand that taxes may apply.'}{live?' I also accept the subscription conditions stated above.':''}</label>
 {accepted&&checkoutLink?.token===token
  ? <a href={checkoutLink.href} target="_blank" rel="noopener noreferrer" className="inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Open Stripe test checkout (new tab)</a>
  : <button disabled={live||!accepted||busy} onClick={()=>action('checkout')} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy?'Preparing checkout…':live?'Continue to secure checkout':'Continue to test checkout'}</button>}
 </div>}
 {account?.subscription_status&&account.subscription_status!=='none'&&<button disabled={busy} onClick={()=>action('portal')} className="mt-3 rounded-lg border px-4 py-2 text-sm font-semibold">Manage billing</button>}
 {setupStatus&&<p role="status" className="mt-3 text-sm">{setupStatus}</p>}
 {scheduleAttempt&&window.location.origin==='https://gate5-restricted-db-runtime.orbitalhr.pages.dev'&&<button disabled={busy} onClick={()=>action('schedule')} className="mt-3 rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-50">Create sandbox schedule</button>}
 {error&&<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
 </section>;
}
