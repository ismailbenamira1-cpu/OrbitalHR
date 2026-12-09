import {LIVE_BILLING_PRICES, verifyLiveBillingPrice} from './billing-live-prices.js';

const stripeOrigin = 'https://api.stripe.com/v1/';
const productionOrigin = 'https://orbitalhr.pages.dev';
const version = '2026-11-18.endive';
const priceId = LIVE_BILLING_PRICES.founding.id;
const id = (value, prefix) => typeof value === 'string' &&
  new RegExp('^' + prefix + '_[A-Za-z0-9]+$').test(value);
const uuid = value => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value || '');

export function foundingStripe(key, fetcher = fetch) {
  if (!/^(?:sk|rk)_live_/.test(key || '')) throw Error('Live Stripe credentials required');
  return async (path, form, idempotencyKey) => {
    const headers = {Authorization:'Bearer ' + key, 'Stripe-Version':version};
    if (form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      headers['Idempotency-Key'] = idempotencyKey;
    }
    const response = await fetcher(stripeOrigin + path, {
      method:form ? 'POST' : 'GET', headers, body:form?.toString(),
      redirect:'error', signal:AbortSignal.timeout(12000),
    });
    if (!response.ok) throw Error('Stripe requires reconciliation');
    const result = await response.json();
    const live = result.object === 'list'
      ? Array.isArray(result.data) && result.data.every(item => item.livemode === true)
      : result.livemode === true;
    if (!live) throw Error('Unexpected Stripe mode');
    return result;
  };
}

function assertAttempt(attempt) {
  if (!uuid(attempt.attemptId) || !uuid(attempt.userId) || !id(attempt.customerId,'cus')) {
    throw Error('Invalid Founding attempt');
  }
}

function checkSession(session, attempt) {
  assertAttempt(attempt);
  if (!id(session.id,'cs_live') || session.livemode !== true || session.mode !== 'setup' ||
      session.customer !== attempt.customerId || session.client_reference_id !== attempt.userId ||
      session.metadata?.orbital_attempt_id !== attempt.attemptId ||
      session.metadata?.orbital_plan !== 'founding' ||
      (attempt.sessionId && attempt.sessionId !== session.id) || session.subscription !== null ||
      session.payment_intent !== null) throw Error('Setup identity mismatch');
}

export async function openFoundingSetup({attempt, key, fetcher = fetch, paymentConfiguration, now = Date.now()}) {
  assertAttempt(attempt);
  if (!id(paymentConfiguration,'pmc') || !Number.isFinite(now)) throw Error('Founding setup unavailable');
  const stripe = foundingStripe(key, fetcher);
  await verifyLiveBillingPrice('founding', key, fetcher);
  let session;
  if (attempt.sessionId) {
    if (!id(attempt.sessionId,'cs_live')) throw Error('Invalid session binding');
    session = await stripe('checkout/sessions/' + attempt.sessionId);
  } else {
    const form = new URLSearchParams({
      mode:'setup', currency:'cad', customer:attempt.customerId, client_reference_id:attempt.userId,
      payment_method_configuration:paymentConfiguration,
      integration_identifier:'orbital-founding-zqnfdrkm',
      'metadata[orbital_attempt_id]':attempt.attemptId, 'metadata[orbital_plan]':'founding',
      success_url:productionOrigin + '/?billing=returned#company-setup',
      cancel_url:productionOrigin + '/?billing=canceled#company-setup',
    });
    session = await stripe('checkout/sessions', form, 'orbital-live-founding-setup-' + attempt.attemptId);
  }
  checkSession(session, attempt);
  if (session.status !== 'open' || !Number.isFinite(session.expires_at) || session.expires_at * 1000 <= now) {
    throw Error('Founding setup requires reconciliation');
  }
  const url = new URL(session.url);
  if (url.origin !== 'https://checkout.stripe.com' || url.username || url.password) {
    throw Error('Invalid Checkout destination');
  }
  return {sessionId:session.id, url:url.href};
}

export async function readFoundingSetup(attempt, stripe) {
  if (!id(attempt.sessionId,'cs_live')) throw Error('Invalid session binding');
  const session = await stripe('checkout/sessions/' + attempt.sessionId);
  checkSession(session, attempt);
  if (session.status !== 'complete' || session.payment_status !== 'no_payment_required' ||
      !id(session.setup_intent,'seti')) throw Error('Setup is incomplete');
  const intent = await stripe('setup_intents/' + session.setup_intent);
  if (intent.id !== session.setup_intent || intent.status !== 'succeeded' ||
      intent.customer !== attempt.customerId || intent.usage !== 'off_session' ||
      !id(intent.payment_method,'pm')) throw Error('Invalid payment setup');
  const method = await stripe('payment_methods/' + intent.payment_method);
  if (method.id !== intent.payment_method || method.customer !== attempt.customerId ||
      method.type !== 'card') throw Error('Invalid payment method');
  return {setupIntentId:intent.id, paymentMethodId:method.id};
}

export function validateFiniteSchedule(schedule, attempt, claim) {
  const phase = schedule.phases?.[0];
  if (schedule.livemode !== true || !id(schedule.id,'sub_sched') ||
      schedule.customer !== attempt.customerId || schedule.end_behavior !== 'cancel' ||
      schedule.metadata?.orbital_attempt_id !== attempt.attemptId ||
      schedule.phases?.length !== 1 || phase.start_date !== claim.start_at ||
      phase.end_date !== claim.end_at || phase.items?.length !== 1 ||
      phase.items[0].price !== priceId || phase.items[0].quantity !== 1 ||
      schedule.default_settings?.collection_method !== 'charge_automatically' ||
      schedule.default_settings?.default_payment_method !== claim.payment_method_id) {
    throw Error('Founding schedule does not match the authorized term');
  }
}

export async function scheduleFounding({attempt, claim, stripe, now = Date.now()}) {
  assertAttempt(attempt);
  const start = new Date(claim.start_at * 1000);
  const end = new Date(start);
  end.setUTCFullYear(start.getUTCFullYear() + 1);
  if (!id(claim.payment_method_id,'pm') || !Number.isSafeInteger(claim.start_at) ||
      !Number.isSafeInteger(claim.end_at) || end.getTime() !== claim.end_at * 1000 ||
      (start.getUTCMonth() === 1 && start.getUTCDate() === 29)) throw Error('Invalid schedule duration');
  let schedule;
  if (claim.schedule_id) {
    if (!id(claim.schedule_id,'sub_sched')) throw Error('Invalid schedule binding');
    schedule = await stripe('subscription_schedules/' + claim.schedule_id);
  } else if (claim.start_at * 1000 > now) {
    const form = new URLSearchParams({
      customer:attempt.customerId, start_date:String(claim.start_at), end_behavior:'cancel',
      'metadata[orbital_attempt_id]':attempt.attemptId, 'billing_mode[type]':'classic',
      'default_settings[collection_method]':'charge_automatically',
      'default_settings[default_payment_method]':claim.payment_method_id,
      'phases[0][items][0][price]':priceId, 'phases[0][items][0][quantity]':'1',
      'phases[0][duration][interval]':'month', 'phases[0][duration][interval_count]':'12',
      'phases[0][proration_behavior]':'none',
      'phases[0][metadata][orbital_attempt_id]':attempt.attemptId,
      'phases[0][metadata][orbital_user_id]':attempt.userId,
      'phases[0][metadata][orbital_plan]':'founding',
    });
    schedule = await stripe('subscription_schedules', form, 'orbital-live-founding-schedule-' + attempt.attemptId);
  } else {
    // A timed-out request may have succeeded. Recover only the original schedule.
    const query = new URLSearchParams({customer:attempt.customerId,limit:'100'});
    const list = await stripe('subscription_schedules?' + query);
    if (list.has_more !== false) throw Error('Schedule discovery is incomplete');
    const matches = list.data.filter(item => item.metadata?.orbital_attempt_id === attempt.attemptId);
    if (matches.length !== 1) throw Error('Recover the existing schedule before continuing');
    [schedule] = matches;
  }
  validateFiniteSchedule(schedule, attempt, claim);
  if (!['not_started','active'].includes(schedule.status)) throw Error('Unexpected schedule status');
  return schedule.id;
}
