import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { ROLES, COMPANIES } from './core';

export const WORKFORCE_LIMITS={departments:18,hires:12,staff:24,teamMembers:6,activeTeams:12,openRequests:12,probesPerRequest:2,probeMs:45000,activeModelJobsPerHost:1} as const;
export const HIRE_ROLES=['analyst','designer','backend','reviewer'] as const;
type HireRole=typeof HIRE_ROLES[number];
type Staff={id:string;name:string;role:string;dept:string;model:string|null;skills:string;kind:'legacy'|'hired';status:'active'|'archived';evidence:string|null};
type Request={id:string;manager_id:string;dept:string;project_id:string;name:string;role:HireRole;model:string;skills:string;status:string;attempts:number;rev:number;created:string;updated:string;probe:string|null};
type Department={id:string;name:string;status:string;manager_id:string|null;can_propose:number};
type Team={id:string;project_id:string;name:string;status:string};
const timestamp=()=>new Date().toISOString();
function name(raw:unknown,max=90){
 if(typeof raw!=='string'||!raw.trim()||raw.length>max||/[\u0000-\u001f\u007f]/.test(raw))throw Error('Enter a short name without control characters');
 return raw.trim();
}
function skillList(raw:unknown){
 if(!Array.isArray(raw)||raw.length>8)throw Error('Use up to 8 skill labels');
 return JSON.stringify([...new Set(raw.map(x=>name(x,45)))]);
}
function installedName(v:unknown){
 if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,119}$/.test(v)||/cloud/i.test(v))throw Error('Select a valid local model');
 return v;
}
export class Workforce {
 constructor(private db:DatabaseSync,private liveProject:(id:string)=>boolean){
  db.exec(`
   CREATE TABLE IF NOT EXISTS org_departments(id TEXT PRIMARY KEY,name TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('active','archived')),manager_id TEXT,can_propose INTEGER NOT NULL CHECK(can_propose IN (0,1)));
   CREATE TABLE IF NOT EXISTS org_staff(id TEXT PRIMARY KEY,name TEXT NOT NULL,role TEXT NOT NULL,dept TEXT NOT NULL,model TEXT,skills TEXT NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL,evidence TEXT);
   CREATE TABLE IF NOT EXISTS org_requests(id TEXT PRIMARY KEY,manager_id TEXT NOT NULL,dept TEXT NOT NULL,project_id TEXT NOT NULL,name TEXT NOT NULL,role TEXT NOT NULL,model TEXT NOT NULL,skills TEXT NOT NULL,status TEXT NOT NULL,attempts INTEGER NOT NULL,rev INTEGER NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL,probe TEXT);
   CREATE TABLE IF NOT EXISTS org_teams(id TEXT PRIMARY KEY,project_id TEXT NOT NULL,name TEXT NOT NULL,status TEXT NOT NULL);
   CREATE UNIQUE INDEX IF NOT EXISTS org_active_team ON org_teams(project_id) WHERE status='active';
   CREATE TABLE IF NOT EXISTS org_members(team_id TEXT NOT NULL,staff_id TEXT NOT NULL,PRIMARY KEY(team_id,staff_id));
   CREATE TABLE IF NOT EXISTS org_assignments(task_id TEXT PRIMARY KEY,project_id TEXT NOT NULL,team_id TEXT NOT NULL,staff_id TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS org_audit(seq INTEGER PRIMARY KEY,at TEXT NOT NULL,event TEXT NOT NULL,subject TEXT NOT NULL,actor TEXT NOT NULL);
  `);
  for(const [id,ar,en] of COMPANIES)this.db.prepare("INSERT OR IGNORE INTO org_departments VALUES(?,?,'active',NULL,0)").run(id,ar+' / '+en);
  for(const [id,display] of [['holding','الإدارة / Executive'],['independent','التدقيق / Independent']])this.db.prepare("INSERT OR IGNORE INTO org_departments VALUES(?,?,'active',NULL,0)").run(id,display);
  this.syncLegacy();
 }
 syncLegacy(){
  const legacy=this.db.prepare('INSERT OR IGNORE INTO employees VALUES(?,?,?,?)');
  for(const row of this.db.prepare('SELECT DISTINCT role FROM tasks').all()){
   const role=ROLES.find(r=>r[0]===row.role);
   if(role&&!this.db.prepare('SELECT 1 FROM employees WHERE role=?').get(role[0]))legacy.run(randomUUID(),role[0],role[3],timestamp());
  }
  const insert=this.db.prepare("INSERT OR IGNORE INTO org_staff VALUES(?,?,?,?,NULL,'[]','legacy','active',NULL)");
  for(const e of this.db.prepare('SELECT id,role,name FROM employees').all()){
   const role=ROLES.find(r=>r[0]===e.role);
   if(role)insert.run(e.id,e.name,e.role,role[1]);
  }
 }
 private tx<T>(f:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const v=f();this.db.exec('COMMIT');return v;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 private event(event:string,subject:string,actor='local-owner'){this.db.prepare('INSERT INTO org_audit(at,event,subject,actor) VALUES(?,?,?,?)').run(timestamp(),event,subject,actor);}
 department(id:string){return this.db.prepare('SELECT * FROM org_departments WHERE id=?').get(id) as unknown as Department|undefined;}
 staff(id:string){return this.db.prepare('SELECT * FROM org_staff WHERE id=?').get(id) as unknown as Staff|undefined;}
 private request(id:string){const r=this.db.prepare('SELECT * FROM org_requests WHERE id=?').get(id) as unknown as Request|undefined;if(!r)throw Error('Hiring request not found');return r;}
 private activeDept(id:string){const d=this.department(id);if(!d||d.status!=='active')throw Error('Department is not active');return d;}
 private activeStaff(id:string){const s=this.staff(id);if(!s||s.status!=='active'||this.department(s.dept)?.status!=='active')throw Error('Employee is not active');return s;}
 private activeMember(id:string){return !!this.db.prepare("SELECT 1 FROM org_members m JOIN org_teams t ON t.id=m.team_id WHERE m.staff_id=? AND t.status='active'").get(id);}
 createDepartment(label:unknown){
  return this.tx(()=>{
   const n=Number(this.db.prepare("SELECT count(*) AS n FROM org_departments WHERE status='active'").get()?.n);
   if(n>=WORKFORCE_LIMITS.departments)throw Error('Department limit reached');
   const id=randomUUID();this.db.prepare("INSERT INTO org_departments VALUES(?,?,'active',NULL,0)").run(id,name(label));this.event('department.created',id);return this.department(id)!;
  });
 }
 renameDepartment(id:string,label:unknown){return this.tx(()=>{this.activeDept(id);this.db.prepare('UPDATE org_departments SET name=? WHERE id=?').run(name(label),id);this.event('department.renamed',id);});}
 setManager(dept:string,employeeId:string|null,canPropose:boolean){
  return this.tx(()=>{
   this.activeDept(dept);
   if(typeof canPropose!=='boolean'||(!employeeId&&canPropose))throw Error('Select a manager before granting proposal permission');
   if(employeeId&&this.activeStaff(employeeId).dept!==dept)throw Error('Manager must belong to this department');
   this.db.prepare('UPDATE org_departments SET manager_id=?,can_propose=? WHERE id=?').run(employeeId,canPropose?1:0,dept);this.event('manager.permission_changed',dept);
  });
 }
 archiveDepartment(id:string){
  return this.tx(()=>{
   this.activeDept(id);
   if(ROLES.some(r=>r[1]===id))throw Error('Built-in departments are retained for existing workflow identities');
   if(this.db.prepare("SELECT 1 FROM org_staff WHERE dept=? AND status='active'").get(id))throw Error('Archive active employees before the department');
   this.db.prepare("UPDATE org_departments SET status='archived',manager_id=NULL,can_propose=0 WHERE id=?").run(id);this.event('department.archived',id);
  });
 }
 moveStaff(id:string,dept:string){
  return this.tx(()=>{
   const e=this.activeStaff(id);this.activeDept(dept);
   if(this.activeMember(id)||this.department(e.dept)?.manager_id===id)throw Error('Remove active team and manager duties before transferring');
   this.db.prepare('UPDATE org_staff SET dept=? WHERE id=?').run(dept,id);this.event('staff.transferred',id);
  });
 }
 editStaff(id:string,label:unknown,skills:unknown){return this.tx(()=>{this.activeStaff(id);this.db.prepare('UPDATE org_staff SET name=?,skills=? WHERE id=?').run(name(label),skillList(skills),id);this.event('staff.edited',id);});}
 archiveStaff(id:string){
  return this.tx(()=>{
   const e=this.activeStaff(id);
   if(this.activeMember(id)||this.department(e.dept)?.manager_id===id)throw Error('Remove active team and manager duties before archiving');
   if(e.kind==='legacy'&&this.db.prepare("SELECT 1 FROM tasks t LEFT JOIN org_assignments a ON a.task_id=t.id WHERE t.role=? AND t.status<>'accepted' AND a.task_id IS NULL LIMIT 1").get(e.role))throw Error('Legacy employee still has unfinished fallback tasks');
   this.db.prepare("UPDATE org_staff SET status='archived' WHERE id=?").run(id);this.event('staff.archived',id);
  });
 }
 propose(manager:string,project:string,input:{name:unknown;role:unknown;skills:unknown;model:unknown}){
  return this.tx(()=>{
   const m=this.activeStaff(manager),d=this.activeDept(m.dept);
   if(d.manager_id!==manager||!d.can_propose)throw Error('Manager is not authorized to propose in this department');
   if(!this.liveProject(project))throw Error('Choose an existing active project');
   if(!HIRE_ROLES.includes(input.role as HireRole))throw Error('Choose a role with a fixed proficiency fixture');
   const n=Number(this.db.prepare("SELECT count(*) AS n FROM org_requests WHERE status IN ('pending','testing','tested_pass','tested_fail')").get()?.n);
   if(n>=WORKFORCE_LIMITS.openRequests)throw Error('Open hiring request limit reached');
   const id=randomUUID(),now=timestamp();
   this.db.prepare('INSERT INTO org_requests VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)').run(
    id,manager,d.id,project,name(input.name),String(input.role),installedName(input.model),skillList(input.skills),'pending',0,1,now,now);
   this.event('hiring.proposed',id,manager);return this.request(id);
  });
 }
 beginProbe(id:string,providerId:string){
  return this.tx(()=>{
   const r=this.request(id);this.activeDept(r.dept);
   if(this.db.prepare("SELECT 1 FROM tasks WHERE status='running' LIMIT 1").get()||this.db.prepare("SELECT 1 FROM org_requests WHERE status='testing' LIMIT 1").get())throw Error('An active model job already owns the local database');
   if(!this.liveProject(r.project_id)||!['pending','tested_fail'].includes(r.status)||r.attempts>=WORKFORCE_LIMITS.probesPerRequest||providerId!=='ollama:'+r.model)throw Error('Probe is not permitted for this request/model');
   this.db.prepare("UPDATE org_requests SET status='testing',rev=rev+1,attempts=attempts+1,updated=? WHERE id=?").run(timestamp(),id);
   this.event('hiring.probe_started',id,'system');return this.request(id);
  });
 }
 finishProbe(id:string,rev:number,checks:{label:string;pass:boolean}[],reason?:'timeout'|'provider-error'|'cancelled'){
  return this.tx(()=>{
   const r=this.request(id);if(r.status!=='testing'||r.rev!==rev)throw Error('Stale proficiency result');
   const passed=!reason&&checks.length>0&&checks.every(c=>c.pass);
   const now=timestamp();
   const evidence=JSON.stringify({checks,reason:reason??null,role:r.role,model:r.model,at:now,version:'nexus-fixtures-v1'});
   this.db.prepare('UPDATE org_requests SET status=?,rev=rev+1,updated=?,probe=? WHERE id=?').run(passed?'tested_pass':'tested_fail',now,evidence,id);
   this.event(passed?'hiring.probe_passed':'hiring.probe_failed',id,'system');return this.request(id);
  });
 }
 reviewHire(id:string,rev:number,approve:boolean){
  return this.tx(()=>{
   const r=this.request(id);
   if(r.rev!==rev||!['pending','tested_fail','tested_pass'].includes(r.status))throw Error('Stale or completed hiring decision');
   if(!approve){this.db.prepare("UPDATE org_requests SET status='rejected',rev=rev+1,updated=? WHERE id=?").run(timestamp(),id);this.event('hiring.rejected',id);return null;}
   const d=this.activeDept(r.dept);
   if(d.manager_id!==r.manager_id||!d.can_propose||!this.liveProject(r.project_id))throw Error('Proposal authorization or project changed');
   if(r.status!=='tested_pass'||!r.probe||Date.now()-Date.parse(r.updated)>7*86400000)throw Error('A recent role/model proficiency pass is required');
   const count=Number(this.db.prepare("SELECT count(*) AS n FROM org_staff WHERE status='active' AND kind='hired'").get()?.n);
   if(count>=WORKFORCE_LIMITS.hires)throw Error('Active hiring limit reached');
   const employee=randomUUID();
   this.db.prepare("INSERT INTO org_staff VALUES(?,?,?,?,?,?,'hired','active',?)").run(employee,r.name,r.role,r.dept,r.model,r.skills,r.id);
   this.db.prepare("UPDATE org_requests SET status='approved',rev=rev+1,updated=? WHERE id=?").run(timestamp(),id);
   this.event('hiring.approved',employee);return this.staff(employee)!;
  });
 }
 recoverProbe(id:string){
  return this.tx(()=>{
   const r=this.request(id);
   if(r.status!=='testing'||Date.now()-Date.parse(r.updated)<120000)throw Error('Only an interrupted probe older than two minutes can be closed');
   this.db.prepare("UPDATE org_requests SET status='tested_fail',rev=rev+1,updated=? WHERE id=?").run(timestamp(),id);
   this.event('hiring.probe_interrupted',id);
  });
 }
 makeTeam(project:string,label:unknown,ids:string[]){
  return this.tx(()=>{
   if(!this.liveProject(project)||!Array.isArray(ids)||ids.length<1||ids.length>WORKFORCE_LIMITS.teamMembers||new Set(ids).size!==ids.length)throw Error('Select 1–6 distinct active employees for an active project');
   if(Number(this.db.prepare("SELECT count(*) AS n FROM org_teams WHERE status='active'").get()?.n)>=WORKFORCE_LIMITS.activeTeams)throw Error('Active team limit reached');
   ids.forEach(id=>this.activeStaff(id));
   const id=randomUUID();this.db.prepare("INSERT INTO org_teams VALUES(?,?,?,'active')").run(id,project,name(label));
   for(const employee of ids)this.db.prepare('INSERT INTO org_members VALUES(?,?)').run(id,employee);
   this.event('team.created',id);return {id,project_id:project};
  });
 }
 assignByFit(teamId:string){
  return this.tx(()=>{
   const team=this.db.prepare('SELECT * FROM org_teams WHERE id=?').get(teamId) as unknown as Team|undefined;
   if(!team||team.status!=='active'||!this.liveProject(team.project_id))throw Error('Team is not active');
   const tasks=this.db.prepare('SELECT id,role,status,attempts FROM tasks WHERE project_id=? ORDER BY ordinal').all(team.project_id);
   if(!tasks.length||tasks.some(t=>t.status!=='queued'||t.attempts!==0))throw Error('Assignment requires planned, untouched tasks');
   if(this.db.prepare('SELECT 1 FROM org_assignments WHERE project_id=?').get(team.project_id))throw Error('Assignments are already locked');
   const matches=this.db.prepare(`SELECT s.* FROM org_members m JOIN org_staff s ON s.id=m.staff_id
    JOIN org_departments d ON d.id=s.dept JOIN org_requests r ON r.id=s.evidence
    WHERE m.team_id=? AND s.status='active' AND d.status='active' AND r.status='approved' AND r.model=s.model
    ORDER BY r.updated DESC,s.id`).all(team.id) as unknown as Staff[];
   const track=tasks.map(task=>{const best=matches.find(s=>s.role===task.role);if(!best)throw Error('No verified team member for role '+String(task.role));return {taskId:String(task.id),staffId:best.id,role:best.role};});
   for(const a of track)this.db.prepare('INSERT INTO org_assignments VALUES(?,?,?,?)').run(a.taskId,team.project_id,team.id,a.staffId);
   this.event('team.assigned',team.id);return track;
  });
 }
 archiveTeam(teamId:string){
  return this.tx(()=>{
   const t=this.db.prepare("SELECT * FROM org_teams WHERE id=? AND status='active'").get(teamId) as unknown as Team|undefined;
   if(!t)throw Error('Active team not found');
   if(this.liveProject(t.project_id)&&this.db.prepare("SELECT 1 FROM org_assignments a JOIN tasks t ON t.id=a.task_id WHERE a.team_id=? AND t.status<>'accepted'").get(teamId))throw Error('Complete assigned work or archive the project first');
   this.db.prepare("UPDATE org_teams SET status='archived' WHERE id=?").run(teamId);this.event('team.archived',teamId);
  });
 }
 assigned(taskId:string){
  const a=this.db.prepare('SELECT staff_id FROM org_assignments WHERE task_id=?').get(taskId);
  return a?this.staff(String(a.staff_id)):undefined;
 }
 principal(project:string,role:string):Staff|undefined{
  const t=this.db.prepare('SELECT id FROM tasks WHERE project_id=? AND role=?').get(project,role);
  if(!t)return;
  const locked=this.db.prepare('SELECT staff_id FROM org_assignments WHERE task_id=?').get(t.id);
  const worker=locked?this.staff(String(locked.staff_id)):(this.db.prepare("SELECT * FROM org_staff WHERE role=? AND kind='legacy'").get(role) as unknown as Staff|undefined);
  if(worker?.status==='active'&&worker.role===role&&this.department(worker.dept)?.status==='active')return worker;
 }
 snapshot(){
  const departments=this.db.prepare('SELECT * FROM org_departments ORDER BY status,id LIMIT 120').all();
  const staff=this.db.prepare(`SELECT s.*,
    (SELECT COUNT(*) FROM tasks t LEFT JOIN org_assignments a ON a.task_id=t.id WHERE a.staff_id=s.id OR (a.task_id IS NULL AND s.kind='legacy' AND t.role=s.role)) AS tasks,
    (SELECT COUNT(*) FROM tasks t LEFT JOIN org_assignments a ON a.task_id=t.id WHERE t.status='accepted' AND (a.staff_id=s.id OR (a.task_id IS NULL AND s.kind='legacy' AND t.role=s.role))) AS successes,
    (SELECT COUNT(*) FROM tasks t LEFT JOIN org_assignments a ON a.task_id=t.id WHERE t.status='blocked' AND (a.staff_id=s.id OR (a.task_id IS NULL AND s.kind='legacy' AND t.role=s.role))) AS failures
    FROM org_staff s ORDER BY s.status,s.dept,s.id LIMIT 120`).all();
  return {departments,staff,teams:this.db.prepare("SELECT * FROM org_teams ORDER BY status,id LIMIT 100").all(),
    members:this.db.prepare("SELECT m.* FROM org_members m JOIN org_teams t ON t.id=m.team_id WHERE t.status='active' LIMIT 72").all(),
    requests:this.db.prepare("SELECT * FROM org_requests ORDER BY CASE WHEN status IN ('approved','rejected') THEN 1 ELSE 0 END,updated DESC LIMIT 80").all(),
    audit:this.db.prepare('SELECT * FROM org_audit ORDER BY seq DESC LIMIT 100').all(),limits:WORKFORCE_LIMITS};
 }
}
