'use strict';
// Opt-in integration diagnostic. Uses a new temporary SQLite database and
// exports inert text files for validation. Never opens or executes generated code.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Engine, OllamaProvider, parseArtifacts } = require('../dist/engine');
const { Store } = require('../dist/core');

async function main() {
  const model = process.argv[2];
  if (!model) throw Error('Usage: npm run build && node scripts/cloud-workflow-smoke.cjs <installed-local-model>');
  const provider = new OllamaProvider(model);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-cloud-live-'));
  const language = process.env.NEXUS_QA_LANGUAGE === 'ar' ? 'ar' : 'en';
  const nominalOnly = process.env.NEXUS_QA_NOMINAL_ONLY === '1';
  const profile = {name:'NEXUS QA Studio',services:'Offline prototypes',policy:'No external services. No claim of executed tests.'};
  const workflowPath = path.join(dir, 'workflow.sqlite');
  const db = new Store(path.join(dir, 'nexus.sqlite'));
  let engine = new Engine(workflowPath);
  const event = (step, detail = {}) => console.log(JSON.stringify({step, ...detail}));
  try {
    const project = db.createProject({name:'Engineering Studio Demo',brief:'Create one tiny offline HTML page named index.html for an engineering studio. A heading and two services only; no JS, links, remote assets, dependencies or install commands. For file generation return complete minimal HTML in one JSON file entry. For text stages write one short paragraph of 45–90 words with two concrete checks; do not restate background. Use a short valid HTML page of at most 14 lines.',autonomy:1});
    const stage = async(role, automatic = false) => {
      const started = Date.now();
      const task = automatic ? await engine.runWithCorrection(project, provider, language, undefined, profile) : await engine.runNext(project, provider, language, profile);
      event('generated', {role:task.role,status:task.status,attempts:task.attempts,seconds:(Date.now()-started)/1000,length:task.output?.length,feedback:task.feedback,error:task.error});
      assert.equal(task.role, role); assert.equal(task.status, 'review', task.error || undefined);
      return task;
    };
    assert.deepEqual(engine.plan(project, 'office').map(t=>t.role), ['analyst','designer','backend','reviewer']);
    const ids = engine.employees().map(x=>x.id);
    const first = await stage('analyst');
    await assert.rejects(engine.runNext(project,provider), /requires review/);
    assert.throws(()=>engine.exportProject(project,dir), /gates/);
    if(nominalOnly){engine.review(project, first.id, true);}else{
    const note = language==='ar'
      ? 'التصحيح المطلوب: أضف معيار قبول لاختبار فتح الصفحة بلا إنترنت، واكتب رمز التحقق NEXUS_OFFLINE_PROOF حرفيًا في التقرير.'
      : 'Add a page-load check in airplane mode without internet; write the exact test ID NEXUS_OFFLINE_PROOF in that check.';
    assert(!first.output.includes('NEXUS_OFFLINE_PROOF'));
    engine.review(project, first.id, false, note);
    engine.close(); engine = new Engine(workflowPath);
    assert.deepEqual(engine.employees().map(x=>x.id), ids);
    assert.equal(engine.history(project.id, first.id)[0].output, first.output);
    assert.equal(engine.tasks(project.id)[0].feedback, note);
    event('reopen-preserves-staff-feedback-and-rejected-draft', {employees:ids.length});
    engine.retry(project, first.id);
    const revised = await stage('analyst');
    assert.notEqual(revised.output, first.output);
    const marker = revised.output.includes('NEXUS_OFFLINE_PROOF');
    const offline = /airplane mode|no internet|without (an )?internet|offline|بلا إنترنت|دون إنترنت|عدم الاتصال|وضع الطيران/i.test(revised.output);
    event('revision-check', {attempt:revised.attempts,requestedMarkerPresent:marker,offlineConditionPresent:offline});
    if (!marker || !offline) throw Error('Model did not incorporate the requested marker; no approval or delivery');
    engine.review(project, revised.id, true);
    }
    engine.review(project, (await stage('designer')).id, true);
    const source = await stage('backend', true);
    const files = parseArtifacts(source.output);
    assert.deepEqual(files.map(x=>x.path), ['index.html']);
    assert.match(files[0].content, /<h1[\s>]/i);
    assert.doesNotMatch(files[0].content, /https?:|<script\b|<iframe\b|<form\b/i);
    engine.review(project, source.id, true);
    engine.review(project, (await stage('reviewer')).id, true);
    const exported = engine.exportProject(project,dir);
    assert.equal(fs.readFileSync(path.join(exported,'index.html'),'utf8'), files[0].content);
    event('delivered-as-unexecuted-draft', {files:files.map(x=>x.path),accepted:engine.tasks(project.id).filter(x=>x.status==='accepted').length});
    const stopped = db.createProject({name:'Separate cancellation test',brief:'Propose a long plan for an offline static checklist, with accessibility and acceptance criteria.',autonomy:1});
    engine.plan(stopped,'office');
    const live = engine.runNext(stopped,provider,'ar',profile);
    assert.equal(engine.tasks(stopped.id)[0].status,'running');
    const timer = setTimeout(()=>engine.cancel(), 1000);
    try { await assert.rejects(live, /cancelled by owner/i); } finally { clearTimeout(timer); }
    assert.deepEqual(engine.tasks(stopped.id).map(x=>x.status), ['blocked','queued','queued','queued']);
    assert(engine.snapshot().events.some(x=>x.type==='task.cancelled'&&x.project_id===stopped.id));
    event('live-cancellation', {first:'blocked',later:'queued'});
    engine.close(); engine = new Engine(workflowPath);
    assert(engine.tasks(project.id).every(t => t.status==='accepted'));
    assert.equal(engine.tasks(stopped.id)[0].status,'blocked');
    event('final-reopen', {status:'PASS'});
  } finally { engine.close(); db.close(); fs.rmSync(dir,{recursive:true,force:true}); }
}
main().catch(e=>{ console.error(e.message); process.exitCode=1; });
