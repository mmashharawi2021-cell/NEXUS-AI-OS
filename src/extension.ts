import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { Store } from './core';
let store:Store|undefined;
let dashboard:Dashboard|undefined;
export function activate(context:vscode.ExtensionContext){
  try {store=new Store(vscode.Uri.joinPath(context.globalStorageUri,'nexus.sqlite').fsPath);} catch(e){vscode.window.showErrorMessage(`NEXUS could not open local SQLite storage. Requires a compatible Node 22+ extension host. ${String(e)}`);return;}
  const db=store; dashboard=new Dashboard(context,db);
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('nexus.dashboard',dashboard),
    vscode.commands.registerCommand('nexus.open',()=>vscode.commands.executeCommand('nexus.dashboard.focus')),
    vscode.commands.registerCommand('nexus.createProject',async()=>{
      const name=await vscode.window.showInputBox({prompt:'Project name / اسم المشروع',validateInput:s=>!s.trim()||s.trim().length>100?'1–100 characters':null});if(name===undefined)return;
      const brief=await vscode.window.showInputBox({prompt:'Project brief / وصف المشروع',validateInput:s=>!s.trim()||s.trim().length>8000?'1–8000 characters':null});if(brief===undefined)return;
      const autonomy=await vscode.window.showQuickPick(['1','2','3','4','5'],{placeHolder:'Desired autonomy level (metadata only in V0.1)'});if(!autonomy)return;
      try{db.createProject({name,brief,autonomy:Number(autonomy)});dashboard?.refresh();vscode.window.showInformationMessage('NEXUS: Project created.');}catch(e){vscode.window.showErrorMessage(String(e));}
    }),vscode.commands.registerCommand('nexus.exportSnapshot',async()=>{
      const dest=await vscode.window.showSaveDialog({defaultUri:vscode.Uri.file('nexus-snapshot.json'),filters:{JSON:['json']},saveLabel:'Export local project metadata'});if(!dest)return;
      try{const snapshot=db.snapshot(10000);await vscode.workspace.fs.writeFile(dest,Buffer.from(JSON.stringify(snapshot,null,2),'utf8'));vscode.window.showInformationMessage(`NEXUS snapshot exported (${snapshot.events.length}/${snapshot.eventCount} events). Contains project metadata.`);}catch(e){vscode.window.showErrorMessage(String(e));}
    }));
}
export function deactivate(){store?.close();store=undefined;dashboard=undefined;}
class Dashboard implements vscode.WebviewViewProvider {
  private view?:vscode.WebviewView;
  constructor(private context:vscode.ExtensionContext,private db:Store){}
  resolveWebviewView(view:vscode.WebviewView){this.view=view;
    const root=vscode.Uri.joinPath(this.context.extensionUri,'media');
    view.webview.options={enableScripts:true,localResourceRoots:[root]};
    const nonce=randomBytes(18).toString('base64');const src=view.webview.asWebviewUri(vscode.Uri.joinPath(root,'dashboard.js'));const css=view.webview.asWebviewUri(vscode.Uri.joinPath(root,'dashboard.css'));
    view.webview.html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${view.webview.cspSource}; script-src 'nonce-${nonce}';"><link rel="stylesheet" href="${css}"></head><body><main id="app" aria-live="polite">NEXUS AI OS</main><script nonce="${nonce}" src="${src}"></script></body></html>`;
    const listener=view.webview.onDidReceiveMessage(async (msg:unknown)=>{
      try{if(!msg||typeof msg!=='object'||Array.isArray(msg))throw new Error('Invalid message');const m=msg as Record<string,unknown>;
        switch(m.type){case 'ready':break;case 'create':this.db.createProject({name:m.name,brief:m.brief,autonomy:m.autonomy});break;case 'language':this.db.setLanguage(m.language);break;case 'status':if(m.status==='archived'){const yes=await vscode.window.showWarningMessage('Archive this project? Metadata is retained.',{modal:true},'Archive');if(yes!=='Archive')break;}this.db.changeStatus(m.id,m.status);break;case 'export':await vscode.commands.executeCommand('nexus.exportSnapshot');break;default:throw new Error('Unsupported message');}this.refresh();
      }catch(e){void view.webview.postMessage({type:'error',message:e instanceof Error?e.message:'Operation failed'});}
    });view.onDidDispose(()=>{listener.dispose();if(this.view===view)this.view=undefined;});
  }
  refresh(){if(this.view)void this.view.webview.postMessage({type:'snapshot',data:this.db.snapshot()});}
}
