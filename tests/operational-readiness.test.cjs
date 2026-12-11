'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{Engine}=require('../dist/engine');
const {OPERATION_LIMITS}=require('../dist/operations');
test('all six integrations have a policy but no adapter; review does not enable dispatch',t=>{
 const e=new Engine(':memory:');t.after(()=>e.close());
 const registry=e.operations.registry();a.equal(registry.length,6);a(registry.every(x=>!x.enabled&&x.transport==='none'&&x.denied.length));
 e.operations.review('mcp',1,true);
 a(e.operations.registry().find(x=>x.id==='mcp').reviewedAt);
 a.equal(e.operations.dispatchPolicy('mcp').allowed,false);a.equal(e.operations.dispatchPolicy('fake').allowed,false);
 a.throws(()=>e.operations.review('mcp',1,false),/changed/);
 e.operations.review('mcp',2,false);
 a.equal(e.operations.registry().find(x=>x.id==='mcp').reviewedAt,null);a.equal(e.operations.toolAudit().length,2);
});
test('resource measurement records only sizes, timing and outcomes; rejects over-budget before provider invocation',async t=>{
 const e=new Engine(':memory:');t.after(()=>e.close());const sig=new AbortController().signal;
 const result=await e.operations.measure('workflow','private fixture request',sig,()=>Promise.resolve('private fixture answer'));
 a.equal(result,'private fixture answer');
 let invoked=false;
 await a.rejects(e.operations.measure('workflow','A'.repeat(OPERATION_LIMITS.modelRequestBytes+1),sig,async()=>{invoked=true;return 'unused';}),/byte budget/);
 a.equal(invoked,false);const aborted=AbortSignal.abort(Error('synthetic abort'));
 await a.rejects(e.operations.measure('competence','fixture',aborted,async()=>''),/abort/);
 const report=e.operations.usage();
 a.deepEqual(report.observations.map(r=>r.outcome),['aborted','rejected','returned']);
 a(!JSON.stringify(report).includes('private fixture'));a(report.host.rssBytes>0);
});
test('failed model attempts are distinct from provider returns and history remains bounded',async t=>{
 const e=new Engine(':memory:');t.after(()=>e.close());const sig=new AbortController().signal;
 await a.rejects(e.operations.measure('workflow','x',sig,async()=>{throw Error('provider down');}),/down/);
 a.equal(e.operations.usage().observations[0].outcome,'failed');
 for(let i=0;i<55;i++)await e.operations.measure('competence','x',sig,async()=>String(i));
 a.equal(e.operations.usage().observations.length,50);
});
