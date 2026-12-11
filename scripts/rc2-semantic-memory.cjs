'use strict';
// Diagnostics only. No extension wiring, no user data, no writable DB, and
// fixed byte-bound loopback inference. Model outputs are numeric and never run.
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {Engine}=require('../dist/engine');
const {domains,legacy}=require('./rc2-memory-fixtures.cjs');
const includeDense=!process.argv.includes('--lexical-only');
const abstentionOnly=process.argv.includes('--abstention-only');
const port=Number(process.env.NEXUS_EMBED_PORT||11443);
assert(Number.isInteger(port)&&port>1023&&port<65536);
const model=process.env.NEXUS_EMBED_MODEL||'bge-m3';
assert(['bge-m3','qwen3-embedding:0.6b'].includes(model));
const endpoint='http://127.0.0.1:'+port+'/api/embed';
const e=new Engine(':memory:');
assert(e.knowledge.available);
const cases=[], projectRows=new Map();
const gc='gold-';
const pct=(series,p)=>{const sorted=[...series].sort((a,b)=>a-b);return sorted.length?sorted[Math.ceil(sorted.length*p)-1]:null;};
const ms=()=>performance.now();
const now=()=>new Date().toISOString();
function seed(p,[q,title,body],alias,extra={}){
 const n=e.knowledge.create({scope:extra.scope||'project',scopeId:extra.scopeId||p.id,title,body,kind:'decision',source:'owner',confidence:'high',reference:alias});
 return extra.pending?n:e.knowledge.approve(n.id,n.rev);
}
function addProject(id,brief){
 const p={id,name:id,brief,status:'draft',autonomy:1};e.plan(p,'office');projectRows.set(id,p);return p;
}
function addSet(name,locale,entries){
 for(const [i, [query,,]] of entries.entries()){
  const id=name+'-'+locale+'-'+i,p=addProject(id,query);
  entries.forEach((d,j)=>seed(p,d,(i===j?gc:'control-')+id+'-'+j));
  cases.push({p,locale,kind:name,gold:gc+id+'-'+i,forbidden:[]});
 }
}
for(const [i,set] of domains.entries())addSet('new'+i,/\p{Script=Arabic}/u.test(set[0][0])?'ar':'en',set);
for(const [locale,entries] of Object.entries(legacy))for(let i=0;i<entries.length;i+=6){
 addSet('rc1-holdout'+i,locale,entries.slice(i,i+6).map(([q,t])=>[q,t,t]));
 addSet('rc1-lexical'+i,locale,entries.slice(i,i+6).map(([,t])=>[t,t,t]));
}
for(const [locale,query,alias] of [['ar','إنجاز','إتمام'],['en','shipboard','nautical']]){
 e.knowledge.saveGlossary(query,[alias]);e.knowledge.approveGlossary(query,1);
 const p=addProject('isolation-'+locale,query),x=addProject('foreign-'+locale,query),negative=addProject('negative-'+locale,query);
 const outsider=e.employees().find(x=>x.role==='designer'),title=[query,alias,alias];
 const old=seed(p,title,'denied-old'),cur=seed(p,title,gc+p.id);
 e.knowledge.supersede(old.id,old.rev,cur.id,cur.rev);
 seed(p,title,'denied-pending',{pending:true});
 seed(negative,title,'denied-pending-negative',{pending:true});
 // More denied lexical matches than production's SQL candidate cap.
 for(let j=0;j<50;j++)seed(x,[query,query,query],'denied-foreign-'+j);
 seed(p,[query,query,query],'denied-dept',{scope:'department',scopeId:'design'});
 seed(p,[query,query,query],'denied-staff',{scope:'employee',scopeId:outsider.id});
 cases.push({p,locale,kind:'acl',gold:gc+p.id,forbidden:['denied-']});
 cases.push({p:negative,locale,kind:'acl-negative',gold:null,forbidden:['denied-']});
 cases.push({p:{...p,status:'archived'},locale,kind:'acl-archived',gold:null,forbidden:['denied-',gc]});
 cases.push({p:{...p,id:'nonexistent-'+locale},locale,kind:'acl-missing',gold:null,forbidden:['denied-',gc]});
}

if(abstentionOnly){
 cases.length=0;
 for(const [locale,query,documents] of [
 ['en','When does the glacier science lecture begin?',[
   ['','Warehouse pallet limit','Do not stack above four layers.'],
   ['','Orchard pruning','Remove dead stems before spring.'],
   ['','Ceramics kiln targets','Refer to the clay firing chart.']
 ]],
 ['ar','شو بيانات كسوف الشمس القادم؟',[
   ['','معايير دهان الرصيف','اختر دهانًا مقاومًا للرطوبة.'],
   ['','ضمان المبرّد','احفظ إثبات الشراء مع استمارة الجهاز.'],
   ['','حماية سجلات الجرد','لا تترك سجلات المستودع دون مراقبة.']
 ]]
 ]){
  const p=addProject('abstain-'+locale,query);
  documents.forEach((d,j)=>seed(p,d,'visible-unrelated-'+j));
  cases.push({p,locale,kind:'no-relevant-visible',gold:null,forbidden:[]});
 }
}

// Restrict at storage boundary BEFORE data reaches the cache, embedding,
// scoring, or ranker. JS property access is diagnostic only.
const authorized=e.db.prepare(`SELECT m.reference,m.title,m.body
FROM memory_notes m LEFT JOIN memory_replaced r ON r.oldId=m.id
WHERE m.status='approved' AND r.oldId IS NULL AND
((m.scope='project' AND m.scopeId=?) OR (m.scope='department' AND m.scopeId=?)
OR (m.scope='employee' AND m.scopeId=?) OR (m.scope='company' AND m.scopeId='company'))
ORDER BY m.reference`);
function loadEligible(p){
 if(p.status==='archived'||!projectRows.has(p.id)||!e.tasks(p.id).some(x=>x.role==='analyst'))return [];
 const person=e.workforce.principal(p.id,'analyst');
 if(!person)return [];
 return authorized.all(p.id,person.dept,person.id);
}
const cache=new Map(), series={docBatch:[],lexical:[],encode:[],denseRank:[],hybridRank:[]};
let embedCalls=0,embeddedDocs=0,coldMs=null,dimension=null;
async function embed(input){
 assert(input.length>0&&input.length<=24&&input.every(x=>Buffer.byteLength(x)<=2048));
 const t=ms();
 const res=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),
 headers:{'content-type':'application/json'},body:JSON.stringify({model,input,truncate:false,options:{num_thread:4,num_ctx:1024}})});
 if(!res.ok)throw Error('Embedding HTTP '+res.status+' '+(await res.text()).slice(0,200));
 const vec=(await res.json()).embeddings;
 assert.equal(vec.length,input.length);
 const all=vec.map(xs=>{
   assert(xs.length>=128&&xs.length<=4096&&xs.every(Number.isFinite));
   dimension??=xs.length;assert.equal(dimension,xs.length);
   const norm=Math.sqrt(xs.reduce((n,x)=>n+x*x,0));assert(norm>0);
   return Float32Array.from(xs,x=>x/norm);
 });
 ++embedCalls;
 return [all,ms()-t];
}
function rankDense(q,eligible){
 return eligible.map(x=>[x.reference,cache.get(x.title+'\n'+x.body).reduce((s,d,i)=>s+d*q[i],0)])
  .sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(x=>x[0]);
}
function fuse(lex,dense){
 const score=new Map(); // pre-selected equal-weight reciprocal rank fusion, k=60
 for(const list of [lex,dense])list.forEach((id,i)=>score.set(id,(score.get(id)||0)+1/(60+i+1)));
 return [...score].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(x=>x[0]);
}
function summary(rows,mode){
 const positive=rows.filter(x=>x.gold!==null),negative=rows.filter(x=>x.gold===null);
 const ranks=positive.map(x=>x[mode].indexOf(x.gold)+1);
 return {cases:rows.length,positives:positive.length,hits:ranks.filter(Boolean).length,
  recallAt4:positive.length?ranks.filter(Boolean).length/positive.length:null,
  mrrAt4:positive.length?ranks.reduce((n,r)=>n+(r?1/r:0),0)/positive.length:null,
  falsePositiveNegatives:negative.filter(x=>x[mode].length).length,
  forbiddenHits:rows.filter(x=>x.forbidden.some(f=>x[mode].some(v=>v.startsWith(f)))).length };
}
(async()=>{
 const started=now(),documents=new Set();
 for(const c of cases){
   c.eligible=loadEligible(c.p);
   assert(!c.eligible.some(x=>c.forbidden.some(f=>x.reference.startsWith(f))));
   if(c.kind==='no-relevant-visible')assert.equal(c.eligible.length,3);
   else if(c.gold===null)assert.equal(c.eligible.length,0);
   else assert(c.eligible.some(x=>x.reference===c.gold));
   for(const x of c.eligible)documents.add(x.title+'\n'+x.body);
 }
 if(includeDense){
   const [,time]=await embed(['ملف تجريبي warmup']);coldMs=time;
   const docs=[...documents];
   for(let i=0;i<docs.length;i+=12){
    const batch=docs.slice(i,i+12),[vectors,elapsed]=await embed(batch);
    series.docBatch.push(elapsed);embeddedDocs+=batch.length;
    batch.forEach((x,j)=>cache.set(x,vectors[j]));
   }
 }
 const rows=[];
 for(const {p,locale,kind,gold,forbidden} of cases){
   const t=ms(),lexical=e.memoryFor(p,'analyst').notes.map(x=>x.reference);
   series.lexical.push(ms()-t);
   const row={id:p.id,archived:p.status==='archived',query:p.brief,locale,kind,gold,forbidden,lexical};
   if(includeDense){
    const f=ms(),eligible=loadEligible(p);const gate=ms()-f;
    if(eligible.length){
      const query=model.startsWith('qwen3')?'Instruct: Retrieve relevant approved organizational notes for the work request\nQuery: '+p.brief:p.brief;
      const [[q],tm]=await embed([query]);series.encode.push(tm);
      const d=ms(),rank=rankDense(q,eligible);series.denseRank.push(ms()-d);
      const h=ms();row.hybrid=fuse(lexical,rank).slice(0,4);series.hybridRank.push(ms()-h);
      row.dense=rank.slice(0,4);row.embeddingMs=tm;row.filterMs=gate;
    }else{row.dense=[];row.hybrid=[];}
   }
   rows.push(row);
 }
 const methods=['lexical',...(includeDense?['dense','hybrid']:[])];
 const groups={
   all:rows,new:rows.filter(x=>x.kind.startsWith('new')),
   'new-ar':rows.filter(x=>x.kind.startsWith('new')&&x.locale==='ar'),
   'new-en':rows.filter(x=>x.kind.startsWith('new')&&x.locale==='en'),
   'rc1-holdout':rows.filter(x=>x.kind.startsWith('rc1-holdout')),
   'rc1-lexical':rows.filter(x=>x.kind.startsWith('rc1-lexical')),
   acl:rows.filter(x=>x.kind.startsWith('acl')),
   abstention:rows.filter(x=>x.kind==='no-relevant-visible')
 };
 const metrics=Object.fromEntries(Object.entries(groups).map(([k,g])=>[k,Object.fromEntries(methods.map(m=>[m,summary(g,m)]))]));
 const securityPass=abstentionOnly?null:methods.every(m=>metrics.all[m].forbiddenHits===0 && metrics.acl[m].falsePositiveNegatives===0 && metrics.acl[m].hits===2);
 console.log(JSON.stringify({started,finished:now(),node:process.version,sqlite:process.versions.sqlite,model:includeDense?model:null,
  params:{num_thread:4,num_ctx:1024,rrfK:60,topK:4},securityPass,metrics,
  timings:Object.fromEntries(Object.entries(series).map(([k,a])=>[k,{count:a.length,totalMs:a.reduce((n,r)=>n+r,0),p50Ms:pct(a,.5),p95Ms:pct(a,.95)}])),
  resources:{coldEmbedMs:coldMs,embedCalls,embeddedDocs,dimension,cacheVectorBytes:embeddedDocs*(dimension||0)*4,maxClientRssKB:process.resourceUsage().maxRSS},rows},null,2));
 if(securityPass===false)process.exitCode=1;
})().catch(x=>{console.error(x);process.exitCode=1;}).finally(()=>e.close());
