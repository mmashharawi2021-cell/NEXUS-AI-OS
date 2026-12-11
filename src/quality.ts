import { createHash } from 'node:crypto';

export const STATIC_POLICY = 'nexus-static-text-v1';
export const MAX_QUALITY_RUNS = 3;
export interface AcceptancePlan { path:string; required:string[]; forbidden:string[] }
export interface Check { kind:'path'|'required'|'forbidden'; item:string; pass:boolean }
export interface DraftFile {path:string;content:string}
export function sha256(value:unknown):string {
  return createHash('sha256').update(JSON.stringify(value),'utf8').digest('hex');
}
export function acceptancePlan(raw:unknown):AcceptancePlan {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid acceptance plan');
  const p=raw as Record<string,unknown>;
  if(Object.keys(p).some(k=>!['path','required','forbidden'].includes(k)))throw Error('Unexpected acceptance field');
  if(typeof p.path!=='string'||p.path.length>180||p.path.split('/').some(k=>!/^[A-Za-z0-9_.@+-]+$/.test(k)||k==='.'||k==='..'))throw Error('Expected a relative file path');
  const literals=(input:unknown,min:number):string[]=>{
    if(!Array.isArray(input)||input.length<min||input.length>8)throw Error('Specify 1–8 required literals and up to 8 forbidden literals');
    const out=input.map(s=>{
      if(typeof s!=='string'||!s.trim()||s.length>160||/[\u0000-\u001f\u007f]/.test(s))throw Error('Each literal must be 1–160 characters on one line');
      return s.trim().normalize('NFC');
    });
    if(new Set(out).size!==out.length)throw Error('Duplicate acceptance literal');
    return out;
  };
  const required=literals(p.required,1),forbidden=literals(p.forbidden,0);
  if([...required,...forbidden].reduce((n,s)=>n+s.length+72,0)+p.path.length>1800)throw Error('Acceptance criteria exceed the correction budget');
  if(required.some(s=>forbidden.includes(s)))throw Error('Acceptance criteria contradict each other');
  return {path:p.path,required,forbidden};
}
export function checkText(files:DraftFile[],plan:AcceptancePlan):Check[] {
  const file=files.find(f=>f.path===plan.path);
  // Literal content only; no rendering, parsing as executable code, evaluation or filesystem reads.
  const content=file?.content.normalize('NFC');
  return [
    {kind:'path',item:plan.path,pass:!!file},
    ...plan.required.map(item=>({kind:'required' as const,item,pass:content?.includes(item)===true})),
    ...plan.forbidden.map(item=>({kind:'forbidden' as const,item,pass:content!==undefined&&!content.includes(item)}))
  ];
}
