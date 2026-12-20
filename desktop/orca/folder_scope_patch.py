"""Review a local enclosing repository before it becomes the active project.

Use the existing registration probe, at the point where the selected path
would change. No extra file discovery, IPC entry point or remote route.
"""
from pathlib import Path

SRC=Path(__file__).parent/'src'
WEB='out/renderer/assets/'


def install(read,put,once):
    # Only repos:add opts in. Host setup has independent registration rules.
    path='out/main/chunks/main-lazy-workspace-DMkfFYvI.js'
    text=once(read(path),'await K4(t,i.path,i.kind,i.displayName)',
              'await K4(t,i.path,i.kind,i.displayName,{reviewRoot:true})')
    anchor='let c=s?.rootPath??t,l=f.sr(t),u=o===`folder`&&!i?.preserveExistingKind'
    put(path,once(text,anchor,
        'if(i?.reviewRoot&&s?.rootPath&&f.sr(s.rootPath)!==f.sr(t))'
        'return{error:"请选择项目范围",studioParentPath:s.rootPath};'+anchor))
    # The local add handler is the sole caller of repos.add in this renderer.
    # Respect cancellation, profile switches, and a newer modal request.
    path=WEB+'client-CbSR-CuJ.js'
    anchor='let e=await window.api.repos.add({path:n,kind:r,...o?{displayName:o}:{}});'
    put(path,once(read(path),anchor,
        'const {activeModal:studioSlot,modalData:studioOwner,activeOrcaProfileId:studioProfile}=t();'+anchor+
        'if("error" in e&&typeof e.studioParentPath==="string"){const a=t();'
        'if(a.activeModal===studioSlot&&a.modalData===studioOwner&&a.activeOrcaProfileId===studioProfile)'
        'a.openModal("confirm-non-git-folder",{folderPath:n,studioParentPath:e.studioParentPath});'
        'return null}'))
    path=WEB+'NonGitFolderDialog-MrMSgb_G.js'
    anchor='let $;return e[49]!==y'
    text=once(read(path),anchor,
        'if(y&&S&&!D&&!O&&typeof c.studioParentPath==="string"&&c.studioParentPath!==S)'
        'return (0,b.jsx)(StudioFolderScope,{path:S,parent:c.studioParentPath,onFolder:I,onCancel:h,'
        'onParent:()=>{let e=r.getState();if(e.activeModal==="confirm-non-git-folder"&&e.modalData===c)'
        'e.openModal("add-repo",{droppedLocalPath:c.studioParentPath})}});'+anchor)
    put(path,text+'\nimport {createFolderScope} from "./shell.js";\n'
        'const StudioFolderScope=createFolderScope(y,{Dialog:te,DialogContent:m,DialogTitle:d,DialogDescription:f});\n')


def export(tree,edit):
    main='src/main/ipc/repos/'
    web='src/renderer/src/'
    studio=tree/web/'components/studio'
    (studio/'FolderScope.jsx').write_bytes((SRC/'FolderScope.jsx').read_bytes())
    edit(web+'components/studio/Shell.d.ts',('export function createStudioShell',"""export function createFolderScope(react:unknown,ui:unknown): ComponentType<{
  path:string, parent:string, onFolder:()=>void, onParent:()=>void, onCancel:()=>void
}>
export function createStudioShell"""))
    edit(main+'repo-creation-handlers.ts',
        ('await addLocalRepoFromPath(store, args.path, args.kind, args.displayName)',
         'await addLocalRepoFromPath(store, args.path, args.kind, args.displayName, { reviewRoot: true })'))
    edit(main+'local-repo-registration.ts',
        ('options?: { preserveExistingKind?: boolean }',
         'options?: { preserveExistingKind?: boolean; reviewRoot?: boolean }'),
        ('| { error: string }>','| { error: string; studioParentPath?: string }>'),
        ('  const reopen =',"""  // Pause before adding (or reusing) a larger project than the folder the user picked.
  if (options?.reviewRoot && gitInfo?.rootPath && normalizeRuntimePathForComparison(resolvedPath) !== pathKey) {
    return { error: '请选择项目范围', studioParentPath: resolvedPath }
  }
  const reopen ="""))
    edit(web+'store/repos/repo-add-actions.ts',
        ('            const result = await window.api.repos.add({',"""            const { activeModal, modalData, activeOrcaProfileId } = get()
            const result = await window.api.repos.add({"""),
        ("            if ('error' in result) {", """            if ('error' in result && 'studioParentPath' in result && typeof result.studioParentPath === 'string') {
              const live = get()
              if (activeModal === live.activeModal && modalData === live.modalData &&
                activeOrcaProfileId === live.activeOrcaProfileId) {
                live.openModal('confirm-non-git-folder', { folderPath: path, studioParentPath: result.studioParentPath })
              }
              return null
            }
            if ('error' in result) {"""))
    edit(web+'components/sidebar/project-admission/dialog/NonGitFolderDialog.tsx',
        ("import { appStoreActions } from '@/store/actions'","""import { appStoreActions } from '@/store/actions'
import { createFolderScope } from '@/components/studio/Shell'

const StudioFolderScope = createFolderScope(React, { Dialog, DialogContent, DialogTitle, DialogDescription })"""),
        ('  return (\n    <Dialog open={isOpen}',"""  const parent = modalData.studioParentPath
  if (isOpen && folderPath && !connectionId && !runtimeEnvironmentId &&
    typeof parent === 'string' && parent !== folderPath) {
    return <StudioFolderScope path={folderPath} parent={parent} onFolder={handleConfirm} onCancel={closeModal}
      onParent={() => {
        const live = useAppStore.getState()
        if (live.activeModal === 'confirm-non-git-folder' && live.modalData === modalData) {
          live.openModal('add-repo', { droppedLocalPath: parent })
        }
      }} />
  }

  return (
    <Dialog open={isOpen}"""))
