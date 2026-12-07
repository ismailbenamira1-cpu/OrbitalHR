// Server-only staging orchestration. Consent must come from an explicit authenticated UI action.
export async function initializeSandboxSchedule({userId,attemptId,acceptance,policy,existingCustomerId,gateway,transport,enabled=false,liveCheckoutEnabled=true}){
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const priceId='price_1UcQMJIEs4l1GGbeywZzSdL9';
 const origin='https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
 if(enabled!==true||liveCheckoutEnabled!==false||!uuid.test(userId||'')||!uuid.test(attemptId||''))throw Error('Schedule initialization unavailable');
 if(!policy||typeof policy.version!=='string'||!policy.version.trim()||typeof policy.text!=='string'||!policy.text.trim()||policy.priceId!==priceId||acceptance?.accepted!==true||acceptance.version!==policy.version)throw Error('Explicit current recurring consent required');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(policy.text));
 const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 if(await gateway.consent({attemptId,version:policy.version,hash,priceId})!==true)throw Error('Consent rejected');
 const created=existingCustomerId?null:await transport.createCustomer({attemptId,userId});
 const customerId=existingCustomerId||created?.id;
 if(!/^cus_[A-Za-z0-9]+$/.test(customerId||''))throw Error('Invalid customer evidence');
 const customer=await transport.retrieveCustomer({customerId,userId});
 if(customer.id!==customerId||customer.object!=='customer'||customer.deleted||customer.livemode!==false||customer.metadata?.orbital_user_id!==userId)throw Error('Customer evidence mismatch');
 if(await gateway.customer({attemptId,customerId,origin})!==true)throw Error('Customer binding rejected');
 return {initialized:true};
}
