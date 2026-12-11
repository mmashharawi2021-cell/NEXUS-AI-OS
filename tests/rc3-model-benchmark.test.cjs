'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {cases,development,prompt}=require('../scripts/rc3-model-fixtures.cjs');
const {adjudicate,grade,digest,select}=require('../scripts/rc3-model-benchmark.cjs');
const {cases:prior1}=require('../scripts/rc1-holdout.cjs');
const {cases:prior0}=require('../scripts/v09-capability.cjs');
test('RC3 separate frozen dev split and independent acceptance, ten per role',()=>{
 a.equal(cases.length,40);a.equal(new Set(cases.map(c=>c.id)).size,40);
 const prior=new Set([...prior0,...prior1].map(c=>c.prompt));
 for(const c of cases){
  a(!prior.has(prompt(c,'baseline'))&&!prior.has(prompt(c,'concise')));
  a(!development.some(d=>d.id===c.id||d.scenario===c.scenario));
  a(prompt(c,'concise').includes(c.scenario));
 }
 for(const r of ['analyst','designer','backend','reviewer'])a.equal(cases.filter(c=>c.role===r).length,10);
 a.match(digest(),/^[0-9a-f]{64}$/);
 a.throws(()=>select(['N-D01','N-D01']),/repeated/);
});
test('RC3 mixed styles, incomplete role and diagnostics cannot confer production eligibility',()=>{
 const rows=cases.map(c=>({role:c.role,case:c.id,status:'pass',style:'concise',mode:'strict'}));
 a(adjudicate(rows,'concise','strict').teamEligible);
 a(!adjudicate(rows.slice(1),'concise','strict').teamEligible);
 a.throws(()=>adjudicate([{...rows[0],style:'baseline'},...rows.slice(1)],'concise','strict'),/mixed evidence/);
 rows.find(x=>x.case==='N-R01').status='fail';
 const singleDefect=adjudicate(rows,'concise','strict');
 a.equal(singleDefect.roles.reviewer.pass,9);a(!singleDefect.roles.reviewer.eligible);
 const slow=rows.map(x=>({...x,status:'pass',mode:'diagnostic'}));
 a(!adjudicate(slow,'concise','diagnostic').teamEligible);
});
test('RC3 review requires exact requirement first field, observed defect, concrete fix and clean controls',()=>{
 const f=(id,out)=>grade(cases.find(c=>c.id===id),out).every(x=>x.passed);
 a(f('N-R01','REQ-TRAYS | Defect: current bound 18 | Fix: reject >17 trays'));
 a(!f('N-R01','NOT-REQ-TRAYS | Defect: current bound 18 | Fix: reject >17 trays'));
 a(!f('N-R01','REQ-TRAYS | Defect: current bound 18 | Fix: improve'));
 a(f('N-R09','REQ-CLASS | PASS'));a(!f('N-R09','REQ-CLASS | Defect: PASS'));
});
