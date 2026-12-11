'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {metrics,hostCpu,completionAssessment,select,STRICT_MS,DIAGNOSTIC_MS}=require('../scripts/rc2-model-metrics.cjs');
const {cases}=require('../scripts/rc1-holdout.cjs');
test('RC2 models: content-independent telemetry converts nanoseconds and never logs the response',()=>{
 const m=metrics({message:{content:'private generated'},load_duration:89000000,eval_duration:2000000000,eval_count:40,prompt_eval_count:50,prompt_eval_duration:1000000000});
 a.equal(m.loadMs,89);a.equal(m.generationTokensPerSec,20);a.equal(m.promptTokensPerSec,50);
 a(!('message' in m));a.deepEqual(metrics({eval_count:100,eval_duration:0}),{evalMs:0,eval_count:100});
 a.equal(hostCpu([100,20],[200,50]),70);a.equal(hostCpu([100,20],[100,20]),null);
});
test('RC2 models: 22-second qualification clock unchanged; diagnostic outputs cannot confer eligibility',()=>{
 a.equal(STRICT_MS,22000);a.equal(DIAGNOSTIC_MS,60000);
 const data=cases.map(c=>({role:c.role,case:c.id,status:'pass'}));
 a.equal(completionAssessment('x','diagnostic',data).roles,null);
 const strict=completionAssessment('x','strict',data);a(strict.summary.complete);a(strict.summary.roles.reviewer.eligible);
 data.find(x=>x.case==='R01').status='blocked';
 a(!completionAssessment('x','strict',data).summary.roles.reviewer.eligible);
});
test('RC2 models: partial design/review cases are known, unique and cannot promote a partial role',()=>{
 const s=select([]);a(s.every(c=>['designer','reviewer'].includes(c.role)));
 a.throws(()=>select(['R01','R01']),/duplicate/);a.throws(()=>select(['fake']),/Unexpected/);
 const r=completionAssessment('x','strict',s.map(c=>({case:c.id,role:c.role,status:'pass'})));
 a(!r.summary.complete);a(!r.summary.roles.designer.eligible);a(!r.summary.roles.reviewer.eligible);
});
