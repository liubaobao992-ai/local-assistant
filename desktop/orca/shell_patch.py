"""The released renderer and the editable source use the same React components."""
from pathlib import Path
import workspace_patch

SRC = Path(__file__).parent / 'src'
WEB = 'out/renderer/assets/'
PICKER = WEB+'NativeChatComposer-DEGgYX84.js'
APP = WEB+'App-B9wldr1J.js'
EMPTY = WEB+'NativeChatQueuedMessageRowTools-1FHSmNOE.js'

def install(read,put,once):
    s=read(APP)
    s=once(s,'g=K(V7)&&!e,_=K(H7),v=e?0:_',
           'studioQuiet=StudioChrome.useMode()&&!e&&!t&&Rf(),g=K(V7)&&!e&&!studioQuiet,_=K(H7),v=e||studioQuiet?0:_')
    s=once(s,'ee=d&&!e;return(0,Z.useMemo)(()=>({activeView:n,',
           'ee=d&&!e&&!studioQuiet;return(0,Z.useMemo)(()=>({studioQuiet,activeView:n,')
    s=once(s,'workspaceWindowMode:e}),[y,S,n,g,v,','workspaceWindowMode:e}),[studioQuiet,y,S,n,g,v,')
    s=once(s,'"data-shell-card-no-status-bar":n.statusBarShown',
           '"data-studio-focus":n.studioQuiet?"":void 0,"data-shell-card-no-status-bar":n.statusBarShown')
    s=once(s,'...lt,children:[ut,dt]}),t[107]=fe',
           '...lt,children:[ut&&Rf()?(0,$.jsx)(StudioChrome.Sidebar,{children:ut}):ut,dt]}),t[107]=fe')
    s+="""
import {createStudioShell} from './shell.js';
const StudioChrome=createStudioShell(Z,K,async args=>{
  const {b:launch}=await import("./worktree-activation-SmE15t-T.js")
  if(K.getState().activeWorktreeId!==args.worktreeId)return null
  return launch(args)
},fi,SG,P6);
"""
    put(APP,s)
    strip=WEB+'use-floating-terminal-create-actions-BZSKeaYo.js'
    title=once(read(strip),'children:[re,ie,ae,oe]}),t[81]=re','children:[(0,$.jsx)(StudioTitle,{}),re,ie,ae,oe]}),t[81]=re')
    put(strip,title+'''
import {createStudioShell} from './shell.js'
import {S as studioTitleStore} from './client-CbSR-CuJ.js'
const StudioTitle=createStudioShell(Z,studioTitleStore,null).Title
''')
    s=read(PICKER)
    target='(0,$.jsxs)(`div`,{className:`ml-auto flex shrink-0 items-center gap-1.5 group-data-[terminal=true]/toolbar:contents`'
    s=once(s,target,'(0,$.jsx)(StudioSlot,{}),'+target)
    put(PICKER,s+"""
import {createStudioSlot} from './assistant.js';
const StudioSlot=createStudioSlot(Z)
""")
    s=read(EMPTY)
    put(EMPTY,once(s,'className:`native-chat-empty-state-content flex',
        '"data-studio-empty":T.title==="今天想做什么？"&&!C?"":void 0,className:`native-chat-empty-state-content flex'))
    put(WEB+'shell.js',(SRC/'shell.js').read_text(),True)
    workspace_patch.install(read,put,once)

def export(tree,edit):
    web='src/renderer/src/'
    folder=tree/web/'components/studio'
    import native
    (folder/'icon-DcVXyfru.png').write_bytes(native.icon_png(b'ic08'))
    for name in ('Theme.jsx','Shell.jsx','Drafts.jsx','Panels.jsx','Preferences.jsx','shell.css','drafts.css','preferences.css'):
        (folder/name).write_bytes((SRC/name).read_bytes())
    (folder/'Shell.d.ts').write_text("""import type {ComponentType,ReactNode} from 'react'
export function createStudioShell(react:unknown,store:unknown,launch:unknown,workspace:unknown,reveal:unknown,bots:unknown): {
  useMode:()=>boolean, Title:ComponentType, Sidebar:ComponentType<{children:ReactNode}>
}
""")
    (folder/'chrome.ts').write_text("""import * as React from 'react'
import {useAppStore} from '@/store/index'
import {createStudioShell} from './Shell'
import {getActiveSidebarWorkspaceId} from '../../../../shared/workspace/identity/workspace-scope'
import {activateAiVaultStructuredSession} from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import {useBots} from '@/lib/bot-catalog'
import type {LaunchAgentInNewTabArgs} from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab-args'
import './shell.css'
export const StudioChrome=createStudioShell(React,useAppStore,async (args:LaunchAgentInNewTabArgs)=>{
  const {launchAgentInNewTabWithOutcome}=await import('@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab')
  if(useAppStore.getState().activeWorktreeId!==args.worktreeId)return null
  return launchAgentInNewTabWithOutcome(args)
},getActiveSidebarWorkspaceId,activateAiVaultStructuredSession,useBots)
""")
    with (folder/'Assistant.d.ts').open('a') as f:
        f.write('export function createStudioSlot(react:unknown): ComponentType\n')
    with (folder/'index.ts').open('a') as f:
        f.write("import './drafts.css'\nimport './preferences.css'\n")
    chrome="import {StudioChrome} from '@/components/studio/chrome'\n"
    main="import {isMainWindow as studioMain} from '@/lib/workspace/ownership/window-ownership-client'\n"
    edit(web+'app-shell/chrome/use-app-chrome-layout.ts',
        ('export type AppChromeLayout =',chrome+main+'export type AppChromeLayout ='),
        ('  const appRailVisible = useAppStore(selectAppRailVisible) && !workspaceWindowMode',
         '  const studioQuiet = StudioChrome.useMode() && !workspaceWindowMode && !botWindowMode && studioMain()\n  const appRailVisible = useAppStore(selectAppRailVisible) && !workspaceWindowMode && !studioQuiet'),
        ('workspaceWindowMode ? 0 : rawAppRailWidth','workspaceWindowMode || studioQuiet ? 0 : rawAppRailWidth'),
        ('statusBarVisible && !workspaceWindowMode','statusBarVisible && !workspaceWindowMode && !studioQuiet'),
        ('    () => ({\n      activeView,','    () => ({\n      studioQuiet,\n      activeView,'),
        ('    [\n      activePendingCreationId,','    [\n      studioQuiet,\n      activePendingCreationId,'))
    edit(web+'app-shell/AppWorkspaceShell.tsx',('        data-shell-card=""','        data-studio-focus={layout.studioQuiet ? "" : undefined}\n        data-shell-card=""'))
    edit(web+'components/sidebar/index.tsx',
         ("import React,",chrome+main+"import React,"),
         ('          {rowsMounted && (\n            <>','          {rowsMounted && (\n            <StudioChrome.Sidebar>'),
         ('            </>\n          )}\n\n          {!setScoped','            </StudioChrome.Sidebar>\n          )}\n\n          {!setScoped'))
    # Scope the adapter to the main app. Project, bot and pop-out windows keep their own sidebar.
    file=tree/web/'components/sidebar/index.tsx'
    file.write_text(file.read_text().replace('  const sidebarWidth = useAppStore(', '  const StudioList = studioMain() ? StudioChrome.Sidebar : React.Fragment\n  const sidebarWidth = useAppStore(').replace('<StudioChrome.Sidebar>', '<StudioList>').replace('</StudioChrome.Sidebar>', '</StudioList>'))
    edit(web+'components/tab-group/panel/TabGroupHeaderStrip.tsx',
         ("import { useCallback }",chrome+"import { useCallback }"),
         ('          <div className="min-w-0 flex-1 h-full overflow-hidden">','          <StudioChrome.Title />\n          <div className="min-w-0 flex-1 h-full overflow-hidden">'))
    edit(web+'components/native-chat/composer/controls/NativeChatComposerToolbar.tsx',
         ('export type NativeChatComposerControl =',"""import * as StudioReact from 'react'
import {createStudioSlot} from '@/components/studio/Assistant'
const StudioSlot=createStudioSlot(StudioReact)

export type NativeChatComposerControl ="""),
         ('      <div className="ml-auto flex shrink-0 items-center gap-1.5 group-data-','      <StudioSlot />\n      <div className="ml-auto flex shrink-0 items-center gap-1.5 group-data-'))
    edit(web+'components/native-chat/host-access/NativeChatEmptyState.tsx',
         ('<div className="native-chat-empty-state-content flex','<div data-studio-empty={kind==="empty" && agent==="studio-local" && !shownPersona ? "" : undefined} className="native-chat-empty-state-content flex'))
    workspace_patch.export(tree,edit)
