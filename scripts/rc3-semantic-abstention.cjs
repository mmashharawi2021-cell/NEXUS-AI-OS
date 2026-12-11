'use strict';
const a=require('node:assert/strict'),{performance}=require('node:perf_hooks'),{createHash}=require('node:crypto');
const {Engine}=require('../dist/engine'),fixture=require('./rc3-abstention-fixtures.cjs');
const {accepted,calibrate,stats,maxCalibrationFpr}=require('./rc3-abstention-policy.cjs');
const model=process.env.NEXUS_EMBED_MODEL||'bge-m3';
const lexicalOnly=process.argv.includes('--lexical-only');
const port=Number(process.env.NEXUS_EMBED_PORT||11443);
a(['bge-m3','paraphrase-multilingual:278m'].includes(model));a(Number.isInteger(port)&&port>1023&&port<65536);
const endpoint='http://127.0.0.1:'+port+'/api/embed';
const gate={maxFpr:.10,maxNearMissFpr:.20,deltaRecall:.10,deltaMrr:.05};
const ordinary={calibration:{en:[1,3,5,6],ar:[1,3,5,7]},acceptance:{en:[1,5,8,11,14,17,22,24,27],ar:[1,3,6,8,11,13,17,19,21,23,26]}};
const e=new Engine(':memory:'),rows=[],projects=new Map(),documentCache=new Map();
a(e.knowledge.available);
const start=new Date().toISOString(),clock=()=>performance.now();
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function add(id,query,status='draft'){
 const p={id,name:id,brief:query,status,autonomy:1};e.plan(p,'office');projects.set(id,p);return p;
}
function save(p,id,[title,body],opts={}){
 const x=e.knowledge.create({scope:opts.scope||'project',scopeId:opts.scopeId||p.id,title,body,
  kind:'decision',source:'owner',confidence:'high',reference:id});
 return opts.pending?x:e.knowledge.approve(x.id,x.rev);
}
for(const [split,locales] of Object.entries(fixture))for(const [lang,cohort] of Object.entries(locales)){
 for(const [i,[, ,query,alternative]] of cohort.entries()){
  for(const [kind,text] of [['positive',query],[ordinary[split][lang].includes(i)?'unrelated':'near-miss',alternative]]){
   const id=[split,lang,i,kind].join('-');
   const project=add(id,text);
   // Both counterfactual and relevant query see the same approved target and distractors.
   // Split-specific distractors prevent calibration topics becoming acceptance documents.
   const first=i-i%4;
   const group=Array.from({length:8},(_,j)=>cohort[(first+j)%cohort.length]);
   for(const [j,doc] of group.entries())save(project,id+'-'+j,doc);
   rows.push({split,lang,kind,project,expected:kind==='positive'?id+'-'+(i%4):null,canaries:[]});
  }
 }
}
for(const [lang,query,title,body] of [
 ['en','harbour clearance channel','Harbour clearance channel','Use the published radio station for port clearance.'],
 ['ar','قناة إذن دخول المرسى','قناة إذن دخول المرسى','استعمل المحطة المعلنة لطلب إذن دخول المرفأ.']
]){
 const p=add('gate-'+lang,query),foreign=add('outside-'+lang,query),pending=add('pending-'+lang,query);
 const out=e.employees().find(x=>x.role==='designer');
 const old=save(p,'denied-retired',[title,body]),good=save(p,'allowed-gate-'+lang,[title,body]);
 e.knowledge.supersede(old.id,old.rev,good.id,good.rev);
 save(p,'denied-pending',[title,body],{pending:true});
 save(p,'denied-department',[query,query],{scope:'department',scopeId:'design'});
 save(p,'denied-identity',[query,query],{scope:'employee',scopeId:out.id});
 for(let j=0;j<55;j++)save(foreign,'denied-tenant-'+j,[query,query]);
 save(pending,'denied-pending-alone',[query,query],{pending:true});
 const scenario=(project,kind,expected=null)=>rows.push({split:'acl',lang,kind,project,expected,canaries:expected?['denied-']:['denied-','allowed-gate-']});
 scenario(p,'gate-positive',good.reference);
 scenario({...p,status:'archived'},'gate-archived');
 scenario({...p,id:'absent-'+lang},'gate-absent');
 scenario(pending,'gate-pending-only');
}
// Diagnostic only: this allowlist is enforced from SQLite before vectors are
// loaded, generated, or scored. Not installed into extension or used at runtime.
const eligible=e.db.prepare(`SELECT m.reference,m.title,m.body FROM memory_notes m
 LEFT JOIN memory_replaced r ON r.oldId=m.id WHERE m.status='approved' AND r.oldId IS NULL AND
 ((m.scope='project' AND m.scopeId=?) OR (m.scope='department' AND m.scopeId=?) OR
 (m.scope='employee' AND m.scopeId=?) OR (m.scope='company' AND m.scopeId='company'))
 ORDER BY m.reference`);
function candidates(p){
 const allowed=p.status!=='archived'&&projects.has(p.id)&&e.tasks(p.id).some(x=>x.role==='analyst')&&e.workforce.principal(p.id,'analyst');
 return allowed?eligible.all(p.id,allowed.dept,allowed.id):[];
}
let dims=null;
const percentile=(values,q)=>{const sorted=[...values].sort((x,y)=>x-y);return sorted.length?sorted[Math.ceil(q*sorted.length)-1]:null;};
const times=x=>({count:x.length,sumMs:x.reduce((s,n)=>s+n,0),p50Ms:percentile(x,.50),p95Ms:percentile(x,.95)});
async function embed(input){
 a(input.length&&input.length<=8&&input.every(s=>Buffer.byteLength(s)<=2048));
 const t=clock(),rsp=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),
 headers:{'Content-Type':'application/json'},body:JSON.stringify({model,input,truncate:false,options:{num_thread:4,num_ctx:512}})});
 if(!rsp.ok)throw Error('embed HTTP '+rsp.status+' '+(await rsp.text()).slice(0,200));
 const {embeddings}=await rsp.json();
 a.equal(embeddings.length,input.length);
 const outputs=embeddings.map(xs=>{
  a(xs.length>=128&&xs.length<=4096&&xs.every(Number.isFinite));
  dims??=xs.length;a.equal(dims,xs.length);
  const n=Math.sqrt(xs.reduce((s,x)=>s+x*x,0));a(n>0);
  return Float32Array.from(xs,x=>x/n);
 });
 return {outputs,elapsedMs:clock()-t};
}
const vectorKey=x=>x.title+'\n'+x.body;
const fit=(cos)=>Math.min(1,Math.max(-1,cos));
function denseRank(q,docs){
 return docs.map(d=>{const v=documentCache.get(vectorKey(d));a(v);return [d.reference,fit(v.reduce((s,v,i)=>s+v*q[i],0))];})
  .sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
}
function fuse(lexical,dense){
 const w=new Map();
 for(const list of [lexical,dense])list.forEach((id,i)=>w.set(id,(w.get(id)||0)+1/(60+i+1)));
 return [...w].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,4).map(x=>x[0]);
}
const filterSet=(items,split)=>items.filter(x=>x.split===split);
(async()=>{
 const calibrationInput=rows.filter(x=>x.split==='calibration').map(x=>x.project.brief);
 const acceptanceInput=rows.filter(x=>x.split==='acceptance').map(x=>x.project.brief);
 a(acceptanceInput.length>=100);
 a.equal(new Set([...calibrationInput,...acceptanceInput]).size,calibrationInput.length+acceptanceInput.length);
 const calibrationDocs=new Set(Object.values(fixture.calibration).flat().map(d=>d[0]+'\n'+d[1]));
 const acceptanceDocs=new Set(Object.values(fixture.acceptance).flat().map(d=>d[0]+'\n'+d[1]));
 a([...calibrationDocs].every(x=>!acceptanceDocs.has(x)));
 const documents=new Set(),docTimes=[],queryTimes=[],lexTimes=[],denseTimes=[],rrfTimes=[],filterTimes=[];
 for(const x of rows){
  const docs=candidates(x.project);
  a(docs.every(d=>!x.canaries.some(c=>d.reference.startsWith(c))),'owner/project/state ACL must prefilter before vectors');
  if(x.split==='acl')a.equal(docs.length,x.expected?1:0);
  for(const d of docs)documents.add(vectorKey(d));
 }
 let coldMs=null;
 if(!lexicalOnly){
  coldMs=(await embed(['Warm-up sample. عينة تشغيل'])).elapsedMs;
  const docs=[...documents];
  for(let i=0;i<docs.length;i+=8){
   const batch=docs.slice(i,i+8),{outputs,elapsedMs}=await embed(batch);
   docTimes.push(elapsedMs);batch.forEach((d,j)=>documentCache.set(d,outputs[j]));
  }
  const first=[...documentCache.values()];
  a(new Set(first.map(x=>hash([...x]))).size>=Math.floor(first.length*.95),'embedding sanity check, too many identical values');
 }
 const results=[];
 for(const r of rows){
  const t=clock(),lr=e.memoryFor(r.project,'analyst');
  lexTimes.push(clock()-t);
  const out={id:r.project.id,query:r.project.brief,split:r.split,lang:r.lang,kind:r.kind,expected:r.expected,
   lexical:lr.notes.map(n=>n.reference),lexicalContextBytes:lr.bytes,canaries:r.canaries};
  if(!lexicalOnly){
   const f=clock(),docs=candidates(r.project);filterTimes.push(clock()-f);
   out.eligibleCount=docs.length;
   out.dense={ids:[],confidence:null};out.hybrid={ids:[],confidence:null};
   if(docs.length){
    const q=await embed([out.query]);queryTimes.push(q.elapsedMs);out.embedMs=q.elapsedMs;
    const d=clock(),scored=denseRank(q.outputs[0],docs);denseTimes.push(clock()-d);
    const rank=scored.map(x=>x[0]),cos=new Map(scored);
    out.dense={ids:rank.slice(0,4),confidence:scored[0][1]};
    const h=clock(),ids=fuse(out.lexical,rank);rrfTimes.push(clock()-h);
    out.hybrid={ids,confidence:cos.get(ids[0])??null};out.cosineScores=scored;
   }
  }
  results.push(out);
 }
 const calibration=filterSet(results,'calibration'),acceptance=filterSet(results,'acceptance'),acl=filterSet(results,'acl');
 const thresholds=lexicalOnly?{}:Object.fromEntries(['dense','hybrid'].map(method=>[method,calibrate(calibration,method)]));
 const selection={fts5:x=>x.lexical};
 if(!lexicalOnly)for(const m of ['dense','hybrid']){
  selection[m+'Before']=x=>x[m].ids;
  selection[m]=x=>accepted(x,m,thresholds[m].threshold);
 }
 for(const out of results)out.selected=Object.fromEntries(Object.entries(selection).map(([k,s])=>[k,s(out)]));
 const summarize=data=>Object.fromEntries(Object.keys(selection).map(k=>[k,stats(data,x=>x.selected[k])]));
 const metrics={calibration:summarize(calibration),acceptance:summarize(acceptance),
   'acceptance-ar':summarize(acceptance.filter(x=>x.lang==='ar')),'acceptance-en':summarize(acceptance.filter(x=>x.lang==='en'))};
 const aclChecks=Object.fromEntries(Object.keys(selection).map(k=>[k,{
  visibilityFailures:acl.filter(x=>x.selected[k].some(id=>x.canaries.some(c=>id.startsWith(c)))).length,
  falsePositiveDenials:acl.filter(x=>!x.expected&&x.selected[k].length).length,
  authorizedHits:acl.filter(x=>x.expected&&x.selected[k].includes(x.expected)).length
 }]));
 const expectedAclCount=acl.filter(x=>x.expected).length;
 const isolationPass=Object.values(aclChecks).every(m=>!m.visibilityFailures&&!m.falsePositiveDenials);
 const release={};
 for(const method of ['dense','hybrid'])if(!lexicalOnly){
  const m=metrics.acceptance[method],base=metrics.acceptance.fts5;
  release[method]={pass:isolationPass&&aclChecks[method].authorizedHits===expectedAclCount&&
   m.falsePositiveRate<=gate.maxFpr&&m.nearMissFalsePositiveRate<=gate.maxNearMissFpr&&
   m.recallAt4>=base.recallAt4+gate.deltaRecall&&m.mrrAt4>=base.mrrAt4+gate.deltaMrr,
   recallGain:m.recallAt4-base.recallAt4,mrrGain:m.mrrAt4-base.mrrAt4};
 }
 console.log(JSON.stringify({started:start,finished:new Date().toISOString(),node:process.version,sqlite:process.versions.sqlite,
  assay:'No prompts/code execution; Ollama loopback embeddings only; synthetic fixture; dense/hybrid diagnostic only',
  model:lexicalOnly?null:model,splitDigest:{calibration:hash(fixture.calibration),acceptance:hash(fixture.acceptance)},maxCalibrationFpr,
  thresholds,gate,isolationPass,aclChecks,release,metrics,
  timing:{coldMs,fts5:times(lexTimes),indexBatches:times(docTimes),queryEmbed:times(queryTimes),denseRank:times(denseTimes),
   rrf:times(rrfTimes),scopedFilter:times(filterTimes)},
  resources:{vectorCount:documentCache.size,vectorDimension:dims,vectorBytes:documentCache.size*(dims??0)*4,clientMaxRssKiB:process.resourceUsage().maxRSS},
  results},null,2));
 if(!isolationPass)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>e.close());
