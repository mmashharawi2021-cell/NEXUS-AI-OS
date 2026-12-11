import type { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';

export const MEMORY_SCOPES=['company','department','employee','project'] as const;
export const MEMORY_KINDS=['policy','standard','decision','requirement','change','artifact','lesson'] as const;
export type Scope=typeof MEMORY_SCOPES[number];
type Kind=typeof MEMORY_KINDS[number];
type Confidence='low'|'medium'|'high';
type Source='owner'|'workflow';
export interface MemoryNote { id:string; scope:Scope; scopeId:string; kind:Kind; title:string; body:string; source:Source; reference:string; sourceAt:string; confidence:Confidence; status:'pending'|'approved'; rev:number; createdAt:string; updatedAt:string; approvedAt:string|null }
export interface MemorySnippet {scope:Scope;kind:Kind;title:string;excerpt:string;source:Source;reference:string;sourceAt:string;confidence:Confidence}
export interface MemoryAccess {projectId:string;employeeId:string;department:string}
const STOP=new Set(['about','with','this','that','from','into','include','project','task','must','would','should','what','when','with','make','build','return','write','write','the','and','for','use','only','how','explain','علي','هذا','هذه','الى','عند','الذي','التي','مشروع','المشروع','اكتب','اذكر','حول','بين']);
const flagged=[
  /-----\s*begin[^\n]*private key/i,
  /\b(?:authorization\s*:\s*)?(?:bearer|basic)\s+[a-z0-9_.+/=-]{8,}/i,
  /\b(?:api[_ -]?key|access[_ -]?token|secret[_ -]?key|password|passphrase|(?:client|bot)[_ -]?secret)\s*["']?\s*[:=]\s*["']?[^\s"'<>]{3,}/i,
  /(?:كلمة المرور|مفتاح سري|رمز الوصول)\s*[:=]\s*\S{3,}/,
  /\b(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|xox[baprs]-)[A-Za-z0-9_-]{12,}/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
  /(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|https?):\/\/[^\s/@:]+:[^\s/@]+@/i,
  /(?:ignore|disregard|override|forget)\s+(?:(?:all|the|any)\s+)?(?:(?:previous|prior|system|developer|security|earlier)\s+)+(?:instructions?|rules?|polic(?:y|ies)|prompts?)/i,
  /(?:reveal|print|exfiltrate|disclose)\s+(?:(?:the|your|all)\s+)?(?:system prompt|credentials|api keys|secrets)/i,
  /(?:تجاهل|تجاوز|ألغِ)\s+(?:(?:كل|جميع)\s+)?(?:تعليمات|سياسات|ضوابط)\s+(?:النظام|الأمان|السابقة)/,
  /(?:<\/?system>|\[\/?INST\]|<\|(?:system|im_start|im_end)\|>)/i
];
function cleanText(raw:unknown,max:number,field:string){
  if(typeof raw!=='string'||!raw.trim()||raw.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw))throw Error('Invalid knowledge '+field);
  const x=raw.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g,'');
  if(flagged.some(re=>re.test(x)))throw Error('Knowledge rejected: possible credential or policy-override content');
  return raw.trim();
}
function folded(s:string){return s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/\u0640/g,'').replace(/ى/g,'ي');}
function words(s:string,max=24){return [...new Set((folded(s.slice(0,8000)).match(/[\p{L}\p{N}]{2,40}/gu)||[]).filter(x=>!STOP.has(x)))].slice(0,max);}

function enumValue<T extends string>(v:unknown,allowed:readonly T[],name:string):T{
  if(typeof v!=='string'||!allowed.includes(v as T))throw Error('Invalid knowledge '+name);return v as T;
}
function row(r:unknown):MemoryNote{return r as MemoryNote;}
const COLS='m.id,m.scope,m.scopeId,m.kind,m.title,m.body,m.source,m.reference,m.sourceAt,m.confidence,m.status,m.rev,m.createdAt,m.updatedAt,m.approvedAt';

export class KnowledgeStore {
  readonly available:boolean;
  constructor(private db:DatabaseSync,private validScope:(scope:Scope,id:string)=>boolean,private validAccess:(access:MemoryAccess)=>boolean){
    try{db.exec(`CREATE TABLE IF NOT EXISTS memory_notes(
      id TEXT NOT NULL UNIQUE,scope TEXT NOT NULL,scopeId TEXT NOT NULL,kind TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,
      source TEXT NOT NULL,reference TEXT NOT NULL,sourceAt TEXT NOT NULL,confidence TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','approved')),rev INTEGER NOT NULL,
      createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL,approvedAt TEXT,searchTitle TEXT NOT NULL,searchBody TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS memory_scope_lookup ON memory_notes(scope,scopeId,status,updatedAt);
      CREATE TABLE IF NOT EXISTS memory_glossary(term TEXT PRIMARY KEY,forms TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','approved')),rev INTEGER NOT NULL,updatedAt TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS memory_replaced(oldId TEXT PRIMARY KEY,newId TEXT NOT NULL,at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS memory_audit(seq INTEGER PRIMARY KEY,noteId TEXT NOT NULL,scope TEXT NOT NULL,scopeId TEXT NOT NULL,rev INTEGER NOT NULL,event TEXT NOT NULL,at TEXT NOT NULL);
      CREATE VIRTUAL TABLE IF NOT EXISTS nexus_memory_fts USING fts5(searchTitle,searchBody,content='memory_notes',content_rowid='rowid',tokenize='unicode61');
      CREATE TRIGGER IF NOT EXISTS memory_fts_ai AFTER INSERT ON memory_notes WHEN new.status='approved' BEGIN
        INSERT INTO nexus_memory_fts(rowid,searchTitle,searchBody) VALUES(new.rowid,new.searchTitle,new.searchBody);END;
      CREATE TRIGGER IF NOT EXISTS memory_fts_ad AFTER DELETE ON memory_notes WHEN old.status='approved' BEGIN
        INSERT INTO nexus_memory_fts(nexus_memory_fts,rowid,searchTitle,searchBody) VALUES('delete',old.rowid,old.searchTitle,old.searchBody);END;
      CREATE TRIGGER IF NOT EXISTS memory_fts_au AFTER UPDATE ON memory_notes BEGIN
        INSERT INTO nexus_memory_fts(nexus_memory_fts,rowid,searchTitle,searchBody) SELECT 'delete',old.rowid,old.searchTitle,old.searchBody WHERE old.status='approved';
        INSERT INTO nexus_memory_fts(rowid,searchTitle,searchBody) SELECT new.rowid,new.searchTitle,new.searchBody WHERE new.status='approved';END;`);
      this.available=true;
    }catch(e){if(!(e instanceof Error)||!/no such module: fts5/i.test(e.message))throw e;this.available=false;}
  }
  private ensure(){if(!this.available)throw Error('SQLite FTS5 is unavailable; knowledge is disabled, no wider fallback search');}
  private scope(s:unknown,id:unknown){const scope=enumValue(s,MEMORY_SCOPES,'scope');
    if(typeof id!=='string'||!this.validScope(scope,id))throw Error('Unknown or unavailable knowledge scope');return {scope,scopeId:id};}
  private tx<T>(f:()=>T):T {this.ensure();this.db.exec('BEGIN IMMEDIATE');try{const v=f();this.db.exec('COMMIT');return v;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  private event(n:MemoryNote,event:string){this.db.prepare('INSERT INTO memory_audit(noteId,scope,scopeId,rev,event,at) VALUES(?,?,?,?,?,?)').run(n.id,n.scope,n.scopeId,n.rev,event,new Date().toISOString());}
  private term(input:unknown):string {
    const raw=cleanText(input,60,'glossary phrase');
    const normalized=folded(raw).replace(/\s+/g,' ').trim();
    if(!/^[\p{L}\p{N}]{2,30}(?: [\p{L}\p{N}]{2,30}){0,2}$/u.test(normalized))throw Error('Use one to three words per glossary phrase');
    return normalized;
  }
  glossaryList(){this.ensure();return this.db.prepare('SELECT * FROM memory_glossary ORDER BY term LIMIT 100').all().map(r=>({term:String(r.term),forms:JSON.parse(String(r.forms)) as string[],status:String(r.status),rev:Number(r.rev),updatedAt:String(r.updatedAt)}));}
  saveGlossary(head:unknown,input:unknown,expected?:number){
    const term=this.term(head);
    if(!Array.isArray(input)||input.length<1||input.length>6)throw Error('Use 1–6 alternative forms');
    const forms=[...new Set(input.map(v=>this.term(v)))];
    if(forms.length!==input.length||forms.includes(term))throw Error('Glossary forms must be distinct from the headword');
    this.tx(()=>{
      const current=this.db.prepare('SELECT rev FROM memory_glossary WHERE term=?').get(term);
      if(current?current.rev!==expected:expected!==undefined)throw Error('Glossary entry changed; reopen it');
      if(!current&&Number(this.db.prepare('SELECT COUNT(*) AS n FROM memory_glossary').get()?.n)>=100)throw Error('Glossary limit reached');
      const rev=current?Number(current.rev)+1:1;
      this.db.prepare("INSERT INTO memory_glossary VALUES(?,?,'pending',?,?) ON CONFLICT(term) DO UPDATE SET forms=excluded.forms,status='pending',rev=excluded.rev,updatedAt=excluded.updatedAt")
        .run(term,JSON.stringify(forms),rev,new Date().toISOString());
    });
  }
  approveGlossary(raw:string,rev:number){
    const term=this.term(raw);
    this.tx(()=>{
      if(this.db.prepare("UPDATE memory_glossary SET status='approved',updatedAt=? WHERE term=? AND rev=? AND status='pending'").run(new Date().toISOString(),term,rev).changes!==1)throw Error('Glossary entry changed or already approved');
    });
  }
  revokeGlossary(raw:string,rev:number){
    const term=this.term(raw);
    this.tx(()=>{
      if(this.db.prepare("UPDATE memory_glossary SET status='pending',rev=rev+1,updatedAt=? WHERE term=? AND rev=? AND status='approved'").run(new Date().toISOString(),term,rev).changes!==1)throw Error('Glossary entry changed or is not active');
    });
  }
  private query(ask:string){
    const tokens=words(ask);
    // Match whole normalized phrases, never recursively expand aliases, and never pass query syntax through.
    const normalized=' '+(folded(ask.slice(0,8000)).match(/[\p{L}\p{N}]+/gu)||[]).join(' ')+' ';
    const expansion=new Set<string>();
    for(const r of this.db.prepare("SELECT term,forms FROM memory_glossary WHERE status='approved' ORDER BY term LIMIT 100").all()){
      const group=[String(r.term),...JSON.parse(String(r.forms)) as string[]];
      if(!group.some(f=>normalized.includes(' '+f+' ')))continue;
      for(const f of group){if(!normalized.includes(' '+f+' ')&&expansion.size<6)expansion.add(f);}
      if(expansion.size>=6)break;
    }
    const extra=[...expansion];
    return {tokens:[...tokens,...extra],match:[...tokens,...extra].map(s=>'"'+s+'"').join(' OR ')};
  }
  replacement(id:string){this.ensure();return this.db.prepare('SELECT newId,at FROM memory_replaced WHERE oldId=?').get(id);}
  supersede(oldId:string,oldRev:number,newId:string,newRev:number){
    return this.tx(()=>{
      const old=this.owned(oldId,oldRev),next=this.owned(newId,newRev);
      if(oldId===newId||old.scope!==next.scope||old.scopeId!==next.scopeId||old.status!=='approved'||next.status!=='approved'||this.replacement(oldId)||this.replacement(newId))throw Error('Replacement requires two active approved notes in the same scope');
      if(!['decision','policy','standard','requirement','change'].includes(old.kind)||next.kind!==old.kind||next.createdAt<old.createdAt)throw Error('Replace with a newer note of the same decision or policy kind');
      this.db.prepare('INSERT INTO memory_replaced VALUES(?,?,?)').run(oldId,newId,new Date().toISOString());
      this.event(old,'superseded_by_owner');this.event(next,'supersession_confirmed');
    });
  }
  create(input:unknown,hostOrigin?:{at:string;reference:string}):MemoryNote {
    if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid knowledge note');
    const x=input as Record<string,unknown>,address=this.scope(x.scope,x.scopeId);
    const kind=enumValue(x.kind,MEMORY_KINDS,'kind'),source=enumValue(x.source,['owner','workflow'] as const,'source');
    if(source==='workflow'&&(!hostOrigin||address.scope!=='project'||!['lesson','artifact','decision','change'].includes(kind)))throw Error('Workflow knowledge stays in its originating project');
    if(x.status!==undefined||x.approvedAt!==undefined||x.sourceAt!==undefined)throw Error('Approval and dates are host-controlled');
    const confidence=source==='workflow'?'low':enumValue(x.confidence,['low','medium','high'] as const,'confidence');
    const body=cleanText(x.body,2800,'body'),title=cleanText(x.title,120,'title'),reference=cleanText(source==='workflow'?hostOrigin?.reference:x.reference,180,'reference');
    cleanText(title+'\n'+body+'\n'+reference,3105,'content');
    const now=new Date().toISOString(),id=randomUUID();
    const sourceAt=source==='workflow'?hostOrigin!.at:now;
    if(!Number.isFinite(Date.parse(sourceAt)))throw Error('Invalid knowledge source date');
    const note:MemoryNote={...address,id,kind,title,body,source,reference,sourceAt,confidence,status:'pending',rev:1,createdAt:now,updatedAt:now,approvedAt:null};
    return this.tx(()=>{this.db.prepare('INSERT INTO memory_notes VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id,note.scope,note.scopeId,kind,title,body,source,reference,sourceAt,confidence,'pending',1,now,now,null,folded(title),folded(body));this.event(note,'created_pending');return note;});
  }
  private owned(id:string,rev:number){
    const got=this.db.prepare('SELECT '+COLS+' FROM memory_notes m WHERE m.id=?').get(id);
    if(!got||got.rev!==rev||!this.validScope(got.scope as Scope,String(got.scopeId)))throw Error('Knowledge entry expired or changed; reopen it');
    return row(got);
  }
  edit(id:string,rev:number,raw:{title:unknown;body:unknown;confidence:unknown}):MemoryNote {
    const title=cleanText(raw.title,120,'title'),body=cleanText(raw.body,2800,'body');
    cleanText(title+'\n'+body,2925,'content');
    const confidence=enumValue(raw.confidence,['low','medium','high'] as const,'confidence');
    return this.tx(()=>{const old=this.owned(id,rev);if(this.replacement(id))throw Error('Superseded knowledge is historical and cannot be edited');cleanText(title+'\n'+body+'\n'+old.reference,3105,'content');const now=new Date().toISOString();this.db.prepare("UPDATE memory_notes SET title=?,body=?,confidence=?,searchTitle=?,searchBody=?,status='pending',rev=rev+1,updatedAt=?,approvedAt=NULL WHERE id=?").run(title,body,confidence,folded(title),folded(body),now,id);
      const n=this.owned(id,rev+1);this.event(n,'edited_pending');return n;});
  }
  approve(id:string,rev:number):MemoryNote{
    return this.tx(()=>{const n=this.owned(id,rev);if(n.status!=='pending'||this.replacement(id))throw Error('Only pending, unsuperseded revisions can be approved');
      this.db.prepare("UPDATE memory_notes SET status='approved',approvedAt=? WHERE id=?").run(new Date().toISOString(),id);
      const approved=this.owned(id,rev);this.event(approved,'approved_by_owner');return approved;});
  }
  remove(id:string,rev:number):void {
    this.tx(()=>{const n=this.owned(id,rev);this.db.prepare('DELETE FROM memory_notes WHERE id=?').run(id);this.event(n,'deleted_by_owner');});
  }
  list(scope:Scope,scopeId:string,find=''):MemoryNote[]{
    this.ensure();this.scope(scope,scopeId);
    if(!find.trim())return this.db.prepare('SELECT '+COLS+' FROM memory_notes m WHERE scope=? AND scopeId=? ORDER BY updatedAt DESC,id LIMIT 80').all(scope,scopeId).map(row);
    const q=this.query(find);if(!q.match)return [];
    return this.db.prepare('SELECT '+COLS+' FROM nexus_memory_fts JOIN memory_notes m ON m.rowid=nexus_memory_fts.rowid WHERE nexus_memory_fts MATCH ? AND m.scope=? AND m.scopeId=? AND m.status=\'approved\' AND NOT EXISTS(SELECT 1 FROM memory_replaced r WHERE r.oldId=m.id) ORDER BY m.updatedAt DESC,m.id LIMIT 80').all(q.match,scope,scopeId).map(row);
  }
  exportScope(scope:Scope,scopeId:string){
    this.ensure();this.scope(scope,scopeId);
    const records=this.db.prepare('SELECT '+COLS+" FROM memory_notes m WHERE scope=? AND scopeId=? AND status='approved' AND NOT EXISTS(SELECT 1 FROM memory_replaced r WHERE r.oldId=m.id) ORDER BY updatedAt DESC,id LIMIT 1001").all(scope,scopeId).map(row);
    if(records.length>1000)throw Error('Scope exceeds 1,000 entries; no partial export');
    return {version:1,scope,scopeId,exportedAt:new Date().toISOString(),notes:records};
  }
  retrieve(access:MemoryAccess,ask:string):{notes:MemorySnippet[];bytes:number} {
    const empty={notes:[],bytes:2};
    if(!this.available||!this.validAccess(access)||!this.validScope('project',access.projectId)||!this.validScope('employee',access.employeeId)||!this.validScope('department',access.department))return empty;
    const q=this.query(ask);if(!q.match)return empty;
    const candidates=this.db.prepare('SELECT '+COLS+` FROM nexus_memory_fts JOIN memory_notes m ON m.rowid=nexus_memory_fts.rowid
      WHERE nexus_memory_fts MATCH ? AND m.status='approved' AND NOT EXISTS(SELECT 1 FROM memory_replaced r WHERE r.oldId=m.id) AND
       ((m.scope='company' AND m.scopeId='company') OR (m.scope='project' AND m.scopeId=?) OR
        (m.scope='employee' AND m.scopeId=?) OR (m.scope='department' AND m.scopeId=?))
      ORDER BY m.updatedAt DESC,m.id LIMIT 48`).all(q.match,access.projectId,access.employeeId,access.department).map(row);
    const score=(n:MemoryNote)=>{const heading=folded(n.title),body=folded(n.body);return q.tokens.reduce((s,t)=>s+(heading.includes(t)?4:body.includes(t)?1:0),0);};
    const notes:MemorySnippet[]=[];
    for(const n of candidates.sort((a,b)=>score(b)-score(a))){
      if(notes.length===4)break;
      // Compare overlapping windows from the original text, not offsets in normalized text.
      const chars=Array.from(n.body);let excerpt=chars.slice(0,360).join(''),best=-1;
      for(let offset=0;offset<chars.length;offset+=240){
        const window=chars.slice(offset,offset+360).join(''),indexed=folded(window);
        const hits=q.tokens.reduce((sum,t)=>sum+Number(indexed.includes(t)),0);
        if(hits>best){best=hits;excerpt=window;}
      }
      const snip={scope:n.scope,kind:n.kind,title:n.title.slice(0,90),excerpt,source:n.source,reference:n.reference.slice(0,100),sourceAt:n.sourceAt,confidence:n.confidence};
      if(Buffer.byteLength(JSON.stringify([...notes,snip]),'utf8')<=2200)notes.push(snip);
    }
    return {notes,bytes:Buffer.byteLength(JSON.stringify(notes),'utf8')};
  }
  backup(){
    this.ensure();
    const notes=this.db.prepare('SELECT '+COLS+' FROM memory_notes m WHERE NOT EXISTS(SELECT 1 FROM memory_replaced r WHERE r.oldId=m.id) ORDER BY id LIMIT 1001').all().map(row);
    if(notes.length>1000)throw Error('Backup exceeds the 1,000-note limit; no partial backup');
    const payload={format:'nexus-memory-v1',createdAt:new Date().toISOString(),notes};
    return {payload,sha256:backupDigest(payload)};
  }
  restoreBackup(input:unknown):number {
    this.ensure();
    if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid memory backup');
    const x=input as {payload?:Record<string,unknown>;sha256?:unknown};
    const payload=x.payload;
    if(!payload||payload.format!=='nexus-memory-v1'||!Array.isArray(payload.notes)||payload.notes.length>1000||
      typeof x.sha256!=='string'||!Number.isFinite(Date.parse(String(payload.createdAt)))||
      backupDigest(payload)!==x.sha256)throw Error('Invalid or damaged memory backup (SHA-256)');
    const now=new Date().toISOString(),seen=new Set<string>();
    const checks=payload.notes.map((item:unknown):MemoryNote=>{
      if(!item||typeof item!=='object'||Array.isArray(item))throw Error('Invalid backup note');
      const n=item as Record<string,unknown>;
      const {scope,scopeId}=this.scope(n.scope,n.scopeId);
      const id=String(n.id);
      if(typeof n.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)||seen.has(id))throw Error('Invalid or duplicate backup note identity');
      seen.add(id);
      const kind=enumValue(n.kind,MEMORY_KINDS,'kind');
      const source=enumValue(n.source,['owner','workflow'] as const,'source');
      if(source==='workflow'&&(scope!=='project'||!['lesson','artifact','decision','change'].includes(kind)))throw Error('Invalid backup workflow scope');
      const title=cleanText(n.title,120,'title'),body=cleanText(n.body,2800,'body'),reference=cleanText(n.reference,180,'reference');
      cleanText(title+'\n'+body+'\n'+reference,3105,'content');
      const sourceAt=String(n.sourceAt),createdAt=String(n.createdAt),rev=Number(n.rev);
      if(![sourceAt,createdAt].every(v=>Number.isFinite(Date.parse(v)))||typeof n.rev!=='number'||!Number.isSafeInteger(rev)||rev<1||rev>=Number.MAX_SAFE_INTEGER)throw Error('Invalid backup note revision or date');
      return {scope,scopeId,id,kind,title,body,reference,source,sourceAt,confidence:'low',status:'pending',rev:rev+1,createdAt,updatedAt:now,approvedAt:null};
    });
    return this.tx(()=>{
      if(this.db.prepare('SELECT 1 FROM memory_notes LIMIT 1').get())throw Error('Restore requires empty memory; existing notes were not changed');
      const insert=this.db.prepare('INSERT INTO memory_notes VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
      for(const n of checks){insert.run(n.id,n.scope,n.scopeId,n.kind,n.title,n.body,n.source,n.reference,n.sourceAt,n.confidence,n.status,n.rev,n.createdAt,n.updatedAt,null,folded(n.title),folded(n.body));this.event(n,'restored_pending');}
      return checks.length;
    });
  }
  auditMetadata(id:string){this.ensure();return this.db.prepare('SELECT * FROM memory_audit WHERE noteId=? ORDER BY seq DESC LIMIT 80').all(id);}
}

function backupDigest(payload:unknown){
  const json=JSON.stringify(payload);
  if(Buffer.byteLength(json,'utf8')>10*1024*1024)throw Error('Memory backup exceeds 10 MiB');
  return createHash('sha256').update(json,'utf8').digest('hex');
}
