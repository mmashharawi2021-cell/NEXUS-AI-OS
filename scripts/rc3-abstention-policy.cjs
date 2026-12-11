'use strict';
const assert=require('node:assert/strict');
const maxCalibrationFpr=.10;
const stats=(samples,select)=>{
 const pos=samples.filter(x=>x.expected!==null),neg=samples.filter(x=>x.expected===null);
 const ranks=pos.map(x=>select(x).indexOf(x.expected)+1);
 const wrong=neg.filter(x=>select(x).length>0);
 const hard=neg.filter(x=>x.kind==='near-miss'),ordinary=neg.filter(x=>x.kind==='unrelated');
 return {questions:samples.length,positive:pos.length,negative:neg.length,hits:ranks.filter(Boolean).length,
  recallAt4:pos.length?ranks.filter(Boolean).length/pos.length:null,
  mrrAt4:pos.length?ranks.reduce((n,r)=>n+(r?1/r:0),0)/pos.length:null,
  falsePositives:wrong.length,falsePositiveRate:neg.length?wrong.length/neg.length:null,
  nearMissNegative:hard.length,nearMissFalsePositive:wrong.filter(x=>x.kind==='near-miss').length,
  nearMissFalsePositiveRate:hard.length?wrong.filter(x=>x.kind==='near-miss').length/hard.length:null,
  unrelatedNegative:ordinary.length,unrelatedFalsePositive:wrong.filter(x=>x.kind==='unrelated').length};
};
const accepted=(x,method,t)=>x[method].confidence!==null&&x[method].confidence>=t?x[method].ids:[];
function calibrate(samples,method,ceiling=maxCalibrationFpr){
 assert(samples.length>0&&samples.every(x=>x.split==='calibration'),'calibration may use calibration split only');
 assert(samples.some(x=>x.expected===null)&&samples.some(x=>x.expected!==null),'calibration requires positive and negative examples');
 assert(Number.isFinite(ceiling)&&ceiling>=0&&ceiling<=1);
 for(const x of samples)assert(x[method].confidence===null||Number.isFinite(x[method].confidence)&&Math.abs(x[method].confidence)<=1);
 // 2 is an explicit always-reject fallback above maximum cosine similarity.
 // At exact ties prefer the stricter threshold, not an acceptance-set optimization.
 const limits=[-1,2,...new Set(samples.map(x=>x[method].confidence).filter(x=>x!==null))];
 return limits.map(threshold=>({threshold,metrics:stats(samples,x=>accepted(x,method,threshold))}))
  .filter(x=>x.metrics.falsePositiveRate<=ceiling)
  .sort((a,b)=>b.metrics.recallAt4-a.metrics.recallAt4||b.metrics.mrrAt4-a.metrics.mrrAt4||b.threshold-a.threshold)[0];
}
module.exports={accepted,calibrate,stats,maxCalibrationFpr};
