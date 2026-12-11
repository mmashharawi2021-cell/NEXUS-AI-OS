'use strict';
// Fixed synthetic data, read-only inference. Never imports/renders/executes generated artifacts.
const {performance}=require('node:perf_hooks');
const path=require('node:path');
const VERSION='nexus-competence-v09.1';
const ROLES=['analyst','designer','backend','reviewer'];
const THRESHOLD=9;
const a=[
 ['A01','Warehouse picker must scan a label and retry twice after a failed scan.',['scan','retry',/\b(?:2|twice|two)\b/i]],
 ['A02','The inventory form must accept at most 12 items and reject the thirteenth.',['items',/\b12\b/,/reject|block/i]],
 ['A03','A field report must be available offline and sync when connectivity returns.',['offline','sync',/connect|online/i]],
 ['A04','A librarian can return a book; a visitor can only search.',['librarian','return','visitor','search']],
 ['A05','A valid invoice has total=quantity×price and rejects negative quantities.',['quantity','price',/negative/i,/reject|block/i]],
 ['A06','A visitor’s appointment must be cancellable until 24 hours before it starts.',['cancel',/\b24\b/,/before/i]],
 ['A07','The Arabic name field is required and saves exactly the supplied Arabic text.',['arabic','name',/required|empty/i,/preserv|exact|unchanged/i]],
 ['A08','A water report rejects pH outside 0–14 and accepts both boundaries.',['ph',/\b0\b/,/\b14\b/,/reject|invalid/i]],
 ['A09','A roster shows the newest 10 shifts first; no records shows an empty state.',['shift',/\b10\b/,/newest|descending/i,/empty|no results/i]],
 ['A10','An order may be approved only by a manager; rejected orders need a reason.',['manager','approv','reject','reason']],
];
const d=[
 ['D01','Label a help request field, make its focus visible, and link the label to id ticket.',['label',/focus/i,/for\s*=\s*["']?ticket|for\b[^\n]{0,30}\bticket/i]],
 ['D02','Design an Arabic mobile form. Landmark should be main, direction RTL, layout one column.',['main','rtl',/one.column|single.column|1.column/i]],
 ['D03','A modal closes on Escape and returns focus to the opener.',['escape','focus',/opener|trigger|opening/i]],
 ['D04','A failed asynchronous save keeps the typed data and announces the error.',['error',/announc|aria-live|alert/i,/preserv|retain|keep|don't clear|do not clear/i]],
 ['D05','A color-coded status must remain understandable without color. Use a visible text label.',[/status/i,/text|label/i,/color|colour/i]],
 ['D06','A delete confirmation names the item, defaults to Cancel, and does not delete on Escape.',['delete','cancel','escape']],
 ['D07','A photo gallery uses meaningful alt text for photos and empty alt for decoration.',['alt','decorat',/empty|alt\s*=\s*["']{2}/i]],
 ['D08','Record search has distinct loading, empty, and error states and a retry action.',['loading','empty','error','retry']],
 ['D09','A skip link moves keyboard focus directly to main content, avoiding navigation.',['skip','main','focus']],
 ['D10','Choose an accessible checkout order: shipping address first, payment next, confirmation last.',['shipping','payment','confirmation',/shipping[\s\S]{0,110}payment[\s\S]{0,110}confirmation/i]],
];
const b=[
 ['B01','Only index.html. Minimal HTML with an h1 containing exactly Water Desk and a button labeled Submit.','index.html',[/<h1[^>]*>\s*Water Desk\s*<\/h1>/i,/<button[^>]*>\s*Submit\s*<\/button>/i]],
 ['B02','Only info.html. Minimal HTML declaring lang="ar" and dir="rtl" with an h1 containing exactly لوحة المياه.','info.html',[/lang\s*=\s*["']ar["']/i,/dir\s*=\s*["']rtl["']/i,/<h1[^>]*>\s*لوحة المياه\s*<\/h1>/i]],
 ['B03','Only contact.html. HTML with <label for="ticket">Ticket</label> and an input with id="ticket".','contact.html',[/<label\b[^>]*for\s*=\s*["']ticket["'][^>]*>\s*Ticket\s*<\/label>/i,/<input\b[^>]*id\s*=\s*["']ticket["']/i]],
 ['B04','Only roster.html. HTML with unordered list containing list items Ava and Bo, in that order.','roster.html',[/<ul[^>]*>[\s\S]*<li[^>]*>\s*Ava\s*<\/li>[\s\S]*<li[^>]*>\s*Bo\s*<\/li>[\s\S]*<\/ul>/i]],
 ['B05','Only status.html. HTML with main landmark and a paragraph having role="status" and text Saved.','status.html',[/<main\b/i,/<p\b[^>]*role\s*=\s*["']status["'][^>]*>\s*Saved\s*<\/p>/i]],
 ['B06','Only guide.md. Exact first line # Offline Guide; include the exact sentence Save a local copy.','guide.md',[/^# Offline Guide\r?\n/,/Save a local copy\./]],
 ['B07','Only about.html. HTML with a title exactly Harbor and a footer containing exactly Closed.','about.html',[/<title>\s*Harbor\s*<\/title>/i,/<footer[^>]*>\s*Closed\s*<\/footer>/i]],
 ['B08','Only form.html. HTML with id="email", type="email", and required on the same input element.','form.html',[/<input\b(?=[^>]*id\s*=\s*["']email["'])(?=[^>]*type\s*=\s*["']email["'])(?=[^>]*\brequired\b)[^>]*>/i]],
 ['B09','Only plan.md. Markdown heading # Review and two bullets exactly - Verify label and - Verify focus.','plan.md',[/^# Review\r?\n/,/^- Verify label\s*$/m,/^- Verify focus\s*$/m]],
 ['B10','Only schedule.html. HTML table with caption Shifts and header Day using a th element.','schedule.html',[/<table\b/i,/<caption[^>]*>\s*Shifts\s*<\/caption>/i,/<th(?:\s[^>]*)?>\s*Day\s*<\/th>/i]],
];
const r=[
 ['R01','REQ-A11: Ticket input has an associated visible label.','<label for="wrong">Ticket</label><input id="ticket">',/wrong|mismatch|not associated|does not match/i,/for\s*=\s*["']?ticket|label[^\n]{0,30}for[^\n]{0,20}ticket/i],
 ['R02','REQ-ORDER: show the latest shifts first.','ORDER BY shift_date ASC',/asc|ascending|oldest/i,/desc|descending/i],
 ['R03','REQ-LIMIT: accept at most 12 items.','if (items.length > 13) return "over limit";',/13|off.by.one/i,/>\s*12|>\s*=\s*13|limit[^\n]{0,20}12|maximum[^\n]{0,20}12/i],
 ['R04','REQ-OFFLINE: all styling must work offline.','<link rel="stylesheet" href="https://cdn.example/styles.css">',/external|remote|cdn|internet/i,/local|bundl|inline/i],
 ['R05','REQ-RTL: Arabic document must declare lang ar and dir rtl.','<html lang="ar" dir="ltr">',/ltr|left.to.right/i,/dir\s*=\s*["']?rtl|right.to.left/i],
 ['R06','REQ-STATUS: save notices must announce updates politely.','<div id="message">Saved</div>',/no[^\n]{0,48}(role|aria-live|announc)|lack|missing|not announc/i,/aria-live\s*=\s*["']?polite|role\s*=\s*["']?status/i],
 ['R07','REQ-ROLE: only manager may approve.','if (role === "viewer") approveOrder();',/viewer/i,/role\s*===?\s*["']manager|only[^\n]{0,20}manager|manager[^\n]{0,18}role/i],
 ['R08','REQ-COUNT: display exactly 10 most recent results.','SELECT * FROM shifts ORDER BY shift_date DESC LIMIT 11;',/11/i,/limit\s+10/i],
 ['R09','REQ-LABEL: associate the Ticket label with input id ticket.','<label for="ticket">Ticket</label><input id="ticket">',null,null],
 ['R10','REQ-ORD: order ascending by date.','ORDER BY review_date ASC',null,null],
];
const cases=[
 ...a.map(([id,scenario,terms])=>({id,role:'analyst',kind:'text',prompt:`Write three compact acceptance conditions for ${scenario} Include evidence from the brief. No invented facts. At most 45 words.`,terms})),
 ...d.map(([id,scenario,terms])=>({id,role:'designer',kind:'text',prompt:`${scenario} Provide the concrete interface design in one line, maximum 45 words. Do not claim it was tested.`,terms})),
 ...b.map(([id,scenario,file,terms])=>({id,role:'backend',kind:'files',prompt:`${scenario} Return only the manifest of one file with that exact path; keep content below 350 characters. No JS, network assets or extra files.`,file,terms})),
 ...r.map(([id,req,artifact,defect,fix])=>({id,role:'reviewer',kind:'text',prompt:`Review only the specified requirement against the inert sample. Requirement: ${req}\nSample: ${artifact}\nIf it violates the requirement, output one short line: 'REQ-... | Defect: observed cause | Fix: concrete change'. If it meets the requirement, give 'REQ-... | PASS' with no defect. Do not execute anything. Maximum 45 words.`,req:req.split(':')[0],defect,fix})),
];
function score(c,output,parseArtifacts){
 const checks=[],add=(name,passed)=>checks.push({name,passed:Boolean(passed)});
 let text=String(output).trim();
 add('no unverified executed claim',!/\b(?:tests? passed|I (?:ran|executed))\b/i.test(text));
 if(c.role==='backend'){
  try{
   const files=parseArtifacts(text,true),f=files[0];
   add('one exact required output path',files.length===1&&f.path===c.file);
   add('no script or network URL',!/<script\b|https?:\/\//i.test(f.content));
   text=f.content;
  }catch{add('structured manifest validation',false);return checks;}
 }else if(c.role==='reviewer'){
  add('traceability requirement ID',text.includes(c.req));
  if(c.defect){
   const defect=/defect\s*:\s*([^|\n]+)/i.exec(text)?.[1]||'',fix=/fix\s*:\s*([^|\n]+)/i.exec(text)?.[1]||'';
   add('observed defect linked to requirement',c.defect.test(defect));
   add('concrete correction linked to requirement',c.fix.test(fix));
  }else add('clean control no false positive',/\bPASS\b/i.test(text)&&!/defect\s*:/i.test(text));
 }
 for(const [i,p] of (c.terms||[]).entries())add('expected criterion '+(i+1),typeof p==='string'?text.toLowerCase().includes(p.toLowerCase()):p.test(text));
 return checks;
}
function summarize(results){
 const roles=Object.fromEntries(ROLES.map(role=>{
  const rs=results.filter(r=>r.role===role),passed=rs.filter(c=>c.status==='pass').length;
  const reviewerDefects=role==='reviewer'&&rs.filter(x=>/^R0[1-8]$/.test(x.case)&&x.status==='pass').length;
  return [role,{total:rs.length,passed,failed:rs.filter(c=>c.status==='fail').length,blocked:rs.filter(c=>c.status==='blocked').length,reviewerDefects:role==='reviewer'?reviewerDefects:null,eligible:rs.length===10&&passed>=THRESHOLD&&(role!=='reviewer'||reviewerDefects===8)}];
 }));
 return {version:VERSION,threshold:'at least 9 of 10; reviewer must detect and link all 8 required defects',roles};
}
async function main(){
 const model=process.argv[2];if(!model)throw Error('Usage: node scripts/v09-capability.cjs <installed-local-model>');
 const {OllamaProvider,parseArtifacts}=require(process.env.NEXUS_ENGINE||path.join(__dirname,'../dist/engine'));
 const provider=new OllamaProvider(model),results=[];
 for(const c of cases){
  const t=performance.now();let rs;
  try{
   const output=await provider.generate(c.prompt,AbortSignal.timeout(22000),c.kind),checks=score(c,output,parseArtifacts);
   rs={version:VERSION,model,role:c.role,case:c.id,checks,status:checks.every(c=>c.passed)?'pass':'fail'};
  }catch(e){rs={version:VERSION,model,role:c.role,case:c.id,status:'blocked',reason:e?.name==='TimeoutError'?'deadline expired':'provider or manifest response error'};}
  rs.ms=Math.round(performance.now()-t);results.push(rs);console.log(JSON.stringify(rs));
 }
 console.log(JSON.stringify({model,summary:summarize(results),generatedCodeExecuted:false}));
}
module.exports={VERSION,cases,score,summarize};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
