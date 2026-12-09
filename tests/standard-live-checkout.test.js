import test from 'node:test';
import assert from 'node:assert/strict';
import {handleCheckout} from '../functions/_shared/checkout-preview-handler.js';
import {handleOffer} from '../functions/_shared/billing-offer-handler.js';
import {LIVE_BILLING_PRICES} from '../functions/_shared/billing-live-prices.js';

const origin = 'https://orbitalhr.pages.dev';
const project = 'https://icqxruzjlnykxvpgzoyh.supabase.co';
const user = '00000000-0000-4000-8000-000000000123';
const attemptId = '00000000-0000-4000-8000-000000000456';
const flags = [
  'BILLING_LIVE_ENABLED', 'BILLING_LIVE_OFFER_ENABLED', 'BILLING_LIVE_CHECKOUT_ENABLED',
  'BILLING_LIVE_STANDARD_CHECKOUT_ENABLED', 'BILLING_LIVE_WEBHOOK_ENABLED',
  'BILLING_LIVE_RECONCILIATION_ENABLED', 'BILLING_LIVE_LIFECYCLE_ENABLED',
];
const env = {
  ...Object.fromEntries(flags.map(flag => [flag, 'true'])),
  BILLING_PRODUCTION_SUPABASE_URL: project, SUPABASE_URL: project, VITE_SUPABASE_URL: project,
  BILLING_PRODUCTION_ANON_KEY: 'anon', BILLING_PRODUCTION_SERVICE_ROLE_KEY: 'service',
  STRIPE_LIVE_SECRET_KEY: 'rk_live_fixture', STRIPE_LIVE_WEBHOOK_SECRET: 'whsec_fixture',
};
const request = (kind, plan = 'standard') => new Request(origin + '/api/billing/' + kind, {
  method:'POST',
  headers: {Authorization:'Bearer test', 'Content-Type':'application/json'},
  body: JSON.stringify({plan, accepted:true, termsVersion:'commercial-screening-v2'}),
});
const json = (body, status = 200) => new Response(JSON.stringify(body), {status});

function checkoutFixture({clearance = true, offeredPlan = null} = {}) {
  const calls = [];
  const price = LIVE_BILLING_PRICES.standard;
  async function fetcher(url, options) {
    calls.push(url);
    if (url.endsWith('/auth/v1/user')) return json({id:user, aud:'authenticated',email_confirmed_at:'2026-12-01'});
    if (url.includes('/manual_account_closures?')) return json([]);
    if (url.endsWith('/is_verified_billing_owner')) return json(true);
    if (url.endsWith('/has_current_legal_acceptance') || url.endsWith('/has_current_dpa_execution')) return json(true);
    if (url.endsWith('/has_operator_clearance')) return json(clearance);
    if (url.includes('/billing_accounts?on_conflict')) throw Error('Production offer must not create an account');
    if (url.includes('/billing_accounts?user_id')) return json([{subscription_status:'none',stripe_subscription_id:null,offered_plan:offeredPlan,billing_hold:false}]);
    if (url.endsWith('/prepare_standard_legal_checkout')) {
      assert.deepEqual(JSON.parse(options.body), {p_user:user,p_terms:'commercial-screening-v2'});
      return clearance && offeredPlan !== 'founding'
        ? json({attempt_id:attemptId, plan:'standard', state:'reserved', created_at:new Date().toISOString()})
        : json({}, 403);
    }
    if (url.endsWith('/v1/customers')) return json({id:'cus_fixture',livemode:true,metadata:{orbital_user_id:user}});
    if (url.endsWith('/bind_standard_attempt')) {
      const body = JSON.parse(options.body);
      return json({bound_customer_id:body.p_customer,checkout_origin:body.p_origin,stripe_session_id:body.p_session});
    }
    if (url.endsWith('/v1/prices/' + price.id)) {
      return json({id:price.id,product:price.productId,livemode:true,active:true,currency:'cad',unit_amount:14900,
        type:'recurring',billing_scheme:'per_unit',recurring:{interval:'month',interval_count:1,usage_type:'licensed'}});
    }
    if (url.endsWith('/v1/checkout/sessions')) {
      const form = new URLSearchParams(options.body);
      assert.equal(form.get('line_items[0][price]'), price.id);
      assert.equal(form.get('metadata[orbital_plan]'), 'standard');
      return json({id:'cs_live_fixture',url:'https://checkout.stripe.com/c/pay/fixture',livemode:true,customer:'cus_fixture',
        client_reference_id:user,mode:'subscription',status:'open',metadata:{orbital_attempt_id:attemptId,orbital_plan:'standard'}});
    }
    throw Error('Unexpected fetch ' + url);
  }
  return {calls,fetcher};
}

test('Standard offer and Checkout remain disabled if any required live flag is off', async () => {
  for (const flag of flags) {
    const {calls,fetcher} = checkoutFixture();
    const disabled = {...env,[flag]:'false'};
    assert.equal((await handleCheckout(request('checkout'),disabled,fetcher)).status,503);
    assert.equal((await handleOffer(request('offer'),disabled,fetcher)).status,503);
    assert.deepEqual(calls,[]);
  }
});

test('live Checkout rejects Founding and an uncleared company before calling Stripe', async () => {
  const {calls,fetcher} = checkoutFixture({clearance:false});
  assert.equal((await handleCheckout(request('checkout','founding'),env,fetcher)).status,400);
  assert.equal((await handleOffer(request('offer'),env,fetcher)).status,403);
  assert.equal((await handleCheckout(request('checkout'),env,fetcher)).status,503);
  assert.ok(calls.every(url => !url.startsWith('https://api.stripe.com/')));
  assert.ok(calls.every(url => !url.includes('allocate_billing_plan')));
});

test('cleared live company receives only the Standard offer and a bound Stripe session', async () => {
  const {calls,fetcher} = checkoutFixture();
  const offered = await handleOffer(request('offer'),env,fetcher);
  assert.deepEqual(await offered.json(),{plan:'standard',termsVersion:'commercial-screening-v2'});
  assert.ok(calls.every(url => !url.includes('allocate_billing_plan') && !url.includes('on_conflict')));
  const checkout = await handleCheckout(request('checkout'),env,fetcher);
  assert.deepEqual(await checkout.json(),{url:'https://checkout.stripe.com/c/pay/fixture'});
  assert.ok(calls.findIndex(url => url.endsWith('/prepare_standard_legal_checkout')) <
    calls.findIndex(url => url.startsWith('https://api.stripe.com/')));
});

test('a reserved Founding slot is shown as Founding and cannot use Standard payment', async () => {
  const {calls,fetcher} = checkoutFixture({offeredPlan:'founding'});
  const offer = await handleOffer(request('offer'),env,fetcher);
  assert.deepEqual(await offer.json(),{plan:'founding',termsVersion:'commercial-founding-finite-v1',checkoutAvailable:false});
  assert.equal((await handleCheckout(request('checkout','founding'),env,fetcher)).status,400);
  assert.equal((await handleCheckout(request('checkout','standard'),env,fetcher)).status,503);
  assert.ok(calls.every(url => !url.startsWith('https://api.stripe.com/')));
});
