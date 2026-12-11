'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),{execFileSync}=require('node:child_process');

test('RC2 synthetic memory baseline remains runnable offline and scope denials are fail-closed',()=>{
 const result=JSON.parse(execFileSync(process.execPath,
  [path.resolve(__dirname,'../scripts/rc2-semantic-memory.cjs'),'--lexical-only'],{encoding:'utf8',timeout:10000}));
 assert.equal(result.model,null);
 assert.equal(result.resources.embedCalls,0);
 assert.equal(result.securityPass,true);
 assert.equal(result.metrics.new.lexical.cases,64);
 assert.equal(result.metrics['new-ar'].lexical.cases,32);
 assert.equal(result.metrics['new-en'].lexical.cases,32);
 assert.equal(result.metrics['rc1-holdout'].lexical.cases,24);
 assert.equal(result.metrics['rc1-lexical'].lexical.hits,24);
 assert.equal(result.metrics.acl.lexical.hits,2);
 assert.equal(result.metrics.acl.lexical.falsePositiveNegatives,0);
 assert.equal(result.metrics.all.lexical.forbiddenHits,0);
});
