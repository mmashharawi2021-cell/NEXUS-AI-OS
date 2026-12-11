'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Engine,OllamaProvider,parseArtifacts}=require('../dist/engine');
const {Store}=require('../dist/core');
const project={id:'structured-output',name:'Community noticeboard',brief:'Draft one simple offline page.',autonomy:1,status:'draft'};
const report='This fixture proposes an offline noticeboard and identifies the target audience, content and acceptance checks without claiming execution. '.repeat(2);
const good=JSON.stringify({files:[{path:'index.html',content:'<h1>Noticeboard</h1>'}]});
const fixture={id:'fixture',extraSpendUsd:0,async generate(){return report;}};
function stub(t,respond){
  const old=global.fetch;const chats=[];
  global.fetch=async(url,opts)=>{
    assert.equal(new URL(url).origin,'http://127.0.0.1:11434');
    assert.equal(opts.redirect,'error');
    if(url.endsWith('/show'))return Response.json({details:{parameter_size:'3B',format:'gguf'}});
    assert(url.endsWith('/api/chat'));
    const body=JSON.parse(opts.body);chats.push(body);
    return respond(body,chats.length);
  };
  t.after(()=>{global.fetch=old;});return chats;
}
function envelope(content,done_reason='stop'){return Response.json({done:true,done_reason,message:{content}});}
async function office(t){
  const e=new Engine(':memory:');t.after(()=>e.close());e.plan(project,'office');
  for(let i=0;i<2;i++)e.review(project,(await e.runNext(project,fixture)).id,true);
  return e;
}
test('package and snapshot report the same V0.9 version',t=>{
  const s=new Store(':memory:');t.after(()=>s.close());
  assert.equal(s.snapshot().version,'1.0.0-rc.1');
  assert.equal(s.snapshot().version,require('../package.json').version);
});
test('Ollama file requests carry a closed JSON schema and text requests remain Markdown',async t=>{
  const chats=stub(t,body=>envelope(body.format?good:report));
  const p=new OllamaProvider('local-test:3b');
  const signal=new AbortController().signal;
  assert.equal(await p.generate('write a report',signal,'text'),report);
  assert.equal(await p.generate('draft one file',signal,'files'),good);
  assert.equal('format' in chats[0],false);
  assert.deepEqual(chats[1].format.required,['files']);
  assert.equal(chats[1].format.additionalProperties,false);
  const files=chats[1].format.properties.files;
  assert.equal(files.minItems,1);assert.equal(files.maxItems,100);
  assert.equal(files.items.additionalProperties,false);
  assert.deepEqual(files.items.required,['path','content']);
  assert.match(chats[1].messages[0].content,/JSON Schema/);
  assert.equal(chats[1].options.temperature,0);
});
test('strict output validation matches the declared fields without breaking old exports',()=>{
  assert.deepEqual(parseArtifacts(good,true),[{path:'index.html',content:'<h1>Noticeboard</h1>'}]);
  const extra=JSON.stringify({files:[{path:'index.html',content:'text',caption:'old'}],formatVersion:1});
  assert.throws(()=>parseArtifacts(extra,true),/Unexpected manifest field/);
  assert.throws(()=>parseArtifacts(JSON.stringify({files:[{path:'index.html',content:'text',caption:'extra'}]}),true),/Unexpected file entry field/);
  assert.throws(()=>parseArtifacts('not JSON',true),SyntaxError);
  assert.equal(parseArtifacts(extra).length,1);
});
test('truncated Ollama manifest is retained, corrected once, and still awaits owner review',async t=>{
  const e=await office(t);
  const partial='{"files":[';
  const chats=stub(t,(_body,count)=>count===1?envelope(partial,'length'):envelope(good));
  const task=await e.runWithCorrection(project,new OllamaProvider('local-test:3b'));
  assert.equal(chats.length,2);
  for(const chat of chats)assert.equal(chat.format.type,'object');
  assert.equal(task.status,'review');assert.equal(task.attempts,2);
  const revision=JSON.parse(chats[1].messages[1].content).revision;
  assert.match(revision.requiredCorrections,/token limit/);assert.equal(revision.previousOutput,partial);
  assert.equal(e.history(project.id,task.id)[0].output,partial);
  assert.equal(e.tasks(project.id)[3].status,'queued');
  assert.throws(()=>e.exportProject(project,'.'),/gates/);
});
test('invalid structured responses stop at three total attempts and never advance or export',async t=>{
  const e=await office(t);
  const chats=stub(t,()=>envelope(JSON.stringify({files:[{path:'index.html',content:2}]})));
  const task=await e.runWithCorrection(project,new OllamaProvider('local-test:3b'));
  assert.equal(chats.length,3);assert.equal(task.status,'blocked');assert.equal(task.attempts,3);
  assert.equal(e.history(project.id,task.id).length,3);
  assert.throws(()=>e.retry(project,task.id),/cannot be retried/);
  assert.equal(e.tasks(project.id)[3].status,'queued');
});
test('unsupported schema is actionable without downgrade or automatic retry',async t=>{
  const e=await office(t);
  const chats=stub(t,()=>Response.json({error:'unsupported'},{status:400}));
  await assert.rejects(e.runWithCorrection(project,new OllamaProvider('local-test:3b')),/structured file request.*No unstructured fallback/);
  assert.equal(chats.length,1);assert.equal(e.tasks(project.id)[2].status,'blocked');
});
test('incomplete Ollama envelope never enters correction or the review queue',async t=>{
  const e=await office(t);
  const chats=stub(t,()=>Response.json({done:false,message:{content:good}}));
  await assert.rejects(e.runWithCorrection(project,new OllamaProvider('local-test:3b')),/incomplete Ollama response/);
  assert.equal(chats.length,1);assert.equal(e.tasks(project.id)[2].status,'blocked');
});
test('stop between structured attempts preserves the blocked draft and sends no more requests',async t=>{
  const e=await office(t);
  const chats=stub(t,()=>envelope('{"files":','length'));
  const task=await e.runWithCorrection(project,new OllamaProvider('local-test:3b'),'en',()=>e.cancel());
  assert.equal(task.status,'blocked');assert.equal(task.attempts,1);assert.equal(chats.length,1);
  assert.equal(e.history(project.id,task.id).length,1);
});
