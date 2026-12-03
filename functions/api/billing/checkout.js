import {handleCheckout} from '../../_shared/checkout-preview-handler.js';
import {previewConfig} from '../../_shared/billing-preview.js';
export const onRequestPost=async({request,env})=>{
 const response=await handleCheckout(request,env);
 if(new URL(request.url).origin!=='https://gate5-transactional-checkout.orbitalhr.pages.dev')return response;
 const headers=new Headers(response.headers);headers.set('X-Orbital-Checkout-Revision','gate5-diagnostic-2');
 if(response.status===503){
  const data=await response.clone().json();
  if(data.error==='Checkout unavailable'){
   const config=previewConfig(env,request);
   if(!config){return new Response(JSON.stringify({error:'Checkout unavailable [G5-C01: preview configuration rejected]'}),{status:503,headers});}
   return new Response(JSON.stringify({error:'Checkout unavailable [G5-C02: checkout configuration rejected]'}),{status:503,headers});
  }
 }
 return new Response(response.body,{status:response.status,headers});
};
