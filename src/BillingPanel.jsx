import React,{useState,useEffect,useRef} from 'react';
import LegalAcceptancePanel from './legal/LegalAcceptancePanel.jsx';
const live=import.meta.env.VITE_BILLING_LIVE_ENABLED==='true'&&import.meta.env.VITE_SUPABASE_URL==='https://icqxruzjlnykxvpgzoyh.supabase.co'&&window.location.origin==='https://orbitalhr.pages.dev';
const enabled=live||import.meta.env.VITE_BILLING_PREVIEW_ENABLED==='true'&&import.meta.env.VITE_SUPABASE_URL==='https://clijflnmtyqjexocbjqq.supabase.co';
export default function BillingPanel({session}){
 if(!enabled||!session?.user?.id)return null;
 return <BillingAccount key={session.user.id} session={session}/>;
}
function BillingAccount({session}){
 const [account,setAccount]=useState(null),[offer,setOffer]=useState(null),[accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const pending=useRef(false);
 const token=session.access_token;
 async function call(path,body,signal){
 const res=await fetch('/api/billing/'+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body||{}),signal});
 const data=await res.json();
 if(!res.ok)throw Error(data.error||'Billing unavailable');
 return data;
 }
 useEffect(()=>{const controller=new AbortController();setAccount(null);setOffer(null);setAccepted(false);call('trial',{},controller.signal).then(setAccount).catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort();},[token]);
 async function action(kind){
 if(pending.current)return;pending.current=true;setBusy(true);setError('');
 try{
 if(kind==='offer'){setAccepted(false);setOffer(await call('offer'));}
 else {
 const data=await call(kind,kind==='checkout'?{plan:offer.plan,accepted:true,termsVersion:offer.termsVersion}:{});
 const url=new URL(data.url);
 if(url.origin!==(kind==='checkout'?'https://checkout.stripe.com':'https://billing.stripe.com')||url.username||url.password)throw Error('Invalid billing link');
 window.location.assign(url.href);
 }
 }catch(e){setError(e.message);}finally{pending.current=false;setBusy(false);}
 }
 const days=account?Math.max(0,Math.ceil((Date.parse(account.trial_ends_at)-Date.now())/86400000)):0;
 return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-label="Billing preview">
 <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">Subscription & billing</p>{!live&&<span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">Test preview</span>}</div>
 <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">{!account?'Subscription':account.entitlement==='trial'?'Free trial — '+days+' days remaining':account.entitlement==='paid'?'Active subscription':'Subscription inactive'}</h2>
 <p className="mt-2 text-sm text-slate-600">10-day free trial. No card required or automatic conversion. Monthly subscription in CAD; cancel before renewal.</p>
 {!live&&<LegalAcceptancePanel key={token} accessToken={token}/>}
 {account?.subscription_status==='none'&&<button disabled={busy} onClick={()=>action('offer')} className="mt-3 rounded-lg bg-indigo-700 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">View subscription offer</button>}
 {offer?.plan==='waitlist'&&<p className="mt-3 text-sm">Founding offers are temporarily reserved. Please check again later.</p>}
 {['founding','standard'].includes(offer?.plan)&&<div className="mt-4 space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-5">
 <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">{offer.plan==='founding'?'Founding customer':'Standard plan'}</p><p className="text-xl font-bold leading-snug text-slate-900">{offer.plan==='founding'?'CAD $99/month for the first 12 paid months, then CAD $149/month':'CAD $149/month'}</p>
 {live&&<p className="text-sm text-slate-600">Up to 50 employee records. No setup fee or annual commitment. Cancel before renewal; access continues through the paid period. No routine refunds for used subscription periods, except where legally required or for billing errors.</p>}
 <label className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-700"><input className="mt-1 h-4 w-4 shrink-0 accent-indigo-700" type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/>I agree to this recurring monthly price, including the stated price transition where applicable, and understand that taxes may apply.{live?' I also accept the subscription conditions stated above.':''}</label>
 <button disabled={live||!accepted||busy||!['founding-12-standard-v1','commercial-screening-v2'].includes(offer.termsVersion)} onClick={()=>action('checkout')} className="rounded-lg bg-indigo-700 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">{live?'Continue to secure checkout':'Continue to test checkout'}</button>
 </div>}
 {account&&account.subscription_status!=='none'&&<button disabled={busy} onClick={()=>action('portal')} className="mt-3 rounded-lg border px-4 py-2 text-sm font-semibold">Manage billing</button>}
 {error&&<p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
 </section>;
}
