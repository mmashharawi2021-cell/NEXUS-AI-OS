/** Role-specific output contracts. These are structural checks, not proof of truth or quality. */
export type Language='ar'|'en';
export const GUIDANCE:Record<string,string>={
 researcher:'Compare three genuinely distinct feasible alternatives for this brief, not paraphrases. Explain tradeoffs for quality, complexity, performance, security and resources; select one with reasoning. No web tools are available: label this desk analysis, do not invent sources. Use exactly these headings for alternatives: ### A, ### B, ### C, each followed by substantive text, plus ## Decision, ## Risks, ## Acceptance. Heading labels are protocol tokens; write their content in the requested language.',
 analyst:'Produce numbered functional and nonfunctional requirements, measurable acceptance tests, edge cases and explicit exclusions. Map each requirement to a test. Include safe handling of user inputs and accessibility. Distinguish proposed tests from executed tests.',
 architect:'Specify components, data schema and boundaries, contracts, failure modes and tradeoffs. Explain how to safely validate the design. Avoid unsupported dependencies or infrastructure.',
 designer:'Define interaction flows, RTL/LTR layout, keyboard navigation, focus states, responsive behavior, accessible labels and empty/error states. Provide concrete layout and visual rules.',
 backend:'Generate complete coherent source for approved scope. Include README and runnable tests when practical. Treat user content as text, not HTML; no secrets or network calls unless explicitly required. Never claim the generated files have been executed.',
 reviewer:'Review the actual provided file manifest and requirements. Identify concrete file-level defects, security risks and missing tests with severity, evidence and remediation; distinguish inspection from actual execution. Do not claim tests passed.',
 auditor:'Independently check accepted artifacts against requirements; identify unresolved defects, security and release blockers. Explicitly state what remains untested. Do not label the project production-ready without execution evidence.',
 qa:'Define reproducible test cases and expected results, including edge cases, accessibility, and security. No tests are executed by this role.'
};
export function roleGuidance(role:string,audit:boolean){return (GUIDANCE[role]||'Perform only your assigned specialist task.')+(audit?' This is read-only inventory assessment. Only filenames, sizes and the owner brief are available; do not infer actual implementation, vulnerabilities, or test results. Identify what must be inspected later. Do not generate patches or commands.':'');}
export function assessOutput(role:string,kind:string,output:string):string[]{if(kind==='files')return [];const problems:string[]=[];
 if(output.trim().length<120)problems.push('Report too short to substantiate the assignment / التقرير قصير جدًا');
 if(role==='researcher'){
  const sections=['### A','### B','### C','## Decision','## Risks','## Acceptance'];
  const parsed=output.split(/^#{2,3}\s+/m).slice(1).map(x=>{const i=x.indexOf('\n');return {heading:(i<0?x:x.slice(0,i)).trim(),body:i<0?'':x.slice(i+1).trim()};});
  for(const heading of sections){const key=heading.replace(/^#+ /,'');const matches=parsed.filter(p=>p.heading===key);if(matches.length!==1||matches[0].body.length<25)problems.push('Missing or empty research section: '+heading);}
  const alt=parsed.filter(x=>['A','B','C'].includes(x.heading)).map(x=>x.body.toLowerCase().replace(/\s+/g,' ').trim());if(new Set(alt).size!==alt.length)problems.push('Duplicated alternatives / بدائل مكررة');
 }
 if(/(?:basic security measures|input validation|xss protection)\s+(?:will not|won't|need not)\s+be\s+(?:implemented|required)|(?:لن|لا)\s+(?:يتم|نقوم بـ?)\s*(?:تنفيذ|تطبيق)\s*(?:إجراءات|تدابير)\s*الأمان/i.test(output))problems.push('Unsafe dismissal of basic security / استبعاد الأمان الأساسي');
 return problems;
}
