'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Engine}=require('../dist/engine');
const {WORKFORCE_LIMITS}=require('../dist/workforce');
const p={id:'team-project',name:'Harbor',brief:'Harbor roster release label',status:'draft',autonomy:1};
const alternate={...p,id:'other-project'};
const proposals={name:'Specialist candidate',skills:['offline'],model:'fixture:local'};
const fixtureId='ollama:'+proposals.model;
const requiredReport='Harbor OFFLINE-RUN test label is included. The on-screen field needs an accessible label and visible focus ring. Conditions include handling 12 requests offline and no claim of actual execution. Use label for="ticket".';
function answer(role){
 return role==='backend'?JSON.stringify({files:[{path:'index.html',content:'<h1>Help desk</h1>'}]}):requiredReport;
}
const fixture=(sideEffect)=>({id:fixtureId,extraSpendUsd:0,async generate(input){
  let request;try{request=JSON.parse(input);}catch{}
  sideEffect?.(request);
  if(request)return answer(request.role);
  if(input.includes('Return exactly one file'))return answer('backend');
  return requiredReport;
}});
function setup(t,file=':memory:'){const e=new Engine(file);t.after(()=>e.close());e.plan(p,'verified-office');return e;}
function manager(e,role){
 const s=e.workforce.snapshot().staff.find(x=>x.kind==='legacy'&&x.role===role);
 e.workforce.setManager(s.dept,s.id,true);return s;
}
function queued(e,m,role,n='Specialist candidate'){return e.workforce.propose(m.id,p.id,{...proposals,role,name:n});}
async function hire(e,role){const m=manager(e,role),request=queued(e,m,role,role+' trial');const result=await e.runHiringProbe(request.id,fixture());a.equal(result.status,'tested_pass');return e.workforce.reviewHire(result.id,result.rev,true);}
test('owner creates, renames and archives departments and can transfer an active profile',t=>{
 const e=setup(t),w=e.workforce,d=w.createDepartment('Mobile QA');
 w.renameDepartment(d.id,'Mobile QA North');a.equal(w.department(d.id).name,'Mobile QA North');
 const staff=w.snapshot().staff.find(r=>r.role==='analyst');w.moveStaff(staff.id,d.id);
 a.equal(w.staff(staff.id).dept,d.id);w.editStaff(staff.id,'Updated analyst',['accessibility']);
 a.equal(w.staff(staff.id).name,'Updated analyst');
 a.throws(()=>w.archiveDepartment(d.id),/active employees/);
 w.moveStaff(staff.id,staff.dept);w.archiveDepartment(d.id);a.equal(w.department(d.id).status,'archived');
 a.throws(()=>w.setManager('design',staff.id,true),/belong/);
});
test('manager proposal is scoped; hires require fresh passing evidence and owner approval',async t=>{
 const e=setup(t),w=e.workforce;
 const analyst=w.snapshot().staff.find(x=>x.role==='analyst');
 a.throws(()=>queued(e,analyst,'analyst'),/not authorized/);
 const m=manager(e,'analyst'),draft=queued(e,m,'analyst');
 a.throws(()=>w.propose(m.id,'invented',{...proposals,role:'analyst'}),/active project/);
 a.throws(()=>w.reviewHire(draft.id,draft.rev,true),/pass is required/);
 await a.rejects(e.runHiringProbe(draft.id,{...fixture(),id:'ollama:wrong'}),/not permitted/);
 const passed=await e.runHiringProbe(draft.id,fixture());
 a.equal(passed.status,'tested_pass');a.throws(()=>w.reviewHire(passed.id,draft.rev,true),/Stale/);
 w.setManager(m.dept,m.id,false);a.throws(()=>w.reviewHire(passed.id,passed.rev,true),/authorization/);
 w.setManager(m.dept,m.id,true);
 const approved=w.reviewHire(passed.id,passed.rev,true);
 a.equal(approved.dept,m.dept);a.equal(approved.model,proposals.model);
 a.throws(()=>queued(e,approved,'analyst'),/not authorized/);
 w.archiveStaff(approved.id);a.equal(w.staff(approved.id).status,'archived');
});
test('failed competence tests stop at two attempts; pending request cap applies',async t=>{
 const e=setup(t),w=e.workforce,m=manager(e,'reviewer');
 const r=queued(e,m,'reviewer');
 const bad={...fixture(),async generate(){return 'Review note without required associations.';}};
 const first=await e.runHiringProbe(r.id,bad),last=await e.runHiringProbe(r.id,bad);
 a.equal(first.attempts,1);a.equal(last.attempts,2);a.equal(last.status,'tested_fail');
 await a.rejects(e.runHiringProbe(r.id,bad),/not permitted/);
 a.throws(()=>w.reviewHire(r.id,last.rev,true),/pass is required/);
 for(let i=1;i<WORKFORCE_LIMITS.openRequests;i++)queued(e,m,'reviewer','Candidate '+i);
 a.throws(()=>queued(e,m,'reviewer'),/limit/);
});
test('team prevents mixed active probes and task requests; stopping consumes the probe',async t=>{
 const e=setup(t),m=manager(e,'analyst'),r=queued(e,m,'analyst');
 const delayed={...fixture(),generate:async(_p,signal)=>await new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(signal.reason);
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
 })};
 const run=e.runHiringProbe(r.id,delayed);
 await a.rejects(e.runNext(p,fixture(),'en'),/active run/);
 e.cancel();
 const result=await run;
 a.equal(result.status,'tested_fail');a.match(result.probe,/cancelled/);a.equal(e.tasks(p.id)[0].attempts,0);
});
test('multispecialist team completes V0.6 quality gates using trusted fixtures; exact worker and project memory stay scoped',async t=>{
 const e=setup(t),w=e.workforce;e.plan(alternate,'verified-office');
 const candidates=[];
 for(const r of ['analyst','designer','backend','reviewer'])candidates.push(await hire(e,r));
 const team=w.makeTeam(p.id,'Temporary delivery',candidates.map(x=>x.id));
 const assigned=w.assignByFit(team.id);a.equal(assigned.length,4);
 a.throws(()=>w.archiveTeam(team.id),/Complete/);
 a.throws(()=>w.archiveStaff(candidates[0].id),/team/);
 await a.rejects(e.runNext(p,{...fixture(),id:'ollama:wrong'},'en'),/tested local model/);
 const old=w.snapshot().staff.find(x=>x.kind==='legacy'&&x.role==='analyst');
 for(const [id,mark] of [[candidates[0].id,'NEW_ROSTER_47'],[old.id,'LEGACY_ROSTER_51']]){
  const n=e.knowledge.create({scope:'employee',scopeId:id,kind:'decision',title:'Harbor roster',body:'Harbor roster '+mark,confidence:'high',source:'owner',reference:'Synthetic memo'});
  e.knowledge.approve(n.id,n.rev);
 }
 a(JSON.stringify(e.memoryFor(p,'analyst')).includes('NEW_ROSTER_47'));
 a(!JSON.stringify(e.memoryFor(p,'analyst')).includes('LEGACY_ROSTER_51'));
 a(!JSON.stringify(e.memoryFor(alternate,'analyst')).includes('NEW_ROSTER_47'));
 a.deepEqual(e.knowledge.retrieve({projectId:p.id,employeeId:old.id,department:old.dept},'Harbor').notes,[]);
 let observed;
 for(let i=0;i<4;i++){
  const task=await e.runNext(p,fixture(msg=>{if(i===0)observed=msg.approvedKnowledge;}),'en');
  a.equal(task.status,'review');e.review(p,task.id,true);
 }
 a(JSON.stringify(observed).includes('NEW_ROSTER_47'));
 const plan={path:'index.html',required:['Help desk'],forbidden:['<script']};
 const result=e.runApprovedQuality(p,e.prepareQuality(p,plan));a.equal(result.status,'passed');
 a.match(result.runtime,/blocked/);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-team-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const out=e.exportProject(p,dir);a.match(fs.readFileSync(path.join(out,'index.html'),'utf8'),/Help desk/);
 const audit=e.auditLog(p.id);a(audit.events.some(x=>x.staff_id===candidates[0].id&&x.type==='task.started'));
 a.equal(w.snapshot().staff.find(x=>x.id===candidates[0].id).successes,1);
 w.archiveTeam(team.id);w.archiveStaff(candidates[0].id);
});
test('unverified employees cannot fill an automated team and team size stays bounded',t=>{
 const e=setup(t),w=e.workforce,ids=w.snapshot().staff.map(s=>s.id);
 a.throws(()=>w.makeTeam(p.id,'Duplicate',[ids[0],ids[0]]),/distinct/);
 const t1=w.makeTeam(p.id,'Legacy team',ids);
 a.throws(()=>w.assignByFit(t1.id),/No verified/);
 a(e.tasks(p.id).every(task=>!w.assigned(task.id)));
});
test('database enforces one active model job across two extension engine instances',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-lock-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'shared.sqlite'),first=setup(t,file),second=new Engine(file);t.after(()=>second.close());
 second.plan(alternate,'verified-office');
 const maint=manager(second,'analyst'),request=queued(second,maint,'analyst');
 const hold={...fixture(),generate:async(_p,signal)=>await new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(signal.reason);
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
 })};
 const active=first.runNext(p,hold,'en');const finallyCheck=a.rejects(active,/cancelled/i);
 await a.rejects(second.runNext(alternate,fixture(),'en'),/active model job/);
 await a.rejects(second.runHiringProbe(request.id,fixture()),/active model job/);
 first.cancel();await finallyCheck;
 a.equal((await second.runNext(alternate,fixture(),'en')).status,'review');
});
