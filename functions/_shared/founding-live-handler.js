import {foundingStripe, readFoundingSetup, scheduleFounding, validateFiniteSchedule} from './founding-live-schedule.js';
import {verifyLiveBillingPrice} from './billing-live-prices.js';
import {liveStandardCheckoutEnabled} from './billing-preview.js';

export const foundingTermsVersion = 'commercial-founding-finite-v1';

export function liveFoundingCheckoutEnabled(env) {
  return liveStandardCheckoutEnabled(env) &&
    env.BILLING_LIVE_FOUNDING_CHECKOUT_ENABLED === 'true' &&
    /^pmc_[A-Za-z0-9]+$/.test(env.STRIPE_LIVE_FOUNDING_PAYMENT_CONFIGURATION || '');
}

export async function completeLiveFoundingSetup(event, env, fetcher = fetch) {
  const database = env.BILLING_PRODUCTION_SUPABASE_URL;
  const service = env.BILLING_PRODUCTION_SERVICE_ROLE_KEY;
  if (database !== 'https://icqxruzjlnykxvpgzoyh.supabase.co' || env.SUPABASE_URL !== database ||
      !service || event.livemode !== true ||
      !['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)) {
    throw Error('Invalid setup completion context');
  }
  // Standard subscription checkout and unrelated setup sessions have other handlers.
  const object = event.data?.object;
  if (object?.mode !== 'setup' || object.metadata?.orbital_plan !== 'founding') return 'ignored';
  if (!liveFoundingCheckoutEnabled(env) || !/^cs_live_[A-Za-z0-9]+$/.test(object.id || '')) {
    throw Error('Founding setup completion unavailable');
  }

  async function rpc(name, body) {
    const response = await fetcher(database + '/rest/v1/rpc/' + name, {
      method:'POST', headers:{apikey:service, 'Content-Type':'application/json'},
      body:JSON.stringify(body), signal:AbortSignal.timeout(7500),
    });
    if (!response.ok) throw Error('Database requires reconciliation');
    return response.json();
  }

  const attempt = await rpc('finite_founding_attempt',{p_session:object.id});
  if (!attempt || attempt.sessionId !== object.id) throw Error('Persisted setup is missing');
  const key = env.STRIPE_LIVE_SECRET_KEY;
  const stripe = foundingStripe(key, fetcher);
  const setup = await readFoundingSetup(attempt, stripe);
  const claim = await rpc('claim_finite_founding_schedule',{
    p_user:attempt.userId, p_attempt:attempt.attemptId,
    p_intent:setup.setupIntentId, p_method:setup.paymentMethodId,
  });
  if (!claim || claim.attempt_id !== attempt.attemptId || claim.user_id !== attempt.userId ||
      claim.payment_method_id !== setup.paymentMethodId || claim.setup_intent_id !== setup.setupIntentId) {
    throw Error('Schedule claim mismatch');
  }
  if (claim.schedule_id) return 'already_scheduled';
  await verifyLiveBillingPrice('founding', key, fetcher);
  const schedule = await scheduleFounding({attempt,claim,stripe});
  if (await rpc('bind_finite_founding_schedule',{p_attempt:attempt.attemptId,p_schedule:schedule}) !== true) {
    throw Error('Schedule binding failed');
  }
  return 'scheduled';
}

export async function verifyCompletedFounding(receipt, key, fetcher = fetch) {
  if (!/^sub_sched_[A-Za-z0-9]+$/.test(receipt.schedule_id || '') ||
      !/^sub_[A-Za-z0-9]+$/.test(receipt.subscription_id || '')) {
    throw Error('Invalid Founding completion evidence');
  }
  const stripe = foundingStripe(key,fetcher);
  const [schedule,subscription] = await Promise.all([
    stripe('subscription_schedules/' + receipt.schedule_id),
    stripe('subscriptions/' + receipt.subscription_id),
  ]);
  validateFiniteSchedule(schedule,{attemptId:receipt.attempt_id,customerId:receipt.customer_id},receipt);
  if (schedule.id !== receipt.schedule_id || schedule.status !== 'completed' ||
      !Number.isSafeInteger(schedule.completed_at) || schedule.completed_at < receipt.end_at ||
      subscription.id !== receipt.subscription_id || subscription.customer !== receipt.customer_id ||
      subscription.status !== 'canceled' || !Number.isSafeInteger(subscription.ended_at) ||
      subscription.ended_at < receipt.end_at || subscription.metadata?.orbital_attempt_id !== receipt.attempt_id ||
      subscription.metadata?.orbital_user_id !== receipt.user_id) {
    throw Error('Founding term has not ended');
  }
}
