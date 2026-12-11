import * as vscode from 'vscode';
import type { Store } from './core';
import { Engine, OllamaProvider } from './engine';
import { HIRE_ROLES } from './workforce';

const ask=(prompt:string,value='')=>vscode.window.showInputBox({prompt,value,validateInput:s=>!s.trim()||s.length>120?'1–120 characters':null});
const yes=async (message:string,detail:string,action:string)=>(await vscode.window.showWarningMessage(message,{modal:true,detail},action))===action;
const parseSkills=(text:string)=>text.split(',').map(x=>x.trim()).filter(Boolean);
const str=(v:unknown)=>String(v??'');

export async function manageWorkforce(db:Store,flow:Engine,localModelAllowed:()=>boolean){
 const w=flow.workforce,s=w.snapshot();
 const actions=[
  ['Department: create / إنشاء قسم','create-dept'],['Department: rename or archive / تعديل أو أرشفة قسم','edit-dept'],
  ['Manager permission / تعيين مدير وصلاحية الاقتراح','manager'],['Employee profile / ملف موظف ونقله أو أرشفته','staff'],
  ['Create temporary project team / إنشاء فريق مؤقت','create-team'],['Assign verified team by role / توزيع المهام','assign'],
  ['Archive project team / أرشفة فريق','archive-team'],['Manager proposal (local owner session) / اقتراح توظيف','propose'],
  ['Run local role probe / اختبار كفاءة محلي','probe'],['Review hiring request / مراجعة طلب توظيف','approve'],
  ['Close stale interrupted probe / إغلاق اختبار منقطع','recover'],['Inspect organization audit / عرض سجل الهيكل','audit']
 ];
 const picked=await vscode.window.showQuickPick(actions.map(([label,value])=>({label,value})),{placeHolder:'NEXUS workforce / إدارة الفريق'});
 if(!picked)return;
 const dept=()=>vscode.window.showQuickPick(s.departments.filter(x=>x.status==='active').map(x=>({label:str(x.name),value:str(x.id)})),{placeHolder:'Department / القسم'});
 const project=()=>vscode.window.showQuickPick(db.snapshot(1).projects.filter(p=>p.status!=='archived').map(p=>({label:p.name,value:p.id})),{placeHolder:'Project / المشروع'});
 const team=()=>vscode.window.showQuickPick(s.teams.filter(t=>t.status==='active').map(t=>({label:str(t.name),description:str(t.project_id),value:str(t.id)})),{placeHolder:'Active team / الفريق'});
 const staff=(filter:(x:typeof s.staff[number])=>boolean)=>vscode.window.showQuickPick(s.staff.filter(x=>x.status==='active'&&filter(x)).map(x=>({label:str(x.name),description:str(x.role)+' · '+str(x.dept),value:str(x.id)})),{placeHolder:'Employee / الموظف'});
 const openRequest=(permitted:string[])=>vscode.window.showQuickPick(s.requests.filter(r=>permitted.includes(str(r.status))).map(r=>({label:str(r.name)+' / '+str(r.role),description:str(r.status)+' · '+str(r.model),detail:str(r.probe).slice(0,500),value:r})),{placeHolder:'Hiring request / طلب التوظيف'});
 switch(picked.value){
  case 'create-dept':{const n=await ask('Department name / اسم القسم');if(n!==undefined)w.createDepartment(n);break;}
  case 'edit-dept':{
   const d=await dept();if(!d)break;
   const action=await vscode.window.showQuickPick(['Rename','Archive'],{placeHolder:'Department action / إجراء القسم'});
   if(action==='Rename'){const n=await ask('New name / الاسم الجديد',d.label);if(n!==undefined)w.renameDepartment(d.value,n);}
   if(action==='Archive'&&await yes('Archive this department?',d.label+' / This cannot have active employees.','Archive department'))w.archiveDepartment(d.value);
   break;
  }
  case 'manager':{
   const d=await dept();if(!d)break;
   const m=await vscode.window.showQuickPick([{label:'Remove manager and revoke proposal permission',value:''},...s.staff.filter(x=>x.status==='active'&&x.dept===d.value).map(x=>({label:str(x.name),value:str(x.id)}))],{placeHolder:'Manager from this department / مدير من نفس القسم'});
   if(!m)break;
   const permission=m.value?await vscode.window.showQuickPick(['May propose hires only','No proposal permission']):'No proposal permission';
   if(permission===undefined)break;
   if(await yes('Change manager permission?',d.label+' / '+m.label+' / '+permission+'\nNo right to approve hires, execute code or change policy.','Confirm manager permission'))w.setManager(d.value,m.value||null,permission==='May propose hires only');
   break;
  }
  case 'staff':{
   const p=await staff(()=>true);if(!p)break;
   const action=await vscode.window.showQuickPick(['Edit profile','Transfer to department','Archive employee'],{placeHolder:'Local owner action / إجراء المالك'});
   const data=w.staff(p.value);if(!data)break;
   if(action==='Edit profile'){
    const n=await ask('Name / الاسم',data.name);if(n===undefined)break;
    const skills=await vscode.window.showInputBox({prompt:'Skills (commas) / مهارات مفصولة بفواصل',value:JSON.parse(data.skills).join(', ')});
    if(skills!==undefined)w.editStaff(p.value,n,parseSkills(skills));
   }
   if(action==='Transfer to department'){
    const d=await dept();if(d&&await yes('Change employee’s department and memory scope?',p.label+' / '+d.label,'Approve move'))w.moveStaff(p.value,d.value);
   }
   if(action==='Archive employee'&&await yes('Archive this employee?',p.label+' / Keeps past evidence and does not execute jobs.','Archive employee'))w.archiveStaff(p.value);
   break;
  }
  case 'create-team':{
   const p=await project();if(!p)break;const n=await ask('Temporary team name / اسم الفريق المؤقت');if(n===undefined)break;
   const members=await vscode.window.showQuickPick(s.staff.filter(x=>x.status==='active').map(x=>({label:str(x.name),description:str(x.role)+(x.evidence?' / verified':' / legacy'),value:str(x.id)})),{canPickMany:true,placeHolder:'1–6 employees / الموظفون'});
   if(members)w.makeTeam(p.value,n,members.map(x=>x.value));break;
  }
  case 'assign':{
   const t=await team();if(t&&await yes('Lock verified role assignments for untouched tasks?',t.label+' / Only candidates with a passing role-model test can be selected.','Assign team'))w.assignByFit(t.value);break;
  }
  case 'archive-team':{
   const t=await team();if(t&&await yes('Archive temporary team?',t.label+' / History is retained.','Archive team'))w.archiveTeam(t.value);break;
  }
  case 'propose':{
   const m=await staff(x=>s.departments.some(d=>d.id===x.dept&&d.manager_id===x.id&&d.can_propose===1));if(!m)break;
   const p=await project();if(!p)break;const role=await vscode.window.showQuickPick([...HIRE_ROLES]);if(!role)break;
   const label=await ask('Proposed employee name / اسم الموظف المقترح');if(label===undefined)break;
   const model=await ask('Installed Ollama model / النموذج المحلي المثبت');if(model===undefined)break;
   const skills=await vscode.window.showInputBox({prompt:'Skills (optional, commas) / مهارات اختيارية'});if(skills===undefined)break;
   w.propose(m.value,p.value,{name:label,role,model,skills:parseSkills(skills)});break;
  }
  case 'probe':{
   const r=await openRequest(['pending','tested_fail']);if(!r)break;
   if(!localModelAllowed())throw Error('Configure Ollama and confirm cloud is disabled first');
   if(!await yes('Run one local role proficiency test?',r.label+' / '+str(r.value.model)+' / Synthetic data only; no generated code executed.','Run local probe'))break;
   const result=await flow.runHiringProbe(str(r.value.id),new OllamaProvider(str(r.value.model)));
   void vscode.window.showInformationMessage('NEXUS proficiency: '+result.status);break;
  }
  case 'approve':{
   const r=await openRequest(['pending','tested_pass','tested_fail']);if(!r)break;
   const decision=await vscode.window.showQuickPick(r.value.status==='tested_pass'?['Approve hire','Reject request']:['Reject request']);
   if(decision!==undefined&&await yes('Record owner decision?',r.label+' / '+decision,'Confirm hiring decision'))w.reviewHire(str(r.value.id),Number(r.value.rev),decision==='Approve hire');
   break;
  }
  case 'recover':{
   const r=await openRequest(['testing']);if(r&&await yes('Mark this interrupted probe closed?',r.label+' / No new model request is sent.','Close stale probe'))w.recoverProbe(str(r.value.id));break;
  }
  case 'audit':{
   const d=await vscode.workspace.openTextDocument({content:JSON.stringify(s.audit,null,2),language:'plaintext'});await vscode.window.showTextDocument(d,{preview:true});break;
  }
 }
}
