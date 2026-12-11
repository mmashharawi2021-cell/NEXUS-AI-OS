import * as vscode from 'vscode';
import { writeFile, open } from 'node:fs/promises';
import { ROLES, type Store } from './core';
import type { Engine } from './engine';
import { MEMORY_KINDS, type Scope } from './memory';

const labels:Record<Scope,string>={
  company:'Company / الشركة',department:'Department / القسم',employee:'Employee / الموظف',project:'Project / المشروع'
};
const eventTypes=new Set(['task.rejected','task.blocked','task.quality_blocked','quality.failed','task.accepted','quality.passed','project.exported']);
async function confidence(current?:string){
  const options=['low','medium','high'].map(value=>({label:value,description:value===current?'Current / الحالي':'',value}));
  return (await vscode.window.showQuickPick(options,{placeHolder:'Source confidence (owner assessment) / الثقة بالمصدر'}))?.value;
}
async function noteText(title='',body=''){
  const pickedTitle=await vscode.window.showInputBox({prompt:'Knowledge title / عنوان المعرفة',value:title,validateInput:s=>!s.trim()||s.length>120?'1–120 characters':null});
  if(pickedTitle===undefined)return;
  const pickedBody=await vscode.window.showInputBox({prompt:'Knowledge text. Do not include secrets. / نص المعرفة دون أسرار',value:body,validateInput:s=>!s.trim()||s.length>2800?'1–2800 characters':null});
  if(pickedBody===undefined)return;
  return {title:pickedTitle,body:pickedBody};
}

async function editGlossary(flow:Engine) {
  const options=[{label:'New terminology group / مجموعة مصطلحات جديدة',value:null},...flow.knowledge.glossaryList().map(v=>({label:v.term,description:v.status,detail:v.forms.join('، '),value:v}))];
  const chosen=await vscode.window.showQuickPick(options,{placeHolder:'Owner-reviewed terminology / قاموس يراجعه المالك'});
  if(!chosen)return;
  const entry=chosen.value;
  if(entry){
    const action=await vscode.window.showQuickPick(['Edit terms / تعديل',entry.status==='approved'?'Revoke approval / إيقاف':'Approve exact revision / اعتماد المراجعة']);
    if(!action)return;
    if(!action.startsWith('Edit')){
      const approve=entry.status!=='approved';
      const ok=await vscode.window.showWarningMessage(approve?'Approve terminology expansion?':'Revoke terminology expansion?',{modal:true,detail:entry.term+' ⇄ '+entry.forms.join(' / ')+' · revision '+entry.rev},'Confirm');
      if(ok==='Confirm'){if(approve)flow.knowledge.approveGlossary(entry.term,entry.rev);else flow.knowledge.revokeGlossary(entry.term,entry.rev);}return;
    }
  }
  const head=entry?.term??await vscode.window.showInputBox({prompt:'Canonical term / المصطلح المعتمد'});
  if(head===undefined)return;
  const forms=await vscode.window.showInputBox({prompt:'Alternative phrases separated by commas / صيغ بديلة مفصولة بفواصل',value:entry?.forms.join(', ')});
  if(forms===undefined)return;
  flow.knowledge.saveGlossary(head,forms.split(/[,،]/).map(x=>x.trim()).filter(Boolean),entry?.rev);
  void vscode.window.showInformationMessage('Saved pending; alternatives do not affect retrieval until approved.');
}
export async function openMemory(db:Store,flow:Engine):Promise<void>{
  if(!flow.knowledge.available)throw Error('SQLite FTS5 unavailable; memory remains disabled');
  const area=await vscode.window.showQuickPick([
    ...((Object.keys(labels) as Scope[]).map(value=>({label:labels[value],value}))),
    {label:'Review bilingual terminology / مراجعة قاموس المصطلحات',value:'glossary' as const},
    {label:'Back up local memory / نسخ الذاكرة احتياطيًا',value:'backup' as const},
    {label:'Restore into empty memory / استعادة إلى ذاكرة فارغة',value:'restore' as const}
  ],{placeHolder:'Choose memory scope or backup / اختر نطاقًا أو نسخة احتياطية'});
  if(!area)return;
  if(area.value==='glossary'){await editGlossary(flow);return;}
  if(area.value==='backup'){
    const ok=await vscode.window.showWarningMessage('Save all local memory, including drafts, to a private file?',{modal:true,detail:'This backup is not encrypted. Keep it private.'},'Choose file');
    if(ok!=='Choose file')return;
    const target=await vscode.window.showSaveDialog({defaultUri:vscode.Uri.file('nexus-memory-backup.json'),filters:{JSON:['json']}});
    if(target?.scheme==='file'){
      const snapshot=flow.knowledge.backup();
      await writeFile(target.fsPath,JSON.stringify(snapshot),{encoding:'utf8',flag:'wx',mode:0o600});
      void vscode.window.showInformationMessage('Memory backed up: '+snapshot.payload.notes.length+' notes.');
    }return;
  }
  if(area.value==='restore'){
    const files=await vscode.window.showOpenDialog({canSelectMany:false,canSelectFiles:true,canSelectFolders:false,filters:{JSON:['json']}});
    if(files?.[0]?.scheme!=='file')return;
    const ok=await vscode.window.showWarningMessage('Restore this backup into empty local memory?',{modal:true,detail:'No overwrite. Existing project, employee and department identities must already exist. Restored notes are pending and will not be sent to models without re-approval.'},'Verify and restore');
    if(ok!=='Verify and restore')return;
    const handle=await open(files[0].fsPath,'r');
    try{
      const stat=await handle.stat();if(!stat.isFile()||stat.size>10*1024*1024+1024)throw Error('Invalid or oversized backup file');
      const bytes=Buffer.alloc(stat.size);const read=await handle.read(bytes,0,bytes.length,0);
      if(read.bytesRead!==bytes.length||(await handle.stat()).size!==stat.size)throw Error('Backup changed while reading');
      let parsed:unknown;try{parsed=JSON.parse(bytes.toString('utf8'));}catch{throw Error('Backup is not valid JSON');}
      const n=flow.knowledge.restoreBackup(parsed);
      void vscode.window.showInformationMessage('Restored '+n+' notes pending re-approval.');
    }finally{await handle.close();}
    return;
  }
  const scope=area.value;
  const candidates=scope==='company'?[{label:'NEXUS Company',id:'company'}]:
    scope==='department'?[...new Set(ROLES.map(r=>r[1]))].map(id=>({label:id,id})):
    scope==='employee'?flow.employees().map(e=>({label:String(e.name),description:String(e.role),id:String(e.id)})):
    db.snapshot(1).projects.map(p=>({label:p.name,description:p.status,id:p.id}));
  if(!candidates.length){void vscode.window.showInformationMessage('No entries for this scope. Plan a team first to register employees.');return;}
  const selected=scope==='company'?candidates[0]:await vscode.window.showQuickPick(candidates,{placeHolder:labels[scope]});
  if(!selected)return;
  const {id}=selected;
  const options=[
    {label:'Browse or manage notes / عرض وإدارة السجلات',value:'browse'},
    {label:'Search approved knowledge / بحث في المعرفة المعتمدة',value:'search'},
    {label:'New pending note / إنشاء مسودة للمراجعة',value:'new'},
    {label:'Export approved scope / تصدير المعرفة المعتمدة في النطاق',value:'export'}
  ];
  if(scope==='project')options.push({label:'Capture lesson or artifact reference / توثيق درس أو مخرج',value:'stage'});
  const op=(await vscode.window.showQuickPick(options,{placeHolder:labels[scope]+': '+selected.label}))?.value;
  if(!op)return;
  if(op==='new'){
    const kind=await vscode.window.showQuickPick([...MEMORY_KINDS],{placeHolder:'Knowledge kind / نوع المعرفة'});
    if(!kind)return;const draft=await noteText();if(!draft)return;
    const reference=await vscode.window.showInputBox({prompt:'Source or reference / المصدر',value:'Owner note',validateInput:s=>!s.trim()||s.length>180?'1–180 characters':null});
    if(reference===undefined)return;const level=await confidence();if(!level)return;
    flow.knowledge.create({scope,scopeId:id,kind,...draft,source:'owner',reference,confidence:level});
    void vscode.window.showInformationMessage('Saved pending. Approve this revision before agents can retrieve it. / حُفظت للمراجعة.');
    return;
  }
  if(op==='stage'){
    const p=db.findProject(id);if(!p)throw Error('Project missing');
    const events=flow.auditLog(p.id).events.filter(e=>eventTypes.has(String(e.type))).map(e=>({label:'#'+String(e.seq)+' '+String(e.type),description:String(e.at),value:Number(e.seq)}));
    const event=await vscode.window.showQuickPick(events,{placeHolder:'Select a recorded event from this project / اختر حدثًا من هذا المشروع'});
    if(!event)return;const draft=await noteText();if(!draft)return;
    flow.stageWorkflowMemory(p,event.value,draft);
    void vscode.window.showInformationMessage('Saved as pending and low confidence in this project only. / حُفظت للمراجعة في هذا المشروع فقط.');
    return;
  }
  if(op==='export'){
    const yes=await vscode.window.showWarningMessage('Export approved knowledge from '+selected.label+' to a private local file?',{modal:true,detail:'Only this selected scope. The export may contain private project knowledge. Existing files will not be overwritten.'},'Choose local file');
    if(yes!=='Choose local file')return;
    const dest=await vscode.window.showSaveDialog({defaultUri:vscode.Uri.file('nexus-knowledge.json'),filters:{JSON:['json']}});
    if(!dest||dest.scheme!=='file')return;
    await writeFile(dest.fsPath,JSON.stringify(flow.knowledge.exportScope(scope,id),null,2),{encoding:'utf8',flag:'wx',mode:0o600});
    void vscode.window.showInformationMessage('Selected memory scope exported locally.');return;
  }
  const term=op==='search'?await vscode.window.showInputBox({prompt:'Words or phrase / كلمات البحث',validateInput:s=>!s.trim()||s.length>240?'1–240 characters':null}):'';
  if(term===undefined)return;
  const notes=flow.knowledge.list(scope,id,term);
  if(!notes.length){void vscode.window.showInformationMessage('No matching notes in this scope. / لا نتائج ضمن هذا النطاق.');return;}
  const picked=(await vscode.window.showQuickPick(notes.map(note=>({label:note.title,description:(flow.knowledge.replacement(note.id)?'superseded':note.status)+' · '+note.kind,detail:note.reference+' · '+note.sourceAt,value:note})),{placeHolder:'Choose a note / اختر سجلًا'}))?.value;
  if(!picked)return;
  const actions=[{label:'Inspect text and provenance / عرض النص والمصدر',value:'inspect'},
    {label:'Edit and require approval again / تعديل وإعادة المراجعة',value:'edit'},
    {label:'Delete this note / حذف هذا السجل',value:'remove'}];
  if(picked.status==='approved'&&!flow.knowledge.replacement(picked.id)&&['policy','decision','standard','requirement','change'].includes(picked.kind))actions.push({label:'Replace with a newer approved note / استبدال بقرار أحدث معتمد',value:'supersede'});
  if(picked.status==='pending')actions.unshift({label:'Approve this exact revision / اعتماد هذه المراجعة',value:'approve'});
  const action=(await vscode.window.showQuickPick(actions,{placeHolder:picked.title+' · rev '+picked.rev}))?.value;
  if(action==='inspect'){
    const doc=await vscode.workspace.openTextDocument({content:JSON.stringify({note:picked,history:flow.knowledge.auditMetadata(picked.id)},null,2),language:'plaintext'});
    await vscode.window.showTextDocument(doc,{preview:true});return;
  }
  if(action==='edit'){
    const draft=await noteText(picked.title,picked.body);if(!draft)return;const level=await confidence(picked.confidence);if(!level)return;
    flow.knowledge.edit(picked.id,picked.rev,{...draft,confidence:level});
    void vscode.window.showInformationMessage('Updated and removed from retrieval until a new approval.');return;
  }
  if(action==='approve'){
    const yes=await vscode.window.showWarningMessage('Approve this exact knowledge revision?',{modal:true,detail:
      'Scope: '+selected.label+'\nRevision: '+picked.rev+'\nSource: '+picked.reference+'\nConfidence: '+picked.confidence+'\n\n'+picked.title+'\n'+picked.body},'Approve revision');
    if(yes==='Approve revision')flow.knowledge.approve(picked.id,picked.rev);return;
  }
  if(action==='supersede'){
    const candidates=flow.knowledge.list(scope,id).filter(n=>n.id!==picked.id&&n.status==='approved'&&n.kind===picked.kind&&n.createdAt>=picked.createdAt&&!flow.knowledge.replacement(n.id));
    const next=(await vscode.window.showQuickPick(candidates.map(n=>({label:n.title,description:n.reference,value:n})),{placeHolder:'Newer approved replacement in the same scope / بديل معتمد في النطاق نفسه'}))?.value;
    if(!next)return;
    const ok=await vscode.window.showWarningMessage('Retire old note from retrieval?',{modal:true,detail:picked.title+' → '+next.title+'\nBoth remain in local history. The old note will not reactivate if the replacement is edited or deleted.'},'Supersede note');
    if(ok==='Supersede note')flow.knowledge.supersede(picked.id,picked.rev,next.id,next.rev);
  }
  if(action==='remove'){
    const yes=await vscode.window.showWarningMessage('Delete this knowledge note?',{modal:true,detail:selected.label+' / '+picked.title+' / revision '+picked.rev+'\nThis removes it from normal retrieval, not from existing backups.'},'Delete note');
    if(yes==='Delete note')flow.knowledge.remove(picked.id,picked.rev);
  }
}
