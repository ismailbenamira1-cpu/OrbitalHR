import test from 'node:test';import assert from 'node:assert/strict';import {createAuthenticatedSandboxSchedule as create} from '../supabase/functions/_shared/authenticated-sandbox-creation.js';
const userId='11111111-1111-4111-8111-111111111111',attemptId='22222222-2222-4222-8222-222222222222';
test('disabled and invalid identity fail before database access',async()=>{await assert.rejects(create({}),/disabled/);await assert.rejects(create({enabled:true,liveCheckoutEnabled:false,userId:'bad',attemptId}),/identity/);});
test('missing persisted evidence fails before Stripe access',async()=>{const sql={begin:async fn=>fn(async()=>[])};await assert.rejects(create({sql,userId,attemptId,enabled:true,liveCheckoutEnabled:false}),/evidence unavailable/);});
