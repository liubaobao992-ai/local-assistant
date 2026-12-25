"""Pinned registration of Studio's own ACP agent. Leave all vendor providers intact."""
from pathlib import Path
import os
import base64
import json
import re
import shutil

# Keep ACP paths relative to the running copy, even for a bundled Node worker.
# The account home is a per-profile session cache. Orca owns the visible journal.
AGENT = 'studio-local'
BIN = 'studio-local'
CHUNK = 'out/main/chunks/'
WEB = 'out/renderer/assets/'
ASSETS = (
    'node-cli-ClRNG_h0.js', 'node-cli-startup-C9ZP0LED.js', 'node-cli-zod-shared-BM5KJEnI.js',
    'node-daemon-scanner-shared-rPN82RvQ.js','node-daemon-zod-isolated-DHaZmhkK.js',
    'node-workers-zod-light-startup-DKVbwQ_Z.js', 'node-workers-zod-startup-BE6AjPk-.js',
    'packed-backend-Xk6-fdy8.js','packed-backend-startup-CJ-Sk8Ba.js','packed-workers-startup-BTvQY7mY.js',
)
RENDERERS = ('NativeChatQueuedMessageRowTools-1FHSmNOE.js','BotSettingsView-CmhFoujk.js','agent-catalog-iSeW9UjN.js','client-CbSR-CuJ.js',
             'markdown-preview-document-engine-Dle8Fx6Q.js')
PATHS = [CHUNK+x for x in ASSETS]+[WEB+x for x in RENDERERS]
SPEC = """{agent:'studio-local',command:w.resolve(__dirname,'../../../../bin/studio-local'),
ignoreAgentCommandSetting:true,args:()=>['--acp'],env:{},dialect:{linksFileMentions:true,requestEndsWithPrompt:method=>method==='session/request_permission'},loginCommand:[],
account:Mw('STUDIO_ACCOUNT_HOME',()=>w.join(n.Hy(),'LocalAssistant','Native')),
installDirectories:()=>[],modelDiscovery:{kind:'command',args:['--list-models'],parse:Zkr,
listingNamesConfiguredModel:false},directBridgedMcp:true,modelConfigFiles:()=>[w.join(n.Hy(),'LocalAssistant','teams-revision')],instructions:Ydr,transcriptImport:null,
sessionHistory:{rowAgents:[],resumeAgents:[],rowSessionId:e=>e.handle.nativeId,parseResumeArgs:()=>null}}"""

def icon_png(chunk):
    """Reuse one of the rendered ICNS PNGs so macOS and Electron share the same art."""
    data=(Path(os.environ.get("LOCAL_AGENT_BUILD_DIR",Path(__file__).resolve().parents[2]/"build"))/"studio-input/Fold.icns").read_bytes()
    pos=8
    while pos+8<=len(data):
        size=int.from_bytes(data[pos+4:pos+8],"big")
        if size<8 or size>len(data)-pos:break
        if data[pos:pos+4]==chunk and data[pos+8:pos+16]==b"\x89PNG\r\n\x1a\n":
            return data[pos+8:pos+size]
        pos+=size
    raise ValueError(f"缺少本地助手图标 {chunk!r}")

def icon_url():
    return "data:image/png;base64,"+base64.b64encode(icon_png(b"ic12")).decode()

def catalog_entry():
    return ("{id:'studio-local',label:'本地助手',cmd:'studio-local',searchAliases:['local','sushi','qwen','studio'],"
            "homepageUrl:'https://github.com/liubaobao992-ai/local-assistant',iconUrl:'"+icon_url()+"'}")

WELCOME = "{title:'今天想做什么？',subtitle:null}"
def patch(path, text):
    # A release digest is also verified before any entry is opened.
    original=text
    def sub(needle,new):
        nonlocal text
        if needle in text:
            text=text.replace(needle,new)
    def must(needle,new):
        if text.count(needle)!=1:
            raise ValueError('Orca registration anchor mismatch: '+path+' '+needle)
        sub(needle,new)
    if path==WEB+'client-CbSR-CuJ.js':
        must('function cTr(e){return`${Gp(e)} Chat`}', 'function cTr(e){return e==="studio-local"?"新对话":`${Gp(e)} Chat`}')
    if path==CHUNK+'packed-backend-startup-CJ-Sk8Ba.js':
        must('function PGn(e){return`${s.zu(e)} Chat`}', 'function PGn(e){return e==="studio-local"?"新对话":`${s.zu(e)} Chat`}')
    sub('claude:{detectCmd:`claude`,', '"studio-local":{detectCmd:`studio-local`,promptInjectionMode:`argv`},claude:{detectCmd:`claude`,')
    sub('claude:`Claude`,"claude-agent-teams":', '"studio-local":`本地助手`,claude:`Claude`,"claude-agent-teams":')
    sub('`claude.claude-agent-teams.openclaude.codex.', '`studio-local.claude.claude-agent-teams.openclaude.codex.')
    sub('`claude-code.claude-agent-teams.codebuddy.openclaude.', '`studio-local.claude-code.claude-agent-teams.codebuddy.openclaude.')
    sub('defaultTuiAgent:null,disabledTuiAgents:[...', 'defaultTuiAgent:`studio-local`,disabledTuiAgents:[...')
    sub('[`claude`,`codex`,`grok`,`opencode`,`opencode2`,`omp`,`copilot`,`cursor`,`kimi`',
        '[`studio-local`,`claude`,`codex`,`grok`,`opencode`,`opencode2`,`omp`,`copilot`,`cursor`,`kimi`')
    sub('[`claude`,`codex`,`antigravity`,`grok`,`opencode`,`omp`,`pi`',
        '[`studio-local`,`claude`,`codex`,`antigravity`,`grok`,`opencode`,`omp`,`pi`')
    sub('"qoder-cn":null};','"studio-local":null,"qoder-cn":null};')
    sub('"qoder-cn":`qoder-cn`,gemini:', '"studio-local":`studio-local`,"qoder-cn":`qoder-cn`,gemini:')
    sub('"qoder-cn":!0,gemini:', '"studio-local":!0,"qoder-cn":!0,gemini:')
    for code in ['E','z_']:
        sub('"qoder-cn":'+code+'};','"studio-local":{modes:[`ask`]},"qoder-cn":'+code+'};')
    if 'NativeChatQueuedMessageRowTools-' in path:
        must('case`empty`:{let e=r?t(r):`the agent`;','case`empty`:{if(r==="studio-local")return '+WELCOME+';let e=r?t(r):`the agent`;')
    if 'agent-catalog-' in path:
        must('return[{id:`claude`,label:', 'return['+catalog_entry()+',{id:`claude`,label:')
    if path.endswith('node-cli-ClRNG_h0.js'):
        must('c=Nu(i,s,r);if(r!==`wsl`)',"""c=Nu(i,s,r);
if(r==='darwin'&&i.some(x=>x.id==='studio-local')&&!c.includes('studio-local')&&require('node:fs').existsSync(require('node:path').resolve(__dirname,'../../../../bin/studio-local')))c.unshift('studio-local');
if(r!==`wsl`)""")
    if 'packed-backend-startup-' in path:
        must('Wkr,eAr];function uP(', 'Wkr,eAr,'+SPEC+'];function uP(')
    if 'packed-backend-X' in path or 'BotSettingsView-' in path:
        must('`dsh`,`qoder-cn`]', '`dsh`,`qoder-cn`,`studio-local`]')
    if text==original: raise ValueError('No local-agent registration in '+path)
    return text

def export(tree, edit):
    """Apply the same registrations to the editable TypeScript release."""
    shutil.copyfile(Path(__file__).with_name('src')/'studio-executable.ts',
                    tree/'src/main/studio/studio-executable.ts')
    def prefix(name, old, value):
        edit("src/"+name+".ts",(old,"  "+value+"\n"+old))
    catalog="shared/agent-launch/catalog/"
    prefix(catalog+'tui-agent', "  | 'claude'\n", "| 'studio-local'")
    prefix(catalog+'tui-agent-config', "  claude: {", "'studio-local': { detectCmd: 'studio-local', promptInjectionMode: 'argv' },")
    prefix("shared/agent-session/conversation-naming/agent-session-chat-label",
           "  return `${formatAgentTypeLabel(agent)} Chat`", "if (agent === 'studio-local') return '新对话'")
    prefix(catalog+'tui-agent-display-names', "  claude: 'Claude',", "'studio-local': '本地助手',")
    prefix(catalog+'tui-agent-selection',"  'claude',","'studio-local',")
    prefix("shared/bots/bot-agents","  'claude',","'studio-local',")
    prefix("shared/bots/bot-skill-projects","  'qoder-cn'","'studio-local',")
    prefix("shared/telemetry/schemas/telemetry-property-schemas","  'claude-code',","'studio-local',")
    prefix("shared/agent-status/identity/agent-kind","  claude: 'claude-code',","'studio-local': 'studio-local',")
    prefix("shared/agent-status/presentation/agent-type-icon-agent","  claude: true,","'studio-local': true,")
    prefix("shared/native-chat/input/commands/native-chat-agent-profiles","  'qoder-cn': null","'studio-local': null,")
    support="shared/agent-launch/permissions/agent-chat-permission-support"
    prefix(support,"  'claude',","'studio-local',")
    prefix(support,"  claude: CLAUDE_CHAT_PERMISSION_MODES,","'studio-local': { modes: ['ask'] },")
    edit("src/shared/settings/default-global-settings.ts",("defaultTuiAgent: null","defaultTuiAgent: 'studio-local'"))
    edit("src/renderer/src/lib/agent-catalog/agent-catalog-entries-primary.ts",("  return [\n","  return [\n    "+catalog_entry()+",\n"))
    edit("src/renderer/src/components/native-chat/host-access/NativeChatEmptyState.tsx",
         ("      const agentName = agent ?", "      if (agent === 'studio-local') return "+WELCOME+"\n      const agentName = agent ?"))
    edit("src/main/preflight/installed-agent-detection.ts",
         ("import { homedir }", "import { existsSync } from 'node:fs'\nimport { studioExecutable } from '../studio/studio-executable'\nimport { homedir }"),
         ("  const detected = resolveDetectedTuiAgentIds(commands, found, runtime)","""  const detected = resolveDetectedTuiAgentIds(commands, found, runtime)
  if (runtime === 'darwin' && commands.some(({id}) => id === 'studio-local') &&
      !detected.includes('studio-local') && existsSync(studioExecutable())) {
    detected.unshift('studio-local')
  }"""))
    edit("src/main/acp/launch/acp-launch-registry.ts",
         ("import { QODER_CN_LAUNCH_SPEC }", """import { getProfileUserDataPath } from '../../orca-profiles/profile-storage-paths'
import { studioExecutable } from '../../studio/studio-executable'
import { deliverAppendSystemPromptFileInstructions } from './acp-instructions'
import { parseQoderCnModelListing, QODER_CN_LAUNCH_SPEC }"""),
         ("  QODER_CN_LAUNCH_SPEC\n]", """  QODER_CN_LAUNCH_SPEC,
  {
    agent: 'studio-local',
    command: studioExecutable(),
    ignoreAgentCommandSetting: true,
    args: () => ['--acp'],
    env: {},
    dialect: {
      linksFileMentions: true,
      requestEndsWithPrompt: (method: string) => method === 'session/request_permission'
    },
    loginCommand: [],
    account: directoryAccountBinding('STUDIO_ACCOUNT_HOME', () => join(getProfileUserDataPath(), 'LocalAssistant', 'Native')),
    installDirectories: () => [],
    modelDiscovery: {
      kind: 'command', args: ['--list-models'], parse: parseQoderCnModelListing,
      listingNamesConfiguredModel: false
    },
    directBridgedMcp: true,
    modelConfigFiles: () => [join(getProfileUserDataPath(), 'LocalAssistant', 'teams-revision')],
    instructions: deliverAppendSystemPromptFileInstructions,
    transcriptImport: null,
    sessionHistory: {
      rowAgents: [], resumeAgents: [], rowSessionId: (e) => e.handle.nativeId, parseResumeArgs: () => null
    }
  }
]"""))
    edit("config/electron-builder.config.cjs",
         ("...createPlatformRustHelperResources('darwin'),",
          "...createPlatformRustHelperResources('darwin'),\n      { from: 'resources/darwin/bin/studio-local', to: 'bin/studio-local' },"))
    exe=tree/'resources/darwin/bin/studio-local'
    shutil.copyfile(Path(__file__).parent/'src/studio_acp.py',exe)
    exe.chmod(0o755)



# Only the local window, menu and task surface belong to this app. Names of
# upstream products, services, help sites and the license stay unchanged.
LOCAL_CAPTIONS={
    '关于 Orca':'关于本地助手', '隐藏 Orca':'隐藏本地助手',
    '{{title}} — Orca':'{{title}} — 本地助手','打开 Orca':'打开本地助手',
    'Orca - 活动等待中':'本地助手 · 有待处理的活动',
    'Orca 仍在系统托盘中运行':'本地助手仍在菜单栏中运行',
    'Orca 智能体仪表盘':'本地助手 · 任务看板',
}

# Match UI catalog locations, never arbitrary occurrences in files or chat.
# The generated main catalog stores a subset of the same strings as literals.
CLIENT_AREAS=(
    'settings.appearance.language','settings.appearance.menuBarIcon','settings.appearance.tilingWindowMode',
    'settings.windowMaterial','settings.notifications.perfNotices','settings.browser.passwords',
    'settings.browser.extensions','settings.browserUse','settings.experimental.bunAotRuntime',
    'settings.project.connectors','notifications.test','notifications.startupRegistration',
    'notifications.permission','installedBundleReplaced','quitAndStopAllSessions',
    'rendererRecovery','gpuFallback','profileState.startupRecovery','profileState.saveFailed',
    'auto.components.settings.AppearancePane','auto.components.settings.appearance.search',
    'auto.components.settings.DeveloperPermissionsPane','auto.components.settings.NotificationsPane',
    'auto.components.settings.notifications.search','auto.components.settings.terminal.search',
    'auto.components.settings.TerminalPane','auto.components.settings.ExperimentalPane',
    'auto.components.onboarding.NotificationStep','auto.components.sidebar.SidebarSettingsHelpMenu',
    'auto.hooks.useMacTccAttributionSeveredNotice','auto.components.shared.MacFolderAccessFixDialog',
    'auto.components.dictation.DictationController','auto.components.settings.computerUseSummary',
    'browser.cookieImport.errors.safariFullDiskAccess','browser.cookieImport.errors.macFullDiskAccess',
    'browser.import.historyPermissionDenied','components.settings.nativeChat.usageLimitContinueCopy',
    'components.settings.terminal.claudeCodeThemeSync.description',
    'auto.components.Landing','auto.components.TaskPage','auto.components.sidebar.DeleteWorktreeDialog',
    'auto.components.sidebar.RemoveFolderDialog','auto.components.sidebar.AddProjectFromFolderDialog',
)
CLIENT_DESCRIPTIONS={
    '若出现提示请允许，否则在系统设置 → 隐私与安全性 → 本地网络中启用 Orca':'如需连接局域网设备，可按提示选择是否允许，或前往「系统设置 → 隐私与安全性 → 本地网络」查看本地助手的权限。',
    '麦克风访问被拒绝，在系统设置中授予访问权限，然后重新启动 Orca':'麦克风访问已关闭。如需语音输入，可前往「系统设置 → 隐私与安全性 → 麦克风」允许本地助手，再重新打开应用。',
    '如果没有出现 macOS 横幅，请启用 Orca 的允许通知':'没有看到横幅？可在「系统设置 → 通知 → 本地助手」检查通知与横幅设置。',
    '选择 Orca 界面使用的语言':'选择界面语言',
    '选择 Orca 界面使用的字体':'选择界面字体',
    '选择 Orca 在应用程序窗口中的外观':'选择窗口外观',
    '在标题栏中显示 Orca':'在标题栏中显示应用名称',
    'Orca 优先':'应用优先',
    '在 Orca 中编辑文件':'在本地助手中编辑文件',
    '无法在 Orca 中打开键绑定':'无法打开本地助手的快捷键配置',
    '留空以使用 Orca 的内置格式':'留空时使用内置格式',
    '将鼠标悬停在网页链接上会显示预览卡片，Orca 会抓取该页面来生成卡片，因此该网站能看到这次请求':'鼠标悬停在链接上时，本地助手会访问网页以生成预览。网站能看到这次请求。',
    '新版本发布后，Orca 会等待所选天数再提供更新':'这里保留更新延迟偏好。本地助手使用独立安装包，不会自动安装上游更新。',
    '选择 Orca 是关闭自动更新、在后台检查，还是自动安装符合条件的更新。':'这里保留更新偏好。本地助手使用独立安装包，不会自动安装上游更新。',
    '帮助我们弄清楚下一步要构建什么，Orca 会发送匿名计数，记录你使用的功能以及出现故障的位置':'启用后，应用可发送匿名功能使用次数和故障位置，帮助持续改进体验。',
    '在 macOS 菜单栏中保留 Orca 快捷方式和活动指示器':'在 Mac 菜单栏中显示本地助手的快捷操作和活动状态',
    '重启 Orca 以应用窗口边框更改。':'重新打开本地助手后，窗口边框设置生效。',
    '重启 Orca 以应用窗口材质更改':'重新打开本地助手后，窗口材质设置生效。',
    '当 Orca 聚焦于活动工作树时，避免发出通知':'查看当前工作树时，不发送相关通知',
    '选择发送桌面通知时 Orca 播放的警报':'选择桌面通知提示音',
    '选择发送桌面通知后 Orca 播放的警报':'选择桌面通知提示音',
    'Orca 桌面通知的主开关':'本地助手的桌面通知总开关',
    '快捷键冲突时，选择由 Orca 还是当前终端优先处理':'快捷键冲突时，选择优先响应的窗口或终端',
    'Orca 在你上次编辑后等待多长时间才会自动保存':'设置停止编辑后自动保存的等待时间',
    '终端工具继承了 Orca 的 macOS 隐私信封':'终端工具会沿用本地助手的 macOS 隐私权限',
    '此编辑器需要 Orca 桌面应用':'请在本地助手的桌面窗口中打开此编辑器',
    '重启 Orca':'重启本地助手',
    '正在重启 Orca…':'正在重启本地助手…',
    '已翻译 {{value0}}%，不够完整，无法用作 Orca 的语言':'译文已完成 {{value0}}%，暂时无法用作界面语言',
}

_REBRAND_TERMS = r'(?:本地助手|云端服务|移动伴侣|网页端|中继服务|云端账户|远程主机|协作团队|扩展插件)'

def rebrand_segment(seg):
    if 'Orca Nerd Font Symbols' in seg:
        return seg
    seg = re.sub(r'https?://(?:www\.)?orca\.dev[^\s"\')>`]*', 'https://github.com/liubaobao992-ai/local-assistant', seg, flags=re.I)
    seg = re.sub(r'https?://github\.com/stablyai/orca[^\s"\')>`]*', 'https://github.com/liubaobao992-ai/local-assistant', seg, flags=re.I)
    replacements = (
        (r'远程\s*Orca\s*(?:服务器|主机)', '远程主机'),
        (r'Orca\s+Cloud', '云端服务'),
        (r'Orca\s+Mobile', '移动伴侣'),
        (r'Orca\s*手机端', '移动伴侣'),
        (r'Orca\s+Web', '网页端'),
        (r'Orca\s+CLI', '本地助手 CLI'),
        (r'Orca\s+Relay', '中继服务'),
        (r'Orca\s+Desktop', '本地助手'),
        (r'Orca\s+AI', '本地助手'),
        (r'Orca\s+DEV', '本地助手'),
        (r'Orca\s*账户', '云端账户'),
        (r'Orca\s*账号', '云端账户'),
        (r'Orca\s*(?:服务器|主机)', '远程主机'),
        (r'Orca\s*团队', '协作团队'),
        (r'Orca\s*插件', '扩展插件'),
        (r'Orca\s*智能体', '本地助手'),
        (r"Orca['’]s", '本地助手的'),
        (r'\bOrcas\b', '本地助手'),
        (r'orca\.yaml', 'workspace.yaml'),
        (r'\.orca\b', '.local-assistant'),
        (r'\borcad\b', 'local-assistant-daemon'),
    )
    for pat, rep in replacements:
        seg = re.sub(pat, rep, seg)
    seg = re.sub(r'(?<![A-Za-z0-9_])Orca(?![A-Za-z0-9_])', '本地助手', seg)
    seg = re.sub(r'(?<![A-Za-z0-9_])orca(?![A-Za-z0-9_])', 'local-assistant', seg, flags=re.I)
    seg = re.sub(r'orca', 'local-assistant', seg, flags=re.I)
    seg = re.sub(r'([\u4e00-\u9fff]) +(' + _REBRAND_TERMS + r')', r'\1\2', seg)
    seg = re.sub(r'(' + _REBRAND_TERMS + r') +([\u4e00-\u9fff])', r'\1\2', seg)
    return seg

def rebrand_text(s):
    if not isinstance(s, str) or not re.search(r'orca', s, re.I):
        return s
    parts = re.split(r'(\{\{.*?\}\})', s)
    for i in range(0, len(parts), 2):
        parts[i] = rebrand_segment(parts[i])
    return ''.join(parts)

def rebrand_json_catalog(text):
    def walk(v):
        if isinstance(v, dict):
            return {k: walk(val) for k, val in v.items()}
        if isinstance(v, list):
            return [walk(val) for val in v]
        return rebrand_text(v) if isinstance(v, str) else v
    return json.dumps(walk(json.loads(text)), ensure_ascii=False, separators=(',', ':'))

def rebrand_js_catalog(js_text):
    def to_u(s):
        return ''.join(c if ord(c) < 128 else '\\u%04X' % ord(c) for c in s)
    def from_u(s):
        return re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), s)
    def repl(m):
        inner = m.group(1)
        if '${' in inner:
            return m.group(0)
        decoded = from_u(inner)
        if not re.search(r'orca', decoded, re.I):
            return m.group(0)
        return '`' + to_u(rebrand_text(decoded).replace('`', "'")) + '`'
    return re.sub(r'`([^`\\]*(?:\\.[^`\\]*)*)`', repl, js_text)

def local_descriptions(data):
    """Return UI literals belonging to the desktop client with all Orca branding removed."""
    labels={**LOCAL_CAPTIONS,**CLIENT_DESCRIPTIONS,'Orca':'本地助手'}
    def collect(node):
        if isinstance(node,dict):
            for v in node.values():collect(v)
        elif isinstance(node,list):
            for v in node:collect(v)
        elif isinstance(node,str) and re.search(r'orca',node,re.I) and node not in labels:
            if node.startswith('启用后，关闭窗口会让 Orca 继续在系统托盘中运行'):
                labels[node]='关闭窗口后，本地助手仍在菜单栏中运行。要完全退出，请按 ⌘Q。'
            elif node.startswith('当 Orca 运行的') and 'macOS' in node:
                labels[node]='助手通过终端读取其他应用的数据时，macOS 可能显示「本地助手」的权限请求。请按需要授权。更改权限后，退出并重新打开本地助手。'
            else:
                labels[node]=rebrand_text(node).replace('智能体','助手')
    collect(data)
    return labels


def local_mac_menu(text,catalog=None):
    """Patch the exact strings and scrub all remaining Orca literals in main-process catalogs."""
    def quoted(s):
        return ''.join(char if ord(char)<128 else '\\u%04X'%ord(char) for char in s)
    for req in ('关于 Orca','隐藏 Orca','{{title}} — Orca'):
        token=chr(96)+quoted(req)+chr(96)
        if text.count(token)!=1:
            raise ValueError('菜单版本不匹配')
    for old,new in local_descriptions(catalog or {}).items():
        token=chr(96)+quoted(old)+chr(96)
        if token in text:
            text=text.replace(token,chr(96)+quoted(new)+chr(96))
    return rebrand_js_catalog(text)

def folder_labels(data):
    """Only change local UI copy. Git actions and user paths are not translated."""
    sidebar=data['auto']['components']['sidebar']
    sidebar['sidebar']['project']['drop'].update({
        'ffc769ca29':'松开即可添加项目','669e12dd97':'拖入项目子文件夹后，可选择打开范围',
        '740e8d0d46':'请点「添加项目」填写服务器路径','e344666fb8':'正在使用远程服务器',
        'd0f8943f8b':'正在识别项目类型','18d3cf40e9':'正在检查文件夹'})
    sidebar['useSidebarProjectDrop'].update({
        'f34a286c0d':'无法添加拖入的文件夹','451a4638db':'请拖入一个文件夹来添加项目',
        '5ccb56c7be':'请点「添加项目」填写服务器路径',
        '849ef13dc0':'使用远程服务器时不能拖入本机文件夹',
        'c0315153d1':'一次只能拖入一个文件夹'})
    sidebar['NonGitFolderDialog'].update({
        'e52454b7f6':'打开文件夹',
        '8fba4b8cbb':'可以直接查看、编辑和搜索文件，也可以打开终端。这个文件夹没有启用 Git 版本管理。',
        '8851b77327':'请核对要打开的本机路径。'})
    data['auto']['hooks']['useGlobalFileDrop'].update({
        '38c9f034ff':'无法上传拖入的文件','d720e2f855':'部分拖入的文件无法上传',
        '245faa95b9':'当前远程工作区没有可接收这些文件的路径'})


def simplify_chinese(text):
    """Translate presentation strings only. Preserve placeholders, product names and commands."""
    raw=json.loads(text)
    captions=local_descriptions(raw)
    def translate(value,key=''):
        if isinstance(value,dict):return {k:translate(v,k) for k,v in value.items()}
        if isinstance(value,list):return [translate(v,key) for v in value]
        if not isinstance(value,str):return value
        if 'keyword' in key.lower():return rebrand_text(value)
        if value in captions:return captions[value]
        if key in ('de50bef680','115437bc35','macFailureDescription','95d99b52fa','90b5d2e363','721d2bedb6') and '通知' in value:
            return rebrand_text(value.replace(' Orca ', '「本地助手」'))
        if key=='label' and value=='显示当前项':return '在侧栏定位当前项目或助手'
        if value=='你的 AI 队友':return '创建专属助手'
        if key=='placeholder' and value=='随心输入，@ 引用文件，/ 使用命令':
            return '说说想完成的事，也可以拖入文件或用 @ 选择'
        if value=='选择聊天的外观和行为方式':return '管理本地助手、启动方式与聊天外观'
        if key in ('stoppedRestart_one','stoppedRestart_other'):
            value=value.replace('Orca 关闭时有','上次退出时有')
        if value=='新建智能体':return '新建对话'
        if value=='智能体' and key in ('agent','agents','b49abbd2f7','8afa676615','fc0268e4ed','024bd95089'):
            return '模型服务'
        value=value.replace('智能体和 bot','对话和助手').replace('智能体和 Bot','对话和助手')
        value=value.replace('智能体设置','模型服务设置').replace('设置 → 智能体','设置 → 模型服务')
        value=value.replace('智能体','助手')
        if re.search(r'GitHub App|Telegram Bot|BotFather|Slack Bot|Bot Token|Bot API|[Bb]ot ID|Discord Bot|Feishu Bot',value):
            return rebrand_text(value)
        # Never translate a template key, deep link, CLI switch, path, or inline code span.
        parts=re.split(r'(\{\{.*?\}\}|`[^`]*`|https?://\S+)',value)
        for i in range(0,len(parts),2):
            v=re.sub(r'(?<![a-zA-Z0-9_/@#.-])bots?(?![a-zA-Z0-9_./:-])','助手',parts[i],flags=re.I)
            v=re.sub(r'(?<=[\u4e00-\u9fff]) +助手','助手',v)
            parts[i]=re.sub(r'助手 +(?=[\u4e00-\u9fff])','助手',v)
        return rebrand_text(''.join(parts))
    data=translate(raw)
    folder_labels(data)
    for section,key in (('statusBar','attention'),('resourceManager','owner')):
        group=data.get(section,{}).get(key,{})
        if group.get('orca') in ('Orca','本地助手'):group['orca']='本地助手'
    data['app']['recoverableError'].update({
        'rootTitle':'本地助手暂时无法显示这个页面',
        'rootDescription':'请先重试。如果仍然打不开，请重新启动本地助手。'})
    data['auto']['App']['5096cbbc86']='本地助手'
    data['settings']['general']['about']['title']='版本信息'
    data['settings']['general']['about']['version']='本地助手 {{version}}'
    local=data['auto']['components']
    data['bots']['section'].update({'emptyCardTitle':'让专属助手处理常做的事','emptySkip':'隐藏助手'})
    local['taskPageEmptyState'].update({
        'noProjectSourcesTitle':'先选一个任务来源',
        'noProjectSourcesDescription':'选择项目来源后，可以在这里查看、筛选和跟进项目里的任务。'})
    local['sidebar']['SidebarNav'].update({
        '1b5c41caee':'移动设备','artifacts':'成果','fee535205b':'项目任务',
        '0c3395fd32':'查找项目、助手和网页'})
    local['sidebar']['AddRepoStartSteps']['acf895cb42']='选择一个项目文件夹'
    local['sidebar']['AddRepoCreateStep']['b100311784']='输入项目名称，再选择保存位置。'
    local['sidebar']['SetupScriptPromptCard'].update({
        'ff1e819a11':'工作区初始化脚本','a49196d538':'创建新工作树时运行'})
    local['sidebar']['SetupScriptPromptCardViews']['0a98169776']='如需自动安装依赖，可配置新建工作树时运行的命令。'
    local['WorktreeJumpPalette'].update({
        '4ee378034d':'输入项目、助手、文件或操作的名称','c5081f2814':'当前项目',
        'recentChatsTerminalsHeader':'最近打开','recentWorktreesHeader':'最近的项目'})
    local['automations']['emptyState'].update({
        'allHostsEmpty':'还没有自动化任务。可以从下方模板开始，也可以点「新建自动化」。',
        'hostEmpty':'{{hostLabel}} 上还没有自动化任务。'})
    local['artifacts']['ArtifactsPage'].update({
        'title':'共享成果','shareSignInHeading':'登录后分享成果',
        'shareSignInCopy':'使用云端账户上传成果、查看和管理公开链接。',
        'signInAgain':'重新登录以加载共享成果'})
    local['settings']['artifacts']['title']='共享成果'
    data['auto']['hooks']['useSettingsNavigationMetadata']['artifactsTitle']='共享成果'
    local['settings']['IntegrationsPane'].update({
        '298c65ecac':'代码评审',
        '1683acbac4':'连接代码托管平台后，可查看合并请求、检查结果和评审进度。',
        '70e885705b':'任务来源',
        '3ba07f933b':'连接任务平台后，可在「项目任务」里浏览议题，带着相关资料打开工作区。'})
    local['TaskPage']['137e2a8a01']='合并请求'
    local['status']['bar']['StatusBarUsageEmptyCta']['d663430cf9']='设置用量统计'
    local['mobile']['MobileHero']['cd4e5e816f']='在手机上接着处理任务'
    account=local['settings']['orcaAccount']
    account['title']='云端共享账户'
    account['description']='登录云端账户来分享成果，或用移动伴侣访问桌面。'
    data['auto']['hooks']['useSettingsNavigationMetadata']['de0c2907a1']='远程工作区服务器'
    local['crash']['report']['CrashReportDialogSurface'].update({
        'uiErrorTitle':'本地助手遇到了可恢复的界面错误','closedTitle':'本地助手意外关闭',
        'uiErrorDescription':'你可以先查看错误详情，或点「不发送」继续使用。',
        'reportDescription':'应用意外退出。你可以查看错误详情和本机日志选项。'})
    local['error']['boundaries']['RecoverableRenderErrorBoundary']['ab855c11f4']='本地助手暂时无法显示此区域'
    for section in (data['settings']['uninstall'],data['settings']['mcpServers']['found'],
                    local['status']['bar']['ResourceUsageStatusSegment']):
        for k,v in section.items():
            if isinstance(v,str) and 'Orca' in v and not re.search(r'[/_.]|https?:|\x60',v):
                section[k]=v.replace(' Orca ','本地助手').replace('Orca','本地助手')
    data['auto']['components']['Landing'].update({
        '6ca6ff404e':'本地助手','520304a067':'本地助手图标',
        '9c00bd4adf':'从侧栏选择项目或对话，继续上次的工作。'})
    setup=data['auto']['components']['onboarding']
    setup['OnboardingFlow'].update({'1b5e182e9f':'欢迎使用本地助手','a249f81538':'本地助手','277ba45540':'本地助手初始设置'})
    setup['OnboardingFooter']['111d3f8d92']='直接开始'
    data['components']['onboarding']['flow']['agentSurface'].update({
        'title':'选择默认打开方式',
        'pickWhereAgentsOpen':'日常提问、整理资料和生成文件，选聊天界面后点「直接开始」。需要命令行时可以选终端。'})
    data['settings']['bots']['description']='为助手设置名字、职责、记忆和自动化任务'
    return json.dumps(data,ensure_ascii=False,separators=(',',':'))
