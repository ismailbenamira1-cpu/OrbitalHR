import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduledPaidThrough} from '../supabase/functions/_shared/scheduled-entitlement.js';
const start=1798761600,end=1830297600,binding={attemptId:'a',start,end},p={attemptId:'a',amount:9900,currency:'cad',invoiceId:'in_a',chargeId:'ch_a',coverageStart:start,coverageEnd:start+31*86400};
test('no payment grants no entitlement',()=>assert.deepEqual(scheduledPaidThrough({binding,periods:[],now:start*1000}),{paidThrough:null,paidMonths:0,active:false}));
test('verified contiguous payment grants only bounded coverage',()=>{const r=scheduledPaidThrough({binding,periods:[p],now:start*1000});assert.equal(r.paidMonths,1);assert.equal(r.paidThrough,new Date(p.coverageEnd*1000).toISOString());assert.equal(r.active,true);assert.equal(scheduledPaidThrough({binding,periods:[p],now:p.coverageEnd*1000}).active,false);});
test('reject gaps, overlaps, duplicate evidence and foreign attempts',()=>{for(const q of [{...p,coverageStart:start+1},{...p,attemptId:'b'},{...p,amount:0}])assert.throws(()=>scheduledPaidThrough({binding,periods:[q],now:start*1000}));assert.throws(()=>scheduledPaidThrough({binding,periods:[p,p],now:start*1000}));});
