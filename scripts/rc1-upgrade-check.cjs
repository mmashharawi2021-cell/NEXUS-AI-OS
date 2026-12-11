// Trusted synthetic migration harness, independent directories. Never opens production files.
const {mkdtempSync,rmSync,copyFileSync,readdirSync,existsSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {resolve,join}=require('node:path');
const assert=require('node:assert/strict');
const {Store}=require('../dist/core');
const {Engine}=require('../dist/engine');
const {createEncryptedBackup,restoreEncryptedBackup}=require('../dist/rc1-backup');
const password='rc synthetic local restore only';
async function check(sourceDir,expected){
 const source=resolve(sourceDir);
 assert.equal(require(join(source,'package.json')).version,expected);
 const OldStore=require(join(source,'dist/core.js')).Store;
 const OldEngine=require(join(source,'dist/engine.js')).Engine;
 const root=mkdtempSync(join(tmpdir(),'rc1-migrate-'));
 const dest=mkdtempSync(join(tmpdir(),'rc1-migrate-check-'));
 try{
   const db=new OldStore(join(root,'nexus.sqlite')),flow=new OldEngine(join(root,'workflow.sqlite'),id=>db.findProject(id));
   const p=db.createProject({name:'Independent '+expected,brief:'Synthetic migration',autonomy:1});
   flow.plan(p,'verified-office');db.setLanguage('en');
   const before=flow.tasks(p.id).map(x=>[x.id,x.status,x.attempts]);
   flow.close();db.close();
   const files=['nexus.sqlite','workflow.sqlite'];
   for(const file of files)copyFileSync(join(root,file),join(dest,file));
   const upgraded=new Store(join(dest,files[0])),uf=new Engine(join(dest,files[1]),id=>upgraded.findProject(id));
   try{
     assert.equal(upgraded.findProject(p.id).name,p.name);assert.equal(upgraded.settings().language,'en');
     assert.deepEqual(uf.tasks(p.id).map(x=>[x.id,x.status,x.attempts]),before);
     assert.equal(uf.operations.registry().every(x=>x.state==='disabled'||!x.enabled),true);
     const bundle=join(dest,'test.nexusbak');
     await createEncryptedBackup({root:dest,destination:bundle,settings:{localModel:'synthetic:1b'},password});
     const restored=restoreEncryptedBackup({source:bundle,destinationParent:dest,password});
     const rs=new Store(join(restored.folder,files[0])),rf=new Engine(join(restored.folder,files[1]),id=>rs.findProject(id));
     try{assert.deepEqual(rf.tasks(p.id).map(x=>[x.id,x.status,x.attempts]),before);assert.equal(rs.findProject(p.id).brief,'Synthetic migration');}finally{rf.close();rs.close();}
   }finally{uf.close();upgraded.close();}
   assert.equal(readdirSync(root).every(f=>files.includes(f)),true);
   const rollback=new OldStore(join(root,files[0])),rflow=new OldEngine(join(root,files[1]),id=>rollback.findProject(id));
   try{assert.deepEqual(rflow.tasks(p.id).map(x=>[x.id,x.status,x.attempts]),before);assert.equal(rollback.settings().language,'en');}finally{rflow.close();rollback.close();}
   return {source:expected,target:require('../package.json').version,projectPreserved:true,taskCount:before.length,isolatedRestore:true,rollbackToOriginalCopy:true};
 }finally{rmSync(root,{force:true,recursive:true});rmSync(dest,{force:true,recursive:true});}
}
(async()=>console.log(JSON.stringify([await check(process.argv[2],'0.8.0'),await check(process.argv[3],'0.9.0')],null,2)))().catch(e=>{console.error(e.message);process.exitCode=1;});
