import {FOUNDING_RECURRING_POLICY} from './founding-recurring-policy.js';
import {initializeSandboxSchedule} from './initialize-sandbox-schedule.js';
import {initiateAuthenticatedSandboxSetup} from './authenticated-sandbox-setup.js';

export function parseSandboxSetupCheckout(body) {
 const attempt = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if (!body || Object.keys(body).length !== 4 || typeof body.attemptId !== 'string' ||
     !attempt.test(body.attemptId) || body.accepted !== true ||
     body.version !== FOUNDING_RECURRING_POLICY.version || body.priceId !== FOUNDING_RECURRING_POLICY.priceId) {
  return null;
 }
 return {attemptId:body.attemptId, acceptance:{accepted:true,version:body.version}};
}

export async function runSandboxSetupCheckout({userId,checkout,gateway,transport,enabled,liveCheckoutEnabled}) {
 if (enabled !== true || liveCheckoutEnabled !== false) throw Error('Sandbox setup disabled');
 const {attemptId,acceptance}=checkout;
 // The restricted database routine checks ownership and current legal evidence before Stripe is contacted.
 const evidence=await gateway.loadInitialization({attemptId});
 if (await transport.verifyFoundingPrice() !== true) throw Error('Founding price unavailable');
 const args={userId,attemptId,gateway,transport,enabled,liveCheckoutEnabled};
 await initializeSandboxSchedule({
  ...args,acceptance,policy:FOUNDING_RECURRING_POLICY,existingCustomerId:evidence.customer_id
 });
 return initiateAuthenticatedSandboxSetup({...args,expectedCustomerId:evidence.customer_id});
}
