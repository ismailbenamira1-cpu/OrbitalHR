import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSandboxWebhook} from '../supabase/functions/_shared/sandbox-webhook-reconciliation.js';
test('disabled by default and live flag fail closed',async()=>{await assert.rejects(reconcileSandboxWebhook({}));await assert.rejects(reconcileSandboxWebhook({enabled:true}));});
test('invalid signature never reaches transport or database',async()=>{let calls=0;await assert.rejects(reconcileSandboxWebhook({enabled:true,liveCheckoutEnabled:false,raw:'{}',signature:'invalid',secret:'whsec_test',transport:{retrieveInvoice:()=>{calls++;}},loadBinding:()=>{calls++;},reconcile:()=>{calls++;}}));assert.equal(calls,0);});
