"""Keep the desktop header and the native rail's ownership consistent in both builds.

The original toolbar handles its own menus, roving focus and customized slots.
Only its location, available axis and popup directions change in the desktop UI.
"""
from pathlib import Path
import folder_scope_patch

SRC = Path(__file__).parent/'src'
WEB = 'out/renderer/assets/'
MENU_BUNDLES = (
    ('AppRailCustomizeMenuContent-wFlsmC8b.js','i'),
    ('AppRailMoreMenuContent-BJvEO-VH.js','v'),
    ('AppRailAccountMenuContent-DuQRRHK_.js','k'),
)
NAV_BINDINGS = ('{AddProjectMenu:wQe,open:hB,leave:S9,restore:Unt,rpc:studioBoardRpc}')


def patch_diff_previews(read,put,once):
    # Keep the shared loader and the main process's incremental overlay in
    # sync. Only live-view recovery needs this guard. The disk format, saved
    # file records, group reconstruction and snapshot-only loads stay intact.
    helper=once((SRC/'DiffPreviews.js').read_text(),'export function ','function ')
    compute='('+helper+')'
    for path in ('out/main/chunks/packed-backend-startup-CJ-Sk8Ba.js', WEB+'client-CbSR-CuJ.js'):
        old='p=d?new Set(i.flatMap(e=>(d(t)??{})[e.id]?[e.entityId]:[])):null,m=!1;'
        text=once(read(path),old,old[:-1]+',studioHidden='+compute+'(i,d?.(t));')
        put(path,once(text,'()=>p.has(e.entityId)))m=!0;', '()=>!studioHidden.has(e.id)&&p.has(e.entityId)))m=!0;'))
    path='out/main/chunks/packed-backend-Xk6-fdy8.js'
    old='u=new Set(s.flatMap(e=>l?.[e.id]?[e.entityId]:[])),d=new Set;'
    text=once(read(path),old,old[:-1]+',studioHidden='+compute+'(s,l);')
    put(path,once(text,'()=>u.has(e.entityId))&&d.add(e.id);',
                  '()=>!studioHidden.has(e.id)&&u.has(e.entityId))&&d.add(e.id);'))


def export_diff_previews(tree,edit):
    shared='src/shared/workspace-layout/'
    code=(SRC/'DiffPreviews.js').read_text()
    code=code.replace('shadowedDiffPreviews(entries, views)',
        'shadowedDiffPreviews(entries: readonly Tab[], views?: Readonly<Record<string, unknown>>): Set<string>')
    code=code.replace('new Set()', 'new Set<string>()')
    (tree/shared/'editor-tabs/diff-previews.ts').write_text("import type { Tab } from '../tab-groups/tab-types'\n\n"+code)
    edit(shared+'persistence/workspace-layout-stored-views.ts',
        ("import { restoresSavedContentTab }", """import { shadowedDiffPreviews } from '../editor-tabs/diff-previews'
import { restoresSavedContentTab }"""),
        ('  let prunedTransientTabs = false', '''  const studioHidden = shadowedDiffPreviews(unifiedEntries, viewsOf?.(key))
  let prunedTransientTabs = false'''),
        ('viewedEntities!.has(entry.entityId)', '!studioHidden.has(entry.id) && viewedEntities!.has(entry.entityId)'))
    edit('src/main/runtime/terminal/surface/workspace-layout-transient-tab-overlay.ts',
        ("import { restoresSavedContentTab }", """import { shadowedDiffPreviews } from '../../../../shared/workspace-layout/editor-tabs/diff-previews'
import { restoresSavedContentTab }"""),
        ('  const prunedTabIds = new Set<string>()', '''  const studioHidden = shadowedDiffPreviews(unifiedEntries, views)
  const prunedTabIds = new Set<string>()'''),
        ('() => viewedEntities.has(tab.entityId)', '() => !studioHidden.has(tab.id) && viewedEntities.has(tab.entityId)'))


def install(read,put,once):
    patch_diff_previews(read,put,once)
    folder_scope_patch.install(read,put,once)
    path=WEB+'App-B9wldr1J.js'
    app=read(path)
    # Only touch the pinned App shell. Detached workspaces use their own chrome.
    def change(old,new):
        nonlocal app
        app=once(app,old,new)
    change('},fi,SG,P6);','},fi,SG,P6,'+NAV_BINDINGS+');')
    flag='!n.studioQuiet&&!n.workspaceWindowMode&&!n.botWindowMode&&Rf()'
    rail='(0,$.jsx)(OOt,{listVisible:n.showSidebar&&n.sidebarOpen,style:n.leftSidebarStyle})'
    change('rail:'+rail+',list:', 'rail:null,list:')
    change('"data-bot-window":n.botWindowMode?``:void 0,children:[',
        '"data-bot-window":n.botWindowMode?``:void 0,"data-project-view":'+flag+'?n.activeView:void 0,"data-project-desk":'+flag+'?"":void 0,children:['+
        '!n.workspaceWindowMode&&!n.botWindowMode&&Rf()?(0,$.jsx)(StudioChrome.Board,{fullScreen:n.isFullScreen}):null,'+
        flag+'?(0,$.jsx)(StudioChrome.Band,{fullScreen:n.isFullScreen,children:n.appRailVisible?'+rail+':null}):null,')
    change('0,children:i}),o]}),(0,$.jsxs)(`div`,{className:`flex flex-row flex-1 min-h-0 overflow-hidden`',
        '0,children:i}),o,'+flag+'?(0,$.jsx)(StudioChrome.Way,{}):null]}),(0,$.jsxs)(`div`,{className:`flex flex-row flex-1 min-h-0 overflow-hidden`')
    change('function H7(e){return V7(e)&&!ett(e)?40:0}',
           'function H7(e){return V7(e)&&!ett(e)&&!window.studio?40:0}')
    # A tilde is the built-in personal folder alias. Do not rename the
    # project or interfere with the user's label, icon, or inline editor.
    home='r.repo?.kind==="folder"&&A==="~"'
    change('children:r.repo&&M?(0,$.jsx)(Ej,{repo:r.repo,size:`md`})',
        'children:'+home+'&&!r.repo.repoIcon?(0,$.jsx)("span",{className:"pw-folder-symbol","aria-hidden":true}):'
        'r.repo&&M?(0,$.jsx)(Ej,{repo:r.repo,size:`md`})')
    change('leading-4`,O),children:A}),E?B:null,j?', 'leading-4`,O),children:'+home+'?"个人目录":A}),E?B:null,j?')
    # Use the same compiler cache slot that already depends on autoHide.
    change('t[64]!==He||t[65]!==de?(Ue=', 't[64]!==He||t[65]!==de||t[68]!==p?(Ue=')
    change('ref:T,role:`toolbar`,"aria-orientation":`vertical`',
           'ref:T,role:`toolbar`,"aria-orientation":p?"vertical":"horizontal"')
    change('s=$Dt(e.getBoundingClientRect().height-r);s!==a.current',
           's=e.getAttribute("aria-orientation")==="horizontal"?'
           'Math.max(0,Math.floor((e.clientWidth-12)/(Number.parseFloat(n.getPropertyValue("--pw-slot"))||84))):'
           '$Dt(e.getBoundingClientRect().height-r);s!==a.current')
    change('let i=Jwt(e.key,r,t.length);', 'let i=Jwt(e.currentTarget.getAttribute("aria-orientation")==="horizontal"?'
           '(e.key==="ArrowRight"?"ArrowDown":e.key==="ArrowLeft"?"ArrowUp":'
           'e.key==="ArrowUp"||e.key==="ArrowDown"?"":e.key):e.key,r,t.length);')
    put(path,app+'\nimport {ent as studioBoardRpc} from "./client-CbSR-CuJ.js";\n')
    for bundle,ref in MENU_BUNDLES:
        file=WEB+bundle
        put(file,once(read(file),'side:`right`,align:',
            'side:'+ref+'.current?.closest(".pw-deck:not([data-fly])")?"bottom":"right",align:'))


def export(tree,edit):
    export_diff_previews(tree,edit)
    folder_scope_patch.export(tree,edit)
    base='src/renderer/src/'
    folder=tree/base/'components/studio'
    for name in ('Workspace.js','ProjectDesk.jsx','workspace.css','TaskFeed.js','TaskBoard.js','TaskRuntime.js',
                 'TaskInspector.jsx','TaskList.jsx','TaskWindow.jsx','TaskSymbols.jsx','task-board.css'):
        (folder/name).write_bytes((SRC/name).read_bytes())
    edit(base+'components/studio/Shell.d.ts',
        ('bots:unknown)', 'bots:unknown,nav:unknown)'),
        ('  useMode:', '  Board:ComponentType<{fullScreen:boolean}>, Way:ComponentType, Band:ComponentType<{children:ReactNode,fullScreen:boolean}>, useMode:'))
    edit(base+'components/studio/chrome.ts',
        ("import './shell.css'", """import {callRuntimeRpc} from '@/runtime/rpc/calls/runtime-rpc-call'
import {AddProjectMenu} from '@/components/sidebar/project-admission/menu/AddProjectMenu'
import {activateRailDestination} from '@/components/app-rail/app-rail-destinations'
import {navigateFromRail,returnToTerminalView} from '@/components/app-rail/app-rail-navigation'
import './shell.css'
import './workspace.css'
import './task-board.css'"""),
        ('activateAiVaultStructuredSession,useBots)',"""activateAiVaultStructuredSession,useBots,{
  AddProjectMenu, rpc:callRuntimeRpc, open:activateRailDestination, leave:navigateFromRail, restore:returnToTerminalView
})"""))
    target='app-shell/AppWorkspaceShell.tsx'
    old="""              rail={
                <AppRail
                  listVisible={layout.showSidebar && layout.sidebarOpen}
                  style={layout.leftSidebarStyle}
                />
              }"""
    edit(base+target,
        ("import { memo, Suspense, useCallback, useRef }", """import {StudioChrome} from '@/components/studio/chrome'
import {isMainWindow as studioMain} from '@/lib/workspace/ownership/window-ownership-client'
import { memo, Suspense, useCallback, useRef }"""),
        ('  const cardBelowHeader =',"""  const projectDesk = !layout.studioQuiet && !layout.workspaceWindowMode && !layout.botWindowMode && studioMain()
  const cardBelowHeader ="""),
        ('              {titlebarMainStrip}\n            </div>',
         '              {titlebarMainStrip}\n              {projectDesk ? <StudioChrome.Way /> : null}\n            </div>'),
        ('        data-studio-focus=', '        data-project-view={projectDesk ? layout.activeView : undefined}\n        data-project-desk={projectDesk ? "" : undefined}\n        data-studio-focus='),
        ('        {/* Keep the non-workspace titlebar',"""        {!layout.workspaceWindowMode && !layout.botWindowMode && studioMain() ? (
          <StudioChrome.Board fullScreen={layout.isFullScreen} />
        ) : null}
        {projectDesk ? (
          <StudioChrome.Band fullScreen={layout.isFullScreen}>
            {layout.appRailVisible ? (
              <AppRail
                listVisible={layout.showSidebar && layout.sidebarOpen}
                style={layout.leftSidebarStyle}
              />
            ) : null}
          </StudioChrome.Band>
        ) : null}
        {/* Keep the non-workspace titlebar"""),
        (old,'              rail={null}'))
    edit(base+'components/sidebar/worktree-list/rows/SectionHeader.tsx',
         ('{row.repo && repoHeaderColor ? (', '''{row.repo?.kind === 'folder' && label === '~' && !row.repo.repoIcon ? (
                    <span className="pw-folder-symbol" aria-hidden="true" />
                  ) : row.repo && repoHeaderColor ? ('''),
         ('                    {label}\n                  </div>',
          "                    {row.repo?.kind === 'folder' && label === '~' ? '个人目录' : label}\n                  </div>"))
    rail=base+'components/app-rail/'
    edit(rail+'app-rail-layout.ts',('!selectAppRailAutoHide(state) ? APP_RAIL_WIDTH',
         "!selectAppRailAutoHide(state) && (typeof window === 'undefined' || !('studio' in window)) ? APP_RAIL_WIDTH"))
    edit(rail+'AppRail.tsx',
        ('aria-orientation="vertical"', "aria-orientation={autoHide ? 'vertical' : 'horizontal'}"),
        ('    const next = nextAppRailFocusIndex(event.key, index, items.length)',"""    const horizontal = event.currentTarget.getAttribute('aria-orientation') === 'horizontal'
    const horizontalKey = event.key === 'ArrowRight' ? 'ArrowDown'
      : event.key === 'ArrowLeft' ? 'ArrowUp'
      : event.key === 'ArrowUp' || event.key === 'ArrowDown' ? '' : event.key
    const next = nextAppRailFocusIndex(horizontal ? horizontalKey : event.key, index, items.length)"""))
    edit(rail+'AppRailMoreMenu.tsx',
        ('const next = appRailSlotCapacity(toolbar.getBoundingClientRect().height - padding)',"""const next = toolbar.getAttribute('aria-orientation') === 'horizontal'
        ? Math.max(0, Math.floor((toolbar.clientWidth - 12) / (Number.parseFloat(style.getPropertyValue('--pw-slot')) || 84)))
        : appRailSlotCapacity(toolbar.getBoundingClientRect().height - padding)"""))
    for bundle,_ in MENU_BUNDLES:
        edit(rail+bundle.split('-')[0]+'.tsx',('side="right"',
             """side={triggerRef.current?.closest('.pw-deck:not([data-fly])') ? 'bottom' : 'right'}"""))

