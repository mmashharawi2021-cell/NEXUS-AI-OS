'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Engine}=require('../dist/engine');
const {acceptancePlan,checkText}=require('../dist/quality');
const {CAPABILITY_FIXTURES,capabilityChecks}=require('../dist/model-eval');
const project={id:'qa-test',name:'Desk',brief:'Offline bulletin',status:'draft',autonomy:1};
const plan={path:'index.html',required:['SHIFT_READY_06'],forbidden:['<script']};
const report='Fixture: The offline bulletin shows the expected status. Verify requirements and record each decision; do not claim that a browser test executed. '.repeat(2);
const files=(correct)=>JSON.stringify({files:[{path:'index.html',content:'<!doctype html><h1>Desk '+(correct?'SHIFT_READY_06':'WAITING')+'</h1>'}]});
const provider=(correct=false)=>({id:'fixture',extraSpendUsd:0,async generate(p){return JSON.parse(p).role==='backend'?files(correct):report;}});
function sandbox(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-qa-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
async function approve(e,p,pr,n=4){for(let i=0;i<n;i++){const x=await e.runNext(p,pr,'en');a.equal(x.status,'review');e.review(p,x.id,true);}}
test('semantic acceptance checks exact paths and Unicode-normalized literals, not just manifest syntax',()=>{
  const p=acceptancePlan({path:'index.html',required:['Café'],forbidden:['blocked']});
  a(checkText([{path:'index.html',content:'Cafe\u0301'}],p).every(x=>x.pass));
  a.equal(checkText([{path:'site/index.html',content:'Café'}],p)[0].pass,false);
  a.throws(()=>acceptancePlan({path:'index.html',required:[],forbidden:[]}),/required/);
  a.throws(()=>acceptancePlan({path:'index.html',required:['yes'],forbidden:['yes']}),/contradict/);
});
test('approval requires accepted drafts and locks exact immutable criteria, project, and expiry',async t=>{
  const e=new Engine(':memory:');t.after(()=>e.close());
  e.plan(project,'verified-office');
  a.throws(()=>e.prepareQuality(project,plan),/Approve all/);
  await approve(e,project,provider(true));
  const approval=e.prepareQuality(project,plan);
  a.throws(()=>e.runApprovedQuality(project,{...approval,expires:1}),/expired/);
  a.throws(()=>e.runApprovedQuality(project,{...approval,plan:{...plan,required:['changed']}}),/changed/);
  a.throws(()=>e.runApprovedQuality({...project,id:'different'},approval),/verification workflow/);
  a.equal(e.auditLog(project.id).quality.length,0);
});
test('full fixture cycle: fail, human correction, re-review, fresh approval, draft export, durable audit',async t=>{
  const d=sandbox(t),file=path.join(d,'qa.sqlite');let e=new Engine(file);t.after(()=>e.close());
  e.plan(project,'verified-office');await approve(e,project,provider(false));
  const qaStatus=()=>e.snapshot().qaProjects[0].status;
  a.equal(qaStatus(),'pending');
  const first=e.prepareQuality(project,plan);
  a.throws(()=>e.exportProject(project,d),/static acceptance/);
  const fail=e.runApprovedQuality(project,first);
  a.equal(fail.runtime,'blocked:no-approved-isolated-runner');a.equal(fail.status,'failed');a.equal(qaStatus(),'failed');
  a.throws(()=>e.runApprovedQuality(project,first),/already used/);
  a.throws(()=>e.exportProject(project,d),/static acceptance/);
  e.reopenAfterQuality(project);
  a.deepEqual(e.tasks(project.id).map(x=>x.status),['accepted','accepted','queued','queued']);
  a.deepEqual(e.tasks(project.id).map(x=>x.attempts),[1,1,1,1]);
  a.match(e.tasks(project.id)[2].feedback,/Include this exact text in that file, without translating: SHIFT_READY_06/);
  await approve(e,project,provider(true),2);
  a.equal(qaStatus(),'pending');
  a.throws(()=>e.runApprovedQuality(project,first),/changed/);
  const ready=e.runApprovedQuality(project,e.prepareQuality(project,plan));
  a.equal(ready.status,'passed');a.equal(ready.runtime,fail.runtime);a.equal(qaStatus(),'passed');
  const output=e.exportProject(project,d);a.match(fs.readFileSync(path.join(output,'index.html'),'utf8'),/SHIFT_READY_06/);
  e.close();e=new Engine(file);
  const audit=e.auditLog(project.id);
  a.equal(audit.quality.length,2);
  a(audit.events.some(x=>x.type==='quality.approved'&&x.actor==='owner'));
  a(audit.events.some(x=>x.role==='backend'&&x.model==='fixture'&&x.attempt===2&&x.actor==='specialist'));
  a(audit.events.some(x=>x.type==='project.exported'));
  a(audit.events.some(x=>x.type==='runtime.blocked'));
});
test('three failed-quality cycles are capped and cannot trigger another correction',async t=>{
  const e=new Engine(':memory:');t.after(()=>e.close());
  e.plan(project,'verified-office');await approve(e,project,provider(false));
  for(let i=1;i<=3;i++){
    a.equal(e.runApprovedQuality(project,e.prepareQuality(project,plan)).status,'failed');
    if(i<3){e.reopenAfterQuality(project);await approve(e,project,provider(false),2);}
  }
  a.equal(e.tasks(project.id).find(x=>x.kind==='files').attempts,3);
  a.throws(()=>e.reopenAfterQuality(project),/limit/);
  a.throws(()=>e.runApprovedQuality(project,e.prepareQuality(project,plan)),/Three static checks/);
});
test('capability scoring separates a valid but unsuitable manifest from a fitting role candidate',()=>{
  const f=CAPABILITY_FIXTURES.find(x=>x.role==='backend');
  const output=(p)=>JSON.stringify({files:[{path:p,content:'<h1>Help desk</h1>'}]});
  a(capabilityChecks(f,output('index.html')).every(c=>c.pass));
  a(capabilityChecks(f,output('demo/index.html')).some(c=>!c.pass));
  a.equal(capabilityChecks(f,'not JSON')[0].pass,false);
});
