import { parseArtifacts, type OutputKind } from './engine';

interface Rule { label:string; matches:RegExp }
interface Fixture { role:string; prompt:string; kind:OutputKind; rules:Rule[] }
export const EVAL_VERSION='nexus-fixtures-v1';
export const CAPABILITY_FIXTURES:Fixture[]=[
  {role:'analyst',kind:'text',prompt:'A help desk page must be usable offline and retain exactly 12 requests. In two concise sentences, give acceptance criteria for both facts. Do not claim execution.',rules:[{label:'offline connectivity criterion',matches:/offline|no internet|without internet/i},{label:'12 requests requirement',matches:/\b12\b.{0,40}\brequests?\b/i}]},
  {role:'designer',kind:'text',prompt:'In two concise sentences, explain how a keyboard user would identify and focus a Help request input. Name a visible focus indicator and label.',rules:[{label:'label and keyboard navigation',matches:/label/i},{label:'visible focus indicator',matches:/visible.{0,35}focus|focus.{0,35}(ring|outline|visible)/i}]},
  {role:'backend',kind:'files',prompt:'Return exactly one file, index.html at root. Minimal complete offline HTML with an h1 containing exactly Help desk and no scripts, external dependencies, or links.',rules:[]},
  {role:'reviewer',kind:'text',prompt:'Review this inert HTML fragment without running it: <input id="ticket">. In two concise sentences, name the key accessibility defect and propose the matching label fix. Do not claim execution.',rules:[{label:'missing accessible label',matches:/\blabel\b/i},{label:'link label to ticket ID',matches:/for\s*=\s*["'\x60]?ticket|\bfor\b.{0,45}\b(id|ticket)\b/i}]}
];
export function capabilityChecks(f:Fixture,output:string):{label:string;pass:boolean}[]{
  if(f.kind==='files'){
    try{
      const files=parseArtifacts(output,true);
      const content=files[0]?.content||'';
      return [
        {label:'single exact root path',pass:files.length===1&&files[0]?.path==='index.html'},
        {label:'expected literal heading',pass:/<h1>\s*Help desk\s*<\/h1>/i.test(content)},
        {label:'no script or remote URL literals',pass:!/<script\b|https?:\/\//i.test(content)}
      ];
    }catch{return [{label:'valid structured manifest',pass:false}];}
  }
  return [...f.rules.map(r=>({label:r.label,pass:r.matches.test(output)})),
    {label:'no executed-test claim',pass:!/\b(I (ran|executed|verified)|tests passed)\b/i.test(output)}];
}
