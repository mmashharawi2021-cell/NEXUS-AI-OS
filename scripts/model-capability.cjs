'use strict';
// Synthetic fixed fixtures only. No installs, code execution, external grading, or automatic role assignment.
const {OllamaProvider}=require('../dist/engine');
const {CAPABILITY_FIXTURES,capabilityChecks,EVAL_VERSION}=require('../dist/model-eval');
async function main(){
  const model=process.argv[2];
  if(!model)throw Error('Usage: npm run build && node scripts/model-capability.cjs <installed-local-model>');
  const provider=new OllamaProvider(model);
  for(const fixture of CAPABILITY_FIXTURES){
    const started=Date.now();
    try{
      const output=await provider.generate(fixture.prompt,AbortSignal.timeout(65000),fixture.kind);
      const checks=capabilityChecks(fixture,output);
      console.log(JSON.stringify({model,version:EVAL_VERSION,role:fixture.role,attempt:1,seconds:(Date.now()-started)/1000,status:checks.every(c=>c.pass)?'passed':'failed',checks}));
    }catch(e){
      const timeout=e instanceof Error&&e.name==='TimeoutError';
      console.log(JSON.stringify({model,version:EVAL_VERSION,role:fixture.role,attempt:1,seconds:(Date.now()-started)/1000,status:'blocked',reason:timeout?'deadline expired':'provider unavailable or invalid response'}));
    }
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
