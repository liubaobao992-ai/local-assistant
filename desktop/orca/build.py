"""Offline, version-locked macOS build. No changes to the input app or its profiles."""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import struct
import subprocess
import tempfile
import bundles, native, startup_patch, shell_patch, draft_patch, results_patch, welcome_patch, submission_patch
import portrait_patch

BASE = Path(__file__).resolve().parent
PROJECT = BASE.parents[1]
SRC = BASE / "src"
UPSTREAM = PROJECT / "third_party/orca"
BUILD = Path(os.environ.get('LOCAL_AGENT_BUILD_DIR',PROJECT/'build')).resolve()
ORIGINAL = Path(os.environ.get("ORCA_BASE_APP", "/Applications/Orca.app"))
NAME = '本地助手'
DATA_NAME = '本地助手 Studio'
INPUT = BUILD/'studio-input'
PRODUCT = BUILD/'release'
IDENTITY = 'local.mac.LocalAgentStudio'
ASAR_SHA = "5441c6dbce0dbf631f0ea043f696468c44fe553e49d2c79ff221d23cbb4aed95"
RENDERER = 'out/renderer/assets/App-B9wldr1J.js'
RUNTIME = 'out/main/main-runtime.js'
UPDATER = 'out/main/chunks/main-lazy-misc-CQF_Bs76.js'
MAIN_MODULES = ('bridge.cjs','library.cjs','remote.cjs','session.cjs','quick.cjs','drafts.cjs','planning.cjs','plan-text-rules.json','history.cjs','task-journal.cjs','model-probe.cjs','chat-memory.cjs','chat-title.cjs','template-shelf.cjs')
STUDIO_CSS = ('assistant.css','shell.css','drafts.css','preferences.css','welcome.css','desk.css','activity.css','proposal.css','folio.css','workspace.css','task-board.css')
DOCK='out/renderer/assets/NativeChatView-DEjWY8A6.js'

def sha(data):
    return hashlib.sha256(data).hexdigest()

def run(*args):
    subprocess.run(args,check=True)

def render_identity():
    """Use the same original vector artwork for the Dock, chat, and setup screens."""
    INPUT.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=INPUT) as scratch:
        tmp=Path(scratch)
        icons=tmp/'Fold.iconset'
        icons.mkdir()
        run('/usr/bin/xcrun','swiftc','-O','-parse-as-library',BASE/'Brand.swift','-o',tmp/'brand')
        run(tmp/'brand',icons)
        run('/usr/bin/iconutil','-c','icns',icons,'-o',tmp/'Fold.icns')
        (tmp/'Fold.icns').replace(INPUT/'Fold.icns')

def install_engine(destination):
    local = INPUT/'engine'
    shutil.copytree(local,destination)
    for script in destination.glob('*.py'):
        source=PROJECT/script.name
        if not source.exists():source=PROJECT/'desktop'/script.name
        shutil.copyfile(source,script)
    shutil.copyfile(SRC/'studio_intent.py',destination/'studio_intent.py')
    shutil.copyfile(SRC/'guide.json',destination/'guide.json')
    shutil.copyfile(SRC/'input-prompts.json',destination/'input-prompts.json')
    shutil.copyfile(SRC/'studio_journal.py',destination/'studio_journal.py')
    shutil.copyfile(SRC/'studio_arena.py',destination/'studio_arena.py')
    shutil.copyfile(PROJECT/'studio_delivery.py',destination/'studio_delivery.py')
    shutil.copyfile(PROJECT/'studio_allocation.py',destination/'studio_allocation.py')
    shutil.copyfile(SRC/'studio_memory.py',destination/'studio_memory.py')
    shutil.copyfile(SRC/'studio_pastes.py',destination/'studio_pastes.py')
    shutil.copyfile(SRC/'studio_planning.py',destination/'studio_planning.py')
    shutil.copyfile(SRC/'plan-text-rules.json',destination/'plan-text-rules.json')
    shutil.copyfile(SRC/'studio_aside.py',destination/'studio_aside.py')
    qr=destination/'studio-qr'
    run('/usr/bin/xcrun','swiftc','-O',BASE/'PairingQR.swift','-o',qr)
    run('/usr/bin/codesign','--force','--sign','-',qr)

def once(s, old, new):
    if s.count(old) != 1:
        raise ValueError(f'版本不匹配，未修改原版文件 ({old})')
    return s.replace(old,new)

def cli_launcher(s):
    return once(s,'ELECTRON="$CONTENTS/MacOS/Orca"',
                f'ELECTRON="$CONTENTS/MacOS/{NAME}"\n'
                'export ORCA_USER_DATA_PATH="${ORCA_USER_DATA_PATH:-$HOME/Library/Application Support/'+DATA_NAME+'}"')

def renderer(s):
    if sha(s.encode()) != '2994d9f95ed88f9cae30aca7698e3ff9bbfd2618f3e7679f60990107a899aea7':
        raise ValueError("工作区版本不匹配")
    s=once(s,'className:`titlebar-app-name`,"aria-label":r(`auto.App.5096cbbc86`,`Orca`)','className:`titlebar-app-name`,"aria-label":`本地助手`')
    s=once(s,'className:`titlebar-app-name-main`,children:r(`auto.App.5096cbbc86`,`Orca`)','className:`titlebar-app-name-main`,children:`本地助手`')
    # Leave manual tours, sidebar preferences and explicit setup available.
    # The first chat should not be covered by competing automatic tutorials.
    s=once(s,'om.setContextualToursAutoEligible(W$(t))','om.setContextualToursAutoEligible(!window.studio&&W$(t))')
    s=once(s,'if(!Rf())return;let e=j8n({activeModal:', 'if(window.studio||!Rf())return;let e=j8n({activeModal:')
    s=once(s,'if(i===null||a===null||Er())return;let e=K.getState();if(i===`v2`)',
           'if(window.studio||i===null||a===null||Er())return;let e=K.getState();if(i===`v2`)')
    return s

def dock(s):
    # Same React and composer reference as the stock NativeChatStructuredDockFooter.
    # The Git/terminal/third-party agent lanes get no custom control or transport.
    original="(0,$.jsx)(hc,{ref:i,terminalTabId:n.tabId,paneKey:r,draftScopeKey:lr(n.sessionId),targetPtyId:null,agent:n.agent,...u,unavailableHint:c.unavailableHint,steerHead:d,structuredTransport:f,notices:p,recallSource:{messages:m,withoutImageMarkers:!0}})"
    children='(0,$.jsx)(LocalChatActions,{pane:n,composerRef:i,transport:f,messages:m,controls:u,children:'+original+'},n.sessionId)'
    # The wrapper is display:contents. Let the native fitter measure its children
    # instead of comparing the pinned composer against a zero-height box.
    local='(0,$.jsxs)(`div`,{className:`studio-composer-scope`,"data-native-chat-dock-contents":"",children:['+children+']})'
    s=once(s,original,'(n.agent==="studio-local"&&!f?.runtimeEnvironmentId?'+local+':'+original+')')
    return s+'\nimport {createLocalActions} from "./assistant.js";\nimport {cO as useLocalBots} from "./App-B9wldr1J.js";\nimport {ent as localRpc} from "./client-CbSR-CuJ.js";\nconst LocalChatActions=createLocalActions(Z,async()=>(await import("./NewBotDialog-DNK1ZU_G.js")).t,useLocalBots,localRpc,Ae);\n'

def updates(s):
    # A normal launch only has to paint the Dock tile. Do not invoke
    # AppleScript or delete Finder metadata just to clear the default icon.
    s=once(s,'s.a_(p.getSettings().appIcon),!N.app.isPackaged',
           's.a_(p.getSettings().appIcon,!0),!N.app.isPackaged')
    # Disable only unsolicited requests to star the upstream project. Keep
    # explicit links, credit and the user's existing preferences unchanged.
    for start,skip in [('start(){Hc(this.store,this.stats)','return'),
                       ('async prepareAgentValueMoment(){return this.agentValueMoment.prepare()', 'return {status:"skipped"}'),
                       ('async onboardingCompleted(){await Vc({store:this.store,','return')]:
        s=once(s,start,start.replace('{','{if(N.app.getName()==="本地助手")'+skip+';',1))
    # Map the local-build policy onto all six release-update entry points.
    for tail in ['return this.sendStatus({state:`not-available`}),!1',
                 '{this.sendStatus({state:`not-available`,userInitiated:!0});return}',
                 'this.sendStatus({state:`not-available`,userInitiated:!0});else if',
                 '||this.nudgeCheckInFlight', 'return{installMode:this.updateInstallMode,automatic:!1',
                 'return;let i=this.getAutoUpdater();Sv()']:
        s=once(s,'!N.app.isPackaged)'+tail if not tail.startswith('||') else '!N.app.isPackaged'+tail,
               'N.app.getName()===`本地助手`||!N.app.isPackaged'+(')' if not tail.startswith('||') else '')+tail)
    return s

def asar(resources):
    # Retain the release's packed/unpacked layout, including helper executables.
    path=resources/'app.asar'
    data=path.read_bytes()
    if sha(data)!=ASAR_SHA: raise ValueError('请使用 Orca 1.4.310 macOS arm64 官方安装包')
    _,size,_,length=struct.unpack_from('<IIII',data)
    header=json.loads(data[16:16+length])
    unpacked=resources/'app.asar.unpacked'
    def entry(file):
        node=header
        for key in file.split('/'):node=node.setdefault('files',{}).setdefault(key,{})
        return node
    def read(file):
        if file in updated:return updated[file].decode()
        meta=entry(file)
        if meta.get('unpacked'):return (unpacked/file).read_text()
        offset=8+size+int(meta['offset'])
        return data[offset:offset+meta['size']].decode()
    updated={}
    def put(file,content,loose=False):
        meta=entry(file)
        blob=content if isinstance(content,bytes) else content.encode()
        if loose or meta.get('unpacked'):
            meta['unpacked']=True
            (unpacked/file).write_bytes(blob)
        else:updated[file]=blob
        block=4194304
        meta['size']=len(blob)
        meta['integrity']={'algorithm':'SHA256','hash':sha(blob),'blockSize':block,
                           'blocks':[sha(blob[i:i+block]) for i in range(0,len(blob),block)]}
    package=json.loads(read('package.json'))
    package.update(name='local-agent-studio',productName=NAME,description='本地助手 · 本机问答、任务分工与成果复核')
    put('package.json',json.dumps(package,ensure_ascii=False))
    # Electron sets its own Dock tile after launch. Its settings preview is
    # a separate bundled asset. Leave alternate and user-imported icons alone.
    for asset,chunk in (('resources/icon.png',b'ic10'),('out/renderer/assets/icon-DcVXyfru.png',b'ic08')):
        if not (unpacked/asset).is_file() or not entry(asset).get('unpacked'):
            raise ValueError(f"应用图标资源不匹配 {asset}")
        put(asset,native.icon_png(chunk))
    rt=once(read(RUNTIME),'Rt=`Orca`,zt=`com.stablyai.orca`',f'Rt=`{NAME}`,zt=`{IDENTITY}`')
    rt=once(rt,'new t.Notification({title:`Orca`,body:r.t_(`tray.minimizeNotice.body`,`Orca is still running in the system tray`)})',
               f'new t.Notification({{title:`{NAME}`,body:r.t_(`tray.minimizeNotice.body`,`{NAME}仍在菜单栏中运行`)}})')
    rt=once(rt,'minWidth:600,minHeight:400,title:i?.title??`Orca`,show:!1',
               f'minWidth:600,minHeight:400,title:i?.title??`{NAME}`,show:!1')
    rt=once(rt,"let r=`Orca's installation is incomplete:", f"let r=`{NAME}安装不完整:")
    put(RUNTIME,rt)
    put(UPDATER,updates(read(UPDATER)))
    icons='out/main/chunks/main-startup-DGFRPnFI.js'
    startup=once(read(icons),'function qt(e){let t=Rt(e);','function qt(e,initial=!1){let t=Rt(e);')
    startup=once(startup,'e.isDestroyed()||e.setIcon(t);ree(e)}}',
        'e.isDestroyed()||e.setIcon(t);if(!initial||(e!=="classic"&&e!=="custom"))ree(e)}}')
    startup=once(startup,'function lr(){return sr?sr.label?`Orca DEV (${sr.label})`:`Orca DEV`:`Orca`}',
        f'function lr(){{return sr?sr.label?`{NAME} (${{sr.label}})`:`{NAME}`:`{NAME}`}}')
    startup=once(startup,'sQ=(e,t)=>e===`main`||!t||t===e?`Orca`:P(`menu.windowTitleFormat`,`{{title}} \\u2014 Orca`,{title:t})',
        f'sQ=(e,t)=>e===`main`||!t||t===e?`{NAME}`:P(`menu.windowTitleFormat`,`{{{{title}}}} \\u2014 {NAME}`,{{title:t}})')
    startup=once(startup,'getAllBaseTitles:()=>{let t=new Map([[o.IVt,`Orca`]]);',
        f'getAllBaseTitles:()=>{{let t=new Map([[o.IVt,`{NAME}`]]);')
    startup=startup.replace("`Orca's graphics process has crashed repeatedly.`", f"`{NAME}图形进程多次异常重启。`")
    startup=startup.replace("`Orca's server isn't installed in ", "`远程服务未安装于 ")
    put(icons,startup)
    put('out/main/index.js',once(read('out/main/index.js'),"module.exports = require('./main-runtime.js')",
        "require('./studio/bridge.cjs')\nmodule.exports = require('./main-runtime.js')"))
    for file in MAIN_MODULES:put('out/main/studio/'+file,(SRC/file).read_text())
    put(DOCK,dock(read(DOCK)))
    picker='out/renderer/assets/NativeChatComposer-DEGgYX84.js'
    put(picker,once(read(picker),'className:`flex min-w-0 items-center text-chat-foreground-faint`',
        '"data-studio-picker":!0,className:`flex min-w-0 items-center text-chat-foreground-faint`'))
    chat_settings='out/renderer/assets/settings-interface-secondary-section-renderers-DPKaQPKv.js'
    opening='children:[(0,$.jsx)(xi,{...T.default,'
    cs_src=once(read(chat_settings),opening,
        'children:[(0,$.jsx)(StudioSettings,{settings:n,updateSettings:r,hostScope:f,query:g}),(0,$.jsx)(xi,{...T.default,')
    cs_src=once(cs_src,'~/orca','~/workspace')
    cs_src=cs_src.replace('https://orca.dev/plugins?kind=translations','https://github.com/liubaobao992-ai/local-assistant')
    put(chat_settings,cs_src+'\nimport {createStudioSettings} from "./assistant.js";\nconst StudioSettings=createStudioSettings(ns,G);\n')
    proj_parent='out/renderer/assets/runtime-create-project-parent-9kzLpDCa.js'
    put(proj_parent,once(read(proj_parent),'`~/orca/projects`','`~/Projects`'))
    help_items='out/renderer/assets/HelpMenuItems-C4qHUwBc.js'
    put(help_items,once(read(help_items),
        'me=`https://orca.dev/docs`,he=`https://orca.dev/changelog`,ge=`https://github.com/stablyai/orca`',
        'me=`https://github.com/liubaobao992-ai/local-assistant`,he=`https://github.com/liubaobao992-ai/local-assistant/releases`,ge=`https://github.com/liubaobao992-ai/local-assistant`'))
    navigation='out/renderer/assets/useSettingsNavigationMetadata-4NHyYahd.js'
    put(navigation,once(read(navigation),'...p?Bt(f):[],lo(i),',
        '...p?[{title:"本地助手维护",targetSectionId:"studio-maintenance",keywords:["开源许可","关于","本机诊断","旧记录迁移","历史导入","侧栏"]},...Bt(f)]:[],lo(i),'))
    mac_catalog='out/main/chunks/zh-Bdku1zTA.js'
    locale='out/renderer/assets/zh-GOEdiHsT.json'
    put(mac_catalog,native.local_mac_menu(read(mac_catalog),json.loads(read(locale))))
    put(locale,native.simplify_chinese(read(locale)))
    put('out/main/chunks/en-B2fUm8O9.json',native.rebrand_json_catalog(read('out/main/chunks/en-B2fUm8O9.json')))
    for extra_main in ('zh-Hant-Cxme50W_.js','de-Jq-JyhOV.js','es-2z_J9YOt.js','fr-hc0QAWk6.js',
                       'ja-BJ8M9fo6.js','ko-B_ChlIzv.js','pt-ZVoeLoAe.js','ru-BaPcPPbv.js','tr-BWP4Rizd.js'):
        p_main='out/main/chunks/'+extra_main
        put(p_main,native.rebrand_js_catalog(read(p_main)))
    for extra_web in ('zh-Hant-JYe5H8Ua.json','de-4oyx0rCv.json','es-o0XATpeD.json','fr-CyZZkqbe.json',
                      'ja-D8Opk3M0.json','ko-B1CA9t3m.json','pt-DYbDIPZH.json','ru-C44wav4F.json','tr-COOg8S10.json'):
        p_web='out/renderer/assets/'+extra_web
        put(p_web,native.rebrand_json_catalog(read(p_web)))
    put('out/preload/index.js',read('out/preload/index.js')+'\n'+(SRC/'preload.cjs').read_text())
    put(RENDERER,renderer(read(RENDERER)))
    for layer in ('out/main/chunks/node-cli-startup-C9ZP0LED.js','out/renderer/assets/client-CbSR-CuJ.js'):
        defaults=once(read(layer),'browserExtensionsEnabled:!0,agentDefaultSurface:`terminal`',
                      'browserExtensionsEnabled:!0,agentDefaultSurface:`chat`')
        defaults=once(defaults,'rightSidebarOpenByDefault:!0','rightSidebarOpenByDefault:!1')
        defaults=once(defaults,'sidebarWidth:280,rightSidebarOpen:!0,rightSidebarTab:`explorer`',
                      'sidebarWidth:280,rightSidebarOpen:!1,rightSidebarTab:`explorer`')
        put(layer,once(defaults,'agentYoloDefaultsMigrated:!0,agentPermissionDefault:`full-access`',
                       'agentYoloDefaultsMigrated:!0,agentPermissionDefault:`ask`'))
    put('out/renderer/index.html',once(read('out/renderer/index.html'),'<title>Orca</title>',
        f'<title>{NAME}</title>\n    <link rel="stylesheet" href="./assets/assistant.css">'))
    put('out/renderer/popout.html',once(read('out/renderer/popout.html'),'<title>Orca Agent Dashboard</title>',f'<title>{NAME}面板</title>'))
    put('out/renderer/space.html',once(read('out/renderer/space.html'),'<title>Orca Space Beta</title>',f'<title>{NAME}空间</title>'))
    put('out/renderer/web-index.html',once(read('out/renderer/web-index.html'),'<title>Orca Web</title>',f'<title>{NAME}网页端</title>'))
    for file in ('assistant.js','assistant.css'):put('out/renderer/assets/'+file,(SRC/file).read_text(),True)
    for file in native.PATHS:put(file,native.patch(file,read(file)))
    put('out/renderer/assets/assistant.css','\n'.join((SRC/f).read_text() for f in STUDIO_CSS),True)
    startup_patch.install(read,put,once)
    shell_patch.install(read,put,once)
    welcome_patch.install(read,put,once)
    draft_patch.install(read,put)
    submission_patch.install(read,put,once)
    results_patch.install(read,put)
    portrait_patch.install(read,put,once)
    buf=bytearray()
    def write(node,prefix=''):
        for key,meta in node['files'].items():
            file=prefix+key
            if 'files' in meta:write(meta,file+'/')
            elif not meta.get('unpacked') and 'link' not in meta:
                if file in updated:blob=updated[file]
                else:
                    pos=8+size+int(meta['offset'])
                    blob=data[pos:pos+meta['size']]
                meta['offset']=str(len(buf))
                buf.extend(blob)
    write(header)
    raw=json.dumps(header,ensure_ascii=False,separators=(',',':')).encode()
    padding=bytes(-len(raw)%4)
    size=len(raw)+len(padding)+8
    path.write_bytes(struct.pack('<IIII',4,size,size-4,len(raw))+raw+padding+buf)
    return sha(raw)

def main():
    bundles.verify()
    PRODUCT.mkdir(parents=True,exist_ok=True)
    if ORIGINAL.is_dir():return assemble(ORIGINAL)
    with tempfile.TemporaryDirectory(dir=BUILD) as tmp:
        run('/usr/bin/ditto','-x','-k',PROJECT/'build/.rollback/orca-release.zip',tmp)
        assemble(Path(tmp)/'Orca.app')

def assemble(original):
    target=PRODUCT/(NAME+'.app')
    if target.exists():
        if target.is_symlink() or plistlib.loads((target/'Contents/Info.plist').read_bytes())['CFBundleIdentifier']!=IDENTITY:
            raise RuntimeError("同名 App 已存在")
        if str(target) in subprocess.check_output(['/bin/ps','-axo','comm='],text=True):
            raise RuntimeError("构建产物正在运行，已保留")
    run('/usr/bin/codesign','--verify','--deep','--strict',original)
    if sha((UPSTREAM/'orca-1.4.310.tar.gz').read_bytes())!=(UPSTREAM/'SHA256SUMS').read_text().split()[0]:
        raise RuntimeError('源码包校验未通过')
    local=INPUT
    if not (local/'engine/mac-ui').exists():run('/bin/bash',PROJECT/'desktop/build.sh','--engine-only')
    render_identity()
    with tempfile.TemporaryDirectory(dir=BUILD) as scratch:
        stage=Path(scratch)/(NAME+'.app')
        run('/bin/cp','-cR',original,stage)
        contents=stage/'Contents'
        resources=contents/'Resources'
        info=contents/'Info.plist'
        config=plistlib.loads(info.read_bytes())
        config.update(CFBundleName=NAME, CFBundleDisplayName=NAME, CFBundleIdentifier=IDENTITY,CFBundleExecutable=NAME,
                      LSMinimumSystemVersion='14.0', NSHumanReadableCopyright='本地助手 © 2026 Local Assistant (MIT)')
        for pkey, pval in list(config.items()):
            if isinstance(pval, str) and 'Orca' in pval:
                config[pkey] = pval.replace('Orca allows', f'{NAME} allows').replace('Orca', NAME)
        (contents/'MacOS/Orca').rename(contents/'MacOS'/NAME)
        for helper in list((contents/'Frameworks').glob('Orca Helper*.app')):
            hinfo=helper/'Contents/Info.plist'
            props=plistlib.loads(hinfo.read_bytes())
            old=props['CFBundleExecutable']
            new=old.replace('Orca',NAME,1)
            binary=helper/'Contents/MacOS'/old
            binary.rename(binary.with_name(new))
            props['CFBundleExecutable']=new
            props['CFBundleName']=new
            props['CFBundleIdentifier']=props['CFBundleIdentifier'].replace('com.stablyai.orca',IDENTITY)
            props['CFBundleDisplayName']=new
            props['NSHumanReadableCopyright']='本地助手 © 2026 Local Assistant (MIT)'
            for hk, hv in list(props.items()):
                if isinstance(hv, str) and 'Orca' in hv:
                    props[hk] = hv.replace('Orca', NAME)
            hinfo.write_bytes(plistlib.dumps(props))
            destination=helper.with_name(new+'.app')
            helper.rename(destination)
            run('/usr/bin/codesign','--force','--sign','-',destination)
        # The standard Orca scheme belongs to the user's existing installation.
        nativeConfig=plistlib.loads((PROJECT/'desktop/Info.plist').read_bytes())
        for key in ('NSAppleEventsUsageDescription','NSLocalNetworkUsageDescription','UTExportedTypeDeclarations'):
            config[key]=nativeConfig[key]
        config.pop('CFBundleURLTypes',None)
        config.pop('CFBundleDocumentTypes',None)
        config['ElectronAsarIntegrity']['Resources/app.asar']['hash']=asar(resources)
        info.write_bytes(plistlib.dumps(config))
        cli=resources/'bin/orca'
        cli.write_text(cli_launcher(cli.read_text()))
        run('/bin/bash','-n',cli)
        shutil.copyfile(local/'Fold.icns',resources/'icon.icns')
        shutil.copyfile(PROJECT/'LICENSE',resources/'LICENSE.txt')
        install_engine(resources/'engine')
        shutil.copyfile(SRC/'studio_acp.py',resources/'bin/studio-local')
        (resources/'bin/studio-local').chmod(0o755)
        run('/usr/bin/python3','-I','-B','-c','import runpy,sys;runpy.run_path(sys.argv[1])',resources/'engine/bridge.py')
        shutil.rmtree(resources/'node-compile-cache',ignore_errors=True)
        (resources/'app-update.yml').unlink(missing_ok=True)
        (resources/'orca-local-build.json').unlink(missing_ok=True)
        run('/usr/bin/codesign','--force','--sign','-',stage)
        run('/usr/bin/codesign','--verify','--strict','--deep',stage)
        old=Path(scratch)/'old.app'
        if target.exists():target.rename(old)
        try:stage.rename(target)
        except BaseException:
            if old.exists():old.rename(target)
            raise
    print(target)

if __name__=='__main__':main()
