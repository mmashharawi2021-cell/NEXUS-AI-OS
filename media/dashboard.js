(()=>{'use strict';const api=acquireVsCodeApi(),app=document.getElementById('app');let state=null,tab='operations',error='';let draft={name:'',brief:'',autonomy:3};
const dict={ar:{sub:'مركز إدارة الشركة الذكية',foundation:'نسخة محلية تجريبية · مراجعة بشرية لكل مخرج',companies:'الشركات',roles:'قوالب الأدوار',projects:'المشاريع',events:'السجل',budget:'الإنفاق الإضافي',new:'مشروع جديد',name:'اسم المشروع',brief:'وصف المشروع',level:'الاستقلالية المطلوبة (إعداد فقط)',create:'إنشاء المشروع',export:'تصدير البيانات',empty:'لا توجد مشاريع بعد',draft:'مسودة',planned:'مخطط',archived:'مؤرشف',plan:'وضع علامة: مخطط',archive:'أرشفة',rolesNote:'قوالب وظيفية، ليست وكلاء عاملين.',eventsNote:'آخر الأحداث المحلية المسجلة.'},en:{sub:'AI company control center',foundation:'Local preview · owner review required for every output',companies:'Companies',roles:'Role templates',projects:'Projects',events:'Activity',budget:'Additional spend',new:'New project',name:'Project name',brief:'Project brief',level:'Desired autonomy (metadata only)',create:'Create project',export:'Export snapshot',empty:'No projects yet',draft:'Draft',planned:'Planned',archived:'Archived',plan:'Mark planned',archive:'Archive',rolesNote:'Role templates, not running agents.',eventsNote:'Recent local events.'}};
const titlesAr={'Research and alternatives':'البحث ومقارنة البدائل','Requirements and acceptance criteria':'تحليل المتطلبات ومعايير القبول','Architecture and interfaces':'المعمارية والواجهات البرمجية','User experience and design':'تجربة المستخدم والتصميم','Implementation: complete coherent project files':'تنفيذ ملفات المشروع','Independent code review and QA plan':'مراجعة الكود وخطة الجودة','Independent delivery and security review':'التدقيق المستقل للتسليم والأمان','Inventory architecture assessment':'تقييم بنية المشروع من الجرد','Inventory review and verification plan':'مراجعة الجرد وخطة التحقق'};
const statusesAr={queued:'في الانتظار',running:'قيد التنفيذ',review:'بانتظار المراجعة',accepted:'معتمدة',blocked:'متوقفة'};
function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
function button(text,fn,cls){const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;}
function post(type,extra={}){api.postMessage({type,...extra});}
const opsText={
 ar:{operations:'العمليات',selected:'مشروع العمليات',noActive:'ما في مشاريع نشطة. أنشئ مشروعًا لتظهر عملياته هون.',projectsLink:'إدارة المشاريع',station:'محطة العمل',analyst:'التحليل',designer:'التصميم',developer:'التنفيذ',reviewer:'المراجعة',noStation:'ما في مهام في هاي المحطة',approvals:'موافقات المالك',noApprovals:'ما في مخرجات بانتظار موافقتك في هذا المشروع.',next:'المهمة التالية',done:'جميع مهام هذا المشروع معتمدة.',notPlanned:'ما تأسّس فريق العمل لهذا المشروع بعد.',establish:'تأسيس الفريق',run:'تشغيل المهمة التالية',auto:'تشغيل مع تصحيح تلقائي',interrupted:'التحقق من مهمة منقطعة',open:'فتح المخرج',compare:'مقارنة المحاولات',accept:'اعتماد',reject:'رفض',retry:'إعادة المحاولة مع ملاحظات',history:'سجل المخرجات المرفوضة',waiting:'التنفيذ ينتظر قرار المالك.',blocked:'العمل متوقف عند هذه المهمة.',attempt:'المحاولة',profile:'ملف الشركة',profileName:'اسم الشركة',profileServices:'خدمات الشركة',profilePolicy:'سياسة العمل',profileSave:'حفظ ملف الشركة',viewAudit:'عرض تقرير الجرد',exportProject:'تصدير الملفات غير المختبرة',overview:'تابع حالة المهام التي سجلها النظام فعليًا.'},
 en:{operations:'Operations',selected:'Operations project',noActive:'No active projects. Create a project to see its operations here.',projectsLink:'Manage projects',station:'Station',analyst:'Analysis',designer:'Design',developer:'Development',reviewer:'Review',noStation:'No tasks at this station',approvals:'Owner approvals',noApprovals:'No outputs await your approval for this project.',next:'Next task',done:'All tasks in this project are accepted.',notPlanned:'This project has no workflow yet.',establish:'Create workflow',run:'Run next task',auto:'Run with automatic correction',interrupted:'Check interrupted task',open:'Open output',compare:'Compare attempts',accept:'Accept',reject:'Reject',retry:'Retry with feedback',history:'Rejected output history',waiting:'Execution is waiting for an owner decision.',blocked:'Work is blocked at this task.',attempt:'Attempt',profile:'Company profile',profileName:'Company name',profileServices:'Company services',profilePolicy:'Operating policy',profileSave:'Save company profile',viewAudit:'View inventory report',exportProject:'Export untested source',overview:'Track the actual task state recorded by the system.'}};
const stationRoles={analyst:['analyst','researcher'],designer:['designer','architect'],developer:['developer','backend','frontend','engineer'],reviewer:['reviewer','auditor']};
let selectedProject='',profileDraft=null;
function goTab(name){tab=name;render();app.querySelector('[aria-current="page"]')?.focus();}
function statusText(task,lang){return lang==='ar'?(statusesAr[task.status]||task.status):task.status;}
function roleText(task,lang){return state.roles.find(r=>r.id===task.role)?.['name_'+lang]||task.role;}
function taskTitle(task,lang){return lang==='ar'?(titlesAr[task.title]||task.title):task.title;}
function taskDetails(p,task,lang,withControls){
  const words=opsText[lang];
  const card=el('article',undefined,'ops-task');
  card.append(el('h4',taskTitle(task,lang)));
  const meta=el('div',undefined,'ops-task-meta');
  const badge=el('span',statusText(task,lang),'ops-badge');badge.dataset.status=task.status;
  meta.append(badge,el('small',roleText(task,lang)));
  if(task.attempts)meta.append(el('small',words.attempt+' '+task.attempts));
  card.append(meta);
  if(task.error)card.append(el('p',lang==='ar'?(task.error==='Rejected by owner'?'رفض المالك المخرج':task.error==='Structural quality gate failed'?'لم يجتز الفحص البنيوي':task.error):task.error,'error'));
  if(task.feedback)card.append(el('p',task.feedback,'brief'));
  if(!withControls)return card;
  const actions=el('div',undefined,'actions ops-actions'),ids={id:p.id,taskId:task.id};
  if(['review','accepted'].includes(task.status)||(task.status==='blocked'&&task.attempts>0))actions.append(button(words.open,()=>post('inspect',ids),'secondary'));
  if(['review','accepted'].includes(task.status)&&task.attempts>1)actions.append(button(words.compare,()=>post('compare',ids),'secondary'));
  if(task.status==='review')actions.append(button(words.accept,()=>post('review',{...ids,accept:true})),button(words.reject,()=>post('review',{...ids,accept:false}),'secondary'));
  if(task.status==='blocked'&&task.attempts<3)actions.append(button(words.retry,()=>post('retry',ids),'secondary'));
  if(task.status==='blocked'&&task.attempts>0)actions.append(button(words.history,()=>post('history',ids),'secondary'));
  if(actions.childElementCount)card.append(actions);
  return card;
}
function qaControls(p,lang){
  const q=(state.workflow.qaProjects||[]).find(row=>row.project_id===p.id);
  if(!q)return null;
  const ar=lang==='ar', node=el('div',undefined,'ops-task');
  const labels=ar?{pending:'الفحص الثابت بانتظار اعتمادك',passed:'نجح الفحص الثابت',failed:'لم يجتز الفحص الثابت'}:{pending:'Static acceptance awaits approval',passed:'Static acceptance passed',failed:'Static acceptance failed'};
  node.append(el('p',labels[q.status]),el('p',ar?'تشغيل الكود المولّد محجوب: لا يوجد مشغّل معزول ومصرّح به.':'Generated-code execution blocked: no approved isolated runner.','muted'));
  if(q.status==='pending')node.append(button(ar?'تشغيل فحص القبول الثابت':'Run static acceptance',()=>post('qaRun',{id:p.id})));
  if(q.status==='failed')node.append(button(ar?'إعادة فتح للتصحيح':'Reopen for correction',()=>post('qaRevise',{id:p.id}),'secondary'));

  return {node,passed:q.status==='passed'};
}
function renderOperations(lang){
  const words=opsText[lang], panel=el('section',undefined,'ops-panel');
  panel.setAttribute('aria-labelledby','ops-heading');
  const heading=el('h2',words.operations);heading.id='ops-heading';
  panel.append(heading,el('p',words.overview,'muted'));
  const projects=state.projects.filter(p=>p.status!=='archived');
  if(!projects.length){
    selectedProject='';
    panel.append(el('p',words.noActive),button(words.projectsLink,()=>goTab('projects'),'secondary'));
    app.append(panel);return;
  }
  if(!projects.some(p=>p.id===selectedProject))selectedProject=projects[0].id;
  const picker=el('select');picker.id='ops-project';
  for(const p of projects){const option=el('option',p.name);option.value=p.id;picker.append(option);}
  picker.value=selectedProject;
  picker.onchange=()=>{selectedProject=picker.value;render();app.querySelector('#ops-project')?.focus();};
  const label=el('label',words.selected);label.htmlFor=picker.id;
  panel.append(label,picker);
  const p=projects.find(project=>project.id===selectedProject);
  if((state.workflow.qaProjects||[]).some(q=>q.project_id===p.id))panel.append(button(lang==='ar'?'فتح سجل التدقيق':'Open activity audit',()=>post('qaAudit',{id:p.id}),'secondary'));
  const tasks=state.workflow.tasks.filter(task=>task.project_id===p.id).sort((a,b)=>a.ordinal-b.ordinal);
  const statusArea=el('section',undefined,'ops-next');statusArea.setAttribute('aria-labelledby','ops-next-heading');
  const nextHeading=el('h3',words.next);nextHeading.id='ops-next-heading';statusArea.append(nextHeading);
  const next=tasks.find(task=>task.status!=='accepted');
  if(!tasks.length)statusArea.append(el('p',words.notPlanned),button(words.establish,()=>post('officePlan',{id:p.id})));
  else if(!next){
    const audit=state.workflow.auditProjects.includes(p.id);
    statusArea.append(el('p',words.done));
    const qa=qaControls(p,lang);
    if(qa)statusArea.append(qa.node);
    if(!qa||qa.passed)statusArea.append(button(audit?words.viewAudit:words.exportProject,()=>post(audit?'auditReport':'exportProject',{id:p.id}),'secondary'));
  }else{
    statusArea.append(el('p',taskTitle(next,lang)+' · '+statusText(next,lang),'ops-current'));
    const acts=el('div',undefined,'actions');
    if(next.status==='queued')acts.append(button(words.run,()=>post('run',{id:p.id})),button(words.auto,()=>post('runAuto',{id:p.id}),'secondary'));
    if(next.status==='running')acts.append(button(words.interrupted,()=>post('recover',{id:p.id}),'secondary'));
    if(next.status==='review')statusArea.append(el('p',words.waiting,'muted'));
    if(next.status==='blocked')statusArea.append(el('p',words.blocked,'muted'));
    if(acts.childElementCount)statusArea.append(acts);
  }
  panel.append(statusArea);
  const inbox=el('section',undefined,'ops-inbox');inbox.setAttribute('aria-labelledby','ops-approval-heading');
  const pending=tasks.filter(task=>task.status==='review');
  const inboxHeading=el('h3',words.approvals+' ('+pending.length+')');inboxHeading.id='ops-approval-heading';inbox.append(inboxHeading);
  if(!pending.length)inbox.append(el('p',words.noApprovals,'muted'));
  for(const task of pending)inbox.append(taskDetails(p,task,lang,true));
  panel.append(inbox);
  const stations=el('div',undefined,'ops-stations');
  for(const [key,roles] of Object.entries(stationRoles)){
    const station=el('section',undefined,'ops-station');station.dataset.station=key;
    const title=el('h3',words[key]);title.id='ops-station-'+key;station.setAttribute('aria-labelledby',title.id);
    station.append(el('p',words.station,'ops-station-label'),title);
    const members=tasks.filter(task=>roles.includes(task.role)||(key==='reviewer'&&!Object.values(stationRoles).some(set=>set.includes(task.role))));
    if(!members.length)station.append(el('p',words.noStation,'muted'));
    for(const task of members)station.append(taskDetails(p,task,lang,task.status!=='review'));
    stations.append(station);
  }
  panel.append(stations);app.append(panel);
}
function renderCompanyProfile(lang){
  const words=opsText[lang], panel=el('section',undefined,'company-profile'), form=el('form');
  const heading=el('h2',words.profile);heading.id='company-profile-heading';panel.setAttribute('aria-labelledby',heading.id);
  const saved=state.companyProfile||{};
  if(!profileDraft)profileDraft={name:saved.name||'',services:saved.services||'',policy:saved.policy||''};
  const labels=[['name',words.profileName,100],['services',words.profileServices,2000],['policy',words.profilePolicy,4000]];
  for(const [key,label,max] of labels){
    const input=el(key==='name'?'input':'textarea');input.id='company-profile-'+key;
    input.maxLength=max;input.value=profileDraft[key];if(key!=='name')input.rows=3;else input.required=true;
    const caption=el('label',label);caption.htmlFor=input.id;form.append(caption,input);
    input.oninput=()=>{if(!profileDraft)profileDraft={...saved};profileDraft[key]=input.value;};
  }
  const submit=el('button',words.profileSave);submit.type='submit';form.append(submit);
  form.onsubmit=e=>{e.preventDefault();error='';post('companyProfile',{...profileDraft});};
  panel.append(heading,form);app.append(panel);
}
function renderWorkforce(lang){
  const ar=lang==='ar',w=state.workflow.workforce;
  app.append(el('h2',ar?'الهيكل التنظيمي':'Organizational chart'),button(ar?'إدارة الفريق والتوظيف':'Manage workforce',()=>post('workforceManage')));
  if(!w)return;
  app.append(el('p',ar?'الحساب المحلي للمالك. لا يملك الوكلاء صلاحيات إدارية.':'Local owner session. Agents have no management permissions.','muted'));
  const tree=el('div',undefined,'ops-stations');
  for(const d of w.departments){
    const branch=el('section',undefined,'ops-station');
    const manager=w.staff.find(member=>member.id===d.manager_id);
    branch.append(el('h3',d.name),el('p',(ar?'المدير: ':'Manager: ')+(manager?.name||'—')+' · '+(d.status==='active'?(ar?'نشط':'active'):(ar?'مؤرشف':'archived')),'muted'));
    if(manager)branch.append(el('small',d.can_propose?(ar?'يستطيع الاقتراح فقط':'May propose hires only'):(ar?'دون صلاحية اقتراح':'No hiring proposal permission')));
    for(const member of w.staff.filter(s=>s.dept===d.id)){
      const card=el('article',undefined,'ops-task');
      const role=state.roles.find(r=>r.id===member.role)?.['name_'+lang]||member.role;
      let skills=[];try{skills=JSON.parse(member.skills);}catch{}
      card.append(el('h4',member.name),el('small',role+' · '+member.status),
        el('div',(ar?'النموذج: ':'Model: ')+(member.model||state.roleModels[member.role]||state.localModel||'—'),'muted'),
        el('div',skills.join(' · '),'muted'),
        el('div',ar?('مهام '+member.tasks+' | معتمدة '+member.successes+' | متوقفة '+member.failures):('Tasks '+member.tasks+' | Accepted '+member.successes+' | Blocked '+member.failures)));
      branch.append(card);
    }
    tree.append(branch);
  }
  app.append(tree,el('h2',ar?'الفرق المؤقتة':'Temporary teams'));
  for(const team of w.teams){
    const section=el('article');const project=state.projects.find(p=>p.id===team.project_id);
    const members=w.members.filter(m=>m.team_id===team.id).map(m=>w.staff.find(s=>s.id===m.staff_id)?.name).filter(Boolean);
    section.append(el('h3',team.name),el('div',(project?.name||'—')+' · '+team.status),el('div',members.join(' · '),'muted'));app.append(section);
  }
  const pending=w.requests.filter(r=>!['approved','rejected'].includes(r.status));app.append(el('h2',(ar?'طلبات التوظيف المفتوحة':'Open hiring requests')+' ('+pending.length+')'));
  const stati={pending:ar?'بانتظار اختبار':'Awaiting probe',testing:ar?'قيد الاختبار':'Testing',tested_pass:ar?'اجتاز، بانتظار المالك':'Passed, awaiting owner',tested_fail:ar?'لم يجتز':'Did not pass'};
  for(const r of pending){const row=el('article');row.append(el('h3',r.name),el('p',r.role+' · '+r.model),el('small',(stati[r.status]||r.status)+' · '+r.attempts+'/'+w.limits.probesPerRequest));app.append(row);}
}
function render(){if(!state)return;const lang=state.settings.language==='en'?'en':'ar',t=dict[lang];document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';app.replaceChildren();
const header=el('header');const brand=el('div');brand.append(el('div','NEXUS','brand'),el('div',t.sub,'muted'));header.append(brand,button(lang==='ar'?'EN':'عربي',()=>post('language',{language:lang==='ar'?'en':'ar'}),'secondary'));app.append(header,el('p',t.foundation,'notice'));const local=el('section');local.append(el('h3',lang==='ar'?'النموذج المحلي':'Local model'),el('p',state.localModel|| (lang==='ar'?'غير مضبوط':'Not configured'),'muted'),button(lang==='ar'?'إعداد Ollama':'Configure Ollama',()=>post('configure'),'secondary'),button(lang==='ar'?'إيقاف المهمة':'Stop task',()=>post('stop'),'secondary'),button(lang==='ar'?'نماذج الموظفين':'Role models',()=>post('configureRole'),'secondary'));if(!state.cloudConfirmed)local.append(el('p',lang==='ar'?'أعد إعداد Ollama وأكد تعطيل السحابة قبل التشغيل.':'Reconfigure Ollama and confirm cloud is disabled.','notice'));app.append(local,button(lang==='ar'?'إدارة ذاكرة NEXUS':'Manage NEXUS memory',()=>post('memory'),'secondary'));app.append(button(lang==='ar'?'سجل التكاملات':'Integration catalog',()=>post('integrations'),'secondary'),button(lang==='ar'?'تقرير التشغيل':'Operational report',()=>post('operationsReport'),'secondary'));
if(error){const e=el('div',error,'error');e.setAttribute('role','alert');app.append(e);}
const stats=el('div',undefined,'stats');[[t.companies,state.companies.length],[t.roles,state.roles.length],[t.projects,state.projects.length],[t.budget,'$0']].forEach(([label,value])=>{const c=el('div',undefined,'stat');c.append(el('strong',String(value)),el('small',label));stats.append(c);});app.append(stats);
const health=el('section');health.append(el('h3',lang==='ar'?'الإعداد وحالة النظام':'Setup & system health'));const taskCounts=(state.workflow?.tasks||[]).reduce((a,t)=>(a[t.status]=(a[t.status]||0)+1,a),{});health.append(el('p',lang==='ar'?('قيد العمل: '+(taskCounts.running||0)+' · للمراجعة: '+(taskCounts.review||0)+' · متوقفة: '+(taskCounts.blocked||0)):('Running: '+(taskCounts.running||0)+' · Review: '+(taskCounts.review||0)+' · Blocked: '+(taskCounts.blocked||0)),'muted'));for(const [type,ar,en] of [['setup','بدء الإعداد','Start setup'],['diagnostics','مركز التشخيص','Diagnostics'],['backup','نسخة مشفّرة','Encrypted backup'],['restore','استعادة معزولة','Isolated restore']])health.append(button(lang==='ar'?ar:en,()=>post(type),'secondary'));app.append(health);
const nav=el('nav');['operations','projects','companies','roles','workforce','events'].forEach(k=>{const b=button(k==='operations'?opsText[lang].operations:k==='workforce'?(lang==='ar'?'إدارة الفريق':'Workforce'):t[k],()=>goTab(k),tab===k?'active':'secondary');b.setAttribute('aria-pressed',String(tab===k));if(tab===k)b.setAttribute('aria-current','page');nav.append(b);});app.append(nav);
if(tab==='operations')renderOperations(lang);
else if(tab==='workforce')renderWorkforce(lang);
else if(tab==='projects'){const panel=el('section');panel.append(el('h2',t.new));const form=el('form');const name=el('input');name.maxLength=100;name.required=true;name.value=draft.name;name.id='project-name';name.oninput=()=>draft.name=name.value;const brief=el('textarea');brief.required=true;brief.maxLength=8000;brief.rows=4;brief.id='project-brief';brief.value=draft.brief;brief.oninput=()=>draft.brief=brief.value;const select=el('select');select.id='autonomy';for(let i=1;i<=5;i++){const option=el('option',String(i));option.value=String(i);select.append(option);}select.value=String(draft.autonomy);select.onchange=()=>draft.autonomy=Number(select.value);[[t.name,name],[t.brief,brief],[t.level,select]].forEach(([label,input])=>{const l=el('label',label);l.htmlFor=input.id;form.append(l,input);});const submit=el('button',t.create);submit.type='submit';form.append(submit);form.onsubmit=e=>{e.preventDefault();error='';post('create',{...draft});};panel.append(form,button(lang==='ar'?'جرد المشروع المفتوح (قراءة فقط)':'Import open workspace inventory (read only)',()=>post('importInventory'),'secondary'));app.append(panel,el('h2',t.projects));if(!state.projects.length)app.append(el('p',t.empty,'muted'));for(const p of state.projects){const c=el('article');const audit=state.workflow.auditProjects.includes(p.id);c.append(el('h3',p.name),el('small',`${t[p.status]} · L${p.autonomy}`,'muted'),el('p',p.brief,'brief'));if(audit)c.append(el('p',lang==='ar'?'جرد أسماء الملفات فقط، دون قراءة الكود أو تعديله.':'Inventory only; no code read or modified.','notice'));const actions=el('div',undefined,'actions');if(p.status==='draft')actions.append(button(t.plan,()=>post('status',{id:p.id,status:'planned'}),'secondary'));if(p.status!=='archived')actions.append(button(t.archive,()=>post('status',{id:p.id,status:'archived'}),'secondary'));c.append(actions);const tr=state.workflow.tasks.filter(x=>x.project_id===p.id);if(p.status!=='archived'){const wf=el('div',undefined,'workflow');wf.append(el('h3',lang==='ar'?'فريق العمل':'Workflow team'));if(!tr.length){wf.append(button(lang==='ar'?'تأسيس الفريق':'Create workflow',()=>post('plan',{id:p.id})));}else{const next=tr.find(x=>x.status!=='accepted');for(const task of tr){const item=el('article');item.append(el('h3',lang==='ar'?(titlesAr[task.title]||task.title):task.title),el('small',(state.roles.find(r=>r.id===task.role)?.['name_'+lang]||task.role)+' · '+(lang==='ar'?statusesAr[task.status]:task.status)+' · '+task.attempts+'/3'),el('p',(task.model?((lang==='ar'?'آخر تنفيذ: ':'Last run: ')+task.model+' | '):'')+(lang==='ar'?'التالي: ':'Next: ')+(state.roleModels[task.role]||state.localModel||'—'),'muted'));if(task.error)item.append(el('p',lang==='ar'?(task.error==='Rejected by owner'?'رفض المالك المخرج':task.error==='Structural quality gate failed'?'لم يجتز الفحص البنيوي':task.error):task.error,'error'));if(task.feedback)item.append(el('p',task.feedback,'brief'));if(task.status==='blocked'&&task.attempts>0)item.append(button(lang==='ar'?'سجل المخرجات المرفوضة':'Rejected output history',()=>post('history',{id:p.id,taskId:task.id}),'secondary'));if(task.status==='review'||task.status==='accepted'||task.status==='blocked')item.append(button(lang==='ar'?'عرض المخرج':'View output',()=>post('inspect',{id:p.id,taskId:task.id}),'secondary'));if(task.status==='review'){item.append(button(lang==='ar'?'اعتماد':'Accept',()=>post('review',{id:p.id,taskId:task.id,accept:true})),button(lang==='ar'?'رفض':'Reject',()=>post('review',{id:p.id,taskId:task.id,accept:false}),'secondary'));}if(task.status==='blocked'&&task.attempts<3)item.append(button(lang==='ar'?'إعادة المحاولة مع ملاحظات':'Retry with feedback',()=>post('retry',{id:p.id,taskId:task.id}),'secondary'));wf.append(item);}if(next?.status==='queued')wf.append(button(lang==='ar'?'تشغيل المهمة التالية':'Run next task',()=>post('run',{id:p.id})),button(lang==='ar'?'تشغيل مع تصحيح تلقائي':'Run with automatic correction',()=>post('runAuto',{id:p.id}),'secondary'));else if(next?.status==='running')wf.append(button(lang==='ar'?'تحقق من حالة المهمة':'Check interrupted run',()=>post('recover',{id:p.id}),'secondary'));else if(!next){const qa=qaControls(p,lang);if(qa)wf.append(qa.node);if(!qa||qa.passed)wf.append(button(audit?(lang==='ar'?'عرض تقرير الجرد':'View inventory report'):(lang==='ar'?'تصدير المسودة دون تنفيذ':'Export untested source'),()=>post(audit?'auditReport':'exportProject',{id:p.id})));}}c.append(wf);}app.append(c);}}
else if(tab==='companies'||tab==='roles'){app.append(el('h2',t[tab]));if(tab==='companies')renderCompanyProfile(lang);if(tab==='roles'){app.append(el('p',t.rolesNote,'muted'),el('h3',lang==='ar'?'الموظفون المسجلون':'Registered employees'));for(const emp of state.workflow.employees){app.append(el('p',(state.roles.find(r=>r.id===emp.role)?.['name_'+lang]||emp.name)+' · '+(state.roleModels[emp.role]||state.localModel||'—')));}}for(const item of state[tab]){const c=el('article');c.append(el('h3',item['name_'+lang]),el('small',item.company_id||item.id,'muted'));app.append(c);}}
else {app.append(el('h2',t.events),el('p',t.eventsNote,'muted'));for(const evt of state.events){const c=el('article');c.append(el('h3',evt.type),el('small',new Date(evt.at).toLocaleString(lang),'muted'));app.append(c);}}
app.append(button(t.export,()=>post('export'),'secondary export'));}
window.addEventListener('message',({data:m})=>{if(m.type==='snapshot'){if(state&&m.data.projects.length>state.projects.length){draft={name:'',brief:'',autonomy:3};}state=m.data;const profile=state.companyProfile;if(profileDraft&&profile&&Object.keys(profileDraft).every(k=>String(profile[k]??'')===String(profileDraft[k]??'').trim()))profileDraft=null;error='';render();}else if(m.type==='error'){error=m.message;render();}});post('ready');})();
