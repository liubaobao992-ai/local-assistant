"""Materialize an editable source fork from the exact upstream tarball, offline."""
from pathlib import Path
import json
import shutil
import sys
import tempfile
import native, startup_patch, shell_patch, draft_patch, results_patch, welcome_patch, submission_patch
from build import NAME, IDENTITY, SRC, BUILD, UPSTREAM, sha, run, once, cli_launcher, MAIN_MODULES, install_engine, render_identity

def export(target):
    if target.exists():
        raise FileExistsError(f'保留已有目录，请另选新路径 {target}')
    archive=UPSTREAM/'orca-1.4.310.tar.gz'
    if sha(archive.read_bytes()) != (UPSTREAM/'SHA256SUMS').read_text().split()[0]:
        raise ValueError('官方源码包本地校验失败')
    target.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as scratch:
        run('/usr/bin/tar','-xzf',archive,'-C',scratch)
        tree=Path(scratch)/'orca-1.4.310'
        def change(name, fn):
            path=tree/name
            old=path.read_text()
            new=fn(old)
            if new==old:raise RuntimeError(name)
            path.write_text(new)
        def edit(name,*pairs):
            def transform(s):
                for old,new in pairs:s=once(s,old,new)
                return s
            change(name,transform)
        def manifest(text):
            doc=json.loads(text)
            doc.update(name='local-agent-studio', productName=NAME, description='本地助手 · 本机问答、任务分工与成果复核')
            return json.dumps(doc,indent=2,ensure_ascii=False)+'\n'
        change('package.json',manifest)
        change('resources/darwin/bin/orca',cli_launcher)
        edit('config/electron-builder.config.cjs',
            ("const appId = 'com.stablyai.orca'",f"const appId = '{IDENTITY}'"),
            ("productName: 'Orca',",f"productName: '{NAME}',"),
            ("protocols: [{ name: 'Orca', schemes: ['orca'] }],","protocols: [],"),
            ("const MARKDOWN_FILE_EXTENSIONS = ['md', 'markdown', 'mdx']", "const MARKDOWN_FILE_EXTENSIONS = []"),
            ("const TABULAR_FILE_EXTENSIONS = ['csv', 'tsv']", "const TABULAR_FILE_EXTENSIONS = []"),
            ("...createPlatformRustHelperResources('darwin'),",
             "...createPlatformRustHelperResources('darwin'),\n"
             "      { from: 'LICENSE', to: 'ORCA-LICENSE.txt' },\n"
             "      { from: 'resources/studio-engine', to: 'engine' },"))
        edit('src/main/startup/profile-startup/dev-instance-identity.ts',
             ("const BASE_APP_NAME = 'Orca'",f"const BASE_APP_NAME = '{NAME}'"),
             ("const BASE_APP_USER_MODEL_ID = 'com.stablyai.orca'",f"const BASE_APP_USER_MODEL_ID = '{IDENTITY}'"))
        edit('src/shared/settings/default-global-settings.ts',
             ("agentPermissionDefault: 'full-access'", "agentPermissionDefault: 'ask'"),
             ("agentDefaultSurface: 'terminal'", "agentDefaultSurface: 'chat'"),
             ("rightSidebarOpenByDefault: true", "rightSidebarOpenByDefault: false"))
        edit('src/shared/orca-profiles/constants.ts',('rightSidebarOpen: true','rightSidebarOpen: false'))
        edit('src/main/startup/main-process-ready-foundation.ts',
             ('applyAppIcon(nativeSettings.getSettings().appIcon)', 'applyAppIcon(nativeSettings.getSettings().appIcon, true)'))
        edit('src/main/window/desktop-integration/app-icon.ts',
             ('export function applyAppIcon(value: unknown): void {',
              'export function applyAppIcon(value: unknown, initial = false): void {'),
             ('  persistMacDockIcon(value)\n}',
              "  if (!initial || (value !== 'classic' && value !== CUSTOM_APP_ICON_ID)) {\n    persistMacDockIcon(value)\n  }\n}"))
        edit('src/main/startup/configure-process.ts',
             ("join(app.getPath('appData'), 'orca-dev')","join(app.getPath('appData'), 'local-agent-studio-dev')"))
        for name in ['lifecycle/updater-setup','lifecycle/updater-scheduling','lifecycle/updater-menu-checks',
                     'lifecycle/updater-remote-status','nudges/updater-nudge','releases/updater-build-selection']:
            edit('src/main/updater/'+name+'.ts', ('if (!app.isPackaged) {',f"if (!app.isPackaged || app.getName() === '{NAME}') {{"))
        # Include the same broker and engine in a clean source build and in the offline bundle.
        engine=BUILD/'studio-input/engine'
        if not (engine/'mac-ui').is_file():run('/bin/bash',SRC.parents[1]/'build.sh','--engine-only')
        install_engine(tree/'resources/studio-engine')
        native_dir=tree/'native/LocalAssistant'
        native_dir.mkdir(parents=True)
        shutil.copy2(SRC.parent/'PairingQR.swift',native_dir/'PairingQR.swift')
        for script in ('MacControl.swift','automation/MacUI.swift','automation/MaterialReader.swift'):
            shutil.copy2(SRC.parents[1]/script,native_dir/Path(script).name)
        render_identity()
        shutil.copy2(SRC.parent/'Brand.swift',native_dir/'Brand.swift')
        shutil.copyfile(engine.parent/'Fold.icns',tree/'resources/build/icon.icns')
        (tree/'resources/icon.png').write_bytes(native.icon_png(b'ic10'))
        main=tree/'src/main/studio'
        main.mkdir()
        for script in MAIN_MODULES:shutil.copyfile(SRC/script, main/script)
        edit('src/main/index.ts',("import { app, clipboard,", "import './studio/bridge.cjs'\nimport { app, clipboard,"))
        preload=(SRC/'preload.cjs').read_text().replace("  const {contextBridge, ipcRenderer} = require('electron')\n","")
        (tree/'src/preload/studio.js').write_text("import { contextBridge, ipcRenderer } from 'electron'\n"+preload)
        edit('src/preload/index.ts',("import { contextBridge, ipcRenderer }", "import './studio.js'\nimport { contextBridge, ipcRenderer }"))
        web='src/renderer/src/'
        folder=tree/web/'components/studio'
        folder.mkdir()
        for f in ['Assistant.jsx','TaskIntent.js','InstantPlan.js','plan-text-rules.json','Proposal.jsx','ChatMemory.jsx','Submission.js','proposal.css','folio.css','Teams.jsx','Companion.jsx','assistant.css','Desk.jsx','Collaboration.jsx','SceneText.js','Recipes.jsx','Notes.js',
                  'Proof.js','ProofPanel.jsx','TeamAnswer.js','Guidance.jsx','guide.json','input-prompts.json','RecipeData.js','Activity.jsx','desk.css','activity.css']:shutil.copyfile(SRC/f,folder/f)
        (folder/'Assistant.d.ts').write_text("""import type { ComponentType } from 'react'
export function createLocalActions(...args: unknown[]): ComponentType<Record<string,unknown>>
export function createStudioSettings(...args: unknown[]): ComponentType<Record<string,unknown>>
""")
        (folder/'index.ts').write_text("""import * as React from 'react'
import { createLocalActions, createStudioSettings } from './Assistant'
import { useAppStore } from '@/store/index'
import { useBots } from '@/lib/bot-catalog'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import './assistant.css'
import './desk.css'
import './activity.css'
import './proposal.css'
import './folio.css'
export const LocalChatActions = createLocalActions(React,async()=> (await import('../bots/NewBotDialog')).NewBotDialog,useBots,callRuntimeRpc,useAppStore)
export const StudioSettings = createStudioSettings(React,useAppStore)
""")
        def dock(s):
            s="import { LocalChatActions } from '@/components/studio'\n"+s
            begin=s.index("      {composerShown ? (\n        <NativeChatComposer")
            end=s.index("      ) : null}",begin)+len("      ) : null}")
            composer=s[s.index("<NativeChatComposer\n",begin):s.index("      ) : null}",begin)].rstrip()
            return s[:begin]+"""      {composerShown ? (
        pane.agent === 'studio-local' && !transport?.runtimeEnvironmentId ? (
          <div className="studio-composer-scope" data-native-chat-dock-contents="">
            <LocalChatActions key={pane.sessionId} pane={pane} composerRef={composerRef}
              controls={composerStopControls} transport={transport} messages={messages}>
            """+composer+"""
            </LocalChatActions>
          </div>
        ) : ("""+composer+""")
      ) : null}"""+s[end:]
        change(web+'components/native-chat/pane/dock/NativeChatStructuredDockFooter.tsx',dock)
        edit(web+'components/native-chat/session/options/controls/NativeChatSessionOptionPickers.tsx',
             ('<div className="flex min-w-0 items-center text-chat-foreground-faint">',
              '<div data-studio-picker className="flex min-w-0 items-center text-chat-foreground-faint">'))
        edit(web+'components/settings/chat/ChatSettingsSection.tsx',
             ('import { useTranslate }', "import { StudioSettings } from '@/components/studio'\nimport { useTranslate }"),
             ('              <SearchableSetting\n                {...launchEntries.default}',
              """              <StudioSettings settings={settings} updateSettings={updateSettings} hostScope={hostScope} query={query} />
              <SearchableSetting
                {...launchEntries.default}"""))
        edit(web+'components/settings/chat/chat-launch-search.ts',
             ('return Object.values(getChatLaunchEntriesByKey(t))',
              "return [{title:'本地助手维护',targetSectionId:'studio-maintenance',keywords:['本机诊断','旧记录迁移','历史导入','侧栏']},...Object.values(getChatLaunchEntriesByKey(t))]"))
        change(web+'i18n/locales/zh.json',native.simplify_chinese)
        edit(web+'app-shell/startup/use-onboarding-and-feature-tips.ts',
             ('actions.setContextualToursAutoEligible(shouldShowOnboarding(onboarding))',
              "actions.setContextualToursAutoEligible(!('studio' in window) && shouldShowOnboarding(onboarding))"),
             ('if (!isMainWindow()) {', "if ('studio' in window || !isMainWindow()) {"))
        edit(web+'components/sidebar/workspace-card/template/WorktreeCardsIntroNotice.tsx',
             ('if (savedStyle === null || canSwitchCardStyle === null || isPairedWebClientWindow())',
              "if ('studio' in window || savedStyle === null || canSwitchCardStyle === null || isPairedWebClientWindow())"))
        edit('src/main/star-nag/service.ts',
             ('import { BrowserWindow, ipcMain }', 'import { app, BrowserWindow, ipcMain }'),
             ('  start(): void {',f"  start(): void {{\n    if (app.getName() === '{NAME}') return"),
             ('    return this.agentValueMoment.prepare()',
              f"    if (app.getName() === '{NAME}') return {{ status: 'skipped' }}\n    return this.agentValueMoment.prepare()"),
             ('    await handleStarNagOnboardingCompleted({',
              f"    if (app.getName() === '{NAME}') return\n    await handleStarNagOnboardingCompleted({{"))
        change(web+'app-shell/chrome/TitlebarLeftControls.tsx',lambda s:s.replace("{t('auto.App.5096cbbc86', 'Orca')}","{'本地助手'}"))
        edit('src/renderer/index.html',('<title>Orca</title>',f'<title>{NAME}</title>'))
        native.export(tree,edit)
        startup_patch.export(tree,edit)
        shell_patch.export(tree,edit)
        welcome_patch.export(tree,edit)
        draft_patch.export(tree,edit)
        submission_patch.export(tree,edit)
        results_patch.export(tree,edit)
        tree.rename(target)
    print(target)

if __name__=='__main__':
    export(Path(sys.argv[1]).resolve() if len(sys.argv)>1 else BUILD/'LocalAssistant-source')
