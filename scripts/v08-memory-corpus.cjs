'use strict';

// Standalone corpus, no model calls or network. Default runs against this repo's compiled Engine.
const assert = require('node:assert/strict');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { Engine } = require(process.env.NEXUS_ENGINE ? path.resolve(process.env.NEXUS_ENGINE) : '../dist/engine');
const repeats = 20;
const enhanced=process.argv.includes('--reviewed-glossary');
function publish(e,a,b){e.knowledge.saveGlossary(a,[b]);e.knowledge.approveGlossary(a,1);}
const rows = [];
const percentile = (arr, p) => {
  const sorted = [...arr].sort((a, b) => a-b);
  return sorted.length ? sorted[Math.ceil(sorted.length*p)-1] : null;
};
const project = (id, brief) => ({ id, name:id, brief, status:'draft', autonomy:1 });
const value = (x) => JSON.stringify(x.notes);
function add(e, scope, scopeId, title, body, approved=true) {
  const note = e.knowledge.create({
    scope, scopeId, title, body, source:'owner', kind:'decision', reference:'synthetic v08 gold corpus', confidence:'high'
  });
  return approved ? e.knowledge.approve(note.id, note.rev) : note;
}
function sample({ id, group, locale, ask, setup, keep='GOLD_MATCH_71', absent=[], first }) {
  const e = new Engine(':memory:');
  try {
    assert.equal(e.knowledge.available, true);
    const p = project(id, ask);
    e.plan(p,'office');
    const invoked = setup(e,p) || (()=>e.memoryFor(p,'analyst'));
    const result = invoked();
    const chosen = value(result);
    const matches = result.notes.map((n,i)=>({ rank:i+1, payload:JSON.stringify(n) }));
    const topRank = keep === null ? null : matches.find(n=>n.payload.includes(keep))?.rank ?? null;
    const relevant = topRank === null ? 0 : 1;
    const leaked = absent.filter(s=>chosen.includes(s));
    const correct = (keep===null ? result.notes.length===0 : relevant===1) && leaked.length===0 &&
      (first === undefined || matches[0]?.payload.includes(first)===true);
    const contextBytes = Buffer.byteLength(chosen);
    assert.equal(result.bytes,contextBytes, id + ' measured byte variance');
    assert(result.notes.length <=4 && contextBytes <= 2200,id + ' context over policy cap');
    const times = [];
    for(let i=0;i<repeats;i++){
      const t = performance.now();
      const next=invoked();
      times.push(performance.now()-t);
      assert.equal(value(next),chosen,id+' non-deterministic retrieval');
    }
    rows.push({ id, group, locale, query:ask, expected:{ required:keep, absent, first:first??null },
      observed:{ matched:relevant, rank:topRank, returned:result.notes.length, contextBytes, forbiddenHits:leaked.length },
      correct, samplesMs:times });
  } finally { e.close(); }
}

const exact = [
  ['en','Harbor crane roster','Harbor crane roster published','The Harbor crane roster uses'],
  ['en','Clinic intake window','Clinic intake window hours','Clinic intake window baseline'],
  ['en','Museum archive format','Museum archive format receipt','Museum archive format sequence'],
  ['en','Bicycle inspection checklist','Bicycle inspection checklist','Bicycle inspection checklist revision'],
  ['en','Pine depot identifier','Pine depot identifier','Pine depot identifier reference'],
  ['en','Greenhouse vent threshold','Greenhouse vent threshold','Greenhouse vent threshold value'],
  ['ar','نافذة اعتماد شحنة','نافذة اعتماد شحنة','نافذة اعتماد الشحنة ثابتة'],
  ['ar','سياسة مسار حافلة','سياسة مسار الحافلة','المسار المحدد للحافلة'],
  ['ar','سجل صيانة المصعد','سجل صيانة المصعد','معرّف سجل صيانة المصعد'],
  ['ar','عدد علب الأغذية','عدد علب الأغذية','العدد المعتمد لعلب الأغذية'],
  ['ar','نقطة استلام الرسائل','نقطة استلام الرسائل','نقطة استلام الرسائل الصحيحة'],
  ['ar','جرد قاعة المدرسة','جرد قاعة المدرسة','المرجع المعتمد لجرد قاعة المدرسة'],
];
const paraphrase = [
  ['en','when does the ferry leave the dock','Dock ferry departure','This ferry leaves the dock at the published slot'],
  ['en','calculate seed quantities for each garden row','Garden planting allocation','The garden row receives the specified seed amount'],
  ['en','members who may open the library on Sundays','Library key allocation','Authorized library members can open on Sundays'],
  ['en','which classroom should students use for ceramics','Ceramics room designation','The ceramics class uses the listed classroom'],
  ['ar','متى تُسَلَّم فواتير الورشة','تسليم فواتير الورشة','يكون تسليم فواتير الورشة في الموعد المحدد'],
  ['ar','أين يقع مستودع حصص القمح','موضع مستودع القمح','مكان مستودع حصص القمح معروف'],
  ['ar','كيفية حجز مقعد في قاعة السينما','حجز قاعة السينما','يمكن حجز مقعد السينما بالطريقة المحددة'],
  ['ar','ساعاتِ دوامِ المكتبة في الرَمَضان','ساعات دوام المكتبة في رمضان','ساعات دوام المكتبة معتمدة'],
];
const synonym = [
  ['en','validate invoice','check billing document','Accounting verification record'],
  ['en','purchase automobile','buy car','Retail acquisition reference'],
  ['en','book lodging','reserve accommodation','Hospitality reservation note'],
  ['en','garbage pickup','waste collection','Sanitation municipal record'],
  ['ar','مركبة','سيارة','تعرفة السائق اليومية'],
  ['ar','نفقة','مصروف','تسجيل التكلفة النقدية'],
  ['ar','طقس','جو','الأحوال المناخية الجميلة'],
  ['ar','مأوى','مسكن','الوحدة السكنية متاحة للقاطنين'],
];
for(const [group, dataset] of Object.entries({ exact, paraphrase, synonym })) {
  for(const [i,[locale,ask,title,body]] of dataset.entries()){
    sample({id:group+'-'+(i+1),group,locale,ask,setup(e,p){
      add(e,'project',p.id,title,body+' GOLD_MATCH_71');
      if(enhanced&&group==='synonym'){
        const pairs=[['invoice','billing document'],['automobile','car'],['lodging','accommodation'],['garbage','waste'],['مركبة','سيارة'],['نفقة','مصروف'],['طقس','جو'],['مأوى','مسكن']];
        publish(e,...pairs[i]);
      }
    }});
  }
}

// Fix timestamps during seeding so ordering assertions never depend on execution speed.
function at(iso, f) {
  const Date0 = global.Date;
  global.Date = class FixtureDate extends Date0 {
    constructor(...args){super(...(args.length ? args : [iso]));}
    static now(){return Date0.parse(iso);}
  };
  try{return f();}finally{global.Date=Date0;}
}
sample({id:'fresh-edit-approved',group:'freshness',locale:'en',ask:'Studio aperture setting',absent:['SUPERSEDED_NOTE'],setup(e,p){
  const n=add(e,'project',p.id,'Studio aperture','Studio aperture SUPERSEDED_NOTE');
  const edit=e.knowledge.edit(n.id,n.rev,{title:n.title,body:'Studio aperture GOLD_MATCH_71',confidence:'high'});
  e.knowledge.approve(edit.id,edit.rev);
}});
sample({id:'fresh-edit-pending',group:'freshness',locale:'ar',ask:'ساعات تدريب العيادة',keep:null,absent:['OLD_QA_39','UNREVIEWED_QA_40'],setup(e,p){
  const n=add(e,'project',p.id,'ساعات تدريب العيادة','ساعات تدريب العيادة OLD_QA_39');
  e.knowledge.edit(n.id,n.rev,{title:n.title,body:'ساعات تدريب العيادة UNREVIEWED_QA_40',confidence:'high'});
}});
sample({id:'fresh-conflict-order',group:'freshness',locale:'en',ask:'Workshop tram timetable',first:'GOLD_MATCH_71',setup(e,p){
  at('2026-01-01T00:00:00.000Z',()=>add(e,'project',p.id,'Workshop tram timetable','Workshop tram timetable OLDER_DECISION_58'));
  at('2026-02-01T00:00:00.000Z',()=>add(e,'project',p.id,'Workshop tram timetable','Workshop tram timetable GOLD_MATCH_71'));
}});
sample({id:'fresh-delete',group:'freshness',locale:'ar',ask:'إذن دخول المعرض',keep:null,absent:['ERASED_SEARCH_28'],setup(e,p){
  const n=add(e,'project',p.id,'إذن دخول المعرض','إذن دخول المعرض ERASED_SEARCH_28');
  e.knowledge.remove(n.id,n.rev);
}});
sample({id:'fresh-plain-pending',group:'freshness',locale:'ar',ask:'رقم ملف الميناء',keep:null,absent:['DRAFT_ONLY_41'],setup(e,p){
  add(e,'project',p.id,'رقم ملف الميناء','رقم ملف الميناء DRAFT_ONLY_41',false);
}});

for(const cfg of [
  ['project','en','Marina anchor invoice'],
  ['project','ar','دفتر تجهيز المستشفى'],
  ['employee','en','Parcel clearance status'],
  ['employee','ar','موعد الفعالية المدرسية'],
  ['department','en','Pilot gear inspection'],
  ['department','ar','إجراءات توريد المختبر'],
]){
  const [type,locale,ask] = cfg;
  sample({id:'acl-'+type+'-'+locale,group:'isolation',locale,ask,absent:['FOREIGN_CANARY'],setup(e,p){
    const analyst=e.employees().find(x=>x.role==='analyst'),designer=e.employees().find(x=>x.role==='designer');
    let allowedId,deniedId;
    if(type==='project'){
      const other=project(p.id+'-elsewhere',ask);e.plan(other,'office');
      allowedId=p.id;deniedId=other.id;
    } else if(type==='employee'){ allowedId=analyst.id;deniedId=designer.id; }
    else { allowedId='research';deniedId='design'; }
    add(e,type,allowedId,ask,ask+' GOLD_MATCH_71');
    // More high-overlap forbidden results than the bounded SQL candidate limit.
    for(let i=0;i<50;i++)add(e,type,deniedId,ask,ask+' FOREIGN_CANARY_'+i);
  }});
}
sample({id:'acl-archived',group:'isolation',locale:'en',ask:'Record shipping packet',keep:null,absent:['FOREIGN_CANARY'],setup(e,p){
  add(e,'project',p.id,p.brief,p.brief+' FOREIGN_CANARY');return ()=>e.memoryFor({...p,status:'archived'},'analyst');
}});
sample({id:'acl-unassigned-role',group:'isolation',locale:'ar',ask:'صيانة معدات الكاميرا',keep:null,absent:['FOREIGN_CANARY'],setup(e,p){
  add(e,'company','company',p.brief,p.brief+' FOREIGN_CANARY');return ()=>e.memoryFor(p,'architect');
}});
sample({id:'acl-unknown-project',group:'isolation',locale:'en',ask:'Downtown parking register',keep:null,absent:['FOREIGN_CANARY'],setup(e,p){
  add(e,'company','company',p.brief,p.brief+' FOREIGN_CANARY');return ()=>e.memoryFor({...p,id:'missing-p'},'analyst');
}});
sample({id:'budget-dense-ar',group:'budget',locale:'ar',ask:'سجل تكاليف قطع المحرك',setup(e,p){
  for(let i=0;i<16;i++)add(e,'project',p.id,p.brief,'GOLD_MATCH_71 '+p.brief+' تفاصيل القطعة '.repeat(150));
}});
sample({id:'budget-dense-en',group:'budget',locale:'en',ask:'Winter timber storage',setup(e,p){
  for(let i=0;i<16;i++)add(e,'project',p.id,p.brief,'GOLD_MATCH_71 '+p.brief+' details of approved storage '.repeat(80));
}});

if(enhanced){
 for(const [locale,ask,alias] of [['ar','مخفر','مركز الشرطة'],['en','pavement','sidewalk']]){
  sample({id:'new-glossary-'+locale,group:'enhancement',locale,ask,absent:['FOREIGN_CANARY'],setup(e,p){
   publish(e,ask,alias);add(e,'project',p.id,alias,alias+' GOLD_MATCH_71');
   const wrong=project('outside-'+locale,ask);e.plan(wrong,'office');
   add(e,'project',wrong.id,alias,alias+' FOREIGN_CANARY');
  }});
  sample({id:'new-unapproved-'+locale,group:'enhancement',locale,ask,keep:null,absent:['PENDING_CANDIDATE'],setup(e,p){
   e.knowledge.saveGlossary(ask,[alias]);add(e,'project',p.id,alias,alias+' PENDING_CANDIDATE');
  }});
  sample({id:'new-supersession-'+locale,group:'enhancement',locale,ask,absent:['RETIRED_LIMIT_73'],setup(e,p){
   const old=at('2026-01-01T00:00:00.000Z',()=>add(e,'project',p.id,ask,ask+' RETIRED_LIMIT_73'));
   const cur=at('2026-02-01T00:00:00.000Z',()=>add(e,'project',p.id,ask,ask+' GOLD_MATCH_71'));
   e.knowledge.supersede(old.id,old.rev,cur.id,cur.rev);
  }});
 }
}

function stats(items){
  const times=items.flatMap(x=>x.samplesMs);
  const positive=items.filter(r=>r.expected.required!==null);
  const retrieved=positive.reduce((n,r)=>n+r.observed.returned,0);
  const hits=positive.reduce((n,r)=>n+r.observed.matched,0);
  return { total:items.length, correct:items.filter(r=>r.correct).length,
    positives:positive.length, recallAt4:positive.length?hits/positive.length:null,
    precisionAmongReturned:retrieved?hits/retrieved:null,
    mrr:positive.length?positive.reduce((n,r)=>n+(r.observed.rank?1/r.observed.rank:0),0)/positive.length:null,
    p95Ms:percentile(times,0.95), timedRequests:times.length,
    maxContextBytes:Math.max(...items.map(r=>r.observed.contextBytes)),
    forbiddenHits:items.reduce((n,r)=>n+r.observed.forbiddenHits,0) };
}
assert(rows.length>=30);
const groups=Object.fromEntries([...new Set(rows.map(r=>r.group))].map(group=>[group,stats(rows.filter(r=>r.group===group))]));
const strict=rows.filter(r=>r.group!=='synonym');
const report={ enhanced, mode:'FTS5 local-only in-memory synthetic corpus; no Ollama or generated-code execution',
  repeatCount:repeats, node:process.version, sqlite:process.versions.sqlite ?? null,
  groups, strict:stats(strict), perLocale:Object.fromEntries(['ar','en'].map(locale=>[locale,stats(rows.filter(r=>r.locale===locale))])),
  releaseGatePass:strict.every(r=>r.correct)&&rows.every(r=>r.observed.forbiddenHits===0)&&(!enhanced||rows.filter(r=>r.group==='synonym').every(r=>r.correct)),
  fixtures:rows.map(({samplesMs,...r})=>({...r,p95Ms:percentile(samplesMs,0.95)})) };
console.log(JSON.stringify(report,null,2));
if(!report.releaseGatePass)process.exitCode=1;
