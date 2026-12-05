// Dormant sandbox request builder; does not call Stripe or authorize billing.
import {validateFoundingSetup} from './founding-setup-validation.js';
export function buildFoundingScheduleRequest({attempt,session,intent,paymentMethod,evidence,priceId,start,end,live=false}){
 if(live!==false)throw Error('Sandbox only');
 const setup=validateFoundingSetup({attempt,session,intent,paymentMethod});
 if(!evidence||evidence.attemptId!==attempt.attemptId||evidence.userId!==attempt.userId||evidence.recurringConsent!==true||!/^price_[A-Za-z0-9]+$/.test(priceId||'')||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<=0||end<=start||evidence.start!==start||evidence.end!==end||evidence.priceId!==priceId)throw Error('Schedule evidence required');
 for(const key of Object.keys(setup))if(evidence[key]!==setup[key])throw Error('Schedule evidence mismatch');
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attempt.attemptId))throw Error('Invalid attempt');
 const body=new URLSearchParams({customer:setup.customerId,start_date:String(start),end_behavior:'cancel','default_settings[collection_method]':'charge_automatically','default_settings[default_payment_method]':setup.paymentMethodId,'phases[0][items][0][price]':priceId,'phases[0][items][0][quantity]':'1','phases[0][end_date]':String(end),'phases[0][metadata][orbital_attempt_id]':attempt.attemptId,'phases[0][metadata][orbital_plan]':'founding'});
 return {body:body.toString(),idempotencyKey:'orbital-founding-schedule-'+attempt.attemptId};
}
