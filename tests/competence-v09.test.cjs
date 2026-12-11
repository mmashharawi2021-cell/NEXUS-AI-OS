'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {cases,score,summarize}=require('../scripts/v09-capability.cjs');
const {parseArtifacts}=require(process.env.NEXUS_ENGINE||'../dist/engine');
const one=id=>cases.find(x=>x.id===id);
const pass=(id,output)=>score(one(id),output,parseArtifacts).every(x=>x.passed);
test('40 unique synthetic cases evenly split across all four roles',()=>{
 a.equal(cases.length,40);a.equal(new Set(cases.map(c=>c.id)).size,40);
 for (const role of ['analyst','designer','backend','reviewer'])a.equal(cases.filter(c=>c.role===role).length,10);
});
test('review requires the correct traceability ID, actual defect, and actionable linked correction',()=>{
 a(pass('R01','REQ-A11 | Defect: label for wrong does not match ticket | Fix: set for="ticket"'));
 a(!pass('R01','REQ-OTHER | Defect: label for wrong does not match ticket | Fix: set for="ticket"'));
 a(!pass('R01','REQ-A11 | Defect: label for wrong does not match ticket | Fix: fix it'));
 a(!pass('R01','REQ-A11 | Defect: maybe looks good | Fix: set for="ticket"'));
 a(pass('R09','REQ-LABEL | PASS'));a(!pass('R09','REQ-LABEL | Defect: PASS'));
});
test('backend checks the structured manifest, exact requested content, and no scripts',()=>{
 const html='<h1>Water Desk</h1><button>Submit</button>';
 a(pass('B01',JSON.stringify({files:[{path:'index.html',content:html}]})));
 a(!pass('B01',JSON.stringify({files:[{path:'else/index.html',content:html}]})));
 a(!pass('B01',JSON.stringify({files:[{path:'index.html',content:html+'<script></script>'}]})));
});
test('at least 9 per role and all eight reviewer defects are required without lowering standards',()=>{
 const results=cases.map(c=>({role:c.role,case:c.id,status:'pass'}));
 a(summarize(results).roles.reviewer.eligible);
 results.find(x=>x.case==='R01').status='fail';
 a.equal(summarize(results).roles.reviewer.passed,9);
 a(!summarize(results).roles.reviewer.eligible);
 results.find(x=>x.case==='A01').status='blocked';
 results.find(x=>x.case==='A02').status='fail';
 a(!summarize(results).roles.analyst.eligible);
});
