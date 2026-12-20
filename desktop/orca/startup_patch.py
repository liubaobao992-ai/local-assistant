"""Preserve each task's fallback and the upstream one-task-per-turn runner."""
from pathlib import Path

GATE=Path(__file__).parent/'src/FirstPaint.js'
STARTUP='out/main/chunks/main-startup-DGFRPnFI.js'
DEFER='src/main/startup/main-window/first-window-deferral.ts'


def install(read,put,once):
    original=('function ide(e,t){let n=!1,r=()=>{n||(n=!0,clearTimeout(i),rde(e))},'
              'i=setTimeout(r,t);i.unref?.();let a=()=>{C.app.once(`browser-window-created`,'
              '(e,t)=>{Af(t.webContents)?a():t.once(`ready-to-show`,r)})};a()}')
    gate=once(GATE.read_text(),'export function createFirstPaintQueue','function createFirstPaintQueue')
    slot=('\n'+gate+'\nvar studioFirstPaint;function ide(e,t){'
          '(studioFirstPaint??=createFirstPaintQueue(C.app,Af,rde))(e,t)}')
    put(STARTUP,once(read(STARTUP),original,slot))
    # The PR refresh incarnation exists only in the separate backend. Keep
    # the listener and the local main-owned PR refresh endpoint untouched.
    preload='out/preload/index.js'
    text=read(preload)
    if text.count('var Hp=Vp()===`backend`,')!=1:raise ValueError('桌面进程模式不匹配')
    put(preload,once(text,'if(Iu.add(t),Lu)t();else{let t=Ru;e.ipcRenderer.invoke(Fu)',
        'if(Iu.add(t),Lu)t();else if(Hp){let t=Ru;e.ipcRenderer.invoke(Fu)'))


def export(tree,edit):
    edit('src/preload/api/github/gh-bridge-pull-requests-and-work-items.ts',
        ("import { ipcRenderer } from 'electron'", """import { ipcRenderer } from 'electron'
import { ORCA_DESKTOP_CORE_OWNER_IS_BACKEND } from '../../../shared/backend/desktop-core-owner-switch'"""),
        ('    } else {\n      // A window that loads after',
         '    } else if (ORCA_DESKTOP_CORE_OWNER_IS_BACKEND) {\n      // A window that loads after'))
    folder=tree/'src/main/studio'
    (folder/GATE.name).write_bytes(GATE.read_bytes())
    (folder/'FirstPaint.d.ts').write_text("""type Task = () => void
export function createFirstPaintQueue<Contents>(
  app: unknown,
  isHidden: (contents: Contents) => boolean,
  enqueue: (task: Task) => void
): (task: Task, fallbackMs: number) => void
""")
    old="""export function runAfterFirstWindowShown(task: () => void, fallbackMs: number): void {
  let ran = false
  const run = (): void => {
    if (ran) {
      return
    }
    ran = true
    clearTimeout(fallback)
    enqueueDeferredTask(task)
  }
  const fallback = setTimeout(run, fallbackMs)
  fallback.unref?.()
  const waitForAppWindow = (): void => {
    app.once('browser-window-created', (_event: Electron.Event, window: BrowserWindow) => {
      // A hidden helper (such as a launch cookie restore's) is not the first app window.
      if (isHiddenHelperContents(window.webContents)) {
        waitForAppWindow()
        return
      }
      window.once('ready-to-show', run)
    })
  }
  waitForAppWindow()
}"""
    edit(DEFER,("import { app, type BrowserWindow } from 'electron'",
                "import { app } from 'electron'\nimport { createFirstPaintQueue } from '../../studio/FirstPaint'"),
         (old,"""export const runAfterFirstWindowShown = createFirstPaintQueue(
  app,
  isHiddenHelperContents,
  enqueueDeferredTask
)"""))
