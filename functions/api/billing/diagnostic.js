import {verifyLiveBillingPrice} from '../../_shared/billing-live-prices.js';
export async function onRequestPost({request,env}){
 const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 const secret=env.BILLING_DIAGNOSTIC_SECRET;
 if(new URL(request.url).origin!=='https://orbitalhr.pages.dev'||env.BILLING_LIVE_DIAGNOSTIC_ENABLED!=='true'||typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret))return reply({error:'Not found'},404);
 const supplied=request.headers.get('X-Billing-Diagnostic')||'';
 if(!/^[a-f0-9]{64}$/.test(supplied))return reply({error:'Not found'},404);
 const enc=new TextEncoder();
 if(!crypto.subtle.timingSafeEqual(enc.encode(secret),enc.encode(supplied)))return reply({error:'Not found'},404);
 const results={};
 async function check(name,fn){try{await fn();results[name]=true}catch{results[name]=false}}
 const key=env.STRIPE_LIVE_SECRET_KEY;
 const url=env.BILLING_PRODUCTION_SUPABASE_URL;
 await Promise.all([
 check('foundingPrice',()=>verifyLiveBillingPrice('founding',key)),
 check('standardPrice',()=>verifyLiveBillingPrice('standard',key)),
 check('database',async()=>{
 if(url!=='https://icqxruzjlnykxvpgzoyh.supabase.co'||env.SUPABASE_URL!==url||env.VITE_SUPABASE_URL!==url||!env.BILLING_PRODUCTION_SERVICE_ROLE_KEY)throw Error();
 const r=await fetch(url+'/rest/v1/billing_accounts?select=user_id&limit=0',{headers:{apikey:env.BILLING_PRODUCTION_SERVICE_ROLE_KEY},signal:AbortSignal.timeout(7500)});if(!r.ok)throw Error();
 }),
 check('portal',async()=>{
 const id=env.STRIPE_LIVE_PORTAL_CONFIGURATION;
 if(!/^bpc_[A-Za-z0-9]+$/.test(id||'')||!/^(sk|rk)_live_/.test(key||''))throw Error();
 const r=await fetch('https://api.stripe.com/v1/billing_portal/configurations/'+id,{headers:{Authorization:'Bearer '+key,'Stripe-Version':'2024-10-28.acacia'},signal:AbortSignal.timeout(7500)});
 if(!r.ok)throw Error();
 const p=await r.json(),f=p.features;
 if(p.id!==id||p.livemode!==true||p.active!==true||f?.subscription_update?.enabled!==false||f?.subscription_cancel?.enabled!==true||f.subscription_cancel.mode!=='at_period_end'||f.subscription_cancel.proration_behavior!=='none'||f?.subscription_pause?.enabled!==false||p.login_page?.enabled!==false||f?.payment_method_update?.enabled!==true||f?.invoice_history?.enabled!==true||f?.customer_update?.enabled!==false)throw Error();
 })
 ]);
 return reply(results);
}
