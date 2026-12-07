// Internal sandbox setup completion; attempt and consent must be loaded by trusted server.
import {validateFoundingSetup} from '../../../functions/_shared/founding-setup-validation.js';
export async function completeSandboxSetup({attempt,sessionId,transport,gateway,start,end,enabled=false,liveCheckoutEnabled=true}){
 if(enabled!==true||liveCheckoutEnabled!==false)throw Error('Sandbox setup disabled');
 if(!attempt||attempt.recurringConsent!==true||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<=0)throw Error('Setup evidence unavailable');
 const d=new Date(start*1000);if(!Number.isFinite(d.getTime())||(d.getUTCMonth()===1&&d.getUTCDate()===29))throw Error('Invalid schedule start');
 d.setUTCFullYear(d.getUTCFullYear()+1);if(d.getTime()/1000!==end)throw Error('Invalid schedule duration');
 const customer=await transport.retrieveCustomer({customerId:attempt.customerId,userId:attempt.userId});
 if(customer?.id!==attempt.customerId||customer.livemode!==false||customer.deleted||customer.metadata?.orbital_user_id!==attempt.userId)throw Error('Customer evidence mismatch');
 const session=await transport.retrieveSession(sessionId);
 const intent=await transport.retrieveIntent(session.setup_intent);
 const paymentMethod=await transport.retrieveMethod(intent.payment_method);
 const evidence=validateFoundingSetup({attempt:{...attempt,setupSessionId:sessionId},session,intent,paymentMethod});
 if(await gateway.setup({attemptId:attempt.attemptId,...evidence,start,end})!==true)throw Error('Setup persistence rejected');
 return {verified:true};
}
