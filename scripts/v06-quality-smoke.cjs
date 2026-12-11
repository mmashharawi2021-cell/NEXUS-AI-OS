'use strict';
// The QA owner is simulated for a synthetic smoke project. Generated files are never executed.
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Engine,OllamaProvider}=require('../dist/engine');
const {Store}=require('../dist/core');
async function main(){
  const provider=new OllamaProvider(process.argv[2]||'qwen2.5-coder:3b');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-v06-smoke-'));
  const db=new Store(path.join(dir,'store.sqlite'));const file=path.join(dir,'workflow.sqlite');let e=new Engine(file);
  const log=(step,extra={})=>console.log(JSON.stringify({step,...extra}));
  try{
    const p=db.createProject({name:'Water Desk',brief:'Draft one tiny offline static page at exactly index.html (no enclosing directory, no other files). Put heading Water Desk on the page. No script, network, dependencies or install commands. For reports respond in one short paragraph of 50–85 words with concrete checks and no claim of execution.',autonomy:1});
    assert.equal(e.plan(p,'verified-office').length,4);
    const submit=async(role)=>{
      const start=Date.now();
      const t=role==='backend'?await e.runWithCorrection(p,provider,'en'):await e.runNext(p,provider,'en');
      log('generated',{role:t.role,status:t.status,attempt:t.attempts,seconds:(Date.now()-start)/1000});
      assert.equal(t.role,role);assert.equal(t.status,'review',t.error||undefined);e.review(p,t.id,true);
    };
    for(const role of ['analyst','designer','backend','reviewer'])await submit(role);
    const plan={path:'index.html',required:['Water Desk','SHIFT_READY_06'],forbidden:['<script','https://','http://']};
    assert.throws(()=>e.exportProject(p,dir),/static acceptance/);
    const first=e.runApprovedQuality(p,e.prepareQuality(p,plan));
    assert.equal(first.status,'failed');
    assert(first.checks.some(x=>x.item==='SHIFT_READY_06'&&!x.pass));
    log('semantic-rejected',{runtime:first.runtime,failed:first.checks.filter(c=>!c.pass).map(c=>c.kind+': '+c.item)});
    e.reopenAfterQuality(p);
    for(const role of ['backend','reviewer'])await submit(role);
    const updated=e.runApprovedQuality(p,e.prepareQuality(p,plan));
    log('static-after-correction',{status:updated.status,checks:updated.checks.length,runtime:updated.runtime});
    assert.equal(updated.status,'passed',JSON.stringify(updated.checks.filter(c=>!c.pass)));
    const out=e.exportProject(p,dir);
    assert(fs.readFileSync(path.join(out,'index.html'),'utf8').includes('SHIFT_READY_06'));
    e.close();e=new Engine(file);
    const audit=e.auditLog(p.id);
    assert.equal(audit.quality.length,2);assert(audit.events.some(x=>x.role==='backend'&&x.attempt===2&&x.actor==='specialist'));
    log('PASS',{approvals:4,qualityRuns:2,exported:'index.html (inert text only)',auditEvents:audit.events.length});
  }finally{e.close();db.close();fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
