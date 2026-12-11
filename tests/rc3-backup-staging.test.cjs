'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {Store}=require('../dist/core');
const {Engine}=require('../dist/engine');
const {createEncryptedBackup,restoreEncryptedBackup,inspectBackupStaging}=require('../dist/rc1-backup');
const password='only a synthetic backup passphrase';
const posix=process.platform!=='win32';
const makeSandbox=t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-rc3-staging-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
};
const makeStage=(dir,name,kind)=>{
  const out=path.join(dir,name);fs.mkdirSync(out,{mode:0o700});
  if(kind)fs.writeFileSync(path.join(out,'.nexus-stage-v1'),`NEXUS private ${kind} staging v1\n`,{mode:0o600});
  return out;
};
test('interrupted-stage fixtures, mixed files and recovered originals are never modified',t=>{
  const dir=makeSandbox(t);
  const work=makeStage(dir,'.nexus-backup-work-AbC123','backup');
  const restore=makeStage(dir,'.nexus-restore-DeF456','restore');
  const finished=makeStage(dir,'NEXUS-restored-ZZZ123','restore');
  const legacy=makeStage(dir,'.nexus-backup-work-LEGA01');
  const mixed=makeStage(dir,'.nexus-backup-work-MIXED1','backup');
  const unrecognized=makeStage(dir,'.nexus-restore-not-a-stage','restore');
  const entries=[[work,'nexus.sqlite'],[restore,'workflow.sqlite'],[finished,'nexus.sqlite'],[legacy,'nexus.sqlite'],[mixed,'OWNER-COPY.sqlite'],[unrecognized,'nexus.sqlite']];
  for(const [parent,file] of entries)fs.writeFileSync(path.join(parent,file),'synthetic file must not be inspected or removed');
  const detail=inspectBackupStaging(dir);
  assert.equal(detail.recognized,1);assert.equal(detail.unknown,2);assert.equal(detail.truncated,false);
  assert.equal(detail.platformPrivateMode,posix?'posix-mode':'windows-acl-unverified');
  const result=inspectBackupStaging(dir,'restore');assert.equal(result.recognized,1);assert.equal(result.unknown,1);
  for(const [parent,file] of entries)assert.equal(fs.readFileSync(path.join(parent,file),'utf8'),'synthetic file must not be inspected or removed');
});
test('active backup stage is reported without changes, new staging is private, RC2 remains readable',async t=>{
  const dir=makeSandbox(t),root=path.join(dir,'data');fs.mkdirSync(root,{mode:0o700});
  const core=new Store(path.join(root,'nexus.sqlite')), flow=new Engine(path.join(root,'workflow.sqlite'));
  t.after(()=>{flow.close();core.close();});
  core.createProject({name:'Synthetic data',brief:'Only for staging validation',autonomy:1});
  const destination=path.join(dir,'backup.nexusbak');
  const pending=createEncryptedBackup({root,destination,password,settings:{},sourceVersion:'1.0.0-rc.2'});
  const stage=fs.readdirSync(root).find(name=>name.startsWith('.nexus-backup-work-'));
  try {
    assert.ok(stage);
    assert.equal(inspectBackupStaging(root).recognized,1);
    if(posix){
      assert.equal(fs.statSync(path.join(root,stage)).mode&0o777,0o700);
      for(const file of ['nexus.sqlite','workflow.sqlite','.nexus-stage-v1'])assert.equal(fs.statSync(path.join(root,stage,file)).mode&0o777,0o600);
    }
  }finally{await pending;}
  assert.equal(inspectBackupStaging(root).recognized,0);
  const restored=restoreEncryptedBackup({source:destination,destinationParent:dir,password});
  assert.equal(restored.source,'1.0.0-rc.2');
  assert.notEqual(restored.folder,root);
  assert.equal(inspectBackupStaging(dir,'restore').recognized,0);
  if(posix)assert.equal(fs.statSync(restored.folder).mode&0o777,0o700);
});
test('refuses non-directory source and POSIX public or redirected restore parent before any restore writes',t=>{
  const dir=makeSandbox(t);
  assert.throws(()=>restoreEncryptedBackup({source:dir,destinationParent:dir,password}),/not a regular file/);
  if(!posix)return;
  const pub=path.join(dir,'public');fs.mkdirSync(pub);fs.chmodSync(pub,0o755);
  const link=path.join(dir,'redirect');fs.symlinkSync(dir,link);
  for(const destinationParent of [pub,link])assert.throws(()=>restoreEncryptedBackup({source:dir,destinationParent,password}),/owner-only directory/);
  assert.deepEqual(fs.readdirSync(dir).sort(),['public','redirect']);
  assert.deepEqual(fs.readdirSync(pub),[]);
});
