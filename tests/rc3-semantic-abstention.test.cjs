'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),{execFileSync}=require('node:child_process');
const {accepted,calibrate,stats}=require('../scripts/rc3-abstention-policy.cjs');
const row=(expected,confidence,ids,split='calibration',kind='positive')=>({expected,kind,split,dense:{confidence,ids}});
test('numeric threshold rejects absent or low-confidence candidate, and accepts at the exact threshold',()=>{
 assert.deepEqual(accepted(row('gold',.8,['gold']),'dense',.8),['gold']);
 assert.deepEqual(accepted(row('gold',.79,['gold']),'dense',.8),[]);
 assert.deepEqual(accepted(row(null,null,['out-of-scope']),'dense',-1),[]);
});
test('threshold selects calibration only, preserves the preregistered false-positive cap and fails closed on ties',()=>{
 const pos=row('gold',.9,['gold']),near=row(null,.89,['wrong'],'calibration','near-miss');
 const unrelated=row(null,.24,['wrong'],'calibration','unrelated');
 assert.equal(calibrate([pos,near,unrelated],'dense',.1).threshold,.9);
 assert.throws(()=>calibrate([pos,{...near,split:'acceptance'}],'dense'),/calibration split only/);
 assert.equal(calibrate([pos,{...near,dense:{confidence:.9,ids:['wrong']}}],'dense',.1).threshold,2);
 const report=stats([pos,near,unrelated],x=>accepted(x,'dense',.8));
 assert.equal(report.nearMissFalsePositiveRate,1);
 assert.equal(report.falsePositiveRate,.5);
 assert.equal(report.recallAt4,1);
});
test('RC3 runs without model dependency and evaluates a held-out bilingual acceptance split without cross-scope leakage',()=>{
 const result=JSON.parse(execFileSync(process.execPath,
  [path.resolve(__dirname,'../scripts/rc3-semantic-abstention.cjs'),'--lexical-only'],{encoding:'utf8',timeout:10000}));
 assert.equal(result.model,null);assert.equal(result.isolationPass,true);
 assert.equal(result.metrics.calibration.fts5.questions,32);
 assert.equal(result.metrics.acceptance.fts5.questions,112);
 assert.equal(result.metrics.acceptance.fts5.positive,56);
 assert.equal(result.metrics.acceptance.fts5.negative,56);
 assert.equal(result.metrics.acceptance.fts5.nearMissNegative,36);
 assert.equal(result.metrics['acceptance-ar'].fts5.questions,56);
 assert.equal(result.metrics['acceptance-en'].fts5.questions,56);
 assert.notEqual(result.splitDigest.calibration,result.splitDigest.acceptance);
 assert.deepEqual(result.aclChecks.fts5,{visibilityFailures:0,falsePositiveDenials:0,authorizedHits:2});
});
