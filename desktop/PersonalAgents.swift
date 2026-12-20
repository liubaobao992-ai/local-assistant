import SwiftUI

struct AgentMembershipMenu: View {
    @ObservedObject var store: Workspace
    let profile: PersonalAgent
    @Binding var message: String
    private var groups: [Chat] { store.chats.filter { $0.group != nil } }
    var body: some View {
        let joined = groups.filter { chat in chat.group?.members.contains { $0.agentID == profile.id } == true }
        HStack(spacing: 10) {
            Menu {
                ForEach(groups) { room in
                    if let group = room.group {
                        let reason = group.joinIssue(profile) ?? (store.isRunning(room.id) ? "任务进行中" : nil)
                        let repeated = groups.filter { $0.title == room.title }.count > 1
                        let title = group.title + (repeated ? " · " + (room.workspace as NSString).lastPathComponent : "")
                        Button(title + (reason.map { " · " + $0 } ?? "")) {
                            message = store.addPersonalAgent(profile.id, to: room.id) ?? "已加入「\(group.title)」"
                        }.disabled(reason != nil)
                    }
                }
                if !groups.isEmpty { Divider() }
                Button("新建群聊…") {
                    var group = store.suggestedNewGroup
                    if let index = group.members.firstIndex(where: { $0.name == profile.name }) {
                        group.members[index] = profile.member
                    } else { group.members.append(profile.member) }
                    group.title = profile.name + "的协作组"
                    store.studioSection = .chat
                    store.bringChatWindowForward?()
                    DispatchQueue.main.async { store.groupEditor = GroupEditorRequest(chatID: nil, group: group) }
                }
            } label: { Label("加入群聊", systemImage: "person.2.badge.plus") }
                .accessibilityLabel("加入群聊").fixedSize()
                .disabled(store.groupEditor != nil || store.teamPanel != nil || store.choosingPrivateRecipient)
            let titles = joined.map(\.title).joined(separator: "、")
            Text(titles.isEmpty ? "可单独私聊，也可加入多个群" : "已加入 " + titles)
                .font(.callout).foregroundStyle(Ink.secondary).lineLimit(1).help(titles)
            Spacer(minLength: 0)
        }
    }
}

/// A profile is independent of any conversation. Old, group-owned members never acquire a link by name.
struct PersonalAgent: Identifiable, Codable {
    var id = UUID()
    var name: String
    var role: String
    var style = 0
    var settings: AgentSettings? = AgentSettings(provider: .local)
    var photo: MemberPhoto?

    var member: GroupMember {
        GroupMember(id: id.uuidString, name: name, role: role, style: style, settings: settings, agentID: id, photo: photo)
    }
    var contact: DirectContact {
        DirectContact(groupID: nil, groupTitle: "我的 Agent", member: member)
    }
}

extension GroupMember {
    var identityIssue: String? {
        if ["全体", "全体成员", "everyone"].contains(name.lowercased()) { return "这个名字用于点名全体成员，请换一个名字。" }
        if name.range(of: #"^[\p{L}\p{N}_-]{1,12}$"#, options: .regularExpression) == nil { return "名字限 1 至 12 个汉字、字母、数字、下划线或短横线。" }
        if role.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || role.count > 200 { return "请填写职责，限 200 个字符。" }
        return nil
    }
}

extension GroupDefinition {
    mutating func removePersonalAgent(_ id: UUID) {
        for member in members where member.agentID == id { removeMember(member.id) }
    }

    mutating func removeMember(_ id: String) {
        members.removeAll { $0.id == id }
        if let executorID, !members.dropFirst().contains(where: { $0.id == executorID }) { self.executorID = nil }
    }

    func joinIssue(_ profile: PersonalAgent) -> String? {
        if members.contains(where: { $0.agentID == profile.id || $0.id == profile.member.id }) { return "已加入" }
        if members.count >= Self.memberLimit { return "群已满" }
        if members.contains(where: { $0.name == profile.name }) { return "已有同名成员" }
        return nil
    }

    mutating func refreshProfiles(_ agents: [PersonalAgent]) {
        for i in members.indices {
            guard let id = members[i].agentID, let agent = agents.first(where: { $0.id == id }) else { continue }
            members[i] = agent.member
        }
    }
}

struct AgentFormRequest: Identifiable {
    let id = UUID()
    var existing: PersonalAgent?
    var suggestedName = ""
}

/// Shared by Agent management and the private chat picker. Nothing is persisted until a button is pressed.
struct PersonalAgentForm: View {
    @ObservedObject var store: Workspace
    let editing: Bool
    let fromPicker: Bool
    let cancel: () -> Void
    let saved: (PersonalAgent, Bool) -> Void
    @State private var draft: PersonalAgent
    @State private var formHeight: CGFloat
    @State private var error = ""
    @FocusState private var naming: Bool

    init(store: Workspace, request: AgentFormRequest, fromPicker: Bool = false,
         cancel: @escaping () -> Void, saved: @escaping (PersonalAgent, Bool) -> Void) {
        self.store = store
        editing = request.existing != nil
        self.fromPicker = fromPicker
        self.cancel = cancel
        self.saved = saved
        _formHeight = State(initialValue: min(534, max(408, (NSApp?.mainWindow?.frame.height ?? 744) - 52)))
        _draft = State(initialValue: request.existing ?? PersonalAgent(name: request.suggestedName,
                         role: "", style: GroupMember.unusedStyle(in: store.privateRecipients.compactMap { $0.contact?.member })))
    }

    private var profile: PersonalAgent {
        var result = draft
        result.name = result.name.trimmingCharacters(in: .whitespacesAndNewlines)
        result.role = result.role.trimmingCharacters(in: .whitespacesAndNewlines)
        if result.role.isEmpty { result.role = "根据用户的需求提供帮助" }
        return result
    }
    private func submit(chat: Bool) {
        let value = profile
        if let issue = store.savePersonalAgent(value) { error = issue; return }
        saved(value, chat)
    }
    var body: some View {
        let issue = store.personalAgentIssue(profile)
        let warning = error.isEmpty ? (draft.name.isEmpty && draft.role.count <= 200 ? nil : issue) : error
        let compact = formHeight < 510
        VStack(alignment: .leading, spacing: compact ? 8 : 14) {
            Text(editing ? "编辑 Agent 资料" : "新建 Agent").font(.system(size: 20, weight: .semibold))
                .accessibilityAddTraits(.isHeader)
            ScrollView {
                VStack(alignment: .leading, spacing: compact ? 9 : 16) {
                    MemberPortraitPicker(style: $draft.style, photo: $draft.photo, compact: compact)
                    Divider()
                    VStack(alignment: .leading, spacing: 7) {
                        Text("名字").fontWeight(.medium)
                        TextField("例如，研究员", text: $draft.name).textFieldStyle(.roundedBorder)
                            .accessibilityLabel("Agent 名字").focused($naming)
                    }
                    VStack(alignment: .leading, spacing: 7) {
                        HStack {
                            Text("职责").fontWeight(.medium)
                            Text("选填").font(.caption).foregroundStyle(Ink.secondary)
                            Spacer()
                            Text("\(draft.role.count) / 200").font(.caption).monospacedDigit().foregroundStyle(Ink.secondary)
                        }
                        TextField("例如，查阅资料、核对来源并整理要点", text: $draft.role, axis: .vertical)
                            .lineLimit(compact ? 1...3 : 2...3).textFieldStyle(.roundedBorder).accessibilityLabel("Agent 职责")
                    }
                    if !editing {
                        DepartmentField(store:store, name:Binding(get:{ draft.settings?.department ?? "" }, set:{ next in
                            var settings = draft.settings ?? AgentSettings(provider:.local)
                            settings.department = next
                            draft.settings = settings
                        }))
                    }
                }
                .padding(4)
            }.scrollBounceBehavior(.basedOnSize)
            Text(warning ?? (editing ? "保存后，私聊和已加入的群都会同步这份资料。" : "默认使用本机模型。可随时在「Agent」切换模型或加入群聊。"))
                .font(.callout).foregroundStyle(warning == nil ? Ink.secondary : Ink.caution)
                .fixedSize(horizontal: false, vertical: true)
            HStack {
                Spacer()
                Button("取消", action: cancel).keyboardShortcut(.cancelAction)
                if !editing && !fromPicker {
                    Button("创建并私聊") { submit(chat: true) }.disabled(issue != nil)
                }
                Button(editing ? "保存资料" : (fromPicker ? "创建并私聊" : "创建并配置")) {
                    submit(chat: fromPicker)
                }.keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent).disabled(issue != nil)
            }
        }
        .padding(.horizontal, 22).padding(.vertical, compact ? 16 : 22)
        .frame(width: 456, height: formHeight).background(Ink.page).foregroundStyle(Ink.text).tint(Ink.accent)
        .onAppear { naming = true }
        .onChange(of: draft.name) { _, _ in error = "" }
        .onChange(of: draft.role) { _, _ in error = "" }
    }
}
