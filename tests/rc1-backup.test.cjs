const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const crypto=require('node:crypto');
const {Store}=require('../dist/core');
const {Engine}=require('../dist/engine');
const {createEncryptedBackup,restoreEncryptedBackup}=require('../dist/rc1-backup');
const password='a long local test passphrase';
const fixture=t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nexus-rc-test-'));t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 const root=path.join(dir,'live');fs.mkdirSync(root);
 const store=new Store(path.join(root,'nexus.sqlite')),engine=new Engine(path.join(root,'workflow.sqlite'),id=>store.findProject(id));
 const project=store.createProject({name:'QA marker no production data',brief:'Unique private test content',autonomy:1});engine.plan(project,'verified-office');
 t.after(()=>{store.close();engine.close();});
 const destination=path.join(dir,'pack.nexusbak');
 return {dir,root,store,engine,project,destination,password,settings:{localModel:'qwen2.5:3b',secret:'never copy',localOnlyConfirmedV3:true,companyProfile:{name:'Demo'}}};
}
const restore=(f,source=f.destination,pass=password)=>restoreEncryptedBackup({source,destinationParent:f.dir,password:pass});
test('copies active WALs consistently, restores in another directory and excludes confirmation/secrets',async t=>{
 const f=fixture(t);await createEncryptedBackup(f);
 assert.ok(!fs.readFileSync(f.destination).includes('Unique private test content'));
 const r=restore(f);assert.notEqual(r.folder,f.root);
 const st=new Store(path.join(r.folder,'nexus.sqlite')), e=new Engine(path.join(r.folder,'workflow.sqlite'),id=>st.findProject(id));
 try{assert.equal(st.findProject(f.project.id).name,f.project.name);assert.equal(e.tasks(f.project.id).length,f.engine.tasks(f.project.id).length);assert.ok(e.operations.registry().every(item=>!item.enabled));}finally{e.close();st.close();}
 const side=JSON.parse(fs.readFileSync(path.join(r.folder,'settings-nonsecret.json'),'utf8'));
 assert.deepEqual(side.settings,{localModel:'qwen2.5:3b',companyProfile:{name:'Demo'}});
 assert.equal(side.requiresLocalOnlyConfirmation,true);
 assert.ok(!fs.readdirSync(f.root).some(n=>n.startsWith('.nexus-backup-work')));
});
test('rejects wrong key, truncation, corruption and preserves pre-existing destination',async t=>{
 const f=fixture(t);await createEncryptedBackup(f);const original=fs.readFileSync(f.destination);
 await assert.rejects(createEncryptedBackup(f),/EEXIST/);
 assert.deepEqual(original,fs.readFileSync(f.destination));
 assert.throws(()=>restore(f,undefined,'a completely different passphrase'),/authentication/);
 const broken=path.join(f.dir,'tampered'); const altered=Buffer.from(original);altered[120]^=1;fs.writeFileSync(broken,altered);
 assert.throws(()=>restore(f,broken),/authentication/);
 fs.writeFileSync(broken,original.subarray(0,original.length-20));
 assert.throws(()=>restore(f,broken),/authentication/);
 assert.ok(!fs.readdirSync(f.dir).some(n=>n.startsWith('.nexus-restore-')||n.startsWith('NEXUS-restored-')));
});
test('fails closed while workflow is active or storage is locked; publishes no partial output',async t=>{
 const f=fixture(t);
 const db=new DatabaseSync(path.join(f.root,'workflow.sqlite'));t.after(()=>db.close());
 db.prepare("UPDATE tasks SET status='running' WHERE id=?").run(f.engine.tasks(f.project.id)[0].id);
 await assert.rejects(createEncryptedBackup(f),/Stop active/);assert.equal(fs.existsSync(f.destination),false);
 db.exec("UPDATE tasks SET status='queued'; BEGIN IMMEDIATE");
 await assert.rejects(createEncryptedBackup(f),/locked|busy/i);assert.equal(fs.existsSync(f.destination),false);
 db.exec('ROLLBACK');await createEncryptedBackup(f);
});
test('blocks running jobs on authenticated restore, rejects future source and SQLite schema',async t=>{
 const f=fixture(t);await createEncryptedBackup(f);
 const blob=fs.readFileSync(f.destination),head=blob.subarray(0,36);
 const key=crypto.scryptSync(password,head.subarray(8,24),32,{N:65536,r:8,p:1,maxmem:96*1024*1024});
 const dec=crypto.createDecipheriv('aes-256-gcm',key,head.subarray(24,36));dec.setAAD(head);dec.setAuthTag(blob.subarray(-16));
 const payload=Buffer.concat([dec.update(blob.subarray(36,-16)),dec.final()]);
 const n=payload.readUInt32BE(0);const meta=JSON.parse(payload.subarray(4,4+n));const a=payload.subarray(4+n,4+n+meta.coreBytes),b=payload.subarray(4+n+meta.coreBytes);
 const reseal=(where,meta,a,b)=>{
  const m=Buffer.from(JSON.stringify(meta)),h=Buffer.alloc(4);h.writeUInt32BE(m.length);
  const newHead=Buffer.concat([head.subarray(0,24),crypto.randomBytes(12)]);
  const cipher=crypto.createCipheriv('aes-256-gcm',key,newHead.subarray(24,36));cipher.setAAD(newHead);
  fs.writeFileSync(where,Buffer.concat([newHead,cipher.update(Buffer.concat([h,m,a,b])),cipher.final(),cipher.getAuthTag()]));
 };
 const interrupted=path.join(f.dir,'interrupted.sqlite');fs.writeFileSync(interrupted,b);
 const db=new DatabaseSync(interrupted);db.prepare("UPDATE tasks SET status='running',lease='stale',expires=9 WHERE id=?").run(f.engine.tasks(f.project.id)[0].id);db.close();
 const old=fs.readFileSync(interrupted);const modified=path.join(f.dir,'modified');
 reseal(modified,{...meta,flowBytes:old.length},a,old);
 const r=restore(f,modified);
 const restored=new DatabaseSync(path.join(r.folder,'workflow.sqlite'),{readOnly:true});
 try{const row=restored.prepare('SELECT status,lease,expires FROM tasks WHERE id=?').get(f.engine.tasks(f.project.id)[0].id);assert.deepEqual({...row},{status:'blocked',lease:null,expires:null});}finally{restored.close();}
 reseal(modified,{...meta,source:'9.0.0'},a,b);assert.throws(()=>restore(f,modified),/Incompatible/);
 const future=Buffer.from(a);future.writeUInt32BE(99,60);
 reseal(modified,meta,future,b);assert.throws(()=>restore(f,modified),/schema version/);
});
