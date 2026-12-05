// Dormant sandbox invoice evidence validator. No entitlement or database writes.
// Inputs must be normalized from trusted Stripe retrieval and immutable database bindings.
export function validateScheduledInvoice({binding,invoice,line,charge,now=Date.now()}){
 const fail=()=>{throw Error('Scheduled invoice requires reconciliation');};
 if(!binding||!invoice||!line||!charge||!Number.isFinite(now))fail();
 const {customerId,subscriptionId,priceId,start,end,attemptId,userId}=binding;
 if(!attemptId||!userId||!/^cus_[A-Za-z0-9]+$/.test(customerId||'')||!/^sub_[A-Za-z0-9]+$/.test(subscriptionId||'')||!/^sub_sched_[A-Za-z0-9]+$/.test(binding.scheduleId||'')||!/^price_[A-Za-z0-9]+$/.test(priceId||'')||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<=start)fail();
 if(invoice.livemode!==false||charge.livemode!==false||!/^in_[A-Za-z0-9]+$/.test(invoice.id||'')||!/^ch_[A-Za-z0-9]+$/.test(charge.id||'')||invoice.customer!==customerId||invoice.subscription!==subscriptionId||invoice.status!=='paid'||invoice.paid!==true||invoice.currency!=='cad'||invoice.amount_paid!==9900||invoice.amount_remaining!==0||!['subscription_create','subscription_cycle'].includes(invoice.billing_reason))fail();
 if(charge.invoice!==invoice.id||charge.customer!==customerId||charge.status!=='succeeded'||charge.paid!==true||charge.captured!==true||charge.currency!=='cad'||charge.amount!==9900||charge.amount_refunded!==0||charge.refunded!==false||charge.disputed!==false)fail();
 if(invoice.lines?.has_more!==false||invoice.lines?.data?.length!==1||invoice.lines.data[0].id!==line.id||!line.id||line.price?.id!==priceId||line.amount!==9900||line.quantity!==1)fail();
 const a=line.period?.start,b=line.period?.end;
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<start||b>end||b-a<27*86400||b-a>32*86400||a*1000>now)fail();
 if(line.proration!==false){
  const d=new Date(start*1000), day=d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()+1);
  const last=new Date(d.getTime()); last.setUTCMonth(last.getUTCMonth()+1); last.setUTCDate(0);
  d.setUTCDate(Math.min(day,last.getUTCDate()));
  if(line.proration!==true||invoice.billing_reason!=='subscription_create'||a!==start||b!==d.getTime()/1000||invoice.amount_due!==9900||invoice.total!==9900||line.parent?.subscription_item_details?.proration_details?.credited_items!==null)fail();
 }
 return Object.freeze({userId,attemptId,customerId,subscriptionId,scheduleId:binding.scheduleId,invoiceId:invoice.id,chargeId:charge.id,coverageStart:a,coverageEnd:b,amount:9900,currency:'cad'});
}
