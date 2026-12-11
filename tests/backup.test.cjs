'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {Engine}=require('../dist/engine');
const project={id:'backup-project',name:'Backup',brief:'Harbor register',status:'draft',autonomy:1};
const note={scope:'project',scopeId:project.id,kind:'requirement',title:'Harbor register',body:'Exact approval mark HARBOR-12',source:'owner',reference:'Known source',confidence:'high'};
function make(t){const e=new Engine(':memory:');t.after(()=>e.close());e.plan(project,'verified-office');return e;}
function sign(payload){return {payload,sha256:createHash('sha256').update(JSON.stringify(payload)).digest('hex')};}
test('checksummed memory backup restores expectably into an empty matching scope and needs fresh approval',t=>{
  const source=make(t),target=make(t);const old=source.knowledge.create(note);source.knowledge.approve(old.id,old.rev);
  const backup=JSON.parse(JSON.stringify(source.knowledge.backup()));
  assert.equal(target.knowledge.restoreBackup(backup),1);
  const restored=target.knowledge.list('project',project.id)[0];
  assert.equal(restored.id,old.id);assert.equal(restored.body,old.body);assert.equal(restored.sourceAt,old.sourceAt);
  assert.equal(restored.rev,2);assert.equal(restored.confidence,'low');assert.equal(restored.status,'pending');
  assert.equal(target.memoryFor(project,'analyst').notes.length,0);
  target.knowledge.approve(restored.id,restored.rev);assert.equal(target.memoryFor(project,'analyst').notes.length,1);
  assert.throws(()=>target.knowledge.restoreBackup(backup),/empty memory/);
  assert.equal(target.knowledge.list('project',project.id).length,1);
});
test('bad checksum, forged authority, missing scope, duplicates and unsafe strings fail closed',t=>{
  const src=make(t),target=make(t),unknown=new Engine(':memory:');t.after(()=>unknown.close());
  src.knowledge.create(note);const copy=src.knowledge.backup();
  assert.throws(()=>target.knowledge.restoreBackup({...copy,sha256:'wrong'}),/damaged/);
  assert.throws(()=>unknown.knowledge.restoreBackup(copy),/scope/);
  assert.throws(()=>target.knowledge.restoreBackup(sign({...copy.payload,notes:[copy.payload.notes[0],copy.payload.notes[0]]})),/duplicate/);
  assert.throws(()=>target.knowledge.restoreBackup(sign({...copy.payload,notes:[{...copy.payload.notes[0],body:'password: SyntheticNonCredential123'}]})),/credential/);
  assert.equal(target.knowledge.list('project',project.id).length,0);
  const forged=sign({...copy.payload,notes:[{...copy.payload.notes[0],status:'approved',confidence:'high'}]});
  target.knowledge.restoreBackup(forged);
  assert.equal(target.memoryFor(project,'analyst').notes.length,0);
});
