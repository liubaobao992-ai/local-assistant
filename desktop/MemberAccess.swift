import AppKit
import SwiftUI
import UniformTypeIdentifiers

enum ComputerMode: String, Codable, CaseIterable, Identifiable {
    case background, cooperate, takeover
    var id: Self { self }
    var name: String {
        switch self {
        case .background: return "仅后台"
        case .cooperate: return "协同"
        case .takeover: return "前台接管"
        }
    }
    var detail: String {
        switch self {
        case .background: return "不主动切窗或发送鼠标键盘事件。仅用文件、独立网页和支持后台编辑的控件。终端关闭。"
        case .cooperate: return "优先结构化工具。切换前台、操作控件前会请求确认，随时可暂停或撤销。"
        case .takeover: return "可逐步操作前台窗口。审批时可授予本轮常规编辑权限。敏感操作仍需单次确认。"
        }
    }
}

extension Encodable {
    var featurePayload: [String:Any]? {
        guard let data = try? JSONEncoder().encode(self) else { return nil }
        return try? JSONSerialization.jsonObject(with:data) as? [String:Any]
    }
}

struct AgentBudget: Codable, Equatable {
    var maxCalls = 0
    var maxTokens = 0
    var seconds = 0
}

struct MemberAccess: Codable, Equatable {
    var mode: ComputerMode = .cooperate
    var denied: [String] = []
    var apps: [String] = []
    var folders: [String] = []
    var libraries: [String] = []
    var disabledSkills: [String] = []
    var disabledMCP: [String] = []
    var pinnedSkills: [String] = []
    var cloudLibrary = false

    init() {}
    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        mode = try values.decodeIfPresent(ComputerMode.self, forKey:.mode) ?? .cooperate
        denied = try values.decodeIfPresent([String].self,forKey:.denied) ?? []
        apps = try values.decodeIfPresent([String].self,forKey:.apps) ?? []
        folders = try values.decodeIfPresent([String].self,forKey:.folders) ?? []
        libraries = try values.decodeIfPresent([String].self,forKey:.libraries) ?? []
        disabledSkills = try values.decodeIfPresent([String].self,forKey:.disabledSkills) ?? []
        disabledMCP = try values.decodeIfPresent([String].self,forKey:.disabledMCP) ?? []
        pinnedSkills = try values.decodeIfPresent([String].self,forKey:.pinnedSkills) ?? []
        cloudLibrary = try values.decodeIfPresent(Bool.self,forKey:.cloudLibrary) ?? false
    }

    static let choices = [
        ("ask_agent","私聊向同事求助"),("delegate_tasks","私聊分工与接力"),("consult_expert_squad","专家会诊"),
        ("list_files","列出目录"),("search_text","搜索工作区"),("read_file","读取文件"),
        ("read_material","继续读取附件"),("search_library","检索资料库"),("write_file","新建文件"),
        ("edit_file","修改文件"),("export_result","生成表格和文稿"),("export_materials","整理附件表格"),
        ("web_page","独立网页"),("mac_app","查询和打开应用"),("mac_ui","操作 Mac 控件"),("run_command","执行命令")
    ]
    static let readOnly: Set<String> = ["list_files","search_text","read_file","read_material","search_library",
                                         "ask_agent","delegate_tasks","consult_expert_squad"]
    var restrictedCommand: Bool { mode == .background || !apps.isEmpty || !folders.isEmpty }
    func blocked(_ key:String, policy:AgentSettings.Tools) -> String? {
        if policy == .off { return "成员已关闭" }
        if key == "delegate_tasks" && denied.contains("ask_agent") { return "请先开启私聊向同事求助" }
        if policy == .readOnly && !Self.readOnly.contains(key) { return "成员只读" }
        if key == "run_command" && restrictedCommand { return "范围受限" }
        if key == "search_library" && libraries.isEmpty { return "未绑定" }
        return nil
    }
    mutating func set(_ key: WritableKeyPath<Self,[String]>,_ value: String,_ present: Bool) {
        self[keyPath:key].removeAll { $0 == value }
        if present { self[keyPath:key].append(value) }
    }
}

struct ToolDiagnostics: Decodable {
    struct Mapping: Decodable, Identifiable {
        let key: String, label: String, server: String
        var id:String { key }
    }
    let tests: [String], offered: [String], extensions: [Mapping]
}

struct LibraryUpdate: Decodable {
    let count:Int
    var updated:Int?
    var partial:Int?
    let note:String
}

struct MemberAccessPane: View {
    @ObservedObject var store: Workspace
    let agent: PrivateRecipient
    @Binding var settings: AgentSettings
    @State private var disclosure = false
    @State private var resources = false
    @State private var budgetOpen = false
    @State private var extensionsOpen = false
    @State private var status = ""
    @State private var problem = ""
    @State private var result: ToolDiagnostics?
    @State private var entries = [ExtensionEntry]()
    @State private var working = false
    @State private var clearFolder: String?
    @State private var updating: Task<Void,Never>?
    private var access: MemberAccess { settings.capabilities ?? MemberAccess() }
    private var accessBinding: Binding<MemberAccess> {
        Binding(get:{access},set:{ settings.capabilities = $0 == MemberAccess() ? nil : $0 })
    }
    private var budget: Binding<AgentBudget> {
        Binding(get:{settings.budget ?? AgentBudget()},set:{ settings.budget = $0 == AgentBudget() ? nil : $0 })
    }
    private var group: GroupDefinition? {
        guard let contact = agent.contact else {return nil}
        return store.groupContaining(contact)
    }
    private var effective: AgentSettings { settings.resolved(using:store.assistantSettings) }

    var body: some View {
        VStack(alignment:.leading,spacing:14) {
            HStack {
                Text("电脑操作").font(.headline)
                Spacer()
                Picker("电脑操作",selection:accessBinding.mode) {
                    ForEach(ComputerMode.allCases) { value in Text(value.name).tag(value) }
                }.pickerStyle(.segmented).labelsHidden().frame(maxWidth:275)
            }
            Text(access.mode.detail).font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
            if let group, group.workspaceTools != true {
                Label("来源群的工作区工具已关闭。私聊仍按成员设置执行。",systemImage:"person.2.slash")
                    .foregroundStyle(Ink.caution).font(.callout)
            }
            DisclosureGroup("工具与访问范围",isExpanded:$disclosure) { tools }
            DisclosureGroup("资料库 · \(access.libraries.count)",isExpanded:$resources) { libraries }
            DisclosureGroup("Skills 与 MCP",isExpanded:$extensionsOpen) { extensions }
                .onChange(of:extensionsOpen) { _,show in if show { diagnose() } }
            DisclosureGroup("每轮用量上限",isExpanded:$budgetOpen) { budgetEditor }
            HStack {
                Button("检查可用工具") { diagnose() }.disabled(working)
                if working { ProgressView().controlSize(.small) }
                Text("按当前设置只读测试").foregroundStyle(Ink.secondary).font(.caption)
                Spacer()
            }
            if let result {
                VStack(alignment:.leading,spacing:5) {
                    Text("可用工具 \(result.offered.count) 项 · " + (MacControl.authorized ? "辅助功能已授权" : "未获辅助功能权限")).font(.callout.weight(.medium))
                    if !result.offered.isEmpty {
                        Text(result.offered.map { id in
                            MemberAccess.choices.first(where: { $0.0==id })?.1 ??
                            result.extensions.first(where: { $0.key==id })?.label ?? toolTitles[id] ?? id
                        }.joined(separator:"、")).textSelection(.enabled).foregroundStyle(Ink.text)
                    }
                    ForEach(Array(result.tests.enumerated()),id:\.offset) { _,line in Text(line).foregroundStyle(Ink.secondary) }
                    if !MacControl.authorized { Button("打开辅助功能设置…",action:openMacAccessibilitySettings).buttonStyle(.link) }
                    Text("外部工具的测试只读取工具目录，不执行远端动作。").foregroundStyle(Ink.secondary)
                }.font(.caption).fixedSize(horizontal:false,vertical:true)
            }
            if !status.isEmpty { Text(status).foregroundStyle(Ink.secondary).font(.callout).textSelection(.enabled) }
            if !problem.isEmpty { Text(problem).foregroundStyle(Ink.caution).font(.callout).textSelection(.enabled) }
        }.onChange(of:settings) { _,_ in result = nil }
            .onDisappear { updating?.cancel() }
            .confirmationDialog("清除这个资料夹在本机的共享索引？所有使用它的成员都需重建，原件保留。",
                isPresented:Binding(get:{clearFolder != nil},set:{if !$0 {clearFolder = nil}}),presenting:clearFolder) { folder in
                Button("清除索引",role:.destructive) { refresh(folder,clear:true) }
            }
    }

    private func permission(_ key: WritableKeyPath<MemberAccess,[String]>,_ value:String) -> Binding<Bool> {
        Binding(get:{!access[keyPath:key].contains(value)},set:{on in
            var next = access; next.set(key,value,!on); accessBinding.wrappedValue = next
        })
    }
    private var tools: some View {
        VStack(alignment:.leading,spacing:12) {
            LazyVGrid(columns:[GridItem(.adaptive(minimum:156),alignment:.leading)],spacing:10) {
                ForEach(MemberAccess.choices,id:\.0) { key, title in
                    let reason = access.blocked(key,policy:settings.tools)
                    Toggle(title, isOn:reason == nil ? permission(\.denied,key) : .constant(false))
                        .toggleStyle(.checkbox).disabled(reason != nil)
                        .help(reason ?? (key == "delegate_tasks" ? "允许把最多三项文字任务交给同事，按依赖传递成果。不会把会话记录或电脑控制权交给同事。" :
                                         key == "read_material" ? "控制附件追加读取。已确认的附件正文仍作为本轮输入。" : title))
                }
            }
            Text("目录限制适用于工作区文件工具。你主动添加的附件和资料库单独授权。限制目录或应用时，关闭终端。MCP 有独立权限，仍需确认。")
                .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
            scope("允许的子目录", list:\.folders, empty:"当前会话的工作目录")
            scope("允许的 Mac 应用",list:\.apps,empty:"按操作确认")
        }.padding(.vertical,9)
    }

    private func scope(_ title:String,list:WritableKeyPath<MemberAccess,[String]>,empty:String) -> some View {
        VStack(alignment:.leading,spacing:6) {
            HStack {
                Text(title).fontWeight(.medium)
                if access[keyPath:list].isEmpty { Text(empty).font(.caption).foregroundStyle(Ink.secondary) }
                Spacer()
                Button("添加…") { choose(list) }
            }
            ForEach(access[keyPath:list],id:\.self) { item in
                HStack {
                    Text(list == \.apps ? item : (item as NSString).lastPathComponent).lineLimit(1).truncationMode(.middle).help(item)
                    Spacer()
                    Button("移除") { remove(item,key:list) }.buttonStyle(.link)
                }
            }
        }
    }
    private var libraries: some View {
        VStack(alignment:.leading,spacing:10) {
            Text("仅读取你选定的目录，在本机保存可检索的正文。修改文件后请刷新，过期条目会被跳过。移除绑定会保留索引。")
                .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
            ForEach(access.libraries,id:\.self) { item in
                HStack {
                    Button((item as NSString).lastPathComponent) { NSWorkspace.shared.open(URL(fileURLWithPath:item)) }
                        .buttonStyle(.link).lineLimit(1).help(item)
                    Spacer()
                    Button("刷新") { refresh(item) }.disabled(working)
                    Menu {
                        Button("取消绑定") { remove(item,key:\.libraries) }
                        Button("清除索引…") { clearFolder = item }
                    } label:{ Image(systemName:"ellipsis.circle") }.fixedSize()
                }
            }
            Button("添加资料夹并建立索引…") { choose(\.libraries) }.disabled(working)
            Toggle("允许把检索片段发给该成员所用的云端模型",isOn:accessBinding.cloudLibrary)
                .toggleStyle(.checkbox).font(.callout)
        }.padding(.vertical,9)
    }

    private var extensions: some View {
        VStack(alignment:.leading,spacing:9) {
            Text("选“固定”会在每轮附上 Skill 说明。MCP 先按服务的使用范围授权，再在这里调整个人开关。")
                .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
            ForEach(entries.filter { $0.kind == .skill && $0.active }) { item in
                HStack {
                    Text(item.name).lineLimit(1)
                    Spacer()
                    Picker(item.name,selection:Binding(get:{
                        access.disabledSkills.contains(item.id) ? 2 : access.pinnedSkills.contains(item.id) ? 1 : 0
                    },set:{ choice in
                        var next = access
                        next.set(\.disabledSkills,item.id,choice==2)
                        next.set(\.pinnedSkills,item.id,choice==1)
                        accessBinding.wrappedValue = next
                    })) {
                        Text("自动").tag(0); Text("固定").tag(1); Text("禁用").tag(2)
                    }.pickerStyle(.segmented).labelsHidden().frame(maxWidth:192)
                }
            }
            ForEach(entries.filter { $0.kind == .mcp }) { item in mcpControls(item) }
            if !working && entries.filter({ ($0.kind == .skill && $0.active) || $0.kind == .mcp }).isEmpty {
                Text("当前没有已启用的 Skill 或 MCP，请到定制中添加。").foregroundStyle(Ink.secondary).font(.callout)
            }
        }.padding(.vertical,9)
    }

    @ViewBuilder private func mcpControls(_ item:ExtensionEntry) -> some View {
        let allowed = item.permits(agent.remoteID) && item.active && settings.tools == .inherit
        let reason = item.availability(for:agent,settings:settings)
        let available = mappings.filter { $0.server == item.id }
        Divider()
        VStack(alignment:.leading,spacing:7) {
            HStack(spacing:10) {
                Toggle(item.name,isOn:allowed ? permission(\.disabledMCP,item.id) : .constant(false))
                    .toggleStyle(.checkbox).disabled(!allowed).lineLimit(2)
                Spacer()
                Button("管理连接") {
                    store.mcpSelection = item.id
                    store.studioSection = .customizations
                }.accessibilityLabel("管理连接 " + item.name)
                Button("只读验证") { diagnose(server:item.id) }.disabled(working || reason != nil)
                    .accessibilityLabel("只读验证 " + item.name)
            }
            Text(item.accessCaption + " · " + (reason ?? (item.protected == true ? "仅限受保护会话" : "个人已启用")))
                .font(.caption).foregroundStyle(reason == nil ? Ink.secondary : Ink.caution)
                .fixedSize(horizontal:false,vertical:true)
            if reason == nil {
                if item.protected == true, store.mcpWorkspace(item.id,for:agent) != nil {
                    Button("打开受保护私聊") { store.openProtectedMCP(item.id,agent:agent) }
                        .buttonStyle(.link).disabled(store.agentDrafts[agent.id] != nil)
                        .help("请先保存这位成员的修改")
                }
                if !available.isEmpty {
                    DisclosureGroup("单独控制工具 · \(available.filter { !access.denied.contains($0.key) }.count) / \(available.count)") {
                        VStack(alignment:.leading,spacing:7) {
                            ForEach(available) { tool in
                                Toggle(tool.label,isOn:permission(\.denied,tool.key)).toggleStyle(.checkbox)
                                    .font(.callout).fixedSize(horizontal:false,vertical:true)
                            }
                        }.padding(.top,5).padding(.leading,16)
                    }.font(.callout)
                }
            }
        }
    }
    @State private var mappings = [ToolDiagnostics.Mapping]()
    private var budgetEditor: some View {
        VStack(alignment:.leading,spacing:8) {
            Picker("模型调用",selection:budget.maxCalls) { ForEach([0,1,3,5,10,20,40,80],id:\.self) { n in Text(n == 0 ? "不限" : "\(n) 次").tag(n) } }
            Picker("累计 Token",selection:budget.maxTokens) { ForEach([0,8000,16000,32000,64000,128000,256000],id:\.self) { n in Text(n == 0 ? "不限" : String(n)).tag(n) } }
            Picker("本轮时长",selection:budget.seconds) { ForEach([0,60,180,300,600,1200,3600],id:\.self) { n in Text(n == 0 ? "不限" : "\(n/60) 分钟").tag(n) } }
            Text("每次调用返回后核对实际用量，超限后停止后续调用。群内同时受群总预算限制。").font(.caption).foregroundStyle(Ink.secondary)
        }.padding(.vertical,9).frame(maxWidth:400,alignment:.leading)
    }
    private func choose(_ key:WritableKeyPath<MemberAccess,[String]>) {
        let app = key == \.apps
        let panel = NSOpenPanel()
        panel.canChooseDirectories = !app
        panel.canChooseFiles = app
        panel.directoryURL = URL(fileURLWithPath:app ? "/Applications" : agent.workspace)
        if app { panel.allowedContentTypes = [.application] }
        guard panel.runModal() == .OK, let url = panel.url?.resolvingSymlinksInPath() else { return }
        let id = app ? Bundle(url:url)?.bundleIdentifier : url.path
        guard let id, !id.isEmpty, !id.lowercased().contains("shadowrocket") else { problem = "此项目不可用。"; return }
        if key == \.folders && !url.path.hasPrefix(Chat.canonicalDirectory(agent.workspace)+"/") {
            problem = "请选择当前工作目录内的子目录。"
            return
        }
        var next = access
        next.set(key,id,true); accessBinding.wrappedValue = next; problem = ""
        if key == \.libraries { refresh(id) }
    }
    private func remove(_ item:String,key:WritableKeyPath<MemberAccess,[String]>) {
        var next = access
        next.set(key,item,false); accessBinding.wrappedValue = next
    }
    private func refresh(_ folder:String,clear:Bool=false) {
        working = true; problem = ""; status = ""
        updating = Task {
            defer { working = false }
            do {
                let reply = try await store.featureEngine().localReply(["op":"library","folder":folder,"clear":clear],
                                                                       as:LibraryUpdate.self) { e in
                    status = "索引 \(e.code ?? "") / \(e.detail ?? "") · \(e.text ?? "")"
                }
                if !Task.isCancelled { status = clear ? reply.note : "已索引 \(reply.count) 份 · 更新 \(reply.updated ?? 0) 份 · 部分读取 \(reply.partial ?? 0) 份  " + reply.note }
            } catch { if !Task.isCancelled {problem = error.localizedDescription} }
        }
    }
    private func diagnose(server:String?=nil) {
        guard !working else { return }
        working = true; problem = ""; status = ""
        let configuration = settings
        updating = Task {
            defer { working = false }
            do {
                // Personal MCP switches stay available even if the user has not
                // made a decision about project-file access for Skills yet.
                if extensionsOpen && server == nil {
                    let services = try await store.featureEngine().once(
                        ["op":"extensions","action":"list","connectionsOnly":true],expecting:"extensions")
                    guard !Task.isCancelled else { return }
                    entries = entries.filter { $0.kind != .mcp } + (services.entries ?? [])
                }
                let event = try await store.featureEngine().once(["op":"extensions","workspace":agent.workspace,"action":"list"],expecting:"extensions")
                guard !Task.isCancelled else { return }
                entries = event.entries ?? []
                var request: [String:Any] = ["op":"capabilities","settings":agentPayload(effective,actor:agent.remoteID),"workspace":agent.workspace,
                                             "groupEnabled":group == nil || group?.workspaceTools == true]
                request["server"] = server
                let tests = try await store.featureEngine().localReply(request,as:ToolDiagnostics.self)
                if configuration == settings && !Task.isCancelled { result = tests; mappings = tests.extensions }
            } catch { if !Task.isCancelled { problem = error.localizedDescription } }
        }
    }
}
