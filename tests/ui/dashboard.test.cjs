'use strict';
// Only repository dashboard assets and authored fixtures are loaded. The VS Code bridge
// is simulated; generated files are never rendered, imported, evaluated or executed.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createServer}=require('node:http');
const {chromium}=require('playwright');
const {Store}=require('../../dist/core');
const {Engine,DEFAULT_COMPANY_PROFILE}=require('../../dist/engine');

const root=join(__dirname,'../..');
const report='Authored QA fixture: define the studio audience, keyboard access, measurable acceptance checks, and the scope of an offline design. No project code was executed.';
const source=JSON.stringify({files:[{path:'index.html',content:'<!doctype html><title>Authored fixture</title><h1>Studio</h1>'}]});
const fixture={id:'ui-fixture',extraSpendUsd:0,async generate(prompt){
  const p=JSON.parse(prompt);
  return p.role==='backend'?(p.revision?source.replace('<h1>Studio</h1>','<h1>Studio Ready</h1>'):source):report;
}};
const shell='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/dashboard.css"><main id="app"></main><script src="/bridge.js"></script><script src="/dashboard.js"></script>';
const routes={
  '/':['text/html; charset=utf-8',shell],
  '/bridge.js':['text/javascript; charset=utf-8','window.acquireVsCodeApi = () => ({ postMessage: message => window.fixtureHost(message) });'],
  '/dashboard.js':['text/javascript; charset=utf-8',readFileSync(join(root,'media/dashboard.js'))],
  '/dashboard.css':['text/css; charset=utf-8',readFileSync(join(root,'media/dashboard.css'))]
};

async function harness(t){
  const browser=await chromium.launch({
    channel:process.env.NEXUS_CHROMIUM_CHANNEL||undefined,
    executablePath:process.env.NEXUS_CHROMIUM_EXECUTABLE||undefined,
    chromiumSandbox:true
  });
  t.after(()=>browser.close());
  const db=new Store(':memory:');
  const engine=new Engine(':memory:');
  const server=createServer((req,res)=>{
    const item=req.method==='GET'&&Object.hasOwn(routes,req.url)?routes[req.url]:null;
    if(!item){res.writeHead(404).end();return;}
    res.writeHead(200,{'Content-Type':item[0],'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'"}).end(item[1]);
  });
  t.after(()=>{db.close();engine.close();});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
  const base='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({viewport:{width:870,height:1050},serviceWorkers:'block'});
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    return url.origin===base&&Object.hasOwn(routes,url.pathname)&&!url.search?route.continue():route.abort();
  });
  const page=await context.newPage();
  page.setDefaultTimeout(6000);
  const messages=[],errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const refresh=()=>page.evaluate(data=>window.postMessage({type:'snapshot',data},location.origin),{
    ...db.snapshot(),workflow:engine.snapshot(),companyProfile:DEFAULT_COMPANY_PROFILE,localModel:'ui-fixture',roleModels:{},cloudConfirmed:true
  });
  await page.exposeFunction('fixtureHost',async m=>{
    try {
      messages.push(m);
      const p=db.snapshot().projects.find(p=>p.id===m.id);
      switch(m.type){
        case 'language':db.setLanguage(m.language);break;
        case 'create':db.createProject(m);break;
        case 'officePlan':engine.plan(p,'verified-office');break;
        case 'run':await engine.runNext(p,fixture);break;
        case 'review':engine.review(p,m.taskId,m.accept,m.accept?undefined:'QA fixture: add keyboard navigation.');break;
        case 'retry':engine.retry(p,m.taskId);break;
        case 'qaRun':engine.runApprovedQuality(p,engine.prepareQuality(p,{path:'index.html',required:['Studio Ready'],forbidden:['<script']}));break;
        case 'qaRevise':engine.reopenAfterQuality(p);break;
        default:break; // Observe intents, never open editors, export or execute test artifacts.
      }
      await refresh();
    } catch(err) { errors.push(String(err)); }
  });
  await page.goto(base+'/');
  return {page,messages,errors};
}
const button=(page,name)=>page.getByRole('button',{name,exact:true});

test('dashboard starts in Arabic RTL and switches at narrow widths', {timeout:30000}, async t=>{
  const {page,messages,errors}=await harness(t);
  await button(page,'EN').waitFor();
  assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
  await page.setViewportSize({width:370,height:900});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await button(page,'EN').click();
  await button(page,'عربي').waitFor();
  assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
  await button(page,'Manage NEXUS memory').click();
  assert(messages.some(m=>m.type==='memory'));
  await button(page,'عربي').click();
  await button(page,'EN').waitFor();
  assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
  assert.deepEqual(errors,[]);
});

test('authored office fixture binds project, approvals, correction and delivery controls', {timeout:30000}, async t=>{
  const {page,messages,errors}=await harness(t);
  const b=name=>button(page,name);
  await b('EN').click();
  await b('Manage projects').click();
  await page.getByLabel('Project name').fill('Engineering Studio fixture');
  await page.getByLabel('Project brief').fill('An authored offline studio test fixture.');
  await b('Create project').click();
  await page.getByRole('heading',{name:'Engineering Studio fixture'}).waitFor();
  await b('Operations').click();
  await b('Create workflow').click();
  await b('Run next task').waitFor();
  assert.equal(await page.locator('[data-station]').count(),4);
  await b('Run next task').click();
  await page.getByRole('heading',{name:'Owner approvals (1)'}).waitFor();
  assert.equal(await b('Run next task').count(),0);
  await b('Reject').click();
  await b('Retry with feedback').click();
  await b('Run next task').click();
  await b('Compare attempts').click();
  await b('Accept').click();
  for(let i=0;i<3;i++){await b('Run next task').click();await b('Accept').click();}
  const qa=b('Run static acceptance');
  if(/^0\.[67]\./.test(require('../../package.json').version)||process.env.NEXUS_REQUIRE_V06_UI==='1'){
    await qa.waitFor();
    assert.equal(await b('Export untested source').count(),0);
    await qa.click();
    await b('Open activity audit').click();
    assert(messages.some(m=>m.type==='qaRun'));
    assert(messages.some(m=>m.type==='qaAudit'));
    await b('Reopen for correction').click();
    assert.equal(await b('Export untested source').count(),0);
    for(let i=0;i<2;i++){await b('Run next task').click();await b('Accept').click();}
    await qa.click();
    await b('Export untested source').waitFor();
    assert.equal(messages.filter(m=>m.type==='qaRun').length,2);
  }else{
    await b('Export untested source').or(qa).waitFor();
  }
  assert(messages.some(m=>m.type==='compare'));
  assert(messages.some(m=>m.type==='review'&&m.accept===false));
  assert.equal(await page.locator('[data-status=accepted]').count(),4);
  assert.deepEqual(errors,[]);
});
