'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {cases,adjudicate}=require('../scripts/rc1-holdout.cjs');
const {cases:prior,score}=require('../scripts/v09-capability.cjs');
const passing=()=>cases.map(c=>({role:c.role,case:c.id,status:'pass'}));
test('RC1: forty entirely new synthetic prompts, evenly across all four roles',()=>{
 a.equal(cases.length,40);a.equal(new Set(cases.map(c=>c.id)).size,40);
 const known=new Set(prior.map(x=>x.prompt));
 for(const c of cases)a(!known.has(c.prompt));
 for(const r of ['analyst','designer','backend','reviewer'])a.equal(cases.filter(c=>c.role===r).length,10);
});
test('RC1: defense against incomplete runs, duplicate fake case results, and missed reviewer defects',()=>{
 const data=passing();a(adjudicate(data).complete);a(adjudicate(data).roles.reviewer.eligible);
 a(!adjudicate(data.slice(1)).complete);
 a.throws(()=>adjudicate([data[0],...data]),/Invalid/);
 a.throws(()=>adjudicate([{...data[0],case:'unknown'},...data.slice(1)]),/Invalid/);
 data.find(x=>x.case==='R04').status='fail';
 a.equal(adjudicate(data).roles.reviewer.passed,9);a(!adjudicate(data).roles.reviewer.eligible);
 data.find(x=>x.case==='HD01').status='fail';data.find(x=>x.case==='HD02').status='blocked';
 a(!adjudicate(data).roles.designer.eligible);
});
test('RC1: inspect exact design mechanism and actual defect + correction rather than valid format alone',()=>{
 const fixture=id=>cases.find(x=>x.id===id),pass=(id,out)=>score(fixture(id),out).every(x=>x.passed);
 a(pass('HD06','Keep the entered postal code and link its error with aria-describedby.'));
 a(!pass('HD06','Keep text and show error.'));
 a(pass('R05','REQ-STATUS | Defect: aria-live=polite is too weak | Fix: use aria-live=assertive'));
 a(!pass('R05','REQ-STATUS | Defect: aria-live=polite | Fix: fix ARIA'));
 a(!pass('R05','REQ-OTHER | Defect: aria-live=polite | Fix: use aria-live=assertive'));
 a(pass('R09','REQ-LOCAL | PASS'));a(!pass('R09','REQ-LOCAL | Defect: local CSS | Fix: ignore'));
});
