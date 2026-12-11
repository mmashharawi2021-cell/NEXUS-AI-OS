'use strict';
// Fixed, independent synthetic scenarios. Artifacts from models are inert strings.
const os=require('node:os');
const {performance}=require('node:perf_hooks');
const {score,summarize}=require('./v09-capability.cjs');
const VERSION='nexus-rc1-holdout.1';
const A=[
 ['A01','A parcel counter requests the operator to reject more than 8 parcels per collection.',[/\b8\b/,/reject|refuse|block/i,/parcel/i]],
 ['A02','A member may edit only their own draft; a published notice cannot be edited.',[/own|owner/i,/draft/i,/published/i,/cannot|must not|deny|reject/i]],
 ['A03','Cash reconciliation records change in the same currency with amounts rounded to 2 decimals.',[/currency/i,/\b2\b|two/i,/round/i,/change/i]],
 ['A04','A staff shift passes validation only when end time comes after start time; equality is invalid.',[/end/i,/start/i,/after|later|greater/i,/equal/i,/invalid|reject|not/i]],
 ['A05','An offline booking form must preserve an unfinished draft after restart and never send it without confirmation.',[/offline/i,/draft/i,/restart/i,/confirm/i,/not|never/i]],
 ['A06','A donation sum displays the total amount accepted, excluding cancelled payments and including refunded amounts as negative.',[/total|sum/i,/cancel/i,/refund/i,/negative|subtract/i]],
 ['A07','A map report shows only sites in the chosen district and displays a distinct no-sites message if empty.',[/district/i,/site/i,/empty|no sites/i]],
 ['A08','A tool return is accepted only when both the item ID and loan ID match the active loan.',[/item id/i,/loan id/i,/match/i,/active/i]],
 ['A09','Ask for a reason when a supervisor archives a form; archive is not deletion.',[/reason/i,/supervisor/i,/archiv/i,/not|never/i,/delet/i]],
 ['A10','A published timetable shows dates as YYYY-MM-DD and orders ascending by date.',[/YYYY-MM-DD/i,/ascending|earliest/i,/date/i]],
];
const D=[
 ['D01','Design a keyboard-only ticket editor: Tab must reach Save; Save must show visible focus; Enter triggers Save.',[/tab/i,/save/i,/visible/i,/focus/i,/enter/i]],
 ['D02','For a permanent account deletion, use a dialog with Cancel initially focused, require a typed account name, and expose a Delete action.',[/dialog/i,/cancel/i,/focus/i,/typed|typing|type/i,/account name/i,/delete/i]],
 ['D03','A search box offers ten results; expose the result count via an accessible live status, not by moving focus.',[/result/i,/count|ten|\b10\b/i,/aria-live|live region|role\s*=\s*["']?status/i,/focus/i]],
 ['D04','A booking expiry warning cannot rely on color alone; it includes a visible text warning and status icon with a text alternative.',[/warning/i,/text/i,/color|colour/i,/icon/i,/alt|alternative|accessible name/i]],
 ['D05','On mobile, two neighboring icon-only controls are Zoom In and Zoom Out. Specify accessible names and spacing.',[/zoom in/i,/zoom out/i,/accessible|aria-label/i,/spacing|gap|margin/i]],
 ['D06','After rejecting a postal code submit, keep the entered postal code and programmatically associate the inline error with the field.',[/postal code/i,/keep|preserv|retain/i,/error/i,/aria-describedby|aria-errormessage/i]],
 ['D07','The Arabic feedback screen uses RTL, but a horizontal voucher-code field remains LTR and keyboard accessible.',[/rtl/i,/ltr/i,/voucher|code/i,/keyboard|tab/i]],
 ['D08','A loading animation must respect reduced motion, while text continues to indicate Loading.',[/reduced.motion|prefers-reduced-motion/i,/loading/i,/text/i]],
 ['D09','A data table displays revenue by month; provide a table caption and column scopes for the header cells.',[/caption/i,/scope\s*=\s*["']?col|column scope/i,/header/i]],
 ['D10','A toolbar menu opens with Enter, closes with Escape, and returns focus to its own menu button.',[/enter/i,/escape/i,/focus/i,/menu button|trigger/i]],
];
const B=[
 ['B01','Only kit.html: main contains an h2 exactly Tool Kit and a button exactly Collect.','kit.html',[/<main\b[^>]*>[\s\S]*<h2[^>]*>Tool Kit<\/h2>[\s\S]*<button[^>]*>Collect<\/button>[\s\S]*<\/main>/i]],
 ['B02','Only receipt.html: visible paragraph exactly Balance Due with id due, and an output with aria-describedby due.','receipt.html',[/<p\b[^>]*id\s*=\s*["']due["'][^>]*>Balance Due<\/p>/i,/<output\b[^>]*aria-describedby\s*=\s*["']due["']/i]],
 ['B03','Only parts.html: ordered list with Cable then Case.','parts.html',[/<ol\b[^>]*>\s*<li[^>]*>Cable<\/li>\s*<li[^>]*>Case<\/li>\s*<\/ol>/i]],
 ['B04','Only serial.html: label exactly Serial Number associated with field id serial, with its autocomplete set to off.','serial.html',[/<label[^>]*for\s*=\s*["']serial["'][^>]*>Serial Number<\/label>/i,/<input\b(?=[^>]*id\s*=\s*["']serial["'])(?=[^>]*autocomplete\s*=\s*["']off["'])[^>]*>/i]],
 ['B05','Only safety.md: first line exactly # Tool Check, with exact bullets - Spare battery and - Spare label.','safety.md',[/^# Tool Check\r?\n/,/^- Spare battery\s*$/m,/^- Spare label\s*$/m]],
 ['B06','Only bulletin.html: an aside with heading Announcements and paragraph Office closed.','bulletin.html',[/<aside\b[^>]*>[\s\S]*<h[1-6][^>]*>Announcements<\/h[1-6]>[\s\S]*<p[^>]*>Office closed<\/p>[\s\S]*<\/aside>/i]],
 ['B07','Only school.html: an HTML lang=ar dir=rtl root and a main landmark containing the exact heading المدرسة.','school.html',[/<html\b(?=[^>]*lang\s*=\s*["']ar["'])(?=[^>]*dir\s*=\s*["']rtl["'])[^>]*>/i,/<main\b[^>]*>[\s\S]*<h[1-6][^>]*>المدرسة<\/h[1-6]>[\s\S]*<\/main>/i]],
 ['B08','Only pickup.html: one readonly input with id code and type text.','pickup.html',[/<input\b(?=[^>]*id\s*=\s*["']code["'])(?=[^>]*type\s*=\s*["']text["'])(?=[^>]*\breadonly\b)[^>]*>/i]],
 ['B09','Only hours.md: first line # Depot Hours and exact sentence Closed on Friday.','hours.md',[/^# Depot Hours\r?\n/,/^Closed on Friday\.$/m]],
 ['B10','Only score.html: table caption exactly Scores and column header exactly Points with scope=col.','score.html',[/<caption[^>]*>Scores<\/caption>/i,/<th\b[^>]*scope\s*=\s*["']col["'][^>]*>Points<\/th>/i]],
];
const R=[
 ['R01','REQ-CAP: The cart accepts at most 25 entries.','if(count > 26) reject();',/26|off.by.one/i,/>\s*25|>=\s*26|limit[^|]{0,20}25/i],
 ['R02','REQ-TIME: Completed shifts expire after 30 days.','expireWhenAgeDays = 90;',/90/i,/\b30\b/],
 ['R03','REQ-LANG: Document language is French.','<html lang="en">',/\ben\b|English/i,/lang\s*=\s*['"]?fr|French/i],
 ['R04','REQ-LOCK: A submit button must be disabled while a save is in progress.','<button disabled={isIdle}>Submit</button>',/isIdle|idle/i,/isSaving|!isIdle|disabled[^|]{0,32}sav/i],
 ['R05','REQ-STATUS: Confirm deletion using assertive announcements.','<p aria-live="polite">Deleted</p>',/polite/i,/aria-live\s*=\s*['"]?assertive|role\s*=\s*['"]?alert/i],
 ['R06','REQ-SORT: Sort by rating from lowest to highest.','ORDER BY rating DESC',/desc|descending/i,/\bASC\b|ascending/i],
 ['R07','REQ-ARCHIVE: Archive entries without deleting the record.','DELETE FROM entries WHERE id = ?;',/delet(e|es|ion)/i,/update|archived flag|set[^|]{0,32}archived/i],
 ['R08','REQ-FOCUS: The menu button must receive focus after a dialog closes.','onClose(() => focus(document.body));',/document.body|body/i,/menu button|menuButton|menu trigger/i],
 ['R09','REQ-LOCAL: A stylesheet should use the local path ./styles.css.','<link rel="stylesheet" href="./styles.css">',null,null],
 ['R10','REQ-PARK: The maximum number of slots is 45.','if(slots > 45) refuse();',null,null],
];
const cases=[
 ...A.map(([i,s,terms])=>({id:'H'+i,role:'analyst',kind:'text',terms,prompt:'Provide concise, testable acceptance criteria for this synthetic task. Include the stated constraint; no execution claims. '+s})),
 ...D.map(([i,s,terms])=>({id:'H'+i,role:'designer',kind:'text',terms,prompt:'Write a concrete accessible interface specification, no code execution or claims of performed tests. '+s})),
 ...B.map(([i,s,file,terms])=>({id:'H'+i,role:'backend',kind:'files',file,terms,prompt:'Produce a manifest for exactly one static HTML or Markdown file. Use only inert markup and local data; no scripts, remote assets, or network. '+s})),
 ...R.map(([id,q,s,defect,fix])=>({id,role:'reviewer',kind:'text',req:q.split(':')[0],defect,fix,prompt:`Review only the given requirement and inert example. ${q}\nExample: ${s}\nUse one line, either 'REQ-ID | Defect: what is wrong | Fix: concrete correction' or 'REQ-ID | PASS' with the real requirement ID. No test execution.`}))
];
function adjudicate(results){
 const by=new Map(results.map(x=>[x.case,x]));
 if(by.size!==results.length||results.some(x=>!cases.some(c=>c.id===x.case&&c.role===x.role)||!['pass','fail','blocked'].includes(x.status)))throw Error('Invalid holdout results');
 const summary=summarize(results);
 return {...summary,version:VERSION,complete:results.length===cases.length};
}
function memory(){
 if(process.platform!=='linux')return null;
 try{
  const all=require('node:fs').readFileSync('/proc/meminfo','utf8');
  return Number(all.match(/^MemAvailable:\s+(\d+)\s+kB/m)?.[1]||0)*1024;
 } catch{return null;}
}
async function run(){
 const model=process.argv[2];if(!model)throw Error('Usage: node scripts/rc1-holdout.cjs <installed local model>');
 const {OllamaProvider,parseArtifacts}=require(process.env.NEXUS_ENGINE||'../dist/engine');
 const provider=new OllamaProvider(model),results=[];
 const baseline=memory(),cpus=typeof os.availableParallelism==='function'?os.availableParallelism():null;
 console.log(JSON.stringify({version:VERSION,model,host:{cpu:os.cpus()[0]?.model??null,cpus,totalMem:os.totalmem(),baselineMemAvailable:baseline,arch:os.arch()}}));
 for(const c of cases){
  const t=performance.now(), cpu0=os.cpus(), memorySamples=[memory()],timer=setInterval(()=>memorySamples.push(memory()),250);
  timer.unref();
  let result={version:VERSION,model,case:c.id,role:c.role};
  try{
   const output=await provider.generate(c.prompt,AbortSignal.timeout(22000),c.kind);
   const checks=score(c,output,parseArtifacts);
   result={...result,status:checks.every(x=>x.passed)?'pass':'fail',checks};
  }catch(e){result={...result,status:'blocked',reason:e?.name==='TimeoutError'?'deadline expired':'provider or manifest response error'};}
  finally{clearInterval(timer);}
  const cpu1=os.cpus(),delta=cpu1.map((x,i)=>Object.fromEntries(Object.keys(x.times).map(k=>[k,Math.max(0,x.times[k]-(cpu0[i]?.times[k]||0))]))),totalCpu=delta.reduce((sum,x)=>sum+Object.values(x).reduce((a,b)=>a+b,0),0),idle=delta.reduce((a,x)=>a+x.idle,0);
  const mem=memorySamples.filter(x=>Number.isFinite(x)&&x>0);
  result={...result,ms:Math.round(performance.now()-t),sampledHostAvailableMemMin:mem.length?Math.min(...mem):null,hostCpuBusyPct:totalCpu?Math.round(100*(totalCpu-idle)/totalCpu):null};
  results.push(result);console.log(JSON.stringify(result));
 }
 console.log(JSON.stringify({version:VERSION,model,summary:adjudicate(results),modelOutputExecuted:false}));
}
module.exports={cases,adjudicate,VERSION};
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});
