'use strict';
const fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {cases,development,prompt}=require('./rc3-model-fixtures.cjs');
const {score}=require('./v09-capability.cjs');
const {metrics,hostCpu,STRICT_MS,DIAGNOSTIC_MS}=require('./rc2-model-metrics.cjs');
const VERSION='rc3-holdout.1';
const BASE='http://127.0.0.1:11434';
const roles=['analyst','designer','backend','reviewer'];
const styles=['baseline','concise'];
const pairs=['N-D01','N-R01','N-D08','N-R09'];
function digest(){
 const frozen={version:VERSION,strictMs:STRICT_MS,diagnosticMs:DIAGNOSTIC_MS,threshold:9,reviewDefects:8,cases,development,forms:cases.map(c=>styles.map(s=>prompt(c,s)))};
 return crypto.createHash('sha256').update(JSON.stringify(frozen,(_,x)=>x instanceof RegExp?{regex:x.source,flags:x.flags}:x)).digest('hex');
}
function grade(c,output,parseArtifacts){
 const checks=score(c,output,parseArtifacts);
 if(c.role==='reviewer')checks.push({name:'exact requirement ID as first field',passed:String(output).trim().split('|',1)[0].trim()===c.req});
 return checks;
}
function adjudicate(rows,style,mode){
 if(!styles.includes(style)||!['strict','diagnostic'].includes(mode))throw Error('Unknown benchmark split');
 const unique=new Set();
 for(const r of rows){
  if(r.style!==style||r.mode!==mode||!cases.some(c=>c.id===r.case&&c.role===r.role)||unique.has(r.case)||!['pass','fail','blocked'].includes(r.status))throw Error('Invalid or mixed evidence');
  unique.add(r.case);
 }
 const result=Object.fromEntries(roles.map(role=>{
  const xs=rows.filter(x=>x.role===role),pass=xs.filter(x=>x.status==='pass').length,fail=xs.filter(x=>x.status==='fail').length;
  const reviewDefects=role==='reviewer'?xs.filter(x=>/^N-R0[1-8]$/.test(x.case)&&x.status==='pass').length:null;
  return [role,{pass,fail,blocked:xs.length-pass-fail,scored:xs.length,unmeasured:10-xs.length,reviewDefects,eligible:mode==='strict'&&xs.length===10&&pass>=9&&(role!=='reviewer'||reviewDefects===8)}];
 }));
 return {style,mode,complete:rows.length===40,roles:result,teamEligible:roles.every(role=>result[role].eligible)};
}
function select(ids){
 const names=ids.length?ids:pairs;
 if(new Set(names).size!==names.length||names.some(x=>!cases.some(c=>c.id===x)))throw Error('Unknown or repeated approval sample');
 return names.map(id=>cases.find(c=>c.id===id));
}
function cpu(){return os.cpus().map(x=>x.times).reduce((s,t)=>[s[0]+Object.values(t).reduce((a,b)=>a+b,0),s[1]+t.idle],[0,0]);}
function availableMemory(){
 try{return (Number(fs.readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+)\s+kB/m)?.[1]||0)||0)*1024||null;}catch{return null;}
}
async function bodyTelemetry(r){
 try{
  const reader=r.body?.getReader();if(!reader)return null;
  const chunks=[];let n=0;
  for(;;){const v=await reader.read();if(v.done)break;n+=v.value.byteLength;if(n>1048576){void reader.cancel().catch(()=>{});return null;}chunks.push(v.value);}
  return metrics(JSON.parse(Buffer.concat(chunks).toString('utf8')));
 }catch{return null;}
}
async function load(model,keepAlive){
 const start=performance.now();
 try{
  const r=await fetch(BASE+'/api/generate',{method:'POST',redirect:'error',signal:AbortSignal.timeout(25000),headers:{'Content-Type':'application/json'},body:JSON.stringify({model,prompt:'',stream:false,keep_alive:keepAlive})});
  if(!r.ok)return {status:'blocked',http:r.status,ms:Math.round(performance.now()-start)};
  const body=await r.json();
  return {status:body.done===true?'pass':'blocked',reason:body.done_reason??null,ms:Math.round(performance.now()-start),telemetry:metrics(body)};
 }catch(e){return {status:'blocked',reason:e?.name==='TimeoutError'?'deadline expired':'provider error',ms:Math.round(performance.now()-start)};}
}
async function evaluate(provider,c,style,mode,parseArtifacts){
 const start=performance.now(),deadlineMs=mode==='strict'?STRICT_MS:DIAGNOSTIC_MS,signal=AbortSignal.timeout(deadlineMs),c0=cpu();
 let min=availableMemory(),capture=null;
 const tick=setInterval(()=>{const m=availableMemory();if(m!==null)min=min===null?m:Math.min(min,m);},250);tick.unref();
 const actual=global.fetch;
 global.fetch=async (...args)=>{
  const r=await actual(...args);
  if(args[0]===BASE+'/api/chat'&&r.ok)capture=bodyTelemetry(r.clone());
  return r;
 };
 let outcome;
 try{
  const raw=await provider.generate(prompt(c,style),signal,c.kind);
  const checks=grade(c,raw,parseArtifacts);
  outcome={status:checks.every(x=>x.passed)?'pass':'fail',checks,outputWordCount:raw.trim().split(/\s+/).filter(Boolean).length};
 }catch(e){outcome={status:'blocked',reason:signal.aborted||e?.name==='TimeoutError'?'deadline expired':'provider or manifest response error'};}
 finally{global.fetch=actual;clearInterval(tick);}
 const wallMs=Math.round(performance.now()-start);
 return {case:c.id,role:c.role,style,mode,deadlineMs,...outcome,wallMs,hostCpuBusyPct:hostCpu(c0,cpu()),hostMemoryAvailableMinBytes:min,telemetry:capture?await capture:null,generatedOutputExecuted:false};
}
async function main(){
 const [model,recipe='paired',...ids]=process.argv.slice(2);
 if(!model||!['paired','diagnostic','strict-role','strict-all'].includes(recipe))throw Error('Usage: node scripts/rc3-model-benchmark.cjs <local model> <paired|diagnostic|strict-role|strict-all> [case IDs or role]');
 const {OllamaProvider,parseArtifacts}=require('../dist/engine.js');
 const real=new OllamaProvider(model),mode=recipe==='diagnostic'?'diagnostic':'strict';
 const target=recipe==='strict-all'?cases:recipe==='strict-role'?cases.filter(c=>c.role===ids[0]):select(ids);
 if(!target.length)throw Error('No selected samples');
 const sList=recipe==='paired'?styles:['concise'];
 console.log(JSON.stringify({version:VERSION,caseDigest:digest(),model,recipe,plannedCases:target.map(x=>x.id),host:{cpu:os.cpus()[0]?.model,logicalCpus:os.availableParallelism(),totalMemoryBytes:os.totalmem(),architecture:os.arch()}}));
 if(recipe==='paired'){
  const unload=await load(model,0),cold=await load(model,'5m'),warm=await load(model,'5m');
  console.log(JSON.stringify({model,probe:'empty model load only (no generation)',unload,cold,warm}));
 }
 const rows=[];
 for(const [i,c] of target.entries()){
  // Alternate baseline/concise order to limit warm prompt-prefix-cache effects.
  const order=recipe==='paired'&&i%2===1?[...sList].reverse():sList;
  for(const s of order){
   const e=await evaluate(real,c,s,mode,parseArtifacts);rows.push(e);console.log(JSON.stringify({model,...e}));
  }
 }
 console.log(JSON.stringify({model,recipe,summary:sList.map(s=>adjudicate(rows.filter(r=>r.style===s),s,mode)),generatedOutputExecuted:false}));
}
module.exports={adjudicate,grade,digest,select};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
