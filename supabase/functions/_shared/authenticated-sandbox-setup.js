// Server-only authenticated setup initiation. No live Stripe operations.
export async function initiateAuthenticatedSandboxSetup({userId,attemptId,gateway,transport,expectedCustomerId=null,enabled=false,liveCheckoutEnabled=true}){
 if(enabled!==true||liveCheckoutEnabled!==false)throw Error('Sandbox setup disabled');
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!uuid.test(userId||'')||!uuid.test(attemptId||''))throw Error('Verified identity required');
 const claim=await gateway.claimSetupSession({attemptId});
 if(!claim.created&&!claim.session_id)throw Error('Pending setup requires reconciliation');
 const created=claim.created?await transport.createSetupSession({attemptId,userId,customerId:claim.customer_id}):null;
 const sessionId=created?.sessionId||claim.session_id;
 const session=await transport.retrieveSession(sessionId);
 const completedReplay=!claim.created&&session.status==='complete';
 if(session.id!==sessionId||session.livemode!==false||session.mode!=='setup'||(session.status!=='open'&&!completedReplay)||session.client_reference_id!==userId||session.metadata?.orbital_attempt_id!==attemptId||session.metadata?.orbital_plan!=='founding'||session.subscription!==null||session.payment_intent!==null||!/^cus_[A-Za-z0-9]+$/.test(session.customer||'')||(claim.created&&session.customer!==claim.customer_id)||(expectedCustomerId!==null&&session.customer!==expectedCustomerId))throw Error('Setup evidence mismatch');
 // Revalidate the Stripe customer on both initial and resumed setup paths.
 if(typeof transport.retrieveCustomer!=='function')throw Error('Customer verification unavailable');
 const customer=await transport.retrieveCustomer({customerId:session.customer,userId});
 if(customer.id!==session.customer||customer.livemode!==false||customer.deleted||customer.metadata?.orbital_user_id!==userId)throw Error('Customer evidence mismatch');
 if(completedReplay)return {completedSessionId:sessionId};
 const url=new URL(session.url);
 if(url.origin!=='https://checkout.stripe.com'||url.username||url.password)throw Error('Invalid checkout destination');
 if(await gateway.recordSetupSession({attemptId,sessionId})!==true)throw Error('Setup recording rejected');
 return {url:url.href};
}
