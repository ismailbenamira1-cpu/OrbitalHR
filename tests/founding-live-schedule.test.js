import test from 'node:test';
import assert from 'node:assert/strict';
import {LIVE_BILLING_PRICES} from '../functions/_shared/billing-live-prices.js';
import {openFoundingSetup, scheduleFounding, validateFiniteSchedule} from '../functions/_shared/founding-live-schedule.js';
import {transitionFoundingPrice} from '../functions/_shared/founding-price-transition.js';

const attempt = {
  attemptId:'00000000-0000-4000-8000-000000000141',
  userId:'00000000-0000-4000-8000-000000000142',
  customerId:'cus_Fixture',
};
const claim = {start_at:Date.UTC(2027,0,31)/1000,end_at:Date.UTC(2028,0,31)/1000,payment_method_id:'pm_Fixture'};
const price = LIVE_BILLING_PRICES.founding.id;
const createResponse = () => ({
  id:'sub_sched_Fixture',customer:attempt.customerId, end_behavior:'cancel',status:'not_started',livemode:true,
  metadata:{orbital_attempt_id:attempt.attemptId},
  default_settings:{default_payment_method:claim.payment_method_id,collection_method:'charge_automatically'},
  phases:[{start_date:claim.start_at,end_date:claim.end_at,items:[{price,quantity:1}]}],
});

test('Founding creates only one 12-month phase at the $99 price and cancels at the end', async () => {
  async function stripe(path,body,idempotencyKey) {
    assert.equal(path,'subscription_schedules');
    assert.equal(idempotencyKey,'orbital-live-founding-schedule-' + attempt.attemptId);
    assert.equal(body.get('end_behavior'),'cancel');
    assert.equal(body.get('start_date'),String(claim.start_at));
    assert.equal(body.get('phases[0][duration][interval]'),'month');
    assert.equal(body.get('phases[0][duration][interval_count]'),'12');
    assert.equal(body.has('phases[0][end_date]'),false);
    assert.equal(body.get('phases[0][items][0][price]'),price);
    assert.equal(body.has('phases[1][items][0][price]'),false);
    return createResponse();
  }
  assert.equal(await scheduleFounding({attempt,claim,stripe,now:claim.start_at*1000-1000}),'sub_sched_Fixture');
});

test('after the approved start, retries can only recover the original schedule', async () => {
  async function stripe(path,body) {
    assert.match(path,/^subscription_schedules\?customer=cus_Fixture&limit=100$/);
    assert.equal(body,undefined);
    return {data:[createResponse()],has_more:false};
  }
  assert.equal(await scheduleFounding({attempt,claim,stripe,now:claim.start_at*1000}),'sub_sched_Fixture');
  await assert.rejects(scheduleFounding({attempt,claim,now:claim.start_at*1000,stripe:async()=>({data:[],has_more:false})}));
});

test('rejects a longer term, an alternate price and a schedule that keeps billing', () => {
  for (const change of [
    s=>s.phases[0].end_date+=86400,
    s=>s.phases[0].items[0].price=LIVE_BILLING_PRICES.standard.id,
    s=>s.end_behavior='release',
    s=>s.livemode=false,
    s=>s.default_settings.default_payment_method='pm_Other',
    s=>s.phases.push(s.phases[0]),
  ]) {
    const schedule = createResponse();
    change(schedule);
    assert.throws(()=>validateFiniteSchedule(schedule,attempt,claim));
  }
});

test('the legacy price transition never contacts live Stripe', async () => {
  let calls = 0;
  await assert.rejects(transitionFoundingPrice({},'rk_live_fixture',async()=>{calls++;},Date.now(),true),/separate acceptance/);
  assert.equal(calls,0);
});

test('Founding Checkout collects a payment method only after the server selects the live $99 price', async () => {
  const expected = LIVE_BILLING_PRICES.founding;
  const calls = [];
  async function fetcher(url,options) {
    calls.push(url);
    if (url.endsWith('/prices/' + expected.id)) return Response.json({
      ...expected,product:expected.productId,unit_amount:9900,active:true,livemode:true,
      currency:'cad',type:'recurring',billing_scheme:'per_unit',
      recurring:{interval:'month',interval_count:1,usage_type:'licensed'},
    });
    assert.match(url,/\/checkout\/sessions$/);
    const body = new URLSearchParams(options.body);
    assert.equal(body.get('mode'),'setup');
    assert.equal(body.get('payment_method_configuration'),'pmc_Fixture');
    assert.equal(body.has('line_items[0][price]'),false);
    return Response.json({
      id:'cs_live_Fixture',livemode:true,mode:'setup',customer:attempt.customerId,
      client_reference_id:attempt.userId,subscription:null,payment_intent:null,status:'open',
      expires_at:claim.start_at+1200,url:'https://checkout.stripe.com/c/setup/fixture',
      metadata:{orbital_attempt_id:attempt.attemptId,orbital_plan:'founding'},
    });
  }
  const session = await openFoundingSetup({attempt,key:'rk_live_fixture',fetcher,
    paymentConfiguration:'pmc_Fixture',now:claim.start_at*1000});
  assert.equal(session.sessionId,'cs_live_Fixture');
  assert.equal(calls.length,2);
});
