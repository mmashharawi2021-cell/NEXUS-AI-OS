import type { DatabaseSync } from 'node:sqlite';
import { performance } from 'node:perf_hooks';

export const INTEGRATIONS=[
  {id:'mcp',permit:'explicit-read-tool',denied:['arbitrary executable','credential export','server discovery']},
  {id:'n8n',permit:'one reviewed notification recipe',denied:['arbitrary webhooks','workflow mutation']},
  {id:'dify',permit:'read-only synthetic comparison',denied:['knowledge upload','policy or task approval']},
  {id:'firecrawl',permit:'approved public URL only',denied:['private network','cookies','project uploads']},
  {id:'steel',permit:'approved synthetic browser session',denied:['signed-in sessions','generated code execution']},
  {id:'supabase',permit:'reviewed test tenant read only',denied:['service role key','schema mutation','production records']}
] as const;
export const OPERATION_LIMITS={modelRequestBytes:1200000,history:200,activeModelJobs:1,taskDeadlineMs:290000,probeDeadlineMs:45000};
type Outcome='returned'|'failed'|'aborted'|'rejected';
type Category='workflow'|'competence';
export class Operations {
  private recordingFailures=0;
  constructor(private db:DatabaseSync){
    db.exec(`CREATE TABLE IF NOT EXISTS tools_review(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,reviewedAt TEXT);
      CREATE TABLE IF NOT EXISTS tools_review_events(seq INTEGER PRIMARY KEY,id TEXT NOT NULL,revision INTEGER NOT NULL,action TEXT NOT NULL,at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS model_usage(seq INTEGER PRIMARY KEY,at TEXT NOT NULL,category TEXT NOT NULL,elapsedMs INTEGER NOT NULL,inBytes INTEGER NOT NULL,outBytes INTEGER NOT NULL,hostRssBytes INTEGER NOT NULL,outcome TEXT NOT NULL);`);
    for(const t of INTEGRATIONS)db.prepare('INSERT OR IGNORE INTO tools_review VALUES(?,1,NULL)').run(t.id);
  }
  registry(){
    return INTEGRATIONS.map(t=>{
      const row=this.db.prepare('SELECT revision,reviewedAt FROM tools_review WHERE id=?').get(t.id);
      return {...t,revision:Number(row?.revision),reviewedAt:row?.reviewedAt??null,enabled:false,transport:'none' as const};
    });
  }
  review(id:string,revision:number,reviewed:boolean){
    if(!INTEGRATIONS.some(t=>t.id===id)||!Number.isSafeInteger(revision)||typeof reviewed!=='boolean')throw Error('Unknown or invalid integration review');
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const now=new Date().toISOString();
      if(this.db.prepare('UPDATE tools_review SET revision=revision+1,reviewedAt=? WHERE id=? AND revision=?').run(reviewed?now:null,id,revision).changes!==1)throw Error('Integration review changed; reopen it');
      this.db.prepare('INSERT INTO tools_review_events(id,revision,action,at) VALUES(?,?,?,?)').run(id,revision+1,reviewed?'reviewed_still_disabled':'review_revoked',now);
      this.db.exec('COMMIT');
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  // No external adapter is registered. A review can never grant transport or credentials.
  dispatchPolicy(id:string){
    return {allowed:false as const,reason:INTEGRATIONS.some(t=>t.id===id)?'disabled-no-reviewed-adapter':'unknown-integration'};
  }
  toolAudit(){return this.db.prepare('SELECT id,revision,action,at FROM tools_review_events ORDER BY seq DESC LIMIT 100').all();}
  async measure(category:Category,input:string,signal:AbortSignal,call:()=>Promise<string>){
    const start=performance.now(),inBytes=Buffer.byteLength(input,'utf8');
    let outcome:Outcome='failed',outBytes=0;
    try{
      if(inBytes>OPERATION_LIMITS.modelRequestBytes){outcome='rejected';throw Error('Local model request exceeds the host byte budget');}
      if(signal.aborted)throw signal.reason;
      const result=await call();
      if(typeof result==='string')outBytes=Buffer.byteLength(result,'utf8');
      if(signal.aborted)throw signal.reason;
      outcome='returned';return result;
    }catch(e){if(signal.aborted)outcome='aborted';throw e;}
    finally{
      try{
        this.db.prepare('INSERT INTO model_usage(at,category,elapsedMs,inBytes,outBytes,hostRssBytes,outcome) VALUES(?,?,?,?,?,?,?)')
          .run(new Date().toISOString(),category,Math.round(performance.now()-start),inBytes,outBytes,process.memoryUsage().rss,outcome);
        this.db.prepare('DELETE FROM model_usage WHERE seq <= (SELECT MAX(seq) FROM model_usage)-?').run(OPERATION_LIMITS.history);
      }catch{this.recordingFailures++;}
    }
  }
  usage(){
    const sample=process.memoryUsage();
    return {limits:OPERATION_LIMITS,host:{rssBytes:sample.rss,heapUsedBytes:sample.heapUsed,cpu:process.cpuUsage()},recordingFailures:this.recordingFailures,
      observations:this.db.prepare('SELECT at,category,elapsedMs,inBytes,outBytes,hostRssBytes,outcome FROM model_usage ORDER BY seq DESC LIMIT 50').all()};
  }
}
