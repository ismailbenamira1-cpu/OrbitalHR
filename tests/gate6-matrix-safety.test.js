import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HOMES,HOSTS,PILLARS,buildMatrix,evaluatePillars} from '../src/data/corridors.js';
const base={homeCountry:'Canada',hostRegion:'United Kingdom',daysUsed:0,role:'Individual Contributor',certificateStatus:'Not filed'};
test('all 42 matrix cells retain unverified source status and valid screening levels',()=>{
 const cells=buildMatrix();assert.equal(cells.length,42);
 for(const c of cells)assert.equal(c.lastVerified,'Source review pending');
 for(const homeCountry of HOMES)for(const hostRegion of HOSTS)for(const daysUsed of [0,1,29,30,46,60,90,120,183,365]){
 const out=evaluatePillars({...base,homeCountry,hostRegion,daysUsed});
 for(const p of PILLARS){assert.ok(['OK','WATCH','CRITICAL','BREACH'].includes(out[p].level));assert.equal(out[p].lastVerified,'Source review pending');assert.ok(out[p].action);}
 assert.notEqual(out.pe.subRisks.taxResidency.level,'BREACH');
 }
});
test('missing or invalid corridor inputs never silently produce an OK result',()=>{
 for(const patch of [{homeCountry:'Unknown'},{hostRegion:'Unknown'},{daysUsed:null},{daysUsed:undefined},{daysUsed:''},{daysUsed:' '},{daysUsed:-1},{daysUsed:NaN},{daysUsed:Infinity},{daysUsed:1.5},{daysUsed:true}]){
 const out=evaluatePillars({...base,...patch});
 for(const p of PILLARS){assert.equal(out[p].level,'WATCH');assert.equal(out[p].reviewRequired,true);assert.equal(out[p].limit,null);}
 assert.equal(out.pe.subRisks.taxResidency.level,'WATCH');
 }
 assert.equal(evaluatePillars({...base,daysUsed:'0'}).visa.level,'OK');
});
