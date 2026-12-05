// Dormant pure validator. Inputs must be retrieved from Stripe by trusted server code.
export function validateFoundingSetup({attempt,session,intent,paymentMethod}){
 const fail=()=>{throw Error('Founding setup requires review');};
 if(!attempt||attempt.plan!=='founding'||attempt.state!=='reserved'||!/^cus_[A-Za-z0-9]+$/.test(attempt.customerId||'')||!/^cs_test_[A-Za-z0-9]+$/.test(attempt.setupSessionId||'')||!attempt.userId||!attempt.attemptId)fail();
 if(!session||session.livemode!==false||session.id!==attempt.setupSessionId||session.mode!=='setup'||session.status!=='complete'||session.customer!==attempt.customerId||session.client_reference_id!==attempt.userId||session.metadata?.orbital_attempt_id!==attempt.attemptId||session.metadata?.orbital_plan!=='founding'||session.subscription!==null||session.payment_intent!==null)fail();
 if(!intent||intent.livemode!==false||!/^seti_[A-Za-z0-9]+$/.test(intent.id||'')||session.setup_intent!==intent.id||intent.status!=='succeeded'||intent.customer!==attempt.customerId||intent.usage!=='off_session')fail();
 if(!paymentMethod||paymentMethod.livemode!==false||!/^pm_[A-Za-z0-9]+$/.test(paymentMethod.id||'')||intent.payment_method!==paymentMethod.id||paymentMethod.customer!==attempt.customerId||paymentMethod.type!=='card')fail();
 return {setupSessionId:session.id,setupIntentId:intent.id,paymentMethodId:paymentMethod.id,customerId:attempt.customerId};
}
