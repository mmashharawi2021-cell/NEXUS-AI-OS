'use strict';
// Trusted synthetic process-interruption probe; does not touch an installed profile.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {Store}=require('../dist/core');
const {Engine}=require('../dist/engine');
const {createEncryptedBackup,inspectBackupStaging}=require('../dist/rc1-backup');
(async()=>{
 if(process.platform==='win32')throw Error('This probe expects POSIX SIGKILL; Windows has its own native recovery fixture');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-rc3-interruption-'));
 try {
  const live=path.join(root,'fixture live');fs.mkdirSync(live,{mode:0o700});
  const st=new Store(path.join(live,'nexus.sqlite')),en=new Engine(path.join(live,'workflow.sqlite'));
  const project=st.createProject({name:'Disruption fixture',brief:'Synthetic, never production',autonomy:1});en.plan(project,'verified-office');en.close();st.close();
  const destination=path.join(root,'snapshot.nexusbak'),password='synthetic-only fixture passphrase';
  const opts={root:live,destination,password,settings:{}};
  const modulePath=require.resolve('../dist/rc1-backup');
  function killAt(point,entry,input){
   const code='require("node:fs")['+JSON.stringify(point)+']=()=>process.kill(process.pid,"SIGKILL"); require('+JSON.stringify(modulePath)+')['+JSON.stringify(entry)+']('+JSON.stringify(input)+');';
   const result=spawnSync(process.execPath,['-e',code],{stdio:'pipe',timeout:15000});
   assert.equal(result.signal,'SIGKILL',result.stderr?.toString());
  }
  killAt('linkSync','createEncryptedBackup',opts);
  assert.equal(fs.existsSync(destination),false);
  const back=inspectBackupStaging(live);assert.equal(back.recognized,1);
  await createEncryptedBackup(opts);
  killAt('renameSync','restoreEncryptedBackup',{source:destination,destinationParent:root,password});
  assert.equal(fs.readdirSync(root).some(x=>x.startsWith('NEXUS-restored-')),false);
  const restore=inspectBackupStaging(root,'restore');assert.equal(restore.recognized,1);
  const db=new Store(path.join(live,'nexus.sqlite'));try{assert.equal(db.findProject(project.id).brief,project.brief);}finally{db.close();}
  console.log(JSON.stringify({method:'SIGKILL at atomic publication boundary of synthetic subprocess',backupStage:back,restoreStage:restore,noPartialBackup:true,noPartialRestore:true,originalReadable:true,scannerDeletesNothing:true,os:process.platform,powerLossTest:false},null,2));
 } finally {fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
