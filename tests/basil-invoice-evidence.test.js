import test from 'node:test';
import assert from 'node:assert/strict';
import {sandboxScheduleTransport} from '../supabase/functions/_shared/sandbox-schedule-transport.js';
import {retrieveScheduledInvoiceEvidence} from '../supabase/functions/_shared/basil-invoice-evidence.js';
import {validateScheduledInvoice} from '../supabase/functions/_shared/scheduled-invoice-validation.js';
const start=1798761600,end=start+365*86400;
const line={id:'il_test',amount:9900,quantity:1,period:{start,end:start+31*86400},parent:{type:'subscription_item_details',subscription_item_details:{subscription:'sub_test',proration:false}},pricing:{type:'price_details',price_details:{price:'price_test'}}};
const invoice={id:'in_test',livemode:false,status:'paid',amount_paid:9900,amount_remaining:0,currency:'cad',customer:'cus_test',billing_reason:'subscription_create',parent:{type:'subscription_details',subscription_details:{subscription:'sub_test'}},lines:{has_more:false,data:[line]}};
const payment={livemode:false,invoice:'in_test',status:'paid',amount_paid:9900,currency:'cad',payment:{type:'payment_intent',payment_intent:'pi_test'}};
const intent={id:'pi_test',livemode:false,customer:'cus_test',status:'succeeded',amount_received:9900,currency:'cad',latest_charge:'ch_test'};
const charge={id:'ch_test',livemode:false,payment_intent:'pi_test',customer:'cus_test',status:'succeeded',paid:true,captured:true,currency:'cad',amount:9900,amount_refunded:0,refunded:false,disputed:false};
const binding={attemptId:'a',userId:'u',customerId:'cus_test',subscriptionId:'sub_test',scheduleId:'sub_sched_test',priceId:'price_test',start,end};
async function run(overrides={}){
 const responses={'/v1/invoices/in_test':invoice,'/v1/invoice_payments':{object:'list',has_more:false,data:[payment]},'/v1/payment_intents/pi_test':intent,'/v1/charges/ch_test':charge,...overrides};
 const transport=sandboxScheduleTransport({secret:'sk_test_synthetic',fetchImpl:async(url,opts)=>{const u=new URL(url);assert.equal(u.hostname,'api.stripe.com');assert.equal(opts.headers['Stripe-Version'],'2025-06-30.basil');if(u.pathname==='/v1/invoice_payments')assert.equal(u.searchParams.get('invoice'),'in_test');return new Response(JSON.stringify(responses[u.pathname]),{status:200});}});
 const evidence=await retrieveScheduledInvoiceEvidence({invoiceId:'in_test',transport});return validateScheduledInvoice({binding,...evidence,now:start*1000});
}
test('Basil transport and evidence chain',async()=>assert.equal((await run()).chargeId,'ch_test'));
test('multiple payments and live payment rejected',async()=>{await assert.rejects(run({'/v1/invoice_payments':{object:'list',has_more:false,data:[payment,payment]}}));await assert.rejects(run({'/v1/invoice_payments':{object:'list',has_more:false,data:[{...payment,livemode:true}]}}));});
test('refunded charge and mismatched intent rejected',async()=>{await assert.rejects(run({'/v1/charges/ch_test':{...charge,amount_refunded:1}}));await assert.rejects(run({'/v1/charges/ch_test':{...charge,payment_intent:'pi_other'}}));});

test('full initial flexible billing proration only',async()=>{
 const initial={...line,parent:{...line.parent,subscription_item_details:{...line.parent.subscription_item_details,proration:true,proration_details:{credited_items:null}}}};
 const paid={...invoice,amount_due:9900,total:9900,lines:{has_more:false,data:[initial]}};
 const key='/v1/invoices/in_test';
 assert.equal((await run({[key]:paid})).coverageStart,start);
 for(const bad of [{...paid,billing_reason:'subscription_cycle'},{...paid,total:9800},{...paid,lines:{has_more:false,data:[{...initial,period:{start,end:start+30*86400}}]}}])await assert.rejects(run({[key]:bad}));
});
