'use strict';
const fs=require('node:fs');
const os=require('node:os');
const {performance}=require('node:perf_hooks');
const {cases,adjudicate}=require('./rc1-holdout.cjs');
const {score}=require('./v09-capability.cjs');
const STRICT_MS=22000, DIAGNOSTIC_MS=60000;
const BASE='http://127.0.0.1:11434';
const PRIORITY=['HD01','R05','HD06','R09','HD04','R07','HD08','R10'];
const V='rc2-local-metrics.1';
function metrics(x={}){
 const name=['load_duration','prompt_eval_duration','eval_duration','total_duration'];
 const stats=Object.fromEntries(name.flatMap(k=>Number.isSafeInteger(x[k])&&x[k]>=0?[[k.replace('_duration','Ms'),Math.round(x[k]/1e6)]]:[]));
 for(const k of ['prompt_eval_count','eval_count'])if(Number.isSafeInteger(x[k])&&x[k]>=0)stats[k]=x[k];
 if(x.eval_count>0&&x.eval_duration>0&&Number.isSafeInteger(x.eval_count)&&Number.isSafeInteger(x.eval_duration))stats.generationTokensPerSec=Number((1e9*x.eval_count/x.eval_duration).toFixed(2));
 if(x.prompt_eval_count>0&&x.prompt_eval_duration>0&&Number.isSafeInteger(x.prompt_eval_count)&&Number.isSafeInteger(x.prompt_eval_duration))stats.promptTokensPerSec=Number((1e9*x.prompt_eval_count/x.prompt_eval_duration).toFixed(2));
 return stats;
}
function cpu(){
 const c=os.cpus().map(x=>x.times);
 return c.reduce((o,t)=>[o[0]+Object.values(t).reduce((a,b)=>a+b,0),o[1]+t.idle],[0,0]);
}
function hostCpu(a,b){return b[0]>a[0]?Math.max(0,Math.min(100,Math.round(100*(1-(b[1]-a[1])/(b[0]-a[0]))))):null;}
function readHostMemory(){
 try{return Number(fs.readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+)\s+kB/m)?.[1]||0)*1024||null;}catch{return null;}
}
// Sampling only the supplied experimental Ollama process and its descendants; never captures env or argv.
function localRunnerRss(root){
 if(!Number.isSafeInteger(root)||root<=1)return null;
 const todo=[root],seen=new Set();let rss=0,available=false;
 while(todo.length&&seen.size<32){
  const p=todo.pop();if(seen.has(p))continue;seen.add(p);
  try{
   const kb=fs.readFileSync('/proc/'+p+'/status','utf8').match(/^VmRSS:\s+(\d+)\s+kB/m);
   if(kb){rss+=Number(kb[1]);available=true;}
   const kids=fs.readFileSync('/proc/'+p+'/task/'+p+'/children','utf8').trim().split(/\s+/).map(Number);
   for(const k of kids)if(Number.isSafeInteger(k)&&k>1)todo.push(k);
  }catch{}
 }
 return available?rss*1024:null;
}
function hasGpu(){
 try{return fs.readdirSync('/dev').some(x=>/^nvidia\d+$/.test(x))||fs.readdirSync('/dev/dri').some(x=>/^renderD\d+$/.test(x));}catch{return false;}
}
async function bodyMetrics(res){
 try{
  // Same loopback response as the real provider. Bounded read; discard message content.
  const r=res.body?.getReader();if(!r)return null;
  const chunks=[];let size=0;
  while(true){
   const {done,value}=await r.read();if(done)break;size+=value.byteLength;
   if(size>1024*1024){void r.cancel().catch(()=>{});return null;}
   chunks.push(value);
  }
  return metrics(JSON.parse(Buffer.concat(chunks).toString('utf8')));
 }catch{return null;}
}
function completionAssessment(model,mode,rows){
 if(mode!=='strict')return {model,mode,qualification:'ineligible diagnostic evidence',roles:null};
 return {model,mode,qualification:'strict scored evidence only',summary:adjudicate(rows)};
}
function select(ids){
 const names=ids.length?ids:PRIORITY;
 if(new Set(names).size!==names.length||names.some(id=>!cases.some(c=>c.id===id)))throw Error('Unexpected or duplicate synthetic sample ID');
 return names.map(id=>cases.find(c=>c.id===id));
}
async function load(model,keepAlive){
 const t=performance.now(),signal=AbortSignal.timeout(25000);
 try{
  const r=await fetch(BASE+'/api/generate',{method:'POST',redirect:'error',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({model,prompt:'',stream:false,keep_alive:keepAlive})});
  if(!r.ok)return {status:'blocked',http:r.status,ms:Math.round(performance.now()-t)};
  const b=await r.json();
  return {status:b.done===true?'pass':'blocked',reason:b.done_reason??null,ms:Math.round(performance.now()-t),telemetry:metrics(b)};
 }catch(e){return {status:'blocked',reason:e?.name==='TimeoutError'?'deadline expired':'provider error',ms:Math.round(performance.now()-t)};}
}
async function runCase(provider,c,mode,parseArtifacts,runnerPid){
 const t=performance.now(),cpu0=cpu(),signal=AbortSignal.timeout(mode==='strict'?STRICT_MS:DIAGNOSTIC_MS);
 let rss=localRunnerRss(runnerPid),mem=readHostMemory(),statsPromise=null;
 const timer=setInterval(()=>{const m=readHostMemory(),r=localRunnerRss(runnerPid);if(m!==null)mem=mem===null?m:Math.min(m,mem);if(r!==null)rss=rss===null?r:Math.max(r,rss);},250);timer.unref();
 const fetch0=global.fetch;
 global.fetch=async (...args)=>{
  const r=await fetch0(...args);
  if(args[0]===BASE+'/api/chat'&&r.ok)statsPromise=bodyMetrics(r.clone());
  return r;
 };
 let outcome;
 try{
  const output=await provider.generate(c.prompt,signal,c.kind);
  const checks=score(c,output,parseArtifacts);
  outcome={status:checks.every(c=>c.passed)?'pass':'fail',checks};
 }catch(e){outcome={status:'blocked',reason:e?.name==='TimeoutError'||signal.aborted?'deadline expired':'provider or manifest response error'};}
 finally{global.fetch=fetch0;clearInterval(timer);}
 const wallMs=Math.round(performance.now()-t);
 return {case:c.id,role:c.role,mode,deadlineMs:mode==='strict'?STRICT_MS:DIAGNOSTIC_MS,...outcome,wallMs,hostCpuBusyPct:hostCpu(cpu0,cpu()),hostMemoryAvailableMinBytes:mem,runnerTreeRssObservedMaxBytes:rss,telemetry:statsPromise?await statsPromise:null,generatedOutputExecuted:false};
}
async function main(){
 const [model,mode,...args]=process.argv.slice(2);
 if(!model||!['strict','diagnostic'].includes(mode))throw Error('Usage: node scripts/rc2-model-metrics.cjs <model> <strict|diagnostic> [--load] [--all|case IDs...]');
 const runner=Number(process.env.NEXUS_RC2_OLLAMA_PID||0);
 const flags=new Set(args.filter(x=>x.startsWith('--')));
 if([...flags].some(x=>!['--load','--all'].includes(x)))throw Error('Unexpected flag');
 const ids=args.filter(x=>!x.startsWith('--'));
 if(ids.length&&flags.has('--all'))throw Error('Use all cases or selected cases, not both');
 const workload=flags.has('--all')?cases:select(ids);
 const {OllamaProvider,parseArtifacts}=require('../dist/engine.js');
 const provider=new OllamaProvider(model);
 console.log(JSON.stringify({version:V,model,mode,host:{architecture:os.arch(),logicalCpus:os.availableParallelism(),cpu:os.cpus()[0]?.model,totalMemoryBytes:os.totalmem(),gpuDeviceExposed:hasGpu()}}));
 if(flags.has('--load')){
  const unloaded=await load(model,0),cold=await load(model,'5m'),warm=await load(model,'5m');
  console.log(JSON.stringify({model,probe:'empty load request (no content)',unloaded,cold,warm}));
 }
 const rows=[];
 for(const c of workload){const row=await runCase(provider,c,mode,parseArtifacts,runner);rows.push(row);console.log(JSON.stringify({model,...row}));}
 console.log(JSON.stringify({version:V,results:completionAssessment(model,mode,rows)}));
}
module.exports={metrics,hostCpu,completionAssessment,select,STRICT_MS,DIAGNOSTIC_MS};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
