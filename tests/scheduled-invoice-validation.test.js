import test from 'node:test';
import assert from 'node:assert/strict';
import {validateScheduledInvoice} from '../supabase/functions/_shared/scheduled-invoice-validation.js';
function fixture(){
 const start=1798761600,end=1830297600;
 const line={id:'il_x',price:{id:'price_x'},amount:9900,quantity:1,proration:false,period:{start,end:start+31*86400}};
 return {binding:{customerId:'cus_x',subscriptionId:'sub_x',scheduleId:'sub_sched_x',priceId:'price_x',start,end,attemptId:'attempt',userId:'user'},line,invoice:{id:'in_x',livemode:false,customer:'cus_x',subscription:'sub_x',status:'paid',paid:true,currency:'cad',amount_paid:9900,amount_remaining:0,billing_reason:'subscription_create',lines:{has_more:false,data:[line]}},charge:{id:'ch_x',livemode:false,invoice:'in_x',customer:'cus_x',status:'succeeded',paid:true,captured:true,currency:'cad',amount:9900,amount_refunded:0,refunded:false,disputed:false},now:start*1000};
}
test('scheduled invoice yields bounded payment evidence only',()=>{const f=fixture();const r=validateScheduledInvoice(f);assert.equal(r.invoiceId,'in_x');assert.equal(r.coverageEnd,f.line.period.end);assert.ok(Object.isFrozen(r));});
test('scheduled invoice rejects unpaid, refunded, disputed, live and mismatched evidence',()=>{
 for(const [object,key,value] of [['invoice','paid',false],['invoice','amount_paid',0],['charge','amount_refunded',1],['charge','disputed',true],['charge','livemode',true],['charge','invoice','in_other'],['invoice','subscription','sub_other'],['line','proration',true]]){
 const f=fixture();f[object][key]=value;assert.throws(()=>validateScheduledInvoice(f),/reconciliation/);
 }
});
test('scheduled invoice rejects coverage beyond finite schedule',()=>{const f=fixture();f.binding.end=f.line.period.end-1;assert.throws(()=>validateScheduledInvoice(f),/reconciliation/);});
