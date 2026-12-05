// Dormant Basil adapter. Only a single fully paid PaymentIntent is supported.
export async function retrieveScheduledInvoiceEvidence({invoiceId,transport}){
 const fail=()=>{throw Error('Invoice requires manual reconciliation');};
 const invoice=await transport.retrieveInvoice(invoiceId);
 if(invoice.id!==invoiceId||invoice.livemode!==false||invoice.status!=='paid'||invoice.amount_paid!==9900||invoice.amount_remaining!==0||invoice.currency!=='cad'||invoice.parent?.type!=='subscription_details')fail();
 const subscription=invoice.parent.subscription_details?.subscription;
 if(!/^sub_[A-Za-z0-9]+$/.test(subscription||''))fail();
 const payments=await transport.listInvoicePayments(invoiceId);
 if(payments.has_more!==false||payments.data?.length!==1)fail();
 const p=payments.data[0];
 if(p.livemode!==false||p.invoice!==invoiceId||p.status!=='paid'||p.amount_paid!==9900||p.currency!=='cad'||p.payment?.type!=='payment_intent')fail();
 const pi=p.payment.payment_intent;
 if(!/^pi_[A-Za-z0-9]+$/.test(pi||''))fail();
 const intent=await transport.retrievePaymentIntent(pi);
 if(intent.id!==pi||intent.livemode!==false||intent.customer!==invoice.customer||intent.status!=='succeeded'||intent.amount_received!==9900||intent.currency!=='cad'||!/^ch_[A-Za-z0-9]+$/.test(intent.latest_charge||''))fail();
 const charge=await transport.retrieveCharge(intent.latest_charge);
 if(charge.id!==intent.latest_charge||charge.payment_intent!==pi||charge.livemode!==false)fail();
 if(invoice.lines?.has_more!==false||invoice.lines.data?.length!==1)fail();
 const l=invoice.lines.data[0];
 if(l.parent?.type!=='subscription_item_details'||l.parent.subscription_item_details?.subscription!==subscription||l.pricing?.type!=='price_details')fail();
 const line={...l,price:{id:l.pricing.price_details?.price},proration:l.parent.subscription_item_details.proration};
 return {invoice:{...invoice,subscription,paid:true,lines:{...invoice.lines,data:[line]}},line,charge:{...charge,invoice:invoiceId}};
}
