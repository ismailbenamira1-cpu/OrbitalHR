import React,{useState,useEffect,useRef} from 'react';
import CompanyEnrollmentPanel from './legal/CompanyEnrollmentPanel.jsx';
import LegalAcceptancePanel from './legal/LegalAcceptancePanel.jsx';
import {supabase} from './supabaseClient.js';
import {billingEntitlement} from '../functions/_shared/billing-entitlement.js';
import {launchTrial, foundingPlan, standardPlan, launchPricing, foundingEnd} from './data/commercialLaunch.js';

const production = import.meta.env.VITE_SUPABASE_URL === 'https://icqxruzjlnykxvpgzoyh.supabase.co' &&
 window.location.origin === 'https://orbitalhr.pages.dev';
const live = production && import.meta.env.VITE_BILLING_LIVE_ENABLED === 'true';
const preview = import.meta.env.VITE_BILLING_PREVIEW_ENABLED === 'true' &&
 import.meta.env.VITE_SUPABASE_URL === 'https://clijflnmtyqjexocbjqq.supabase.co';

export default function BillingPanel({session}){
 const userId = session?.user?.id;
 if(!userId)return null;
 if(live||preview)return <React.Fragment key={userId}>
  {preview&&!live&&<CompanyEnrollmentPanel accessToken={session.access_token}/>}
  <BillingAccount session={session}/>
 </React.Fragment>;
 if(production&&supabase)return <SubscriptionStatus key={userId} userId={userId}/>;
 return null;
}

function SubscriptionStatus({userId}){
 const [status,setStatus]=useState('Checking subscription status…');
 useEffect(()=>{
  const controller=new AbortController();
  async function loadStatus(){
   try{
    const {data,error}=await supabase.from('billing_accounts')
     .select('subscription_status,trial_started_at,trial_ends_at,paid_through,billing_hold')
     .eq('user_id',userId).abortSignal(controller.signal).maybeSingle();
    if(controller.signal.aborted)return;
    if(error)throw error;
    const entitlement=billingEntitlement(data);
    setStatus(!data?'No subscription or trial':entitlement==='paid'?'Active subscription':
     entitlement==='trial'?'Free trial active':'Subscription inactive');
   }catch{
    if(!controller.signal.aborted)setStatus('Subscription status is temporarily unavailable.');
   }
  }
  loadStatus();
  return ()=>controller.abort();
 },[userId]);
 return <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Billing">
  <h2 className="text-lg font-bold text-slate-900">Subscription</h2>
  <p role="status" className="mt-2 text-sm text-slate-600">{status}</p>
  <h3 className="mt-4 font-semibold text-slate-900">Subscription plans</h3>
  <p className="mt-1 text-sm text-slate-600">At launch: {launchTrial} {launchPricing}</p>
  <p className="mt-1 text-sm text-slate-600">{foundingPlan}. {standardPlan}. Live Checkout is unavailable.</p>
 </section>;
}
function BillingAccount({session}){
 const [account,setAccount]=useState(null),[offer,setOffer]=useState(null),[accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [legalChecks,setLegalChecks]=useState(null);
 const pending=useRef(false);
 const token=session.access_token;
 const requiresLegalReview=live||import.meta.env.VITE_LEGAL_ACCEPTANCE_TEST_ENABLED==='true';
 async function call(path,body,signal){
 const res=await fetch('/api/billing/'+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body||{}),signal});
 const data=await res.json();
 if(!res.ok)throw Error(data.error||'Billing unavailable');
 return data;
 }
 useEffect(()=>{const controller=new AbortController();setAccount(null);setOffer(null);setLegalChecks(null);setAccepted(false);call('trial',{},controller.signal).then(setAccount).catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort();},[token]);
 async function action(kind){
 if(pending.current)return;pending.current=true;setBusy(true);setError('');
 try{
 if(kind==='offer'){
  setAccepted(false);
  setOffer(null);
  setLegalChecks(null);
  if(requiresLegalReview){
   const status=await call('legal-acceptance',{action:'onboarding'});
   setLegalChecks(status);
   if(!checkoutLegalReady(status,live))return;
  }
  setOffer(await call('offer'));
 } else {
 const data=await call(kind,kind==='checkout'?{plan:offer.plan,accepted:true,termsVersion:live?offer.termsVersion:import.meta.env.VITE_LEGAL_ACCEPTANCE_TEST_ENABLED==='true'?'commercial-screening-v2':'founding-12-standard-v1'}:{});
 const url=new URL(data.url);
 if(url.origin!==(kind==='checkout'?'https://checkout.stripe.com':'https://billing.stripe.com')||url.username||url.password)throw Error('Invalid billing link');
 window.location.assign(url.href);
 }
 }catch(e){setError(e.message);}finally{pending.current=false;setBusy(false);}
 }
 const days=account?Math.max(0,Math.ceil((Date.parse(account.trial_ends_at)-Date.now())/86400000)):0;
 return <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Billing preview">
 <p className="text-xs font-semibold uppercase text-indigo-700">{live?'Billing':'Billing · Test preview'}</p>
 <h2 className="mt-1 text-lg font-bold text-slate-900">{!account||account.subscription_status===null?'Subscription':account.entitlement==='trial'?'Free trial — '+days+' days remaining':account.entitlement==='paid'?'Active subscription':'Subscription inactive'}</h2>
 <p className="mt-2 text-sm text-slate-600">10-day free trial. No card required or automatic conversion. Monthly subscription in CAD; cancel before renewal.</p>
 {!live&&<LegalAcceptancePanel key={token} accessToken={token}/>}
 {(account?.subscription_status==='none'||live&&account?.subscription_status==='canceled')&&<button disabled={busy} onClick={()=>action('offer')} className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">View subscription offer</button>}
 {legalChecks&&<CheckoutLegalChecks status={legalChecks} live={live}/>}
 {offer?.plan==='waitlist'&&<p className="mt-3 text-sm">Founding offers are temporarily reserved. Please check again later.</p>}
 {['founding','standard'].includes(offer?.plan)&&<div className="mt-3 space-y-3 rounded-lg border p-4">
 <p className="font-semibold">{offer.plan==='founding'
   ? live?'CAD $99/month for up to 12 billing cycles':'CAD $99/month for the first 12 paid months, then CAD $149/month'
   : 'CAD $149/month'}</p>
 {live&&offer.plan==='founding'&&<p className="text-sm text-slate-600">{foundingEnd} {offer.checkoutAvailable ? 'Stripe saves your payment method. Billing begins after setup is confirmed.' : 'Founding Checkout is currently unavailable.'}</p>}
 {live&&<p className="text-sm text-slate-600">Up to 50 employee records. No setup fee or annual commitment. Cancel before renewal; access continues through the paid period. No routine refunds for used subscription periods, except where legally required or for billing errors.</p>}
 {(!requiresLegalReview||checkoutLegalReady(legalChecks,live))&&(!live || (offer.plan === 'standard' && offer.termsVersion === 'commercial-screening-v2') ||
   (offer.plan === 'founding' && offer.termsVersion === 'commercial-founding-finite-v1' && offer.checkoutAvailable)) && <>
  <label className="flex gap-2 text-sm"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/>{live ? (offer.plan === 'founding'
   ? 'I authorize OrbitalHR to charge my saved payment method CAD $99 per month for up to 12 monthly payments, plus applicable taxes. Billing ends automatically and Standard requires a separate Checkout.'
   : 'I agree to the CAD $149 monthly subscription and the terms stated above, including any applicable taxes.')
   : 'I agree to this recurring monthly price, including the stated price transition where applicable, and understand that taxes may apply.'}</label>
  <button disabled={!accepted||busy} onClick={()=>action('checkout')} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{live?'Continue to secure Checkout':'Continue to test checkout'}</button>
 </>}
 </div>}
 {account?.subscription_status&&account.subscription_status!=='none'&&<button disabled={busy} onClick={()=>action('portal')} className="mt-3 rounded-lg border px-4 py-2 text-sm font-semibold">Manage billing</button>}
 {error&&<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
 </section>;
}

function checkoutLegalReady(status, live) {
 return status?.legalReady===true&&status.legalAccepted===true&&status.dpaExecuted===true&&
  (!live||status.operatorCleared===true);
}

function CheckoutLegalChecks({status,live}) {
 const checks=[
  ['Terms acceptance and Privacy Notice acknowledgment',status.legalAccepted],
  ['Signed Data Processing Agreement and security schedule',status.dpaExecuted],
 ];
 if(live)checks.push(['Company authorized for service',status.operatorCleared]);

 return <section aria-label="Requirements before Checkout" className="mt-3 space-y-2 rounded-lg border p-4 text-sm text-slate-700">
  <h3 className="font-semibold text-slate-900">Before Checkout</h3>
  <ul className="list-disc space-y-1 pl-4">
   {checks.map(([label,ready])=><li key={label}>{label} · {ready===true?'Verified':'Required'}</li>)}
  </ul>
  {!checkoutLegalReady(status,live)&&<p role="status">Review Legal documents and finish company setup to continue.</p>}
 </section>;
}
