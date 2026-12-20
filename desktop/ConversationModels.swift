import SwiftUI

/// Only a routing choice belongs to a conversation. Prompts, permissions,
/// token limits and identity remain owned by the Agent.
struct ConversationModel: Codable, Hashable {
    let source: ModelSource
    let name: String
    init(_ source: ModelSource, _ name: String = "") {
        self.source = source
        self.name = name
    }
    static let followGroup = ConversationModel(.inherit)
    static let localAuto = ConversationModel(.local)
    var valid: Bool {
        if source == .inherit { return name.isEmpty }
        if source.cloud && (name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || name.count > 200) { return false }
        return !name.unicodeScalars.contains(where: CharacterSet.controlCharacters.contains)
    }
    func applying(to base: AgentSettings) -> AgentSettings {
        var result = base
        if source != base.source || name != base.model { result.effort = nil }
        result.provider = source
        result.model = name
        return result
    }
}

extension Chat {
    var withoutModelOverride: Chat {
        var original = self
        original.modelOverride = nil
        return original
    }

    func followsGroup(_ member: GroupMember) -> Bool {
        if let selected = memberModels?[member.id] { return selected == .followGroup }
        return (member.settings?.source ?? .inherit) == .inherit
    }

    /// A nil member in a group represents the group default. Explicitly
    /// following the group is distinct from following an Agent's own model.
    func modelProfile(member: GroupMember? = nil, defaults: AgentSettings?, forceLocal: Bool = false) -> AgentSettings {
        let base = defaults ?? AgentSettings()
        let constrained = localOnly || forceLocal
        let original: AgentSettings
        let choice: ConversationModel?
        if group != nil {
            let groupBase = modelOverride?.applying(to: base) ?? base
            guard let member else {
                return groupBase.effectiveProfile(defaults: nil, localOnly: constrained)
            }
            var profile = member.settings ?? AgentSettings()
            if followsGroup(member) {
                if profile.source != .inherit { profile = ConversationModel.followGroup.applying(to: profile) }
                return profile.effectiveProfile(defaults: groupBase, localOnly: constrained)
            }
            original = profile
            choice = memberModels?[member.id]
        } else {
            original = contact.map { $0.member.settings ?? AgentSettings() } ?? base
            choice = modelOverride
        }
        let settings = original.resolved(using: defaults)
        return (choice?.applying(to: settings) ?? settings).effectiveProfile(defaults: defaults, localOnly: constrained)
    }

    /// Resolve only the request copy. A saved group and shared contacts keep
    /// their underlying identities and inheritance when the picker changes.
    func requestGroup(defaults: AgentSettings?, forceLocal: Bool = false) -> GroupDefinition? {
        guard var room = group else { return nil }
        for i in room.members.indices {
            let member = room.members[i]
            room.members[i].settings = modelProfile(member: member, defaults: defaults, forceLocal: forceLocal)
        }
        return room
    }
}

extension Workspace {
    func effectiveProfile(for item: Chat, member: GroupMember? = nil) -> AgentSettings {
        if let run = runs[item.id], run.turnID != nil {
            return item.modelProfile(member: member, defaults: run.modelDefaults)
        }
        return item.modelProfile(member: member, defaults: assistantSettings)
    }
    func conversationModelLabel(_ item: Chat, member: GroupMember? = nil) -> String {
        if let fixed = fixedReasoningModel(for: item) { return fixed + " · 脱敏推理" }
        let profile = effectiveProfile(for: item, member: member)
        let name = profile.model.isEmpty ? (modelName.isEmpty ? "自动选择" : modelName) : profile.model
        if profile.source.cloud { return ReplyModel(name: name, provider: profile.source.rawValue).caption ?? name }
        let source = connection == .offline ? "本机离线" : "本机"
        return name + " · " + source
    }
}

struct ConversationModelPicker: View {
    @ObservedObject var store: Workspace
    var pane: Chat? = nil
    @State private var presented = false

    var body: some View {
        let chat = pane ?? store.chat
        let name = store.conversationModelLabel(chat)
        let profile = store.effectiveProfile(for: chat)
        let count = chat.group?.members.filter(chat.followsGroup).count ?? 0
        let pinned = (chat.group?.members.count ?? 0) - count
        let info = count == 0 ? "目前无人跟随" : pinned == 0 ? "全员跟随" : "\(count) 人跟随，\(pinned) 人单独设置"
        let title = chat.group == nil ? "私聊模型" : "群默认模型"
        let message = chat.memoryOnly ? "临时会话使用工作区指定的模型" : name + (chat.group == nil ? " · 仅此对话" : " · " + info)
        Button {
            if let pane, store.selected != pane.id { store.focusDesk(pane.id) }
            presented = store.selected == chat.id
        } label: {
            HStack(spacing: 6) {
                Image(systemName: chat.localOnly ? "lock" : profile.source.cloud ? "cloud" : "cpu")
                    .font(.system(size: 13)).accessibilityHidden(true)
                if chat.group != nil { Text("群默认").fixedSize() }
                Text(verbatim: name).fontWeight(.medium).foregroundStyle(Ink.text)
                    .lineLimit(1).truncationMode(.middle).layoutPriority(1)
                if !chat.memoryOnly {
                    Image(systemName: "chevron.down").font(.system(size: 9, weight: .semibold))
                }
                if chat.group != nil && !chat.memoryOnly {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 10) {
                            Rectangle().fill(Ink.line).frame(width: 1, height: 13)
                            Text(info).font(.system(size: 11.5))
                        }.padding(.leading, 5).fixedSize()
                        Color.clear.frame(width: 0, height: 0)
                    }
                }
            }.font(.system(size: 12.5)).foregroundStyle(Ink.secondary)
                .frame(height: 30).contentShape(Rectangle())
        }
        .buttonStyle(InteractivePressStyle())
        .disabled(chat.memoryOnly)
        .help(message).accessibilityLabel(title).accessibilityValue(message)
        .popover(isPresented: $presented, arrowEdge: .top) {
            ConversationModelPanel(store: store, chatID: chat.id, close: { presented = false })
                .preferredColorScheme(.dark)
        }
        .onChange(of: store.selected) { _, next in
            if pane?.id != next { presented = false }
        }
    }
}

struct ConversationModelPanel: View {
    @ObservedObject var store: Workspace
    let chatID: UUID
    let close: () -> Void
    @State private var focusID: String?
    @State private var showMembers = false
    @State private var provider: ModelSource?
    @State private var issue: String?
    @State private var search = ""

    private var chat: Chat { store.chat }
    private var members: [GroupMember] { chat.group?.distinctPortraits.members ?? [] }
    private var focus: GroupMember? { members.first { $0.id == focusID } }
    private var selected: ConversationModel? {
        if let focusID { return chat.memberModels?[focusID] }
        return chat.modelOverride
    }
    private var title: String {
        if let provider { return provider.label }
        if let focus { return focus.name + "的模型" }
        if showMembers { return "群成员模型" }
        return chat.group == nil ? "私聊模型" : "群默认模型"
    }
    private var explanation: String {
        if store.busyHere { return "本轮正在运行，结束后可切换模型。" }
        if chat.localOnly { return "仅本机协作已开启，云端配置仍保留。" }
        if let focus { return "仅对「\(focus.name)」在本群的后续发言生效。" }
        if chat.group == nil { return "仅对这段私聊生效，其他会话保留原设置。" }
        let following = members.filter(chat.followsGroup)
        if following.isEmpty { return "目前无人跟随。点成员可改为「跟随群默认」。" }
        if following.count == members.count { return "从下一轮开始，\(following.count) 位成员都随群切换。" }
        let names = following.map(\.name).joined(separator: "、")
        let subjects = names.count <= 16 ? names : "\(following.count) 位成员"
        return "下轮仅\(subjects)跟随切换，其他成员保留原设置。"
    }

    private func choose(_ choice: ConversationModel?) {
        issue = store.chooseConversationModel(choice, in: chatID, memberID: focusID)
        guard issue == nil else { return }
        if focusID != nil { focusID = nil; provider = nil; search = "" }
        else { close() }
    }

    /// The first page never starts a provider connection. Include known
    /// selections and fetch additional catalogs only when the user opens one.
    private var knownModels: [ConversationModel] {
        var result = [ConversationModel.localAuto]
        var seen = Set(result)
        func add(_ choice: ConversationModel?) {
            guard let choice, choice.source != .inherit, choice.valid, seen.insert(choice).inserted else { return }
            result.append(choice)
        }
        func include(_ settings: AgentSettings?) {
            if let settings { add(ConversationModel(settings.source, settings.model)) }
        }
        add(selected)
        for name in store.models { add(ConversationModel(.local, name)) }
        include(store.assistantSettings)
        include(chat.contact?.member.settings)
        for member in members {
            add(chat.memberModels?[member.id])
            include(member.settings)
        }
        for agent in store.personalAgents { include(agent.settings) }
        return result
    }

    private func row(_ title: String, _ detail: String, symbol: String, choice: ConversationModel?) -> some View {
        let active = selected == choice
        let locked = chat.localOnly && choice?.source.cloud == true
        let missing = choice.map { $0.source == .local && !$0.name.isEmpty && store.connection == .ready && !store.models.contains($0.name) } ?? false
        return Button { choose(choice) } label: {
            HStack(spacing: 9) {
                Image(systemName: symbol).frame(width: 17).foregroundStyle(Ink.secondary)
                Text(verbatim: title).fontWeight(active ? .semibold : .regular).lineLimit(1).truncationMode(.middle)
                    .layoutPriority(1)
                Spacer(minLength: 2)
                Text(verbatim: detail).font(.system(size: 11.5)).foregroundStyle(Ink.secondary)
                    .lineLimit(1).truncationMode(.middle)
                Image(systemName: locked ? "lock" : "checkmark").opacity(active || locked ? 1 : 0)
                    .font(.system(size: 12, weight: .semibold)).frame(width: 14)
            }.padding(.horizontal, 9).frame(height: 32)
                .background(active ? Ink.tint : .clear, in: RoundedRectangle(cornerRadius: 8))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).disabled(store.busyHere || locked || missing)
            .help(title + " · " + detail)
            .accessibilityLabel(title + "，" + detail).accessibilityAddTraits(active ? .isSelected : [])
    }

    @ViewBuilder private var resetOptions: some View {
        if let focus {
            row("跟随群默认", store.conversationModelLabel(chat), symbol: "person.2", choice: .followGroup)
            let automatic = (focus.settings?.source ?? .inherit) == .inherit
            row("沿用 Agent 设置", automatic ? "跟随群默认" : (focus.settings?.model.isEmpty == false ? focus.settings?.model ?? "" : "本机自动选择"),
                symbol: "person", choice: nil)
        } else {
            let inherited = chat.withoutModelOverride
            row(chat.group != nil ? "随全局默认更新" : chat.contact == nil ? "跟随全局默认" : "跟随 Agent",
                store.conversationModelLabel(inherited), symbol: "arrow.triangle.2.circlepath", choice: nil)
        }
    }

    private var separateRoster: Bool {
        !members.isEmpty && (knownModels.count + 1) * 34 + members.count * 41 + 30 > 322
    }

    @ViewBuilder private var roster: some View {
        if focusID == nil && !members.isEmpty {
            if !showMembers { Divider().padding(.vertical, 4) }
            Text("点成员单独设置模型").font(.caption).foregroundStyle(Ink.secondary).padding(.horizontal, 9)
            ForEach(members) { member in
                let model = store.conversationModelLabel(chat, member: member)
                let scope = chat.followsGroup(member) ? "跟随群默认" : "单独设置"
                Button { focusID = member.id; issue = nil } label: {
                    HStack(spacing: 9) {
                        MemberAvatar(member: member, size: 30)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: model).font(.system(size: 11)).foregroundStyle(Ink.secondary)
                                .lineLimit(1).truncationMode(.middle)
                            Text(member.name).font(.system(size: 13, weight: .medium)).lineLimit(1)
                        }
                        Spacer(minLength: 4)
                        Text(scope).font(.system(size: 11.5)).foregroundStyle(Ink.secondary).fixedSize()
                        Image(systemName: "chevron.right").font(.system(size: 10)).foregroundStyle(Ink.secondary)
                    }.frame(height: 39).padding(.horizontal, 9).contentShape(Rectangle())
                }.buttonStyle(.plain).help(model)
                    .accessibilityLabel("设置" + member.name + "的群内模型").accessibilityValue(scope + "，" + model)
            }
        }
    }

    private var options: some View {
        VStack(alignment: .leading, spacing: 2) {
            resetOptions
            ForEach(knownModels, id: \.self) { model in
                let detail = model.source == .local && !model.name.isEmpty && !store.models.contains(model.name)
                    ? "本机未检测到" : model.source.label
                row(model.name.isEmpty ? "自动选择本机模型" : model.name, detail,
                    symbol: model.source.cloud ? "cloud" : "cpu", choice: model)
            }
            if !separateRoster { roster }
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 8) {
                if focusID != nil || provider != nil || showMembers {
                    Button {
                        if provider != nil { provider = nil; search = "" }
                        else if focusID != nil { focusID = nil }
                        else { showMembers = false }
                        issue = nil
                    } label: { Image(systemName: "chevron.left").frame(width: 22, height: 25) }
                    .buttonStyle(.plain).accessibilityLabel("返回模型列表")
                }
                Text(title).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                Spacer()
                if focusID == nil && provider == nil && !showMembers && separateRoster {
                    Button("管理成员") { showMembers = true }
                        .font(.callout).buttonStyle(.plain).foregroundStyle(Ink.secondary)
                }
                Button { store.connect() } label: { Image(systemName: "arrow.clockwise").frame(width: 24, height: 24) }
                    .buttonStyle(.plain).disabled(store.connection == .checking)
                    .help("刷新本机模型").accessibilityLabel("刷新本机模型")
            }.padding(.horizontal, 9)
            Text(issue ?? explanation).font(.callout).foregroundStyle(issue == nil ? Ink.secondary : Ink.caution)
                .fixedSize(horizontal: false, vertical: true).padding(.horizontal, 9)
            if let provider {
                ModelCatalogList(store: store, provider: provider, search: $search, row: { model in
                    row(model, provider.label, symbol: "cloud", choice: ConversationModel(provider, model))
                }).id(provider)
            } else {
                ScrollView {
                    if showMembers && focusID == nil { VStack(alignment: .leading, spacing: 2) { roster } }
                    else { options }
                }.scrollBounceBehavior(.basedOnSize).frame(maxHeight: 322)
                    .fixedSize(horizontal: false, vertical: true).id(focusID)
            }
            Divider()
            HStack(spacing: 10) {
                if !chat.localOnly && (!showMembers || focusID != nil) {
                    Menu {
                        ForEach([ModelSource.codex, .openai, .compatible], id: \.self) { source in
                            Button(source.label) { provider = source; search = ""; issue = nil }
                        }
                    } label: { Label("更多模型", systemImage: "cloud") }
                    .menuStyle(.borderlessButton).fixedSize()
                }
                Spacer()
                Button {
                    close()
                    store.agentSelection = focus.map { $0.agentID.map(PrivateRecipient.ID.agent) ?? .member(chatID, $0.id, chat.workspace) }
                        ?? store.currentAgentID
                    store.studioSection = .agents
                } label: { Label("管理模型来源…", systemImage: "slider.horizontal.3") }
                .buttonStyle(.plain)
            }.foregroundStyle(Ink.secondary).padding(.horizontal, 9).frame(height: 24)
        }.foregroundStyle(Ink.text).padding(.horizontal, 9).padding(.vertical, 12)
            .frame(width: 350).background(Ink.rail)
    }
}

private struct ModelCatalogList<Row: View>: View {
    @ObservedObject var store: Workspace
    let provider: ModelSource
    @Binding var search: String
    let row: (String) -> Row
    @StateObject private var catalog: ModelCatalog
    init(store: Workspace, provider: ModelSource, search: Binding<String>, @ViewBuilder row: @escaping (String) -> Row) {
        self.store = store
        self.provider = provider
        self._search = search
        self.row = row
        self._catalog = StateObject(wrappedValue: ModelCatalog(source: provider))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if catalog.loading {
                HStack { ProgressView().controlSize(.small); Text("正在读取可用模型…") }
            } else if !catalog.error.isEmpty || !catalog.connected || catalog.models.isEmpty {
                Text(catalog.error.isEmpty ? "未发现模型，请先在「管理模型来源」中配置接口。" : catalog.error)
                    .foregroundStyle(Ink.secondary).lineLimit(4)
                Button("重新读取") { catalog.refresh(using: store.featureEngine()) }
            } else {
                let filtered = catalog.models.filter { search.isEmpty || $0.localizedCaseInsensitiveContains(search) }
                TextField("搜索模型", text: $search).textFieldStyle(.roundedBorder)
                if filtered.isEmpty { Text("没有匹配的模型").foregroundStyle(Ink.secondary) }
                ScrollView {
                    LazyVStack(spacing: 2) {
                        ForEach(filtered, id: \.self) { name in row(name) }
                    }
                }.frame(height: 235)
            }
        }.padding(.horizontal, 8)
            .onAppear { if !store.chat.localOnly { catalog.refresh(using: store.featureEngine()) } }
    }
}
