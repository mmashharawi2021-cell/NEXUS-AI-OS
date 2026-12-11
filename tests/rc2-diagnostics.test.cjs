const test=require('node:test');
const assert=require('node:assert/strict');
const {Engine}=require('../dist/engine');
test('diagnostic aggregates status only without copying task text',async t=>{
  const e=new Engine(':memory:');t.after(()=>e.close());
  const p={id:'PRIVATE_DIAGNOSTIC_FIXTURE',name:'Synthetic project',brief:'Build a tiny application',status:'draft',autonomy:1};
  assert.deepEqual(e.diagnosticTaskCounts(),{});
  e.plan(p);
  const count=e.tasks(p.id).length;
  await assert.rejects(e.runNext(p,{id:'fixture',extraSpendUsd:0,async generate(){throw Error('PRIVATE_DIAGNOSTIC_ERROR');}}));
  e.snapshot=()=>{throw Error('broad snapshot must not be used');};
  assert.deepEqual(e.diagnosticTaskCounts(),{blocked:1,queued:count-1});
  assert.doesNotMatch(JSON.stringify(e.diagnosticTaskCounts()),/PRIVATE_DIAGNOSTIC/);
});
