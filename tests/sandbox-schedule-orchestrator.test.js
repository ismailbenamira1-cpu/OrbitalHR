import test from 'node:test';
import assert from 'node:assert/strict';
import {orchestrateSandboxSchedule} from '../supabase/functions/_shared/sandbox-schedule-orchestrator.js';
test('schedule orchestration disabled by default and rejects live checkout',async()=>{
 for(const flags of [{},{enabled:true},{enabled:false,liveCheckoutEnabled:false}]){
 await assert.rejects(orchestrateSandboxSchedule(flags),/disabled/);
 }
});
test('schedule orchestration requires matching persisted identity before retrieval',async()=>{
 await assert.rejects(orchestrateSandboxSchedule({enabled:true,liveCheckoutEnabled:false,attempt:{userId:'a'},evidence:{userId:'b'}}),/evidence/);
});
