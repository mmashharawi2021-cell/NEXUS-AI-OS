'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Engine } = require('../dist/engine');

const project = { id:'cloud-test', name:'Demo', brief:'Build a static noticeboard.', autonomy:1, status:'draft' };
const report = 'A static noticeboard with sequential approval. The proposed test checks keyboard navigation, readable text and a fully offline workflow. No tests were executed.';
const bad = 'I could not produce the requested file manifest.';
const good = JSON.stringify({files:[{path:'README.md',content:'# Demo'}]});
const fake = {id:'fixture',extraSpendUsd:0,async generate(){return report;}};

test('automatic correction retains an invalid manifest and sends it with recovery instructions', async t => {
  const e = new Engine(':memory:'); t.after(() => e.close());
  e.plan(project, 'office');
  for (let i = 0; i < 2; i++) e.review(project, (await e.runNext(project, fake)).id, true);
  const prompts = [];
  const r = await e.runWithCorrection(project, {...fake, async generate(prompt){
    prompts.push(JSON.parse(prompt));
    return prompts.length === 1 ? bad : good;
  }});
  assert.equal(r.status, 'review');
  assert.equal(r.attempts, 2);
  assert.equal(prompts[1].revision.previousOutput, bad);
  assert.match(prompts[1].revision.requiredCorrections, /file manifest/i);
  assert.match(prompts[1].revisionInstructions, /each requested correction/i);
  assert.equal(e.tasks(project.id)[3].status, 'queued');
});

test('explicit recovery detects an expired lease after reopening without calling a provider', t => {
  const dir = mkdtempSync(join(tmpdir(), 'nexus-cloud-test-'));
  t.after(() => rmSync(dir, {recursive:true,force:true}));
  const file = join(dir, 'flow.sqlite');
  const other = {...project,id:'other'};
  const first = new Engine(file);
  const a = first.plan(project,'office')[0], b = first.plan(other,'office')[0];
  first.close();
  const raw = new DatabaseSync(file);
  raw.prepare("UPDATE tasks SET status='running', attempts=1, expires=1, lease='old' WHERE id IN (?,?)").run(a.id,b.id);
  raw.close();
  const reopened = new Engine(file);t.after(()=>reopened.close());
  assert.equal(reopened.recoverInterrupted(project.id), 1);
  assert.equal(reopened.recoverInterrupted(project.id), 0);
  assert.equal(reopened.tasks(project.id)[0].status,'blocked');
  assert.equal(reopened.tasks(project.id)[0].attempts,1);
  assert.equal(reopened.tasks(other.id)[0].status,'running');
  reopened.retry(project,a.id);
  assert.equal(reopened.tasks(project.id)[0].status,'queued');
});

test('stopping an active request records a recognizable cancellation even if provider aborts with a different message',async t=>{
  const e=new Engine(':memory:');t.after(()=>e.close());e.plan(project,'office');
  const pending=e.runNext(project,{...fake,generate(_p,s){return new Promise((_,reject)=>s.addEventListener('abort',()=>reject(new Error('foreign provider abort')),{once:true}));}});
  e.cancel();
  await assert.rejects(pending,/cancelled by owner/i);
  assert.match(e.tasks(project.id)[0].error,/cancelled by owner/i);
  assert(e.snapshot().events.some(evt=>evt.type==='task.cancelled'));
});
