import test from 'node:test';
import assert from 'node:assert/strict';
import {webhookDatabaseGateway} from '../supabase/functions/_shared/webhook-database-gateway.js';
test('customer login cannot invoke binding lookup',async()=>{let calls=0;const sql={begin:fn=>fn(async()=>{calls++;return calls===2?[{role:'orbital_webhook_executor',login:'orbital_schedule_server'}]:[];})};await assert.rejects(webhookDatabaseGateway(sql).loadBinding('sub_test'));assert.equal(calls,2);});
test('dedicated login maps binding evidence',async()=>{let calls=0;const sql={begin:fn=>fn(async()=>{calls++;return calls===2?[{role:'orbital_webhook_executor',login:'orbital_webhook_server'}]:calls===3?[{attempt_id:'a',user_id:'u',start_epoch:'100',end_epoch:'200',version:'1'}]:[];})};const b=await webhookDatabaseGateway(sql).loadBinding('sub_test');assert.equal(b.version,1);assert.equal(b.start,100);});
