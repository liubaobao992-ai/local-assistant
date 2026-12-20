import SwiftUI

enum GroupMode: String, Codable, CaseIterable, Identifiable {
    case smart, roundtable, discussion, mention, independent, debate, team

    init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = GroupMode(rawValue: raw) ?? .smart
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(rawValue)
    }
    var id: Self { self }
    var acceptsGoals: Bool { self == .smart || self == .roundtable || self == .discussion }
    var label: String {
        switch self {
        case .smart: return "智能协作"
        case .roundtable: return "自由圆桌"
        case .discussion: return "全员讨论"
        case .mention: return "仅点名"
        case .independent: return "独立作答"
        case .debate: return "辩论共识"
        case .team: return "团队自治"
        }
    }
    var explanation: String {
        switch self {
        case .smart: return "合适的成员先回答，其他人有新观点时再接话。交办工作时按步骤分工，单独 @ 或引用只让对方回答。"
        case .roundtable: return "成员自行判断是否接话，可以提问、质疑或补充。通过共享黑板追踪分歧，由主持人汇总。"
        case .discussion: return "成员依次接话，可以交接任务，主持人最后汇总。"
        case .mention: return "只让你 @ 或回复的成员发言。用 @全体 邀请所有人。"
        case .independent: return "其他成员先各自作答，主持人看到全部答案后汇总。"
        case .debate: return "成员先并行独立立论，再交叉质询盲区与分歧，主持人最后裁决共识。"
        case .team: return "成员自主认领任务，可以边做边请同事核对。请求和回信显示在一起，主持人最后汇总。"
        }
    }
}

struct GroupMember: Codable, Identifiable {
    var id: String
    var name: String
    var role: String
    var style: Int
    var settings: AgentSettings?
    var agentID: UUID?
    var photo: MemberPhoto?
    var payload: [String: Any] {
        var fields: [String: Any] = ["id": id, "name": name, "role": role]
        fields["settings"] = settings?.payload
        return fields
    }
    var publicIdentity: Self {
        var result = self
        result.settings = nil
        result.agentID = nil
        return result
    }
    static var portraitCount: Int { MemberPortrait.all.count }
    var portraitIndex: Int { max(0, style) % Self.portraitCount }
    static func unusedStyle(in members: [Self], excluding occupied: Set<Int> = []) -> Int {
        let counts = Dictionary(grouping: members, by: \.portraitIndex).mapValues(\.count)
        return (0..<portraitCount).filter { !occupied.contains($0) }
            .min { counts[$0, default: 0] < counts[$1, default: 0] } ?? 0
    }
}

struct GroupDefinition: Codable {
    static let memberLimit = 6
    var title: String
    var members: [GroupMember]
    var mode: GroupMode
    var modeChosen: Bool?
    var workspaceTools: Bool?
    var executorID: String?
    var rules: TeamRules?
    var firstExecutor: GroupMember? {
        let peers = members.dropFirst()
        return peers.first { $0.id == executorID } ?? peers.first { $0.id == "builder" } ?? peers.first
    }
    static var standard: GroupDefinition {
        GroupDefinition(title: "协作小组", members: [
            GroupMember(id: "host", name: "主持人", role: "梳理问题，汇总讨论与结论", style: 0),
            GroupMember(id: "builder", name: "工程师", role: "提出可行方案，执行工作区任务", style: 1),
            GroupMember(id: "reviewer", name: "评审员", role: "核对依据，找出遗漏与风险", style: 2)
        ], mode: .smart)
    }
    mutating func adoptSmartDefault() {
        let starter = Self.standard
        guard mode == .discussion, modeChosen != true, title == starter.title, executorID == nil,
              members.map(\.id) == starter.members.map(\.id),
              members.map(\.name) == starter.members.map(\.name),
              members.map(\.role) == starter.members.map(\.role) else { return }
        mode = .smart
    }
    func hasRecipient(_ text: String) -> Bool {
        let names = members.map { NSRegularExpression.escapedPattern(for: $0.name) }.joined(separator: "|")
        let pattern = #"(?<![A-Za-z0-9_.+-])[@＠](?:(?:全体(?:成员)?|(?i:everyone))(?![A-Za-z0-9_.-])|(?:"# + names + #")(?![A-Za-z0-9_-]))"#
        return text.range(of: pattern, options: .regularExpression) != nil
    }
    // Older groups can contain two copies of a style after a middle member was replaced.
    // Resolve collisions for display while keeping the stored conversation and its IDs intact.
    var distinctPortraits: Self {
        let reserved = Set(members.map(\.portraitIndex))
        guard reserved.count < members.count else { return self }
        var spare = (0..<GroupMember.portraitCount).filter { !reserved.contains($0) }.makeIterator()
        var seen = Set<Int>()
        var group = self
        // Only repair collisions between legacy members. A chosen portrait travels with its Agent.
        for i in members.indices where members[i].agentID == nil && !seen.insert(members[i].portraitIndex).inserted {
            if let next = spare.next() { group.members[i].style = next }
        }
        return group
    }
    var validation: String? { validation(allowSmallGroup: false) }
    func validation(allowSmallGroup: Bool) -> String? {
        if title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || title.count > 40 { return "群名需要 1 至 40 个字符。" }
        return rosterValidation(allowSmallGroup: allowSmallGroup)
    }
    func rosterValidation(allowSmallGroup: Bool = false) -> String? {
        if members.count > Self.memberLimit || (!allowSmallGroup && members.count < 2) { return "群聊需要 2 至 \(Self.memberLimit) 位成员。" }
        if Set(members.map(\.name)).count != members.count { return "请给每位成员取不同的名字，方便 @ 点名。" }
        if Set(members.map(\.id)).count != members.count { return "同一个 Agent 只能加入本群一次。" }
        for m in members { if let issue = m.identityIssue { return issue } }
        return nil
    }
    var peerInitiative: Bool { mode == .smart || mode == .roundtable }
    var payload: [String: Any] {
        let effectiveRules = rules ?? TeamRules(parallelism: mode == .team ? min(4, max(1, members.count - 1)) : 2)
        return ["mode": mode.rawValue, "workspaceTools": workspaceTools == true, "peerInitiative": peerInitiative,
                "members": members.map { $0.payload },
                "executor": firstExecutor?.id ?? "", "rules": effectiveRules.payload]
    }
}

/// The client used for a single reply. Never resolve an old reply against
/// today's profile, even if that member is still in the group.
struct ReplyModel: Codable, Equatable {
    let name: String
    let provider: String

    var caption: String? {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let source = ModelSource(rawValue: provider), source != .inherit else { return nil }
        return trimmed + " · " + (source == .codex ? "Codex" : source.label)
    }
}

struct GroupReply: Codable, Identifiable {
    var id = UUID()
    var member: GroupMember
    var text: String
    var summary: Bool
    var handoff: GroupHandoff?
    var completedSteps: Int?
    var cloudLabel: String?
    var replyModel: ReplyModel?
    var phase: String?
    var stepID: String?
    var interaction: String?
    var peerTarget: String?
    var voluntary: Bool?

    var modelCaption: String? {
        if let caption = replyModel?.caption { return caption }
        guard let old = cloudLabel, !old.isEmpty else { return nil }
        for provider in ["Codex", "OpenAI API", "兼容 API"] {
            let prefix = provider + " · "
            if old.hasPrefix(prefix) { return String(old.dropFirst(prefix.count)) + " · " + provider }
        }
        return old
    }
}
struct GroupQuote: Codable {
    let replyID: UUID
    let memberID: String
    let name: String
    let text: String
    var payload: [String: String] { ["member": memberID, "text": text] }
    var preview: String { text.split(whereSeparator: \.isNewline).joined(separator: " ") }
}
struct GroupHandoff: Codable, Equatable {
    let recipient: String
    let task: String
    var phase: String?
    var title: String {
        switch phase {
        case "revision": return "退回" + recipient + "修正"
        case "recheck": return "交还" + recipient + "复核"
        case "ask_help": return "向" + recipient + "求助"
        case "assist": return "请" + recipient + "协助支援"
        case "requirement": return "向" + recipient + "提出需求"
        case "supervise": return "向" + recipient + "提出监督质询"
        case "improve": return "交给" + recipient + "改进落实"
        case "verify": return "交还" + recipient + "复核闭环"
        case "reopen": return "复核未通过，请" + recipient + "继续改进"
        case "reply_peer": return "请" + recipient + "回应"
        default: return "交给" + recipient
        }
    }
}
struct GroupEditorRequest: Identifiable { var id = UUID(); var chatID: UUID?; var group: GroupDefinition }

struct GroupWelcome: View {
    let group: GroupDefinition
    let compact: Bool
    let modelLabel: (GroupMember) -> String
    let mention: (GroupMember) -> Void
    let message: (GroupMember) -> Void

    var body: some View {
        GeometryReader { proxy in
            let side: CGFloat = compact ? 44 : 65
            let spacing: CGFloat = 12
            let usable = max(140, proxy.size.width - 48)
            let capacity = max(1, Int((usable + spacing) / (126 + spacing)))
            let rows = max(1, (group.members.count + capacity - 1) / capacity)
            // Use balanced rows, e.g. 3 + 3 instead of stranding one member.
            let perRow = max(1, (group.members.count + rows - 1) / rows)
            let track = min(158, (usable - spacing * CGFloat(max(0, perRow - 1))) / CGFloat(perRow))
            ScrollView {
                VStack(spacing: compact ? 16 : 30) {
                    VStack(spacing: 8) {
                        Text(group.title)
                            .font(.system(size: compact ? 24 : 30, weight: .bold))
                            .tracking(-0.4)
                            .accessibilityAddTraits(.isHeader)
                        Text(group.mode.explanation).font(.system(size: 13))
                            .foregroundStyle(Ink.secondary).multilineTextAlignment(.center)
                            .frame(maxWidth: 460)
                        Text("点头像私聊，点 @ 在群里点名提问。").font(.system(size: 12.5))
                            .foregroundStyle(Ink.secondary).multilineTextAlignment(.center)
                    }
                    VStack(spacing: 14) {
                        ForEach(0..<((group.members.count + perRow - 1) / perRow), id: \.self) { row in
                            HStack(alignment: .top, spacing: spacing) {
                                ForEach(Array(group.members.dropFirst(row * perRow).prefix(perRow))) { member in
                                    VStack(spacing: 6) {
                                        InteractiveTiltCard(cornerRadius: 14) {
                                            WelcomeMember(member: member, side: side, compact: compact, modelLabel: modelLabel(member)) { message(member) }
                                        }
                                        .frame(width: max(108, track), height: compact ? 124 : 176)
                                        Button { mention(member) } label: {
                                            Label("群内点名", systemImage: "at").font(.system(size: 11.5, weight: .medium))
                                                .foregroundStyle(Ink.secondary).padding(.horizontal, 9).padding(.vertical, 4)
                                                .background(Ink.rail.opacity(0.75), in: Capsule())
                                        }.buttonStyle(InteractivePressStyle()).accessibilityLabel("点名" + member.name)
                                    }.frame(width: max(108, track))
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, 24).padding(.vertical, compact ? 12 : 26)
                .frame(maxWidth: .infinity).frame(minHeight: proxy.size.height)
            }.scrollBounceBehavior(.basedOnSize)
        }
    }
}

private struct WelcomeMember: View {
    let member: GroupMember
    let side: CGFloat
    let compact: Bool
    let modelLabel: String
    let action: () -> Void
    @State private var hovered = false
    var body: some View {
        Button(action: action) {
            VStack(spacing: compact ? 4 : 7) {
                MemberAvatar(member: member, size: side)
                    .overlay(alignment: .bottomTrailing) {
                        if hovered {
                            Image(systemName: "bubble.left").font(.system(size: compact ? 8 : 10, weight: .semibold))
                                .foregroundStyle(Ink.text).padding(3).background(Ink.field, in: Circle())
                        }
                    }
                Text(verbatim: modelLabel).font(.system(size: 11)).foregroundStyle(Ink.secondary)
                    .lineLimit(1).truncationMode(.middle).help(modelLabel)
                Text(member.name).font(.system(size: 14, weight: .semibold)).foregroundStyle(Ink.text)
                    .lineLimit(2).multilineTextAlignment(.center)
                if !compact {
                    Text(member.role).font(.system(size: 12)).foregroundStyle(Ink.secondary)
                        .lineLimit(2, reservesSpace: true).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                }
            }.padding(.horizontal, 9).padding(.vertical, 10).frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(hovered ? Ink.tint : Ink.received.opacity(0.88), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .strokeBorder(StudioRoleColor.color(for: member.portraitIndex).opacity(hovered ? 0.55 : 0.22), lineWidth: 0.9)
                )
                .contentShape(Rectangle())
        }.buttonStyle(.plain).onHover { hovered = $0 }
            .help("打开与" + member.name + "的私聊")
            .accessibilityLabel("打开" + member.name + "私聊").accessibilityValue(modelLabel).accessibilityHint(member.role)
    }
}

struct GroupEditor: View {
    @ObservedObject var store: Workspace
    let request: GroupEditorRequest
    @State private var group: GroupDefinition
    @State private var saveError: String?
    @State private var portraitOf: String?
    private var issue: String? { group.validation(allowSmallGroup: request.chatID != nil) }
    private var containsCloudMember: Bool {
        var preview = store.chats.first(where: { $0.id == request.chatID }) ?? Chat(workspace: store.chat.workspace)
        preview.group = group
        return store.hasCloudMember(preview)
    }
    init(store: Workspace, request: GroupEditorRequest) {
        self.store = store; self.request = request; _group = State(initialValue: request.group.distinctPortraits)
    }
    private var availableMembers: [PrivateRecipient] {
        var profiles = Set(group.members.map { [$0.name, $0.role] })
        return PrivateRecipient.directory(chats: store.chats, current: store.chat).filter { recipient in
            guard let member = recipient.contact?.member, member.agentID == nil else { return false }
            return profiles.insert([member.name, member.role]).inserted
        }
    }

    private func addMember(_ source: GroupMember? = nil) {
        guard group.members.count < GroupDefinition.memberLimit else { return }
        let names = Set(group.members.map(\.name))
        let base = source?.name ?? "成员"
        var name = base
        if source == nil || names.contains(base) {
            let prefix = String(base.prefix(11))
            name = (1...6).map { prefix + String($0) }.first { !names.contains($0) } ?? base
        }
        group.members.append(GroupMember(id: UUID().uuidString, name: name,
                                         role: source?.role ?? "补充独立观点",
                                         style: GroupMember.unusedStyle(in: group.members)))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                GroupPicture(members: group.members, size: 34)
                Text(request.chatID == nil ? "创建 AI 群聊" : "群聊设置")
                    .font(.system(size: 21, weight: .semibold))
                Spacer()
                if request.chatID == nil {
                    Menu("选用模板") {
                        ForEach(TeamTemplate.presets) { item in Button(item.name) { group = item.instantiate() } }
                        if !store.templates.isEmpty {
                            Divider()
                            ForEach(store.templates) { item in Button(item.name) { group = item.instantiate() } }
                        }
                    }.fixedSize().accessibilityLabel("选用模板")
                }
            }.padding(.horizontal, 23).padding(.top, 22).padding(.bottom, 16)
            Divider()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("群名称").fontWeight(.semibold)
                        TextField("群名称", text: $group.title).textFieldStyle(.roundedBorder).accessibilityLabel("群名称")
                    }
                    VStack(alignment: .leading, spacing: 6) {
                        Text("发言方式").fontWeight(.semibold)
                        ViewThatFits(in:.horizontal) {
                            Picker("发言方式",selection:$group.mode) {
                                ForEach(GroupMode.allCases) { Text($0.label).tag($0) }
                            }.pickerStyle(.segmented).labelsHidden().fixedSize()
                            Picker("发言方式",selection:$group.mode) {
                                ForEach(GroupMode.allCases) { Text($0.label).tag($0) }
                            }.pickerStyle(.menu).labelsHidden().frame(maxWidth:220,alignment:.leading)
                        }
                        Text(group.mode.explanation).font(.caption).foregroundStyle(Ink.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if group.members.count >= 2 && [.discussion, .smart, .roundtable, .team].contains(group.mode) {
                        Picker("工作区执行人", selection: Binding(
                            get: { group.firstExecutor?.id ?? "" }, set: { group.executorID = $0 }
                        )) {
                            ForEach(Array(group.members.dropFirst())) { member in
                                Text(member.name).tag(member.id)
                            }
                        }.fixedSize().help("默认由这位成员执行。你可以明确点名其他成员实施，群内互助和交接不会授予写权限。")
                    }
                    HStack {
                        Text("群成员").fontWeight(.semibold)
                        Spacer()
                        Menu("添加成员") {
                            if !store.personalAgents.isEmpty {
                                Section("我的 Agent") {
                                    ForEach(store.personalAgents) { profile in
                                        let reason = group.joinIssue(profile)
                                        Button(profile.name + (reason.map { " · " + $0 } ?? "")) {
                                            guard group.joinIssue(profile) == nil else { return }
                                            group.members.append(profile.member)
                                        }.disabled(reason != nil)
                                    }
                                }
                            }
                            Button("自定义成员") { addMember() }
                            let available = availableMembers
                            if !available.isEmpty {
                                Section("使用已有成员的职责") {
                                    ForEach(available) { recipient in
                                        Button(recipient.name + " · " + recipient.source) { addMember(recipient.contact?.member) }
                                    }
                                }
                            }
                        }.fixedSize().disabled(group.members.count >= GroupDefinition.memberLimit)
                    }
                    ForEach($group.members) { $m in
                        HStack(alignment: .center, spacing: 10) {
                            if m.agentID == nil {
                                Button { portraitOf = m.id } label: { MemberAvatar(member: m, size: 35) }
                                    .buttonStyle(.plain).accessibilityLabel("更换" + m.name + "的头像").help("更换头像")
                                    .sheet(isPresented: Binding(get: { portraitOf == m.id }, set: { if !$0 { portraitOf = nil } })) {
                                        MemberPortraitSheet(member: m,
                                            occupied: Set(group.members.filter { $0.id != m.id }.map(\.portraitIndex)),
                                            confirm: "完成") { next in
                                                m.style = next.style
                                                m.photo = next.photo
                                                return nil
                                            }
                                    }
                            } else {
                                MemberAvatar(member: m, size: 35)
                                    .help("在「Agent」编辑头像，会同步到私聊和已加入的群。")
                            }
                            if m.agentID != nil {
                                VStack(alignment: .leading, spacing: 4) {
                                    HStack {
                                        Text(m.name).fontWeight(.semibold)
                                        let department = m.settings?.departmentName ?? ""
                                        Label(department.isEmpty ? "我的 Agent" : department, systemImage: "link")
                                            .font(.caption).foregroundStyle(Ink.secondary).lineLimit(1)
                                    }
                                    Text(m.role).foregroundStyle(Ink.secondary).lineLimit(2)
                                }.frame(maxWidth: .infinity, alignment: .leading)
                                    .help("在「Agent」修改资料和模型，所有关联群聊都会更新。")
                            } else {
                                VStack(alignment: .leading, spacing: 4) {
                                    TextField("成员名", text: $m.name).fontWeight(.semibold).accessibilityLabel("成员名")
                                    TextField("成员职责", text: $m.role).foregroundStyle(Ink.secondary).accessibilityLabel("成员职责")
                                }.textFieldStyle(.roundedBorder)
                            }
                            if m.id == group.members.first?.id {
                                Text("主持").font(.caption).foregroundStyle(Ink.accent)
                            }
                            Button { group.removeMember(m.id); saveError = nil } label: {
                                Image(systemName: "minus.circle").frame(width: 24, height: 28).contentShape(Rectangle())
                            }.buttonStyle(.plain).help("移除 \(m.name)").accessibilityLabel("移除 \(m.name)")
                        }.padding(.vertical, 2)
                    }
                    if group.rules?.localOnly == true {
                        Label("仅本机协作", systemImage: "internaldrive").font(.caption)
                    } else if containsCloudMember {
                        Label("含云端成员，发言时可能将对话和已启用的记忆发送给模型服务商。", systemImage: "cloud")
                            .foregroundStyle(Ink.caution).font(.caption)
                    }
                    Text("保存后，点输入框下方的「群默认」设置模型。用量和模板在「记录」的「协作」中。")
                        .font(.caption).foregroundStyle(Ink.secondary)
                    if let problem = saveError ?? issue { Text(problem).font(.caption).foregroundStyle(Ink.caution) }
                    else if group.members.count < 2 { Text("记录会保留，补足两位成员后可继续群聊。").font(.caption).foregroundStyle(Ink.secondary) }
                }.padding(22)
            }
            Divider()
            HStack {
                Spacer()
                Button("取消") { store.groupEditor = nil }.keyboardShortcut(.cancelAction)
                Button(request.chatID == nil ? "创建群聊" : "保存") { saveError = store.saveGroup(group, editing: request.chatID) }
                    .buttonStyle(.borderedProminent).disabled(issue != nil)
            }.padding(.horizontal, 21).padding(.vertical, 14)
        }.frame(width:min(652,max(480,(NSApp.mainWindow?.frame.width ?? 720)-64)),
                height:min(600,max(412,(NSApp.mainWindow?.frame.height ?? 630)-78)))
            .background(Ink.page).foregroundStyle(Ink.text).tint(Ink.accent)
    }
}
