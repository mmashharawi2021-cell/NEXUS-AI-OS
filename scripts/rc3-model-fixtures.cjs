'use strict';
// Independent synthetic acceptance corpus; do not edit after a benchmark starts.
const analyst=[
 ['01','A seed donation accepts only whole tray quantities; fractions are rejected before saving.',[/seed|tray/i,/whole|integer/i,/fraction/i,/reject|invalid/i]],
 ['02','A museum member renews a pass for 6 months starting from the existing expiry date, not from today.',[/renew/i,/6|six/i,/month/i,/existing expiry|current expiry|expiration date/i]],
 ['03','The shipment report lists deliveries in the chosen quarter and excludes undelivered parcels.',[/quarter/i,/deliver/i,/exclud|omit|only/i]],
 ['04','Owners can share a read-only timetable link, but opening it never permits modifications.',[/owner/i,/timetable/i,/read.only|view.only/i,/modif|edit/i]],
 ['05','An edit to a catalogue does not affect inventory until an operator presses Publish.',[/catalog/i,/inventory/i,/publish/i,/not|only|until/i]],
 ['06','A postal carrier must attach one photo per damaged package; one photo never covers two packages.',[/damage/i,/photo/i,/one|each/i,/package/i]],
 ['07','A standing order can be paused and resumed, preserving its original order identifier.',[/pause/i,/resume/i,/identifier|\bid\b/i,/original|same|preserv/i]],
 ['08','A loan estimate must label values in Jordanian dinars and use two decimal places.',[/Jordanian dinars|JOD/i,/two|2/i,/decimal/i]],
 ['09','A meeting list groups upcoming meetings by date and separates cancelled meetings.',[/upcoming/i,/date/i,/cancel/i,/separat|group/i]],
 ['10','A shift note is saved locally when offline and marked unsynced until confirmation is received.',[/offline/i,/local/i,/unsync|pending/i,/confirm|acknowledg/i]],
];
const designer=[
 ['01','An Arabic catalogue uses RTL. Product identifiers remain left-to-right, and the content area is in the main landmark.',[/\bRTL\b|right.to.left/i,/\bLTR\b|left.to.right/i,/identifier|SKU/i,/\bmain\b/i]],
 ['02','When a filter hides all records, keep the filter controls, show No matching records, and provide one Clear filters action.',[/No matching records/i,/Clear filters/i,/keep|preserv|retain|remain/i]],
 ['03','Label the paper-format selector Page size; the control has programmatic id page-size. Specify native label association.',[/Page size/i,/for\s*=\s*['"]?page-size|label[^\n]{0,32}for[^\n]{0,12}page-size/i]],
 ['04','The destructive removal dialogue identifies its target, focuses Cancel when opened, and Escape dismisses without removal.',[/target|item|names|name/i,/cancel/i,/focus/i,/escape/i,/without|do not|does not|no delet|no remov/i]],
 ['05','On form submission failure focus the error summary, link each error to its input, and preserve typed values.',[/focus/i,/error summary/i,/link/i,/input|field/i,/preserv|retain|keep/i]],
 ['06','Display a store opening status in a text label as well as a coloured indicator. Announce changes politely without stealing focus.',[/text/i,/color|colour/i,/polite|role\s*=\s*['"]?status/i,/focus/i]],
 ['07','Rearranging items by drag and drop must also offer keyboard Move up and Move down buttons.',[/keyboard/i,/move up/i,/move down/i,/button/i]],
 ['08','A modal search closes on Escape, then focus returns to the Search button that opened it.',[/escape/i,/focus/i,/search button/i,/return|restor/i]],
 ['09','A spinner respects reduced motion and leaves the visible text Processing when animation is disabled.',[/reduced.motion|prefers-reduced-motion/i,/processing/i,/text/i]],
 ['10','In a two-step reservation wizard, expose current step in a heading and keep both Next and Back keyboard reachable.',[/step/i,/heading/i,/next/i,/back/i,/keyboard|tab/i]],
];
const programming=[
 ['01','counter.html','A main landmark containing heading Parcel Count and button Count.',['<main',/<h[1-6][^>]*>\s*Parcel Count\s*<\/h[1-6]>/i,/<button[^>]*>\s*Count\s*<\/button>/i]],
 ['02','notes.md','First line # Printer Notes. Include exact sentence Use plain paper.',[/^# Printer Notes\r?\n/,/Use plain paper\./]],
 ['03','area.html','A label exactly Area associated with input id area. Input required.',[/<label[^>]*for\s*=\s*['"]area['"][^>]*>Area<\/label>/i,/<input\b(?=[^>]*id\s*=\s*['"]area['"])(?=[^>]*\brequired\b)[^>]*>/i]],
 ['04','town.html','Unordered list with North End then West Quay.',[/<ul[^>]*>\s*<li[^>]*>North End<\/li>\s*<li[^>]*>West Quay<\/li>\s*<\/ul>/i]],
 ['05','notice.html','A title exactly Permit and a footer exactly No pending cases.',[/<title>Permit<\/title>/i,/<footer[^>]*>No pending cases<\/footer>/i]],
 ['06','index-ar.html','HTML root lang="ar" dir="rtl"; heading دفتر العمل.',[/<html\b(?=[^>]*lang\s*=\s*['"]ar['"])(?=[^>]*dir\s*=\s*['"]rtl['"])[^>]*>/i,/<h[1-6][^>]*>دفتر العمل<\/h[1-6]>/i]],
 ['07','check.md','First line # Stock Review and exact bullets - Check seals and - Note count.',[/^# Stock Review\r?\n/,/^- Check seals\s*$/m,/^- Note count\s*$/m]],
 ['08','delivery.html','A table caption Deliveries. Column header District with scope="col".',[/<caption[^>]*>Deliveries<\/caption>/i,/<th\b[^>]*scope\s*=\s*['"]col['"][^>]*>District<\/th>/i]],
 ['09','verify.html','A paragraph, role="status", exact text Entry checked.',[/<p\b[^>]*role\s*=\s*['"]status['"][^>]*>Entry checked<\/p>/i]],
 ['10','zip.html','A text input id="postcode", autocomplete="postal-code", and a button Lookup.',[/<input\b(?=[^>]*id\s*=\s*['"]postcode['"])(?=[^>]*type\s*=\s*['"]text['"])(?=[^>]*autocomplete\s*=\s*['"]postal-code['"])[^>]*>/i,/<button[^>]*>Lookup<\/button>/i]],
];
const reviewer=[
 ['01','REQ-TRAYS','A batch larger than 17 trays must be rejected.','if (trays > 18) reject();',/18|off.by.one/i,/>\s*17|>=\s*18|limit[^|]{0,24}17/i],
 ['02','REQ-LIVE','Make delivery updates announce politely.','<output aria-live="off">Arrived</output>',/\boff\b|no announc/i,/aria-live\s*=\s*['"]?polite|role\s*=\s*['"]?status/i],
 ['03','REQ-ARCH','Place old shipment rows in the archive without deleting them.','DELETE FROM shipments WHERE old = 1;',/delet/i,/update|set[^|]{0,36}archive|archiv[^|]{0,18}without delet/i],
 ['04','REQ-SEQUENCE','List the lowest bin number first.','ORDER BY bin_number DESC',/desc|descending|highest/i,/\basc\b|ascending/i],
 ['05','REQ-TITLE','The programmatic label must identify input id aisle.','<label for="bay">Aisle</label><input id="aisle">',/bay|mismatch/i,/for\s*=\s*['"]?aisle|label[^|]{0,28}for[^|]{0,16}aisle/i],
 ['06','REQ-LANGUAGE','Set the document language to Italian.','<html lang="de">',/\bde\b|German/i,/lang\s*=\s*['"]?it|Italian/i],
 ['07','REQ-LOCALSTYLE','All styling works in a fully offline bundle.','<link rel="stylesheet" href="https://cdn.example/boxes.css">',/remote|https|cdn|internet/i,/local|bundle|inline/i],
 ['08','REQ-SUMMARY','Show exactly the five most recent inspections.','ORDER BY inspected_at DESC LIMIT 6',/\b6\b|six/i,/limit\s+5|limit[^|]{0,16}five/i],
 ['09','REQ-CLASS','The announcement has class="pending".','<p class="pending">Waiting</p>',null,null],
 ['10','REQ-NAME','The title is exactly Harvest Register.','<title>Harvest Register</title>',null,null],
];
const cases=[
 ...analyst.map(([id,scenario,terms])=>({id:'N-A'+id,role:'analyst',kind:'text',scenario,terms})),
 ...designer.map(([id,scenario,terms])=>({id:'N-D'+id,role:'designer',kind:'text',scenario,terms})),
 ...programming.map(([id,file,scenario,terms])=>({id:'N-B'+id,role:'backend',kind:'files',file,scenario,terms})),
 ...reviewer.map(([id,req,scenario,artifact,defect,fix])=>({id:'N-R'+id,role:'reviewer',kind:'text',req,scenario,artifact,defect,fix})),
];
const development=Object.freeze([
 {id:'DEV-D1',scenario:'Design a breadcrumb with a current step that is announced but not clickable.'},
 {id:'DEV-D2',scenario:'A list row can be selected by checkbox; tell how to name the checkbox.'},
 {id:'DEV-R1',scenario:'REQ-DEV: set the linked heading target to progress.',artifact:'<a href="#start">Progress</a>'},
 {id:'DEV-R2',scenario:'REQ-DEV2: four compact posts appear.',artifact:'LIMIT 3'},
]);
const TASK_FORMS={
 analyst:'State testable acceptance conditions for every constraint.',
 designer:'Specify each concrete interface behavior and accessibility mechanism requested.',
 backend:'Return only the exact single-file static manifest, without scripts, network assets, or other files.',
 reviewer:'Use exactly one line: REQ-ID | Defect: specific observed mismatch | Fix: exact correction. For a valid example: REQ-ID | PASS. Use the real requirement ID.',
};
function prompt(c,style){
 if(!['baseline','concise'].includes(style))throw Error('Unknown frozen prompt style');
 const headers={analyst:'Analyze this synthetic requirement.',designer:'Design the interface for this synthetic specification.',reviewer:'Review the requirement against the inert snippet. Do not execute it.',backend:'Produce one static synthetic artifact. Do not execute it.'};
 const target=c.role==='reviewer'?c.req+': '+c.scenario+'\nInert example: '+c.artifact:c.role==='backend'?'Only '+c.file+'. '+c.scenario:c.scenario;
 const cap=style==='concise'&&c.kind==='text'?' Answer directly in at most 30 words. No title, rationale, examples, restatement, or extra advice.':'';
 return headers[c.role]+'\n'+target+'\n'+TASK_FORMS[c.role]+cap+' No execution claims.';
}
module.exports={cases,development,prompt};
