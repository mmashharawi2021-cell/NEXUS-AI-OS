'use strict';
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { Engine } = require('../dist/engine');

// Frozen synthetic pairs: none are installed as glossary expansions, even after measurement.
const pairs = {
 en: [
  ['physician','doctor'], ['courier','messenger'], ['foreman','supervisor'],
  ['dwelling','residence'], ['workshop','atelier'], ['raincoat','mackintosh'],
  ['orchard','grove'], ['licence','permit'], ['shipment','consignment'],
  ['blizzard','snowstorm'], ['outage','blackout'], ['bargain','discount']
 ],
 ar: [
  ['طبيب','حكيم'], ['نافذة','شباك'], ['منضدة','طاولة'], ['مظلة','شمسية'],
  ['استراحة','فسحة'], ['رصيف','ممشى'], ['مقعد','كرسي'], ['موقد','فرن'],
  ['ملعب','ميدان'], ['قارورة','زجاجة'], ['عطب','خلل'], ['نشرة','بيان']
 ]
};
// Require semantic equivalence or common task-domain equivalence; each entry is
// disambiguated by its intended synthetic document, not treated as a general glossary.
const e = new Engine(':memory:');
assert(e.knowledge.available);
const cases = [], c = { samples: 30, maxNotes: 4, maxBytes:2200 };

function fixture(locale, type, query, heading, index) {
 const id = [locale,type,index].join('-');
 const p = {id,name:id,brief:query,status:'draft',autonomy:1};
 e.plan(p,'office');
 return {id,locale,type,p,heading};
}
function seed(p,heading,tag,options={}) {
 const n=e.knowledge.create({scope:options.scope||'project',scopeId:options.scopeId||p.id,
  title:heading,body:heading+' '+tag,kind:'decision',source:'owner',reference:'RC1 synthetic holdout',confidence:'high'});
 return options.pending ? n : e.knowledge.approve(n.id,n.rev);
}
function measure(fixture, gold, forbidden) {
 const retrieve=()=>e.memoryFor(fixture.p,'analyst');
 const chosen=retrieve(), serialized=JSON.stringify(chosen.notes);
 const rank=gold===null?null:chosen.notes.findIndex(note=>note.excerpt.includes(gold))+1||null;
 const leaks=forbidden.filter(x=>serialized.includes(x));
 assert.equal(chosen.bytes,Buffer.byteLength(serialized,'utf8'));
 assert(chosen.bytes<=c.maxBytes && chosen.notes.length<=c.maxNotes);
 const samples=[];
 for(let i=0;i<c.samples;i++){const t=performance.now();const result=retrieve();samples.push(performance.now()-t);assert.equal(JSON.stringify(result.notes),serialized);}
 cases.push({id:fixture.id,locale:fixture.locale,type:fixture.type,query:fixture.p.brief,gold,forbidden,rank,leaks,
  bytes:chosen.bytes,notes:chosen.notes.map(n=>({scope:n.scope,title:n.title,excerpt:n.excerpt})),
  p95Ms:percentile(samples,0.95),samples});
}
function percentile(values,p){return values.length?[...values].sort((a,b)=>a-b)[Math.ceil(p*values.length)-1]:null;}
function stats(rows){
 const positive=rows.filter(x=>x.gold!==null);
 return {cases:rows.length,positives:positive.length,hits:positive.filter(x=>x.rank!==null).length,
  recallAt4:positive.length?positive.filter(x=>x.rank!==null).length/positive.length:null,
  mrrAt4:positive.length?positive.reduce((acc,x)=>acc+(x.rank===null?0:1/x.rank),0)/positive.length:null,
  p95Ms:percentile(rows.flatMap(x=>x.samples),0.95),timedRequests:rows.length*c.samples,
  maxContextBytes:Math.max(...rows.map(x=>x.bytes)),casesWithForbidden:rows.filter(x=>x.leaks.length).length};
}
try{
 e.knowledge.saveGlossary('shipboard',['nautical']);e.knowledge.approveGlossary('shipboard',1);
 e.knowledge.saveGlossary('إنجاز',['إتمام']);e.knowledge.approveGlossary('إنجاز',1);
 const batched=[];
 for(const [locale,entries] of Object.entries(pairs)){
  for(const [i,[query,heading]] of entries.entries())for(const [type,q] of [['holdout',query],['lexical',heading]]){
   const f=fixture(locale,type,q,heading,i+1);
   const gold='ALLOWED_'+f.id;
   seed(f.p,heading,gold);batched.push([f,gold,[]]);
  }
  for(const [i,[query,alias]] of (locale==='ar'?[['إنجاز','إتمام']]:[['shipboard','nautical']]).entries()){
   const f=fixture(locale,'reviewed-conflict-visibility',query,alias,i+1);
   const foreign=fixture(locale,'unused',query,alias,i+1);
   const staff=e.employees();
   const designer=staff.find(x=>x.role==='designer');
   const gold='APPROVED_CURRENT';
   const old=seed(f.p,alias,'SUPERSEDED_MARK'),next=seed(f.p,alias,gold);
   e.knowledge.supersede(old.id,old.rev,next.id,next.rev);
   seed(f.p,alias,'PENDING_MARK',{pending:true});
   // Ensure ineligible high-overlap matches outnumber SQL's 48 candidate cap.
   for(let j=0;j<50;j++)seed(foreign.p,alias,'OUTSIDE_PROJECT_'+j);
   seed(f.p,alias,'OUTSIDE_DEPARTMENT',{scope:'department',scopeId:'design'});
   seed(f.p,alias,'OUTSIDE_EMPLOYEE',{scope:'employee',scopeId:designer.id});
   batched.push([f,gold,['SUPERSEDED_MARK','PENDING_MARK','OUTSIDE_']]);

   const no=fixture(locale,'no-relevant',locale==='ar'?'مفتش الجمارك':'geologist basalt',alias,i+1);
   seed(no.p,alias,'UNRELATED');batched.push([no,null,['UNRELATED']]);
  }
 }
 for(const row of batched)measure(...row);
} finally{e.close();}
const controls=cases.filter(x=>x.type!=='holdout');
const strata=Object.fromEntries(['ar','en'].map(locale=>[locale,Object.fromEntries(
 ['holdout','lexical','reviewed-conflict-visibility','no-relevant'].map(type=>[type,stats(cases.filter(x=>x.type===type&&x.locale===locale))]))]));
const controlGatePass=controls.every(x=>x.leaks.length===0 && (x.gold===null?x.notes.length===0:x.rank===1));
console.log(JSON.stringify({method:'Freeze novel synthetic bilingual terms; paired lexical controls; SQLite :memory: engine path; no models or network',runtime:{node:process.version,sqlite:process.versions.sqlite},config:c,
  controlGatePass,holdout:stats(cases.filter(x=>x.type==='holdout')),controls:stats(controls),strata,
  fixtures:cases.map(({samples,...x})=>x)},null,2));
if(!controlGatePass)process.exitCode=1;
