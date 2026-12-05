// Pure entitlement candidate: never writes account state.
// Caller must load ledger and binding under the same transaction and lock.
export function scheduledPaidThrough({binding,periods,now=Date.now()}){
 if(!binding||!Array.isArray(periods)||!Number.isFinite(now)||!Number.isSafeInteger(binding.start)||!Number.isSafeInteger(binding.end)||binding.end<=binding.start||periods.length>12)throw Error('Invalid entitlement evidence');
 let cursor=binding.start;
 const invoices=new Set(),charges=new Set();
 for(const p of [...periods].sort((a,b)=>a.coverageStart-b.coverageStart)){
  if(p.attemptId!==binding.attemptId||p.amount!==9900||p.currency!=='cad'||!p.invoiceId||!p.chargeId||invoices.has(p.invoiceId)||charges.has(p.chargeId)||!Number.isSafeInteger(p.coverageStart)||!Number.isSafeInteger(p.coverageEnd)||p.coverageStart!==cursor||p.coverageEnd>binding.end||p.coverageEnd-p.coverageStart<27*86400||p.coverageEnd-p.coverageStart>32*86400||p.coverageStart*1000>now)throw Error('Invalid entitlement evidence');
  invoices.add(p.invoiceId);charges.add(p.chargeId);cursor=p.coverageEnd;
 }
 return {paidThrough:periods.length?new Date(cursor*1000).toISOString():null,paidMonths:periods.length,active:periods.length>0&&cursor*1000>now};
}
