import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const COMPANIES = [
  ['engineering','الهندسة البرمجية','Software Engineering'],
  ['design','التصميم والإبداع','Design Studio'],
  ['research','البحث والابتكار','Research & Innovation'],
  ['data','البيانات والذكاء الاصطناعي','Data & AI'],
  ['quality','ضمان الجودة والأمان','Quality & Security'],
  ['operations','التشغيل والصيانة','DevOps & Maintenance'],
] as const;
export const ROLES = [
  ['ceo','holding','المدير التنفيذي','CEO'], ['pm','holding','مدير المشروع','Project Manager'],
  ['researcher','research','باحث الأفكار','Researcher'], ['analyst','research','محلل المتطلبات','Requirements Analyst'],
  ['architect','engineering','مهندس المعمارية','Architect'], ['designer','design','مصمم الواجهات','UI/UX Designer'],
  ['frontend','engineering','مطور الواجهات','Frontend Engineer'], ['backend','engineering','مطور الخلفية','Backend Engineer'],
  ['qa','quality','مهندس الاختبارات','QA Engineer'], ['reviewer','quality','مراجع الأكواد','Code Reviewer'],
  ['release','operations','مهندس النشر','Release Engineer'], ['auditor','independent','مدقق مستقل','Independent Auditor'],
] as const;
export type ProjectStatus = 'draft'|'planned'|'archived';
export interface Project { id:string; name:string; brief:string; autonomy:number; status:ProjectStatus; created_at:string; updated_at:string }
export interface NewProject { name:unknown; brief:unknown; autonomy:unknown }
export interface Settings { language:'ar'|'en'; maxAdditionalSpendUsd:0 }
const now = () => new Date().toISOString();
function bounded(value:unknown, max:number, field:string):string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(`Invalid ${field} (1–${max} characters)`);
  return value.trim();
}
function level(v:unknown):number { if(typeof v!=='number'||!Number.isInteger(v)||v<1||v>5) throw new Error('Autonomy must be an integer 1–5'); return v; }
export class Store {
  private db: DatabaseSync;
  constructor(path:string) {
    if(path!==':memory:') mkdirSync(dirname(path),{recursive:true});
    const {DatabaseSync}=require('node:sqlite') as typeof import('node:sqlite');
    this.db=new DatabaseSync(path);
    try {
      this.db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
      this.migrate();
    } catch(e) { this.db.close(); throw e; }
  }
  private tx<T>(fn:()=>T):T { this.db.exec('BEGIN IMMEDIATE'); try { const result=fn(); this.db.exec('COMMIT'); return result; } catch(e){this.db.exec('ROLLBACK'); throw e;} }
  private migrate() {
    this.tx(()=>{
      const version=Number(this.db.prepare('PRAGMA user_version').get()?.user_version);
      if(version>1) throw new Error('Database version is newer than this extension.');
      if(version===1) return;
      this.db.exec(`CREATE TABLE companies(id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT NOT NULL);
        CREATE TABLE roles(id TEXT PRIMARY KEY, company_id TEXT NOT NULL, name_ar TEXT NOT NULL, name_en TEXT NOT NULL);
        CREATE TABLE projects(id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100), brief TEXT NOT NULL CHECK(length(brief) BETWEEN 1 AND 8000), autonomy INTEGER NOT NULL CHECK(autonomy BETWEEN 1 AND 5), status TEXT NOT NULL CHECK(status IN ('draft','planned','archived')), created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
        CREATE TABLE events(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, at TEXT NOT NULL, type TEXT NOT NULL, project_id TEXT REFERENCES projects(id), payload TEXT NOT NULL);
        CREATE INDEX events_project ON events(project_id,seq);
        PRAGMA user_version=1;`);
      const company=this.db.prepare('INSERT INTO companies VALUES(?,?,?)'); for(const row of COMPANIES) company.run(...row);
      const role=this.db.prepare('INSERT INTO roles VALUES(?,?,?,?)'); for(const row of ROLES) role.run(...row);
      this.db.prepare('INSERT INTO settings VALUES(?,?)').run('language','ar');
      this.event('system.initialized',null,{schemaVersion:1});
    });
  }
  private event(type:string, projectId:string|null, payload:object) {this.db.prepare('INSERT INTO events(id,at,type,project_id,payload) VALUES(?,?,?,?,?)').run(randomUUID(),now(),type,projectId,JSON.stringify(payload));}
  settings():Settings {return {language:this.db.prepare("SELECT value FROM settings WHERE key='language'").get()?.value==='en'?'en':'ar',maxAdditionalSpendUsd:0};}
  setLanguage(lang:unknown) {if(lang!=='ar'&&lang!=='en') throw new Error('Invalid language'); this.tx(()=>{this.db.prepare("UPDATE settings SET value=? WHERE key='language'").run(lang);this.event('settings.language_changed',null,{language:lang});});}
  createProject(input:NewProject):Project {
    const p:Project={id:randomUUID(),name:bounded(input.name,100,'name'),brief:bounded(input.brief,8000,'brief'),autonomy:level(input.autonomy),status:'draft',created_at:now(),updated_at:now()};
    return this.tx(()=>{this.db.prepare('INSERT INTO projects VALUES(?,?,?,?,?,?,?)').run(p.id,p.name,p.brief,p.autonomy,p.status,p.created_at,p.updated_at);this.event('project.created',p.id,{autonomy:p.autonomy});return p;});
  }
  changeStatus(id:unknown,status:unknown):Project {
    if(typeof id!=='string'||typeof status!=='string'||!['draft','planned','archived'].includes(status)) throw new Error('Invalid status request');
    return this.tx(()=>{const old=this.db.prepare('SELECT * FROM projects WHERE id=?').get(id) as unknown as Project|undefined;
      if(!old) throw new Error('Project not found');
      const target=status as ProjectStatus;
      if(old.status===target) return old;
      if(old.status==='archived'||(old.status==='planned'&&target==='draft')) throw new Error('Invalid project transition');
      const updated=now(); this.db.prepare('UPDATE projects SET status=?,updated_at=? WHERE id=?').run(target,updated,id);
      this.event('project.status_changed',id,{from:old.status,to:target});return {...old,status:target,updated_at:updated};});
  }
  findProject(id:string):Project|undefined {
    return this.db.prepare('SELECT * FROM projects WHERE id=?').get(id) as unknown as Project|undefined;
  }
  snapshot(limit=50) {if(!Number.isInteger(limit)||limit<1||limit>10000) throw new Error('Invalid event limit');
    return {schemaVersion:1, version:(require('../package.json') as {version:string}).version,settings:this.settings(),companies:this.db.prepare('SELECT * FROM companies ORDER BY id').all(),roles:this.db.prepare('SELECT * FROM roles ORDER BY id').all(),projects:this.db.prepare('SELECT * FROM projects ORDER BY created_at DESC,id').all() as unknown as Project[],events:this.db.prepare('SELECT * FROM events ORDER BY seq DESC LIMIT ?').all(limit),eventCount:Number(this.db.prepare('SELECT COUNT(*) AS n FROM events').get()?.n)};}
  close(){this.db.close();}
}
