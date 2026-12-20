import SwiftUI

enum ModelSource: String, Codable, CaseIterable {
    case inherit, local, codex, openai, compatible
    var label: String {
        switch self {
        case .inherit: return "跟随默认"
        case .local: return "本机"
        case .codex: return "Codex 订阅"
        case .openai: return "OpenAI API"
        case .compatible: return "兼容 API"
        }
    }
    var cloud: Bool { self == .codex || self == .openai || self == .compatible }
}

struct AgentSettings: Codable, Equatable {
    enum Tools: String, Codable, CaseIterable {
        case inherit, readOnly, off
        var label: String {
            switch self {
            case .inherit: return "跟随会话"
            case .readOnly: return "只读文件"
            case .off: return "关闭"
            }
        }
    }
    var model = ""
    var temperature = 0.0
    var maxTokens = 4096
    var prompt = ""
    var tools = Tools.inherit
    var provider: ModelSource?
    var effort: String?
    var participation: String?
    var maxReplies: Int?
    var capabilities: MemberAccess?
    var budget: AgentBudget?
    // Optional for pre-department archives. Never inherit a department from the default model.
    var department: String?
    var departmentOnly: Bool?
    var source: ModelSource { provider ?? (model.isEmpty ? .inherit : .local) }
    var cloudLabel: String? {
        guard source.cloud else { return nil }
        switch source {
        case .codex: return "Codex · " + model
        case .compatible: return "兼容 API · " + model
        default: return "OpenAI API · " + model
        }
    }
    func resolved(using defaults: AgentSettings?) -> AgentSettings {
        guard source == .inherit, let defaults else { return self }
        var merged = self
        merged.provider = defaults.provider
        merged.model = defaults.model
        if merged.effort == nil { merged.effort = defaults.effort }
        var personal = self
        personal.department = nil
        personal.departmentOnly = nil
        if personal == AgentSettings() {
            merged.temperature = defaults.temperature
            merged.maxTokens = defaults.maxTokens
        }
        return merged
    }

    var payload: [String: Any] {
        var data: [String: Any] = ["model": model, "temperature": temperature, "maxTokens": maxTokens,
         "prompt": prompt, "tools": tools.rawValue]
        data["provider"] = provider?.rawValue
        data["effort"] = effort
        data["participation"] = participation
        data["maxReplies"] = maxReplies
        data["capabilities"] = capabilities?.featurePayload
        data["budget"] = budget?.featurePayload
        return data
    }
    var validation: String? {
        if let issue = departmentIssue { return issue }
        if source.cloud && model.isEmpty { return "请选择云端模型。" }
        if prompt.unicodeScalars.count > 4000 { return "角色提示词最多 4000 个字符。" }
        if !(0...2).contains(temperature) || !(128...32768).contains(maxTokens) { return "请检查生成参数。" }
        return nil
    }
}

struct AgentManager: View {
    @ObservedObject var store: Workspace
    @State private var message = ""
    @State private var query = ""
    @State private var deletion: PrivateRecipient?
    @State private var deletionError: String?
    @State private var editingDefaults = false
    @State private var choosingPortrait = false
    @StateObject private var codex = ModelCatalog(source: .codex)
    @StateObject private var api = ModelCatalog(source: .openai)
    @StateObject private var compatible = ModelCatalog(source: .compatible)
    @State private var customLocalURL = ""
    private var agents: [PrivateRecipient] { store.agentDirectory }
    private func matches(_ agent: PrivateRecipient) -> Bool {
        query.isEmpty || (agent.name + agent.source + store.department(of: agent)).localizedCaseInsensitiveContains(query)
    }
    private var selected: PrivateRecipient? {
        let roster = agents
        if let selection = store.agentSelection, let exact = roster.first(where: { $0.id == selection }) { return exact }
        if case let .member(group, member, _) = store.agentSelection,
           let linked = roster.first(where: { $0.contact?.groupID == group && $0.contact?.member.id == member }) {
            return linked
        }
        return roster.first
    }
    private func current(_ id: PrivateRecipient.ID) -> AgentSettings { store.settings(for: id) ?? AgentSettings() }
    private func draft(_ id: PrivateRecipient.ID) -> Binding<AgentSettings> {
        Binding(get: { store.agentDrafts[id] ?? current(id) }, set: { next in
            message = ""
            store.agentDrafts[id] = next == current(id) ? nil : next
        })
    }
    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 14) {
                Button { store.agentForm = AgentFormRequest() } label: {
                    Label("新建 Agent", systemImage: "plus")
                        .font(.system(size: 13, weight: .semibold)).frame(maxWidth: .infinity, minHeight: 29)
                        .contentShape(Rectangle())
                }.buttonStyle(.borderedProminent).tint(Ink.accent)
                    .accessibilityLabel("新建 Agent").help("新建 Agent（⌥⌘N）").padding(.horizontal, 12)
                HStack {
                    Image(systemName: "magnifyingglass").foregroundStyle(Ink.secondary)
                    TextField("搜索成员、部门或群聊", text: $query).textFieldStyle(.plain).accessibilityLabel("搜索成员、部门或群聊")
                }.padding(9).background(Ink.field, in: RoundedRectangle(cornerRadius: 8)).padding(.horizontal, 12)
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 4) {
                        ForEach(agents.filter(matches)) { agent in
                            Button {
                                editingDefaults = false
                                store.agentSelection = agent.id
                            } label: {
                                HStack(spacing: 10) {
                                    avatar(agent, size: 32)
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(agent.name).font(.system(size: 13, weight: .semibold))
                                        Text(store.agentCaption(agent))
                                            .font(.system(size: 11)).foregroundStyle(Ink.secondary)
                                    }.lineLimit(1)
                                    Spacer(minLength: 3)
                                    if store.agentDrafts[agent.id] != nil {
                                        Circle().fill(Ink.caution).frame(width: 6, height: 6).accessibilityLabel("未保存")
                                    }
                                }
                                .padding(.horizontal, 10).frame(height: 54).contentShape(Rectangle())
                                .background(!editingDefaults && agent.id == selected?.id ? Ink.tint : .clear, in: RoundedRectangle(cornerRadius: 9))
                            }.buttonStyle(.plain).accessibilityLabel(agent.name + " · " + (agent.source.isEmpty ? "默认助手" : agent.source))
                                .contextMenu {
                                    groupMembersButton(for: agent)
                                    removalButton(agent)
                                }
                        }
                        if !query.isEmpty && !agents.contains(where: matches) {
                            Text("没有找到成员").foregroundStyle(Ink.secondary).padding()
                        }
                    }.padding(.horizontal, 9)
                }
                if store.defaultAgentRemoved {
                    Divider()
                    Button { editingDefaults = true; message = "" } label: {
                        Label("默认模型设置", systemImage: "slider.horizontal.3")
                            .frame(maxWidth: .infinity, alignment: .leading).padding(9).contentShape(Rectangle())
                            .background(editingDefaults ? Ink.tint : .clear, in: RoundedRectangle(cornerRadius: 8))
                    }.buttonStyle(.plain).padding(.horizontal, 12).padding(.bottom, 10)
                }
            }.padding(.top, 18).frame(width: 200).background(Ink.rail)
            Divider()
            if editingDefaults && store.defaultAgentRemoved {
                editor(PrivateRecipient(contact: nil, workspace: store.chat.projectDirectory, source: ""), value: draft(.assistant), defaultsOnly: true)
            } else if let selected {
                editor(selected, value: draft(selected.id))
            } else {
                ContentUnavailableView("还没有 Agent", systemImage: "person.2", description: Text("点「新建 Agent」添加第一位成员。"))
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }.foregroundStyle(Ink.text).background(Ink.page)
        .frame(minWidth: 640, minHeight: 480)
        .onChange(of: store.agentSelection) { _, _ in message = ""; editingDefaults = false; choosingPortrait = false }
        .onChange(of: store.personalAgents.map(\.name)) { _, _ in query = ""; message = "" }
        .onDisappear { query = ""; message = "" }
        .alert("移除「\(deletion?.name ?? "")」？",
               isPresented: Binding(get: { deletion != nil }, set: { if !$0 { deletion = nil } }), presenting: deletion) { agent in
            Button("取消", role: .cancel) { }
            Button(removalTitle(agent), role: .destructive) { deletionError = store.removeAgent(agent) }
        } message: { agent in
            if agent.id == .assistant {
                Text("本地助手将从成员列表移除，已有私聊和草稿会保留。其他成员仍可通过「默认模型设置」共用模型。")
            } else if case let .agent(id) = agent.id {
                let groups = store.chats.compactMap(\.group).filter { $0.members.contains { $0.agentID == id } }
                let impact = groups.isEmpty ? "" : "它将退出 " + String(groups.count) + " 个群聊。"
                Text(impact + "成员资料将删除。已有私聊、群聊消息和草稿会保留。")
            } else if let contact = agent.contact, let group = store.groupContaining(contact) {
                let remaining = group.members.filter { $0.id != contact.member.id }
                let host = group.members.first?.id == contact.member.id ? remaining.first.map { "「" + $0.name + "」将接任主持。" } ?? "" : ""
                let minimum = remaining.count < 2 ? "补足两位成员后可继续群聊。" : ""
                Text("它将退出「" + group.title + "」。" + host + minimum + "已有消息和私聊草稿会保留。")
            } else {
                Text("它会从「Agent」和「新建私聊」中移除。原来的私聊记录和草稿仍可在「对话」中查看。")
            }
        }
        .alert("暂时无法移除成员", isPresented: Binding(get: { deletionError != nil }, set: { if !$0 { deletionError = nil } })) {
            Button("好") { }
        } message: { Text(deletionError ?? "") }
    }
    @ViewBuilder private func avatar(_ agent: PrivateRecipient, size: CGFloat) -> some View {
        if let member = agent.contact?.member { MemberAvatar(member: member, size: size) }
        else { BrandMark(size: size - 3).frame(width: size, height: size) }
    }
    private func removalTitle(_ agent: PrivateRecipient) -> String {
        if case .member = agent.id, let contact = agent.contact {
            return store.groupContaining(contact) == nil ? "移出成员列表" : "删除群成员"
        }
        return "删除 Agent"
    }
    private func removalButton(_ agent: PrivateRecipient) -> some View {
        Button(removalTitle(agent) + "…", systemImage: "trash", role: .destructive) { deletion = agent }
    }
    @ViewBuilder private func groupMembersButton(for agent: PrivateRecipient) -> some View {
        if case let .member(groupID, _, _) = agent.id, let contact = agent.contact {
            if let group = store.groupContaining(contact) {
                Button("管理群成员…", systemImage: "person.2") {
                    store.groupEditor = GroupEditorRequest(chatID: groupID, group: group)
                }
                .disabled(store.isRunning(groupID) || store.groupEditor != nil)
                .help("在「" + group.title + "」中添加或移除成员")
            }
        }
    }

    @ViewBuilder private func editorAvatar(_ agent: PrivateRecipient, defaultsOnly: Bool) -> some View {
        if defaultsOnly {
            Image(systemName: "slider.horizontal.3").font(.title).foregroundStyle(Ink.secondary).frame(width: 47, height: 47)
        } else if case let .agent(id) = agent.id, let profile = store.personalAgents.first(where: { $0.id == id }) {
            editableAvatar(agent) { store.agentForm = AgentFormRequest(existing: profile) }
                .disabled(store.agentIsBusy(agent.id) || store.groupEditor != nil)
        } else if let contact = agent.contact, let groupID = contact.groupID, contact.member.agentID == nil,
                  let group = store.groupContaining(contact) {
            editableAvatar(agent) { choosingPortrait = true }
                .disabled(store.isRunning(groupID) || store.groupEditor != nil)
                .sheet(isPresented: $choosingPortrait) {
                    MemberPortraitSheet(member: contact.member,
                        occupied: Set(group.members.filter { $0.id != contact.member.id }.map(\.portraitIndex)),
                        confirm: "保存头像") { next in
                            guard store.groupEditor == nil, var latest = store.groupContaining(contact),
                                  let i = latest.members.firstIndex(where: { $0.id == contact.member.id }) else {
                                return "群成员已变更，请重新打开资料。"
                            }
                            latest.members[i].style = next.style
                            latest.members[i].photo = next.photo
                            return store.saveGroup(latest, editing: groupID)
                        }
                }
        } else { avatar(agent, size: 47) }
    }
    private func editableAvatar(_ agent: PrivateRecipient, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            avatar(agent, size: 47).overlay(alignment: .bottomTrailing) {
                Image(systemName: "pencil.circle.fill").font(.system(size: 15))
                    .symbolRenderingMode(.palette).foregroundStyle(Ink.text, Ink.page)
            }
        }
        .buttonStyle(.plain).accessibilityLabel("更换头像").help("更换" + agent.name + "的头像")
    }
    private func editor(_ agent: PrivateRecipient, value: Binding<AgentSettings>, defaultsOnly: Bool = false) -> some View {
        let dirty = store.agentDrafts[agent.id] != nil
        let source = value.wrappedValue.source
        let effective = value.wrappedValue.resolved(using: agent.contact == nil ? nil : store.assistantSettings)
        let selectedCatalog = source == .codex ? codex : (source == .compatible ? compatible : api)
        let unavailable = source == .compatible
            ? value.wrappedValue.model.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            : (source.cloud && !selectedCatalog.models.contains(value.wrappedValue.model))
        let issue = ((source == .openai && !api.connected) || (source == .compatible && !compatible.connected))
            ? "请先验证并保存接口配置与 API Key。"
            : (value.wrappedValue.validation ?? (unavailable ? "请先连接并选择或输入模型名称。" : nil))
        return VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 19) {
                    HStack(spacing: 13) {
                        editorAvatar(agent, defaultsOnly: defaultsOnly)
                        VStack(alignment: .leading, spacing: 5) {
                            HStack(spacing: 7) {
                                Text(defaultsOnly ? "默认模型设置" : agent.name).font(.system(size: 20, weight: .semibold)).lineLimit(1)
                                    .accessibilityAddTraits(.isHeader).help(agent.name)
                                if case let .agent(id) = agent.id, let profile = store.personalAgents.first(where: { $0.id == id }) {
                                    Button { store.agentForm = AgentFormRequest(existing: profile) } label: {
                                        Image(systemName: "pencil").frame(width: 24, height: 22).contentShape(Rectangle())
                                    }.buttonStyle(.plain).accessibilityLabel("编辑 Agent 资料").help("编辑名字、职责和头像")
                                }
                            }
                            Text(defaultsOnly ? "供选择「跟随默认」的成员使用" : (agent.contact == nil ? "通用私聊 · 其他成员可跟随这里的模型" : agent.source + " · " + agent.role))
                                .font(.callout).foregroundStyle(Ink.secondary).lineLimit(3).help(agent.role)
                        }
                        Spacer(minLength: 4)
                        if !defaultsOnly { Button { store.openAgent(agent) } label: {
                            Label("发消息", systemImage: "bubble.left")
                        }.fixedSize().accessibilityLabel("打开所选会话").help("打开这位 Agent 的私聊，未保存的配置仍保留在编辑器")
                            .disabled(store.teamPanel != nil || store.groupEditor != nil || store.choosingPrivateRecipient || store.deleteCandidate != nil)
                        }
                    }
                    if !defaultsOnly {
                        HStack(spacing: 10) {
                            if case let .agent(id) = agent.id, let profile = store.personalAgents.first(where: { $0.id == id }) {
                                AgentMembershipMenu(store: store, profile: profile, message: $message)
                            } else {
                                groupMembersButton(for: agent)
                            }
                            removalButton(agent).buttonStyle(.borderless).fixedSize()
                        }
                        DepartmentPane(store:store, agent:agent, settings:value)
                    }
                    Divider()
                    modelField(agent, value: value)
                    reasoning(agent, value: value, effective: effective)
                    if effective.source != .codex {
                      HStack(spacing: 18) {
                        if !effective.source.cloud || effective.source == .compatible {
                          VStack(alignment: .leading, spacing: 9) {
                            HStack {
                                heading("温度")
                                Spacer()
                                Text(value.wrappedValue.temperature, format: .number.precision(.fractionLength(1)))
                                    .monospacedDigit().foregroundStyle(Ink.secondary)
                            }
                            Slider(value: value.temperature, in: 0...2, step: 0.1).accessibilityLabel("温度").tint(Ink.accent)
                          }
                        }
                        VStack(alignment: .leading, spacing: 7) {
                            heading("输出上限")
                            Picker("输出上限", selection: value.maxTokens) {
                                ForEach([256, 512, 1024, 2048, 4096, 8192, 16384, 32768], id: \.self) { n in
                                    Text("\(String(n)) tokens").tag(n)
                                }
                            }.labelsHidden().frame(width: 147)
                        }
                      }
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            heading("角色提示词")
                            Spacer()
                            Text("\(value.wrappedValue.prompt.unicodeScalars.count) / 4000")
                                .font(.caption).monospacedDigit().foregroundStyle(Ink.secondary)
                        }
                        ZStack(alignment: .topLeading) {
                            if value.wrappedValue.prompt.isEmpty {
                                Text("补充回答风格、工作方法或需要遵循的格式…")
                                    .font(.body).foregroundStyle(Ink.secondary).padding(.leading, 12).padding(.top, 10)
                                    .allowsHitTesting(false)
                            }
                            TextEditor(text: value.prompt).scrollContentBackground(.hidden).font(.body)
                                .frame(height: 84).padding(7).accessibilityLabel("角色提示词")
                        }.background(Ink.field, in: RoundedRectangle(cornerRadius: 8))
                            .overlay(RoundedRectangle(cornerRadius: 8).stroke(Ink.line))
                    }
                    VStack(alignment: .leading, spacing: 7) {
                        HStack {
                            heading("工作区工具")
                            Spacer()
                            Picker("工作区工具权限", selection: value.tools) {
                                ForEach(AgentSettings.Tools.allCases, id: \.rawValue) { t in Text(t.label).tag(t) }
                            }.pickerStyle(.segmented).labelsHidden().frame(maxWidth: 278)
                        }
                        Text("群聊还受群设置限制。MCP 调用逐次确认。")
                            .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
                    }
                    if !defaultsOnly {
                        Divider()
                        MemberAccessPane(store: store, agent: agent, settings: value)
                    }
                    Divider()
                    CommandPolicyControls(store: store)
                }.padding(.horizontal, 26).padding(.vertical, 22).id(agent.id)
            }
            Divider()
            HStack(spacing: 12) {
                Button("恢复默认") { value.wrappedValue = AgentSettings() }
                    .buttonStyle(.link).foregroundStyle(Ink.secondary).disabled(value.wrappedValue == AgentSettings())
                Spacer(minLength: 4)
                Text(issue ?? (message.isEmpty && dirty ? "尚未保存" : message))
                    .font(.caption).foregroundStyle(issue == nil ? Ink.secondary : Ink.caution).lineLimit(2)
                Button("撤销") { store.agentDrafts[agent.id] = nil; message = "" }.disabled(!dirty)
                Button("保存设置") {
                    if let error = store.saveAgent(agent.id, value: value.wrappedValue) { message = error }
                    else {
                        store.agentDrafts[agent.id] = nil
                        message = "已保存，下次回复生效"
                    }
                }.keyboardShortcut("s").buttonStyle(.borderedProminent).tint(Ink.accent)
                    .disabled(!dirty || issue != nil || (source.cloud && selectedCatalog.loading))
            }.padding(.horizontal, 24).padding(.vertical, 15)
        }
    }
    private func heading(_ text: String) -> some View { Text(text).font(.system(size: 13, weight: .semibold)) }
    private func reasoning(_ agent: PrivateRecipient, value: Binding<AgentSettings>, effective: AgentSettings) -> some View {
        let known = codex.efforts[effective.model] ?? []
        let choices = effective.source == .codex && !known.isEmpty ? known : ["low", "medium", "high"]
        let labels = ["none":"关闭", "minimal":"最少", "low":"快速", "medium":"标准", "high":"深入",
                      "xhigh":"更深入", "max":"最高", "ultra":"超高"]
        let picked = Binding<String>(get: { value.wrappedValue.effort ?? "auto" }, set: {
            value.wrappedValue.effort = $0 == "auto" ? nil : $0
        })
        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                heading("推理强度")
                Spacer()
                Picker("推理强度", selection: picked) {
                    Text("模型默认").tag("auto")
                    ForEach(choices, id: \.self) { level in Text(labels[level] ?? level).tag(level) }
                    if picked.wrappedValue != "auto" && !choices.contains(picked.wrappedValue) {
                        Text("不适用，请重选").tag(picked.wrappedValue)
                    }
                }.labelsHidden().frame(width: 160).accessibilityLabel("推理强度")
            }
            Text(effective.source.cloud ? "可用档位取决于模型。未指定时沿用默认设置。" :
                "快速档请求 Qwen 关闭思考，其他档位保留思考并调整核对要求。实际效果取决于本机服务。")
                .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            if let c = agent.contact, store.chats.first(where: { $0.id == c.groupID })?.group?.members.first?.id != c.member.id {
                Picker("参与群聊", selection: Binding(get: { value.wrappedValue.participation ?? "auto" }, set: {
                    value.wrappedValue.participation = $0 == "auto" ? nil : $0
                })) {
                    Text("按需参与").tag("auto")
                    Text("仅被点名时").tag("mention")
                }.pickerStyle(.segmented)
                Picker("每轮发言上限", selection: Binding(get: { value.wrappedValue.maxReplies ?? 0 }, set: {
                    value.wrappedValue.maxReplies = $0 == 0 ? nil : $0
                })) {
                    Text("跟随群聊").tag(0)
                    ForEach(1...4, id: \.self) { count in Text("\(count) 次").tag(count) }
                }.fixedSize().help("限制同一次分工中自动交接、返工和复核的发言次数。收到你的新要求后重新计数。")
            }
        }
    }

    private func modelField(_ agent: PrivateRecipient, value: Binding<AgentSettings>) -> some View {
        let isDefault = agent.contact == nil
        let current = value.wrappedValue.source
        let source = current == .inherit && isDefault ? ModelSource.local : current
        let select = Binding<ModelSource>(get: { source }, set: { next in
            guard next != source else { return }
            var profile = value.wrappedValue
            profile.provider = next == .inherit || (isDefault && next == .local) ? nil : next
            profile.model = ""
            profile.effort = nil
            value.wrappedValue = profile
        })
        return VStack(alignment: .leading, spacing: 9) {
            heading("模型来源")
            Picker("模型来源", selection: select) {
                ForEach(ModelSource.allCases.filter { !isDefault || $0 != .inherit }, id: \.self) { item in
                    Text(item.label).tag(item)
                }
            }.pickerStyle(.segmented).labelsHidden()
            switch source {
            case .inherit:
                let base = store.assistantSettings ?? AgentSettings()
                let name = base.model.isEmpty ? store.modelName : base.model
                Text("跟随默认模型 · " + (base.source.cloud ? base.source.label + " · " : "") + (name.isEmpty ? "本机自动选择" : name))
                    .font(.callout).foregroundStyle(Ink.secondary).textSelection(.enabled)
                if base.source.cloud { CloudNotice(source: base.source) }
            case .local:
                let name = value.wrappedValue.model
                let presets = [
                    ("", "自动探测本机模型"),
                    ("http://127.0.0.1:12346/v1", "Sushi（127.0.0.1:12346）"),
                    ("http://127.0.0.1:11434/v1", "Ollama（127.0.0.1:11434）"),
                    ("http://127.0.0.1:1234/v1", "LM Studio（127.0.0.1:1234）"),
                    ("http://127.0.0.1:8080/v1", "MLX / vLLM（127.0.0.1:8080）"),
                    ("http://127.0.0.1:8086/v1", "Hermes 本地模型（127.0.0.1:8086）")
                ]
                let isKnownPreset = presets.contains { $0.0 == store.localEndpoint }
                let endpointTag = Binding<String>(
                    get: { isKnownPreset ? store.localEndpoint : "__custom__" },
                    set: { chosen in
                        if chosen == "__custom__" {
                            if customLocalURL.isEmpty { customLocalURL = store.localEndpoint.isEmpty ? "http://127.0.0.1:8000/v1" : store.localEndpoint }
                            store.setLocalEndpoint(customLocalURL)
                        } else {
                            store.setLocalEndpoint(chosen)
                        }
                    }
                )
                HStack(spacing: 10) {
                    Text("本机端口").font(.caption).foregroundStyle(Ink.secondary)
                    Picker("本机端口", selection: endpointTag) {
                        ForEach(presets, id: \.0) { url, title in Text(title).tag(url) }
                        Text("自定义本地回环端口…").tag("__custom__")
                    }.labelsHidden()
                }
                if !isKnownPreset {
                    HStack(spacing: 8) {
                        TextField("http://127.0.0.1:8000/v1", text: $customLocalURL)
                            .textFieldStyle(.roundedBorder)
                            .font(.system(size: 12.5, design: .monospaced))
                            .onAppear { customLocalURL = store.localEndpoint }
                        Button("应用并探测") { store.setLocalEndpoint(customLocalURL) }
                            .disabled(store.connection == .checking)
                    }
                }
                HStack(spacing: 12) {
                    Picker("本机模型", selection: value.model) {
                        Text("自动选择本机模型").tag("")
                        if !name.isEmpty && !store.models.contains(name) { Text("不可用 · " + name).tag(name) }
                        ForEach(store.models, id: \.self) { model in Text(verbatim: model).tag(model) }
                    }.labelsHidden().frame(maxWidth: .infinity, alignment: .leading)
                    Button { store.connect() } label: { Image(systemName: "arrow.clockwise") }
                        .help("刷新本机模型").accessibilityLabel("刷新本机模型").disabled(store.connection == .checking)
                }
                Text(store.connection == .offline ? "本机服务离线（" + (store.connectionError.isEmpty ? "未探测到运行中的端口" : store.connectionError) + "）" :
                     store.connection == .checking ? "正在探测本机服务…" :
                     "已连接 " + (store.detectedEngineLabel.isEmpty ? "本机服务" : store.detectedEngineLabel) + " · 实际使用 " + (name.isEmpty ? store.modelName : name))
                    .font(.caption).foregroundStyle(store.connection == .offline ? Ink.caution : Ink.secondary).lineLimit(2)
            case .codex, .openai:
                CloudModelField(catalog: source == .codex ? codex : api, model: value.model)
                    .id(source)
            case .compatible:
                CompatibleModelField(catalog: compatible, model: value.model)
            }
        }
    }
}

@MainActor final class ModelCatalog: ObservableObject {
    let source: ModelSource
    @Published var models: [String] = []
    @Published var efforts = [String:[String]]()
    @Published var baseURL = ""
    @Published var hasKey = false
    @Published var connected = false
    @Published var loading = false
    @Published var error = ""
    private var engine: Engine?
    init(source: ModelSource) { self.source = source }
    func refresh(_ action: String = "list", key: String? = nil, baseURL: String? = nil, customModel: String? = nil, using service: Engine? = nil) {
        guard engine == nil else { return }
        loading = true
        error = ""
        let worker = service ?? Engine()
        engine = worker
        var request: [String: Any] = ["op": "catalog", "action": action, "provider": source.rawValue]
        request["key"] = key
        if let baseURL { request["baseURL"] = baseURL }
        if let customModel { request["customModel"] = customModel }
        do {
            try worker.start(request: request, event: { [weak self] event in
                guard let self else { return }
                if event.kind == "keyStatus" {
                    self.hasKey = event.ok == true
                    if self.source != .compatible { self.connected = event.ok == true }
                    if let url = event.text, !url.isEmpty { self.baseURL = url }
                } else if event.kind == "catalog" {
                    self.models = event.models ?? []
                    self.efforts = event.efforts ?? [:]
                    self.connected = event.ok == true
                    if let url = event.text, !url.isEmpty { self.baseURL = url }
                    if self.connected && self.models.isEmpty && self.source != .compatible {
                        self.error = "当前账号没有可选的文本模型。"
                    }
                } else if event.kind == "error" {
                    self.error = event.text ?? "连接失败"
                    if action == "list" {
                        self.models = []
                        self.connected = false
                    }
                }
            }, ended: { [weak self] status in
                guard let self else { return }
                if status != 0 && self.error.isEmpty { self.error = "连接中断，请重试。" }
                self.engine = nil
                self.loading = false
            })
        } catch {
            self.engine = nil
            self.error = error.localizedDescription
            self.loading = false
        }
    }
}

private struct CloudNotice: View {
    let source: ModelSource
    var body: some View {
        let detail: String = switch source {
        case .codex: "使用 ChatGPT 登录，计入 Codex 订阅用量。对话上下文和相关工具结果会发给 OpenAI。"
        case .compatible: "使用通用 OpenAI 兼容 Chat Completions 接口（密钥存于系统钥匙串）。对话上下文会发往所填服务端点。"
        default: "按 API 组织计费，额度用完后可能产生费用。对话上下文和相关工具结果会发给 OpenAI。"
        }
        Text(detail)
            .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
    }
}

private struct CompatibleModelField: View {
    @ObservedObject var catalog: ModelCatalog
    @Binding var model: String
    @State private var baseURL = ""
    @State private var key = ""
    @State private var manualModel = ""
    @State private var editing = false
    @State private var confirmDelete = false

    private let presets = [
        ("DeepSeek", "https://api.deepseek.com/v1", "deepseek-chat"),
        ("OpenRouter", "https://openrouter.ai/api/v1", "anthropic/claude-sonnet-4.5"),
        ("SiliconFlow 硅基流动", "https://api.siliconflow.cn/v1", "Qwen/Qwen2.5-72B-Instruct"),
        ("Gemini OpenAI 兼容", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini-2.5-pro"),
        ("本机兼容服务 (:8000)", "http://127.0.0.1:8000/v1", "")
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            if !catalog.connected || editing {
                HStack(spacing: 8) {
                    TextField("Base URL，例如 https://api.deepseek.com/v1", text: $baseURL)
                        .textFieldStyle(.roundedBorder)
                        .font(.system(size: 12.5, design: .monospaced))
                    Menu("常用预设") {
                        ForEach(presets, id: \.0) { title, url, suggested in
                            Button(title) {
                                baseURL = url
                                if manualModel.isEmpty && !suggested.isEmpty { manualModel = suggested }
                            }
                        }
                    }.fixedSize()
                }
                HStack(spacing: 8) {
                    SecureField(catalog.hasKey ? "API Key（留空则沿用已保存密钥）" : "API Key", text: $key)
                        .textFieldStyle(.roundedBorder)
                    TextField("可选默认模型 ID（如 deepseek-chat）", text: $manualModel)
                        .textFieldStyle(.roundedBorder)
                        .font(.system(size: 12.5, design: .monospaced))
                }
                HStack {
                    Text("支持任意兼容 /v1/chat/completions 的第三方服务或中转端点。")
                        .font(.caption).foregroundStyle(Ink.secondary)
                    Spacer()
                    if editing { Button("取消") { editing = false; key = "" } }
                    Button("验证并保存") {
                        let chosenModel = manualModel.trimmingCharacters(in: .whitespacesAndNewlines)
                        catalog.refresh("save",
                                        key: key.trimmingCharacters(in: .whitespacesAndNewlines),
                                        baseURL: baseURL.trimmingCharacters(in: .whitespacesAndNewlines),
                                        customModel: chosenModel.isEmpty ? model : chosenModel)
                        if !chosenModel.isEmpty { model = chosenModel }
                        key = ""
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(baseURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                              || (!catalog.hasKey && key.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                              || catalog.loading)
                }
            } else {
                HStack(spacing: 8) {
                    Text(catalog.baseURL)
                        .font(.system(size: 11.5, design: .monospaced))
                        .foregroundStyle(Ink.secondary)
                        .lineLimit(1).truncationMode(.middle)
                    Spacer()
                    Button("修改地址/密钥") {
                        baseURL = catalog.baseURL
                        manualModel = model
                        editing = true
                    }.buttonStyle(.link)
                    Button("移除") { confirmDelete = true }.buttonStyle(.link)
                    Button { catalog.refresh() } label: { Image(systemName: "arrow.clockwise") }
                        .disabled(catalog.loading)
                }
                HStack(spacing: 8) {
                    if !catalog.models.isEmpty {
                        Menu {
                            ForEach(catalog.models, id: \.self) { item in
                                Button(item) { model = item }
                            }
                        } label: {
                            Label("从已发现列表选择 (\(catalog.models.count))", systemImage: "list.bullet")
                        }.fixedSize()
                    }
                    TextField("或直接输入模型 ID，如 deepseek-reasoner", text: $model)
                        .textFieldStyle(.roundedBorder)
                        .font(.system(size: 12.5, design: .monospaced))
                }
            }
            if catalog.loading {
                HStack(spacing: 6) {
                    ProgressView().controlSize(.small)
                    Text("正在探测兼容接口…").font(.caption).foregroundStyle(Ink.secondary)
                }
            }
            if !catalog.error.isEmpty {
                Text(catalog.error).font(.caption).foregroundStyle(Ink.caution).textSelection(.enabled)
            }
            CloudNotice(source: .compatible)
        }
        .onAppear {
            if catalog.baseURL.isEmpty && !catalog.connected { catalog.refresh() }
            if baseURL.isEmpty { baseURL = catalog.baseURL }
        }
        .onChange(of: catalog.loading) { _, busy in
            guard !busy else { return }
            if !catalog.baseURL.isEmpty && baseURL.isEmpty { baseURL = catalog.baseURL }
            if catalog.error.isEmpty && catalog.connected {
                editing = false
                if model.isEmpty, let first = catalog.models.first { model = first }
            }
        }
        .alert("移除通用兼容 API 配置与密钥？", isPresented: $confirmDelete) {
            Button("取消", role: .cancel) {}
            Button("移除", role: .destructive) {
                catalog.refresh("delete")
                baseURL = ""
                key = ""
            }
        } message: {
            Text("使用兼容 API 的成员将暂停调用，直到重新填写接口地址和密钥。")
        }
    }
}

private struct CloudModelField: View {
    @ObservedObject var catalog: ModelCatalog
    @Binding var model: String
    @State private var key = ""
    @State private var editKey = false
    @State private var confirmDelete = false
    private var isAPI: Bool { catalog.source == .openai }
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            if isAPI && (!catalog.connected || editKey) {
                HStack {
                    SecureField("OpenAI API Key", text: $key).textFieldStyle(.roundedBorder)
                        .accessibilityLabel("OpenAI API Key")
                    Button("验证并保存") {
                        catalog.refresh("save", key: key.trimmingCharacters(in: .whitespacesAndNewlines))
                        key = ""
                    }.disabled(key.isEmpty || catalog.loading)
                    if editKey { Button("取消") { editKey = false; key = "" } }
                }
                HStack {
                    Text("此 Mac 上的成员共用密钥，保存在系统钥匙串。")
                    Link("创建密钥", destination: URL(string: "https://platform.openai.com/api-keys")!)
                }.font(.caption).foregroundStyle(Ink.secondary)
            }
            if !isAPI || catalog.connected || catalog.loading || !catalog.error.isEmpty {
                HStack(spacing: 9) {
                    if catalog.loading {
                        ProgressView().controlSize(.small)
                        Text("正在连接…").foregroundStyle(Ink.secondary)
                    } else if catalog.connected {
                        Picker("云端模型", selection: $model) {
                            Text("选择模型…").tag("")
                            if !model.isEmpty && !catalog.models.contains(model) { Text("不可用 · " + model).tag(model) }
                            ForEach(catalog.models, id: \.self) { name in Text(verbatim: name).tag(name) }
                        }.labelsHidden()
                    } else { Text("尚未连接").foregroundStyle(Ink.secondary) }
                    Spacer(minLength: 2)
                    if isAPI && catalog.connected && !editKey && !catalog.loading {
                        Button("更换密钥") { editKey = true }.buttonStyle(.link)
                        Button("移除") { confirmDelete = true }.buttonStyle(.link)
                    }
                    Button { catalog.refresh() } label: { Image(systemName: "arrow.clockwise") }
                        .accessibilityLabel("刷新云端模型").help("刷新云端模型").disabled(catalog.loading)
                }
            }
            if !catalog.error.isEmpty {
                Text(catalog.error).font(.caption).foregroundStyle(Ink.caution).textSelection(.enabled)
            }
            CloudNotice(source: catalog.source)
        }
        .onAppear {
            if catalog.models.isEmpty { catalog.refresh() }
            else if model.isEmpty, catalog.models.count == 1 { model = catalog.models[0] }
        }
        .onChange(of: catalog.loading) { _, busy in
            guard !busy, catalog.error.isEmpty else { return }
            if catalog.connected { editKey = false }
            if model.isEmpty && catalog.models.count == 1 { model = catalog.models[0] }
        }
        .onDisappear { key = "" }
        .alert("移除这台 Mac 上的 API Key？", isPresented: $confirmDelete) {
            Button("取消", role: .cancel) {}
            Button("移除密钥", role: .destructive) { catalog.refresh("delete"); key = "" }
        } message: {
            Text("所有使用 OpenAI API 的成员都将暂停调用，直到你重新设置密钥。")
        }
    }
}
