import { lstatSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
export interface Inventory { rootLabel:string; entries:{path:string;bytes:number}[]; truncated:boolean; notes:string[] }
const SKIP=new Set(['node_modules','dist','build','coverage','vendor','target','data','backups','secrets','credentials','uploads','logs','bin','obj']);
const KNOWN=/^(?:package\.json|tsconfig(?:\.[a-z0-9-]+)?\.json|(?:README|AGENTS|HANDOVER|GEMINI|CLAUDE)\.md|(?:vite|vitest|next|webpack|eslint)\.config\.[a-z]+|requirements\.txt|pyproject\.toml|Cargo\.toml|go\.mod|Dockerfile|(?:docker-)?compose\.ya?ml)$/i;
const SOURCE=/\.(?:ts|tsx|js|jsx|mjs|cjs|py|java|kt|cs|go|rs|html|css|scss|sql|vue|svelte)$/i;
/** Metadata only; never opens file contents, follows links, runs commands or writes to workspace. */
export function scanInventory(root:string):Inventory{
 const absolute=resolve(root);const stat=lstatSync(absolute);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Select a real local directory');
 const result:Inventory={rootLabel:basename(absolute)||'workspace',entries:[],truncated:false,notes:['Filename and size inventory only; no source content read.','Hidden files, dependency folders, data folders, symlinks, and non-source files excluded.']};
 let visited=0;const walk=(dir:string,relative:string,depth:number)=>{if(depth>5){result.truncated=true;return;}let entries;try{entries=readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name));}catch{result.truncated=true;return;}
 for(const e of entries){if(++visited>2500||result.entries.length>=120){result.truncated=true;return;}const n=e.name;if(n.startsWith('.')||SKIP.has(n.toLowerCase())||/secret|credential|password|private|token|api[-_]?key/i.test(n)||e.isSymbolicLink())continue;const path=relative?relative+'/'+n:n;if(path.length>180){result.truncated=true;continue;}const full=join(dir,n);try{const s=lstatSync(full);if(s.isSymbolicLink())continue;if(s.isDirectory())walk(full,path,depth+1);else if(s.isFile()&&(KNOWN.test(n)||SOURCE.test(n)))result.entries.push({path,bytes:s.size});}catch{result.truncated=true;}}
 };walk(absolute,'',0);return result;
}
