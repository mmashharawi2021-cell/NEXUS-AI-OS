'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {Engine,companyProfile}=require('../dist/engine.js');
const project={id:'sample-site',name:'Engineering studio',brief:'Create a simple landing page.',status:'draft',autonomy:1};
const rawProfile={name:'  NEXUS Studio  ',services:'  Websites  ',policy:'No publication without approval.'};
const response='Goal: validate the sample workflow. The local team reviews requirements and tests carefully before approval. The proposed acceptance checks remain unexecuted.';
test('Office scenario gates four roles, retains rejected draft, and exports without touching the workspace',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-office-'));
  const workspace=path.join(dir,'original');fs.mkdirSync(workspace);
  const sentinel=path.join(workspace,'index.html');fs.writeFileSync(sentinel,'owner file');
  let e=new Engine(path.join(dir,'flow.sqlite'));
  const sent=[];const profile=companyProfile(rawProfile);
  const provider={id:'fixture',extraSpendUsd:0,async generate(prompt){const p=JSON.parse(prompt);sent.push(p);return p.role==='backend'?JSON.stringify({files:[{path:'index.html',content:'<h1>Sample draft</h1>'}]}):response;}};
  try{
    const planned=e.plan(project,'office');
    assert.deepEqual(planned.map(t=>t.role),['analyst','designer','backend','reviewer']);
    assert.throws(()=>e.plan(project,'office'),/already exists/);
    let t=await e.runNext(project,provider,'ar',profile);
    assert.equal(t.status,'review');
    await assert.rejects(e.runNext(project,provider),/requires review/);
    e.review(project,t.id,false,'Clarify audience and delivery.');
    assert.equal(e.history(project.id,t.id)[0].output,response);
    e.retry(project,t.id);
    t=await e.runNext(project,provider,'ar',profile);
    assert.equal(t.attempts,2);
    assert.equal(sent[1].revision.previousOutput,response);
    assert.equal(sent[1].revision.requiredCorrections,'Clarify audience and delivery.');
    assert.deepEqual(sent[1].companyProfile,profile);
    assert.equal(sent[1].workspaceInventory,null);
    e.review(project,t.id,true);
    for(const role of ['designer','backend','reviewer']){
      t=await e.runNext(project,provider,'ar',profile);
      assert.equal(t.role,role);assert.equal(t.status,'review');
      assert.throws(()=>e.exportProject(project,dir),/gates/);
      e.review(project,t.id,true);
    }
    assert.equal(sent[4].acceptedPriorArtifacts.at(-1).role,'backend');
    const out=e.exportProject(project,dir);
    assert.equal(fs.readFileSync(path.join(out,'index.html'),'utf8'),'<h1>Sample draft</h1>');
    assert.equal(fs.readFileSync(sentinel,'utf8'),'owner file');
    e.close();e=new Engine(path.join(dir,'flow.sqlite'));
    assert.equal(e.tasks(project.id).filter(x=>x.status==='accepted').length,4);
    assert.equal(e.history(project.id,planned[0].id).length,1);
  }finally{e.close();fs.rmSync(dir,{recursive:true,force:true});}
});
test('Office provider outage is surfaced and does not advance the workflow',async()=>{
  const e=new Engine(':memory:');try{
    e.plan(project,'office');
    await assert.rejects(e.runNext(project,{id:'local-offline',extraSpendUsd:0,async generate(){throw Error('Local provider unavailable');}}),/unavailable/);
    const [active,...others]=e.tasks(project.id);
    assert.equal(active.status,'blocked');assert.match(active.error,/unavailable/);
    assert(others.every(t=>t.status==='queued'));
    assert(e.snapshot().events.some(x=>x.type==='task.blocked'));
  }finally{e.close();}
});
test('Company profile validates lengths and does not accept arbitrary permission fields',()=>{
  assert.deepEqual(companyProfile({...rawProfile,executeShell:true}),{name:'NEXUS Studio',services:'Websites',policy:rawProfile.policy});
  assert.throws(()=>companyProfile({...rawProfile,name:' '}),/required/);
  assert.throws(()=>companyProfile({...rawProfile,policy:'x'.repeat(4001)}),/policy/);
});
