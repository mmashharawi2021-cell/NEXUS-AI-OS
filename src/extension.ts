import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { createEncryptedBackup,inspectBackupStaging,restoreEncryptedBackup } from './rc1-backup';
import { Store, ROLES, type Project } from './core';
import { scanInventory } from './inventory';
import { openMemory } from './memory-ui';
import { manageWorkforce } from './workforce-ui';
import { Engine, OllamaProvider, companyProfile, DEFAULT_COMPANY_PROFILE, type CompanyProfile } from './engine';
let store:Store|undefined;
let dashboard:Dashboard|undefined;
let engine:Engine|undefined;
export function activate(context:vscode.ExtensionContext){
  try {store=new Store(vscode.Uri.joinPath(context.globalStorageUri,'nexus.sqlite').fsPath);} catch(e){vscode.window.showErrorMessage(`NEXUS could not open local SQLite storage. Requires a compatible Node 22+ extension host. ${String(e)}`);return;}
  const db=store; try {engine=new Engine(vscode.Uri.joinPath(context.globalStorageUri,'workflow.sqlite').fsPath,id=>db.findProject(id));} catch(e){db.close();store=undefined;vscode.window.showErrorMessage(String(e));return;} const flow=engine; dashboard=new Dashboard(context,db,flow);
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('nexus.dashboard',dashboard),
    vscode.commands.registerCommand('nexus.configureLocal',async()=>{try{const current=context.globalState.get<string>('nexus.localModel','qwen2.5:3b');const name=await chooseLocalModel(current);if(!name)return;const yes=await vscode.window.showWarningMessage('أكد تعطيل سحابة Ollama (OLLAMA_NO_CLOUD=1) وإعادة تشغيل الخادم. / Confirm Ollama cloud is disabled and server restarted.',{modal:true},'Confirmed');if(yes!=='Confirmed')return;await context.globalState.update('nexus.localOnlyConfirmedV3',true);await context.globalState.update('nexus.localModel',name);dashboard?.refresh();}catch(e){vscode.window.showErrorMessage(String(e));}}),
    vscode.commands.registerCommand('nexus.configureRole',async()=>{try{const lang=db.settings().language;const role=await vscode.window.showQuickPick(ROLES.map(r=>({label:r[lang==='ar'?2:3],description:r[0],role:r[0]})),{placeHolder:'اختر تخصص الموظف / Select specialist'});if(!role)return;const mapping=context.globalState.get<Record<string,string>>('nexus.roleModels',{});const name=await chooseLocalModel(mapping[role.role]||context.globalState.get<string>('nexus.localModel',''),true);if(name===undefined)return;if(name==='')delete mapping[role.role];else mapping[role.role]=name;await context.globalState.update('nexus.roleModels',mapping);dashboard?.refresh();}catch(e){vscode.window.showErrorMessage(String(e));}}),
    vscode.commands.registerCommand('nexus.setup',async()=>{
      const pick=await vscode.window.showQuickPick([
        {label:'١. تثبيت وتشغيل Ollama محليًا / Install Ollama',value:'guide'},
        {label:'٢. اختيار النموذج المحلي / Choose local model',value:'nexus.configureLocal'},
        {label:'٣. اختيار نماذج الأدوار / Choose role models',value:'nexus.configureRole'},
        {label:'٤. تشخيص الإعداد / Diagnostics',value:'nexus.diagnostics'},
      ],{placeHolder:'ابدأ إعداد NEXUS / NEXUS setup'});
      if(!pick)return;
      if(pick.value!=='guide'){await vscode.commands.executeCommand(pick.value);return;}
      const doc=await vscode.workspace.openTextDocument({language:'markdown',content:[
        '# إعداد NEXUS محليًا / NEXUS local setup',
        '1. نزّل Ollama من https://ollama.com/download وثبّته. فعّل OLLAMA_NO_CLOUD=1 في بيئة الخادم ثم أعد تشغيله.',
        '2. ثبّت نموذجًا محليًا حسب مواردك. نتيجة الاختبار ليست موافقة تشغيل لفريق كامل.',
        '3. من لوحة NEXUS اختر إعداد Ollama، ثم اختر نموذجًا مثبّتًا وأكد شخصيًا تعطيل السحابة.',
        '4. افتح التشخيص عند تعذر الاتصال. عنوان الاتصال المعتمد هو 127.0.0.1:11434 فقط.',
        'لا ينفّذ NEXUS كود المشاريع ولا يفتح التكاملات تلقائيًا. / No generated code runs; integrations remain off.',
      ].join('\n')});
      await vscode.window.showTextDocument(doc,{preview:true});
    }),
    vscode.commands.registerCommand('nexus.diagnostics',async()=>{
      let service='No usable response at 127.0.0.1:11434';
      try{const r=await fetch('http://127.0.0.1:11434/api/version',{redirect:'error',signal:AbortSignal.timeout(3500)});
        service=r.ok?'Local endpoint responded; this does not prove cloud is disabled':'Local endpoint returned HTTP '+r.status;
      }catch{}
      let staging:ReturnType<typeof inspectBackupStaging>|{status:string};
      try{staging=inspectBackupStaging(context.globalStorageUri.fsPath);}catch{staging={status:'not available; verify the private storage directory'};}
      const doc=await vscode.workspace.openTextDocument({language:'plaintext',content:JSON.stringify({
        localOllama:service,backupStaging:staging,backupStagingNote:'Counts are read-only and may include an active operation. No files were changed.',cloudDisabledConfirmation:context.globalState.get<boolean>('nexus.localOnlyConfirmedV3',false),
        localModel:context.globalState.get<string>('nexus.localModel','')||'Not selected',
        generatedCodeExecution:'blocked',integrations:'disabled',recentResourceObservations:flow.operations.usage(),
        tasks:flow.diagnosticTaskCounts(),
      },null,2)});
      await vscode.window.showTextDocument(doc,{preview:true});
    }),
    vscode.commands.registerCommand('nexus.encryptedBackup',async()=>{
      try{
        const dest=await vscode.window.showSaveDialog({defaultUri:vscode.Uri.file('NEXUS.nexusbak'),filters:{'NEXUS encrypted backup':['nexusbak']}});if(!dest||dest.scheme!=='file')return;
        const password=await vscode.window.showInputBox({prompt:'عبارة مرور النسخة الاحتياطية / Backup passphrase (14+ characters)',password:true});if(password===undefined)return;
        const confirm=await vscode.window.showInputBox({prompt:'أعد كتابة عبارة المرور / Repeat backup passphrase',password:true});if(confirm===undefined)return;
        if(confirm!==password)throw Error('Passphrases do not match');
        const choice=await vscode.window.showWarningMessage('Export both databases and non-secret settings? Project content remains in the encrypted package.',{modal:true},'Create encrypted backup');if(choice!=='Create encrypted backup')return;
        await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:'NEXUS: encrypted backup'},()=>createEncryptedBackup({root:context.globalStorageUri.fsPath,destination:dest.fsPath,password,settings:{
          localModel:context.globalState.get<string>('nexus.localModel',''),
          roleModels:context.globalState.get<Record<string,string>>('nexus.roleModels',{}),
          companyProfile:companyProfile(context.globalState.get<CompanyProfile>('nexus.companyProfile',DEFAULT_COMPANY_PROFILE)),
        }}));
        void vscode.window.showInformationMessage('NEXUS: encrypted backup saved.');
      }catch(e){void vscode.window.showErrorMessage('NEXUS backup: '+(e instanceof Error?e.message:'failed'));}
    }),
    vscode.commands.registerCommand('nexus.stageRestore',async()=>{
      try{
        const src=(await vscode.window.showOpenDialog({canSelectMany:false,canSelectFiles:true,canSelectFolders:false,filters:{'NEXUS encrypted backup':['nexusbak']}}))?.[0];if(!src||src.scheme!=='file')return;
        const dest=(await vscode.window.showOpenDialog({canSelectMany:false,canSelectFiles:false,canSelectFolders:true,openLabel:'Select private parent folder'}))?.[0];if(!dest||dest.scheme!=='file')return;
        const yes=await vscode.window.showWarningMessage('This creates an isolated, UNENCRYPTED local copy. Choose a private local disk directory (owner-only 0700 on Linux/macOS; check ACL on Windows). Live data will not be replaced and jobs will not start.',{modal:true},'Stage isolated copy');if(yes!=='Stage isolated copy')return;
        const password=await vscode.window.showInputBox({prompt:'عبارة مرور النسخة الاحتياطية / Backup passphrase',password:true});if(password===undefined)return;
        const result=await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:'NEXUS: verifying isolated restore'},async()=>restoreEncryptedBackup({source:src.fsPath,destinationParent:dest.fsPath,password}));
        void vscode.window.showInformationMessage('NEXUS: verified isolated restore at '+result.folder);
      }catch(e){void vscode.window.showErrorMessage('NEXUS restore: '+(e instanceof Error?e.message:'failed'));}
    }),
    vscode.commands.registerCommand('nexus.reviewIntegrations',async()=>{
      try{
        const item=(await vscode.window.showQuickPick(flow.operations.registry().map(value=>({label:value.id,description:value.reviewedAt?'Reviewed · disabled':'Disabled',detail:value.permit,value})),{placeHolder:'Integration catalog (no transport) / سجل التكاملات المعطلة'}))?.value;
        if(!item)return;
        const reviewed=!item.reviewedAt;
        const approval=await vscode.window.showWarningMessage(reviewed?'Record a desk review?':'Revoke desk review?',{modal:true,detail:item.id+' stays disabled. No credentials or network connection will be used. Denied: '+item.denied.join(', ')},'Record decision');
        if(approval==='Record decision')flow.operations.review(item.id,item.revision,reviewed);
      }catch(e){void vscode.window.showErrorMessage(e instanceof Error?e.message:'Integration review failed');}
    }),
    vscode.commands.registerCommand('nexus.operationalReport',async()=>{
      const doc=await vscode.workspace.openTextDocument({language:'plaintext',content:JSON.stringify({usage:flow.operations.usage(),integrations:flow.operations.registry(),reviewAudit:flow.operations.toolAudit()},null,2)});
      await vscode.window.showTextDocument(doc,{preview:true});
    }),
    vscode.commands.registerCommand('nexus.manageWorkforce',async()=>{try{await manageWorkforce(db,flow,()=>context.globalState.get<boolean>('nexus.localOnlyConfirmedV3',false));dashboard?.refresh();}catch(e){void vscode.window.showErrorMessage(e instanceof Error?e.message:'Workforce operation failed');}}),
    vscode.commands.registerCommand('nexus.manageMemory',async()=>{try{await openMemory(db,flow);}catch(e){void vscode.window.showErrorMessage(e instanceof Error?e.message:'Knowledge operation failed');}}),
    vscode.commands.registerCommand('nexus.stop',()=>{flow.cancel();}),
    vscode.commands.registerCommand('nexus.open',()=>vscode.commands.executeCommand('nexus.dashboard.focus')),
    vscode.commands.registerCommand('nexus.createProject',async()=>{
      const name=await vscode.window.showInputBox({prompt:'Project name / اسم المشروع',validateInput:s=>!s.trim()||s.trim().length>100?'1–100 characters':null});if(name===undefined)return;
      const brief=await vscode.window.showInputBox({prompt:'Project brief / وصف المشروع',validateInput:s=>!s.trim()||s.trim().length>8000?'1–8000 characters':null});if(brief===undefined)return;
      const autonomy=await vscode.window.showQuickPick(['1','2','3','4','5'],{placeHolder:'Desired autonomy level (metadata only in this preview)'});if(!autonomy)return;
      try{db.createProject({name,brief,autonomy:Number(autonomy)});dashboard?.refresh();vscode.window.showInformationMessage('NEXUS: Project created.');}catch(e){vscode.window.showErrorMessage(String(e));}
    }),vscode.commands.registerCommand('nexus.exportSnapshot',async()=>{
      const dest=await vscode.window.showSaveDialog({defaultUri:vscode.Uri.file('nexus-snapshot.json'),filters:{JSON:['json']},saveLabel:'Export local project metadata'});if(!dest)return;
      try{const snapshot=db.snapshot(10000);await vscode.workspace.fs.writeFile(dest,Buffer.from(JSON.stringify(snapshot,null,2),'utf8'));vscode.window.showInformationMessage(`NEXUS snapshot exported (${snapshot.events.length}/${snapshot.eventCount} events). Contains project metadata.`);}catch(e){vscode.window.showErrorMessage(String(e));}
    }));
  return Object.freeze({readiness:()=>Object.freeze({dashboardResolved:dashboard?.isResolved()===true})});
}
async function chooseLocalModel(current:string,allowDefault=false):Promise<string|undefined>{
  const response=await fetch('http://127.0.0.1:11434/api/tags',{redirect:'error',signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error('Ollama model list unavailable');const data=await response.json();if(!Array.isArray(data.models))throw Error('Invalid local model list');
  const names:string[]=[];for(const item of data.models){const name=item?.name;if(typeof name!=='string')continue;try{new OllamaProvider(name);if(!names.includes(name))names.push(name);}catch{}}
  if(!names.length)throw Error('No installed local model found');const options=names.map(name=>({label:name,description:name===current?'Current / الحالي':'',value:name}));if(allowDefault)options.unshift({label:'Use default / استخدام الافتراضي',description:'',value:''});const selected=await vscode.window.showQuickPick(options,{placeHolder:'Select an installed model / اختر نموذجًا مثبتًا'});return selected?.value;
}
export function deactivate(){engine?.cancel();store?.close();store=undefined;dashboard=undefined;}
class Dashboard implements vscode.WebviewViewProvider {
  private view?:vscode.WebviewView;
  isResolved(){return !!this.view;}
  constructor(private context:vscode.ExtensionContext,private db:Store,private flow:Engine){}
  private profile(){return this.context.globalState.get<CompanyProfile>('nexus.companyProfile',DEFAULT_COMPANY_PROFILE);}
  private project(id:unknown):Project{const p=this.db.snapshot(1).projects.find(p=>p.id===id);if(!p)throw Error("Project not found");return p;}
  resolveWebviewView(view:vscode.WebviewView){this.view=view;
    const root=vscode.Uri.joinPath(this.context.extensionUri,'media');
    view.webview.options={enableScripts:true,localResourceRoots:[root]};
    const nonce=randomBytes(18).toString('base64');const src=view.webview.asWebviewUri(vscode.Uri.joinPath(root,'dashboard.js'));const css=view.webview.asWebviewUri(vscode.Uri.joinPath(root,'dashboard.css'));
    view.webview.html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${view.webview.cspSource}; script-src 'nonce-${nonce}';"><link rel="stylesheet" href="${css}"></head><body><main id="app" aria-live="polite">NEXUS AI OS</main><script nonce="${nonce}" src="${src}"></script></body></html>`;
    const listener=view.webview.onDidReceiveMessage(async (msg:unknown)=>{
      try{if(!msg||typeof msg!=='object'||Array.isArray(msg))throw new Error('Invalid message');const m=msg as Record<string,unknown>;
        switch(m.type){case 'ready':break;case 'create':this.db.createProject({name:m.name,brief:m.brief,autonomy:m.autonomy});break;case 'language':this.db.setLanguage(m.language);break;case 'status':if(m.status==='archived'){if(this.flow.tasks(this.project(m.id).id).some(t=>t.status==='running'))throw Error('Stop active task before archiving');const yes=await vscode.window.showWarningMessage('Archive this project? Metadata is retained.',{modal:true},'Archive');if(yes!=='Archive')break;}this.db.changeStatus(m.id,m.status);break;case 'export':await vscode.commands.executeCommand('nexus.exportSnapshot');break;
        case 'configure':await vscode.commands.executeCommand('nexus.configureLocal');break;
        case 'configureRole':await vscode.commands.executeCommand('nexus.configureRole');break;
        case 'importInventory':{const folders=(vscode.workspace.workspaceFolders||[]).filter(f=>f.uri.scheme==='file');if(!folders.length)throw Error('Open a local workspace first');const folder=folders.length===1?folders[0]:await vscode.window.showQuickPick(folders.map(f=>({label:f.name,description:f.uri.fsPath,folder:f}))).then(x=>x?.folder);if(!folder)break;
          const inventory=scanInventory(folder.uri.fsPath);const doc=await vscode.workspace.openTextDocument({content:JSON.stringify(inventory,null,2),language:'json'});await vscode.window.showTextDocument(doc,{preview:true});const yes=await vscode.window.showWarningMessage('Import this filename/size inventory only? No source contents are read or modified. Review filenames before sending them to local Ollama.',{modal:true},'Import inventory');if(yes!=='Import inventory')break;
          const brief=await vscode.window.showInputBox({prompt:'هدف التحليل (قراءة فقط) / Read-only analysis goal',value:'Assess project structure, identify areas requiring later code inspection, and propose a verification plan.',validateInput:s=>!s.trim()||s.length>8000?'1–8000 characters':null});if(brief===undefined)break;const p=this.db.createProject({name:('Audit: '+folder.name).slice(0,100),brief,autonomy:1});this.flow.attachInventory(p,inventory);this.flow.plan(p);break;}
        case 'auditReport':{const report=this.flow.auditReport(this.project(m.id));const doc=await vscode.workspace.openTextDocument({content:report,language:'markdown'});await vscode.window.showTextDocument(doc,{preview:true});break;}
        case 'history':{if(typeof m.taskId!=='string')throw Error('Invalid task');const rows=this.flow.history(this.project(m.id).id,m.taskId);const doc=await vscode.workspace.openTextDocument({content:JSON.stringify(rows,null,2),language:'json'});await vscode.window.showTextDocument(doc,{preview:true});break;}
        case 'companyProfile':await this.context.globalState.update('nexus.companyProfile',companyProfile(m.profile??m));break;
        case 'integrations':await vscode.commands.executeCommand('nexus.reviewIntegrations');break;
        case 'setup':await vscode.commands.executeCommand('nexus.setup');break;
        case 'diagnostics':await vscode.commands.executeCommand('nexus.diagnostics');break;
        case 'backup':await vscode.commands.executeCommand('nexus.encryptedBackup');break;
        case 'restore':await vscode.commands.executeCommand('nexus.stageRestore');break;
        case 'operationsReport':await vscode.commands.executeCommand('nexus.operationalReport');break;
        case 'workforceManage':await vscode.commands.executeCommand('nexus.manageWorkforce');break;
        case 'memory':await vscode.commands.executeCommand('nexus.manageMemory');break;
        case 'officePlan':this.flow.plan(this.project(m.id),'verified-office');break;
        case 'plan':this.flow.plan(this.project(m.id),'verified-office');break;
        case 'compare':{const p=this.project(m.id);if(typeof m.taskId!=='string')throw Error('Invalid task');const t=this.flow.tasks(p.id).find(r=>r.id===m.taskId);const prev=this.flow.history(p.id,m.taskId).find(r=>typeof r.output==='string'&&Number(r.attempt)<(t?.attempts??0));if(!t?.output||typeof prev?.output!=='string')throw Error('Two completed attempts are required');const language=t.kind==='files'?'json':'markdown';const a=await vscode.workspace.openTextDocument({content:prev.output,language});const b=await vscode.workspace.openTextDocument({content:t.output,language});await vscode.commands.executeCommand('vscode.diff',a.uri,b.uri,'NEXUS: Previous attempt ↔ Current attempt',{preview:true});break;}
        case 'runAuto':case 'run':{const p=this.project(m.id);const next=this.flow.tasks(p.id).find(t=>t.status!=='accepted');const models=this.context.globalState.get<Record<string,string>>('nexus.roleModels',{});const model=(next&&this.flow.workforce.assigned(next.id)?.model)||(next&&models[next.role])||this.context.globalState.get<string>('nexus.localModel');if(!model||/cloud/i.test(model)||!this.context.globalState.get<boolean>('nexus.localOnlyConfirmedV3',false))throw Error('Configure Ollama and confirm cloud is disabled / اضبط Ollama وأكد تعطيل السحابة أولًا');const auto=m.type==='runAuto';const yes=await vscode.window.showWarningMessage(auto?'Run locally and automatically correct structural failures up to the remaining 3-attempt limit? Human approval remains required.':'Send the project brief, correction notes, company profile, inventory if present, and accepted artifacts to local Ollama? Review generated files before execution.',{modal:true},'Run local task');if(yes!=='Run local task')break;const provider=new OllamaProvider(model);const run=auto?this.flow.runWithCorrection(p,provider,this.db.settings().language,()=>this.refresh(),this.profile()):this.flow.runNext(p,provider,this.db.settings().language,this.profile());this.refresh();await run;break;}
        case 'recover':{const p=this.project(m.id);if(!this.flow.recoverInterrupted(p.id))throw Error('The task is still active or its recovery timeout has not elapsed. / المهمة نشطة أو لم تنتهِ مهلة الاستعادة.');break;}
        case 'stop':this.flow.cancel();break;
        case 'inspect':{const t=this.flow.tasks(this.project(m.id).id).find(t=>t.id===m.taskId);if(!t?.output)throw Error('No output available');const doc=await vscode.workspace.openTextDocument({content:t.output,language:t.kind==='files'?'json':'markdown'});await vscode.window.showTextDocument(doc,{preview:true});break;}
        case 'review':{const p=this.project(m.id);if(typeof m.taskId!=='string'||typeof m.accept!=='boolean')throw Error('Invalid review');if(m.accept){const yes=await vscode.window.showWarningMessage('Accept this artifact? This is not evidence of executed tests.',{modal:true},'Accept');if(yes==='Accept')this.flow.review(p,m.taskId,true);}else{const reason=await vscode.window.showInputBox({prompt:'سبب الرفض والتصحيحات المطلوبة / Required corrections',validateInput:s=>s.trim().length<3||s.length>2000?'3–2000 characters':null});if(reason!==undefined)this.flow.review(p,m.taskId,false,reason);}break;}
        case 'retry':{if(typeof m.taskId!=='string')throw Error('Invalid task');const p=this.project(m.id);const t=this.flow.tasks(p.id).find(t=>t.id===m.taskId);if(!t)throw Error('Task not found');const reason=await vscode.window.showInputBox({prompt:'ملاحظات التصحيح (يمكن تعديلها) / Correction feedback',value:t.feedback||'',validateInput:s=>s.length>2000||(t.error==='Rejected by owner'&&s.trim().length<3)?'3–2000 characters required for rejected output':null});if(reason!==undefined)this.flow.retry(p,m.taskId,reason);break;}
        case 'qaRun':{
          const p=this.project(m.id);
          const path=await vscode.window.showInputBox({prompt:'Exact relative file path / مسار الملف النسبي الدقيق',value:'index.html',validateInput:s=>!s.trim()||s.length>180?'1–180 characters':null});if(path===undefined)break;
          const required=await vscode.window.showInputBox({prompt:'Required literal text / عبارة يجب وجودها في الملف',validateInput:s=>!s.trim()||s.length>160?'1–160 characters':null});if(required===undefined)break;
          const forbidden=await vscode.window.showInputBox({prompt:'Optional forbidden literal / عبارة ممنوعة (اختياري)',validateInput:s=>s.length>160?'0–160 characters':null});if(forbidden===undefined)break;
          const prepared=this.flow.prepareQuality(p,{path:path.trim(),required:[required],forbidden:forbidden.trim()?[forbidden]:[]});
          const detail='Project: '+p.name+'\nPath: '+prepared.plan.path+'\nRequired: '+prepared.plan.required.join(', ')+'\nForbidden: '+prepared.plan.forbidden.join(', ')+'\nRevision and plan: '+prepared.digest+'\nReads the draft as text only. Runtime execution is blocked.';
          const yes=await vscode.window.showWarningMessage('Authorize this specific static check? / اعتماد هذا الفحص الثابت فقط؟',{modal:true,detail},'Run static check');
          if(yes!=='Run static check')break;
          const result=this.flow.runApprovedQuality(this.project(m.id),prepared);
          vscode.window.showInformationMessage('NEXUS: static check '+result.status+'. No generated code ran.');
          break;
        }
        case 'qaRevise':{
          const p=this.project(m.id);
          const yes=await vscode.window.showWarningMessage('Reopen implementation and review using the failed owner criteria? This queues tasks but does not run them.',{modal:true},'Reopen for correction');
          if(yes==='Reopen for correction')this.flow.reopenAfterQuality(this.project(p.id));
          break;
        }
        case 'qaAudit':{
          const p=this.project(m.id);
          const doc=await vscode.workspace.openTextDocument({content:JSON.stringify(this.flow.auditLog(p.id),null,2),language:'json'});
          await vscode.window.showTextDocument(doc,{preview:true});break;
        }
        case 'exportProject':{const p=this.project(m.id);const yes=await vscode.window.showWarningMessage('Export generated source files into a NEW directory? The runtime remains untested. Files will not be executed.',{modal:true},'Export untested files');if(!yes)break;const dest=await vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,openLabel:'Choose parent folder'});if(dest?.[0]?.scheme==='file'){const folder=this.flow.exportProject(p,dest[0].fsPath);vscode.window.showInformationMessage('NEXUS exported: '+folder);}break;}default:throw new Error('Unsupported message');}this.refresh();
      }catch(e){this.refresh();void view.webview.postMessage({type:'error',message:e instanceof Error?e.message:'Operation failed'});}
    });view.onDidDispose(()=>{listener.dispose();if(this.view===view)this.view=undefined;});
  }
  refresh(){if(this.view)void this.view.webview.postMessage({type:'snapshot',data:{...this.db.snapshot(),workflow:this.flow.snapshot(),companyProfile:this.profile(),localModel:this.context.globalState.get<string>('nexus.localModel',''),roleModels:this.context.globalState.get<Record<string,string>>('nexus.roleModels',{}),cloudConfirmed:this.context.globalState.get<boolean>('nexus.localOnlyConfirmedV3',false)}});}
}
