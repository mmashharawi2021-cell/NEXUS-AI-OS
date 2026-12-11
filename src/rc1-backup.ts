import {createCipheriv,createDecipheriv,randomBytes,scryptSync} from 'node:crypto';
import {DatabaseSync,backup} from 'node:sqlite';
import {closeSync,constants,fsyncSync,fstatSync,readSync,linkSync,lstatSync,mkdtempSync,openSync,opendirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';

const MAGIC=Buffer.from('NEXUSBK1');
const CURRENT=(require('../package.json') as {version:string}).version;
const MAX=32*1024*1024;
const MAX_SETTINGS=65536;
const META={core:'nexus.sqlite',flow:'workflow.sqlite'};
const allowedVersions=new Set(['0.8.0','0.9.0','1.0.0-rc.1','1.0.0-rc.2',CURRENT]);
const WORK_PREFIX='.nexus-backup-work-', RESTORE_PREFIX='.nexus-restore-', STAGE_MARKER='.nexus-stage-v1';
const stageMarker=(kind:'backup'|'restore')=>Buffer.from(`NEXUS private ${kind} staging v1\n`);
const MAX_STAGE_SCAN=1024;
const approvedSettings=new Set(['localModel','roleModels','companyProfile']);
const KDF={N:65536,r:8,p:1,maxmem:96*1024*1024};
function keyFor(password:string,salt:Buffer){
  if(typeof password!=='string'||password.length<14||Buffer.byteLength(password)>1024)throw Error('Backup passphrase must be 14–1024 characters (1024 UTF-8 bytes maximum)');
  return scryptSync(password,salt,32,KDF);
}
function settingsOf(input:unknown):Record<string,unknown>{
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid backup settings');
  const result=Object.fromEntries(Object.entries(input).filter(([k])=>approvedSettings.has(k)));
  if(Buffer.byteLength(JSON.stringify(result))>MAX_SETTINGS)throw Error('Backup settings exceed limit');
  return result;
}
function checkedRead(file:string,limit:number){
  const expected=lstatSync(file);
  if(!expected.isFile()||expected.size>limit)throw Error('Backup input is not a regular file or exceeds the supported size');
  const posixFlags=process.platform==='win32'?0:(constants.O_NONBLOCK??0)|(constants.O_NOFOLLOW??0);
  const fd=openSync(file,constants.O_RDONLY|posixFlags);
  try{
    const s=fstatSync(fd);
    if(!s.isFile()||s.size>limit||s.dev!==expected.dev||s.ino!==expected.ino)throw Error('Backup input is not a regular file or exceeds the supported size');
    const bytes=Buffer.alloc(s.size);
    let offset=0;
    while(offset<bytes.length){const n=readSync(fd,bytes,offset,bytes.length-offset,offset);if(!n)throw Error('Backup input changed while reading');offset+=n;}
    const final=fstatSync(fd);
    if(final.size!==s.size||final.mtimeMs!==s.mtimeMs||final.ctimeMs!==s.ctimeMs)throw Error('Backup input changed while reading');
    return bytes;
  }finally{closeSync(fd);}
}
function checkDb(db:DatabaseSync,kind:'core'|'flow'){
  db.exec('PRAGMA trusted_schema=OFF');
  const schema=Number(db.prepare('PRAGMA user_version').get()?.user_version);
  if(schema!==(kind==='core'?1:0))throw Error('SQLite schema version is incompatible');
  const valid=db.prepare('PRAGMA integrity_check(2)').all();
  if(valid.length!==1||valid[0].integrity_check!=='ok')throw Error('SQLite integrity verification failed');
  const required=kind==='core'?['projects','settings','events']:['tasks','memory_notes','org_requests','quality_runs'];
  for(const name of required)if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name))throw Error('Required database structure is missing');
  if(kind==='core'&&db.prepare('PRAGMA foreign_key_check').get())throw Error('SQLite foreign key verification failed');
}
function syncWrite(file:string,value:Buffer){
  const fd=openSync(file,'wx',0o600);
  try{writeFileSync(fd,value);fsyncSync(fd);}finally{closeSync(fd);}
}
function privateDirectory(dir:string,modeMask:number){
  const stat=lstatSync(dir);
  if(!stat.isDirectory() || (process.platform!=='win32' && ((stat.mode&modeMask)!==0 || stat.uid!==process.getuid?.())))
    throw Error('Choose a real owner-only directory for plaintext staging (0700 on POSIX)');
}
function createPrivateStage(parent:string,kind:'backup'|'restore'){
  privateDirectory(parent,kind==='restore'?0o077:0o022);
  const dir=mkdtempSync(join(parent,kind==='restore'?RESTORE_PREFIX:WORK_PREFIX));
  try {privateDirectory(dir,0o077);syncWrite(join(dir,STAGE_MARKER),stageMarker(kind));return dir;}
  catch(error){rmSync(dir,{force:true,recursive:true});throw error;}
}
/** Counts recognized/unknown candidates only. Never claims a stage is stale or edits it. */
export function inspectBackupStaging(root:string,kind:'backup'|'restore'='backup'){
  privateDirectory(root,kind==='restore'?0o077:0o022);
  const prefix=kind==='restore'?RESTORE_PREFIX:WORK_PREFIX;
  const marker=stageMarker(kind);
  const files=[STAGE_MARKER,...Object.values(META).flatMap(file=>[file,`${file}-wal`,`${file}-shm`,`${file}-journal`]),...(kind==='restore'?['settings-nonsecret.json']:[])];
  let recognized=0,unknown=0,truncated=false,seen=0;
  const listing=opendirSync(root);
  try {
    for(let entry; (entry=listing.readSync()); ){
      if(++seen>MAX_STAGE_SCAN){truncated=true;break;}
      if(!entry.name.startsWith(prefix))continue;
      try {
        if(!entry.isDirectory()||!(/^[A-Za-z0-9]{6}$/).test(entry.name.slice(prefix.length)))throw Error('Unrecognized stage');
        const dir=join(root,entry.name);
        privateDirectory(dir,0o077);
        const children=opendirSync(dir);let count=0;
        try {for(let child;(child=children.readSync());){if(++count>files.length||!child.isFile()||!files.includes(child.name))throw Error('Unrecognized stage contents');}}
        finally{children.closeSync();}
        const markerPath=join(dir,STAGE_MARKER), markerStat=lstatSync(markerPath);
        if(!markerStat.isFile()||markerStat.nlink!==1||markerStat.size!==marker.length||
          (process.platform!=='win32'&&((markerStat.mode&0o077)!==0||markerStat.uid!==process.getuid?.())) ||
          !checkedRead(markerPath,marker.length).equals(marker))throw Error('Unrecognized stage marker');
        recognized++;
      }catch{unknown++;}
    }
  }finally{listing.closeSync();}
  return {recognized,unknown,truncated,platformPrivateMode:process.platform==='win32'?'windows-acl-unverified':'posix-mode'};
}
function pack(source:string,settings:Record<string,unknown>,a:Buffer,b:Buffer){
  const m=Buffer.from(JSON.stringify({format:1,source,settings,coreBytes:a.length,flowBytes:b.length}),'utf8');
  if(m.length>MAX_SETTINGS||a.length+b.length+m.length+4>MAX)throw Error('Backup exceeds the supported size');
  const n=Buffer.alloc(4);n.writeUInt32BE(m.length);return Buffer.concat([n,m,a,b]);
}
function seal(payload:Buffer,password:string){
  const h=Buffer.concat([MAGIC,randomBytes(16),randomBytes(12)]);
  const key=keyFor(password,h.subarray(8,24));
  try{const cipher=createCipheriv('aes-256-gcm',key,h.subarray(24,36),{authTagLength:16});cipher.setAAD(h);
    return Buffer.concat([h,cipher.update(payload),cipher.final(),cipher.getAuthTag()]);
  }finally{key.fill(0);}
}
function unseal(blob:Buffer,password:string){
  if(blob.length<60||!blob.subarray(0,8).equals(MAGIC))throw Error('Unsupported or damaged backup envelope');
  const h=blob.subarray(0,36);const key=keyFor(password,h.subarray(8,24));
  let first:Buffer|undefined;
  try{const cipher=createDecipheriv('aes-256-gcm',key,h.subarray(24,36),{authTagLength:16});cipher.setAAD(h);cipher.setAuthTag(blob.subarray(-16));first=cipher.update(blob.subarray(36,-16));return Buffer.concat([first,cipher.final()]);}
  catch{throw Error('Backup authentication failed: invalid passphrase or damaged backup');}
  finally{first?.fill(0);key.fill(0);}
}
function localDatabase(dir:string,name:string){
  const file=join(dir,name);
  const stat=lstatSync(file);
  if(!stat.isFile()||stat.size>MAX)throw Error('Unsupported backup database');
  return file;
}
/** The extension host (not a model) must supply both local databases and audited settings. */
export async function createEncryptedBackup(input:{root:string;destination:string;password:string;settings:unknown;sourceVersion?:string}){
  const source=input.sourceVersion??CURRENT;
  if(!allowedVersions.has(source))throw Error('Unsupported backup source version');
  const settings=settingsOf(input.settings);
  const coreFile=localDatabase(input.root,META.core),flowFile=localDatabase(input.root,META.flow);
  const temp=createPrivateStage(input.root,'backup');
  let gate:DatabaseSync|undefined, a:DatabaseSync|undefined,b:DatabaseSync|undefined, staging:string|undefined,plain:Buffer|undefined, core:Buffer|undefined,flow:Buffer|undefined;
  try{
    // Hold RESERVED write locks on both DBs before copying through independent read-only SQLite connections.
    gate=new DatabaseSync(coreFile,{allowExtension:false});
    gate.prepare('ATTACH DATABASE ? AS workflow').run(flowFile);
    gate.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');
    if(gate.prepare("SELECT 1 FROM workflow.tasks WHERE status='running' LIMIT 1").get()||gate.prepare("SELECT 1 FROM workflow.org_requests WHERE status='testing' LIMIT 1").get())throw Error('Stop active model jobs before backing up');
    a=new DatabaseSync(coreFile,{readOnly:true,allowExtension:false});b=new DatabaseSync(flowFile,{readOnly:true,allowExtension:false});
    const pages=(db:DatabaseSync)=>Number(db.prepare('PRAGMA page_count').get()?.page_count)*Number(db.prepare('PRAGMA page_size').get()?.page_size);
    if(pages(a)+pages(b)+MAX_SETTINGS>MAX)throw Error('Backup exceeds the supported size');
    const coreCopy=join(temp,META.core), flowCopy=join(temp,META.flow);
    syncWrite(coreCopy,Buffer.alloc(0));syncWrite(flowCopy,Buffer.alloc(0));
    await backup(a,coreCopy);
    await backup(b,flowCopy);
    gate.exec('ROLLBACK');gate.close();gate=undefined;
    core=checkedRead(join(temp,META.core),MAX);flow=checkedRead(join(temp,META.flow),MAX);
    plain=pack(source,settings,core,flow);
    const encrypted=seal(plain,input.password);
    staging=mkdtempSync(join(dirname(input.destination),'.nexus-encrypted-'));
    const candidate=join(staging,'payload');
    syncWrite(candidate,encrypted);
    // Hard link is atomic and fails if a file already exists. No partial or replaced destination.
    linkSync(candidate,input.destination);
    return {bytes:encrypted.length,source};
  }finally{
    gate?.close();a?.close();b?.close();plain?.fill(0);core?.fill(0);flow?.fill(0);
    rmSync(temp,{force:true,recursive:true});if(staging)rmSync(staging,{force:true,recursive:true});
  }
}
/** Stages a clean isolated copy; never overwrites an active storage directory. */
export function restoreEncryptedBackup(input:{source:string;destinationParent:string;password:string}){
  privateDirectory(input.destinationParent,0o077);
  const plain=unseal(checkedRead(input.source,MAX+52),input.password);
  let staging:string|undefined;
  try{
    const length=plain.readUInt32BE(0);
    if(length<2||length>MAX_SETTINGS||length>plain.length-4)throw Error('Invalid backup manifest');
    const m=JSON.parse(plain.subarray(4,4+length).toString('utf8'));
    if(m?.format!==1||!allowedVersions.has(m.source)||!Number.isSafeInteger(m.coreBytes)||!Number.isSafeInteger(m.flowBytes)||m.coreBytes<512||m.flowBytes<512||m.coreBytes+m.flowBytes+4+length!==plain.length)throw Error('Incompatible backup version or layout');
    const settings=settingsOf(m.settings);
    staging=createPrivateStage(input.destinationParent,'restore');
    const cut=4+length+m.coreBytes;
    const corePath=join(staging,META.core),flowPath=join(staging,META.flow);
    syncWrite(corePath,plain.subarray(4+length,cut));syncWrite(flowPath,plain.subarray(cut));
    const core=new DatabaseSync(corePath,{readOnly:true,allowExtension:false});
    try{checkDb(core,'core');}finally{core.close();}
    const flow=new DatabaseSync(flowPath,{allowExtension:false,enableForeignKeyConstraints:true});
    try{
      checkDb(flow,'flow');
      flow.exec("BEGIN IMMEDIATE; UPDATE tasks SET status='blocked', error='Restored task; owner retry required', lease=NULL, expires=NULL WHERE status='running'; UPDATE org_requests SET status='tested_fail',rev=rev+1,probe=NULL WHERE status='testing'; COMMIT;");
      if(flow.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='tools_review'").get())flow.exec("UPDATE tools_review SET revision=revision+1, reviewedAt=NULL WHERE reviewedAt IS NOT NULL");
      flow.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE;');
      checkDb(flow,'flow');
    }finally{flow.close();}
    syncWrite(join(staging,'settings-nonsecret.json'),Buffer.from(JSON.stringify({source:m.source,settings,requiresLocalOnlyConfirmation:true},null,2)));
    const folder=join(input.destinationParent,basename(staging).replace('.nexus-restore-','NEXUS-restored-'));
    renameSync(staging,folder);staging=undefined;
    return {folder,source:m.source};
  }finally{plain.fill(0);if(staging)rmSync(staging,{force:true,recursive:true});}
}
