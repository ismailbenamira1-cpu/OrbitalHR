import {verifySandboxInvoiceEvent} from './sandbox-invoice-webhook.js';
import {retrieveScheduledInvoiceEvidence} from './basil-invoice-evidence.js';
import {validateScheduledInvoice} from './scheduled-invoice-validation.js';
// Dormant orchestration only. Dependencies must be server-owned, never request supplied.
export async function reconcileSandboxWebhook({enabled=false,liveCheckoutEnabled=true,raw,signature,secret,transport,loadBinding,reconcile,now=Date.now()}){
 if(enabled!==true||liveCheckoutEnabled!==false)throw Error('Sandbox reconciliation disabled');
 const event=await verifySandboxInvoiceEvent({raw,signature,secret,now});
 if(!event)return {status:'ignored'};
 const evidence=await retrieveScheduledInvoiceEvidence({invoiceId:event.invoiceId,transport});
 const binding=await loadBinding(evidence.invoice.subscription);
 if(!binding||!Number.isSafeInteger(binding.version)||binding.version<0)throw Error('Binding requires reconciliation');
 const verified=validateScheduledInvoice({binding,...evidence,now});
 if(await reconcile({...verified,version:binding.version})!==true)throw Error('Payment requires reconciliation');
 return {status:'reconciled'};
}
