import {apiReply} from '../../_shared/security.js';
export async function onRequestGet({request,env}){
 if(new URL(request.url).origin!=='https://gate5-transactional-checkout.orbitalhr.pages.dev'||env.BILLING_STAGING_SUPABASE_URL!=='https://clijflnmtyqjexocbjqq.supabase.co')return apiReply({error:'Not found'},404);
 const expected={'terms':'953ba828969970d0bc31e4c98f77d1ea7a64cbe8e73c6759e79e8851f2cef127','privacy':'44d919e4336d4227f81b5cf0843c170d4048db00e3ae47a9137cf6d00cc74d70'};
 try{
 const results={};
 for(const [name,hash] of Object.entries(expected)){
 const r=await env.ASSETS.fetch(new Request(new URL('/legal/releases/commercial-2026-12-01-v2/'+name,request.url)));
 const bytes=await r.arrayBuffer();
 results[name]=r.ok&&r.headers.get('content-type')?.includes('text/html')&&bytes.byteLength<=524288&&Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')===hash;
 }
 return apiReply({release:'commercial-2026-12-01-v2',...results},Object.values(results).every(Boolean)?200:503);
 }catch{return apiReply({error:'Publication verification unavailable'},503);}
}
