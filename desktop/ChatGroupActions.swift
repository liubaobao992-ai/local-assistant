import Foundation

/// Only the desktop owns the archive. The engine can propose these three operations.
struct ChatGroupCommand: Codable {
    enum Kind: String, Codable { case create, invite, post }
    let kind: Kind
    let group: String
    var members: [String]?
    var message: String?
}

struct ChatActionIssue: LocalizedError {
    let text: String
    init(_ text: String) { self.text = text }
    var errorDescription: String? { text }
}

struct ChatGroupDirectory {
    struct Candidate {
        let key: String
        let source: String
        let member: GroupMember
        var json: [String: String] { ["key": key, "name": member.name, "source": source] }
    }
    let origin: Chat
    let groups: [Chat]
    let candidates: [Candidate]
    let sourceGroup: UUID?
    private let specialists: [GroupMember]

    init(origin: Chat, chats: [Chat], agents: [PersonalAgent]) {
        self.origin = origin
        let groups = chats.filter { $0.group != nil && $0.projectKey == origin.projectKey }
        self.groups = groups
        if origin.group != nil { sourceGroup = origin.id }
        else {
            let lastTarget = origin.turns.reversed().compactMap(\.postedTo).first(where: { id in groups.contains { $0.id == id } })
            sourceGroup = origin.contact?.groupID ?? lastTarget
        }
        let builtins = GroupDefinition.standard.members
        specialists = agents.map(\.member) + builtins
        var options = agents.map { Candidate(key: "agent/" + $0.id.uuidString, source: "我的 Agent", member: $0.member) }
        options += builtins.map { Candidate(key: "standard/" + $0.id, source: "内置成员", member: $0) }
        for chat in groups {
            guard let group = chat.group else { continue }
            for member in group.members where member.agentID == nil {
                if member.photo == nil, builtins.contains(where: { $0.id == member.id && $0.name == member.name && $0.role == member.role && $0.style == member.style && $0.settings == member.settings }) { continue }
                options.append(Candidate(key: chat.id.uuidString + "/" + member.id, source: group.title, member: member))
            }
        }
        candidates = options
    }

    var payload: [String: Any] {
        var result: [String: Any] = ["agents": candidates.map(\.json), "groups": groups.compactMap { chat -> [String: Any]? in
            guard let group = chat.group else { return nil }
            return ["id": chat.id.uuidString, "title": group.title, "members": group.members.map(\.name)]
        }]
        result["sourceGroup"] = sourceGroup?.uuidString
        return result
    }

    // Only the bridge sees these model profiles. Do not include chat history,
    // drafts or notebooks in a consultation, even for a group in this workspace.
    func squadPayload(defaults: AgentSettings?) -> [String: Any]? {
        guard origin.group == nil, !origin.isArchivedDirect,
              origin.contact == nil || origin.contact?.member.agentID != nil else { return nil }
        let actor = origin.contact == nil ? defaults : origin.contact?.member.settings
        guard actor?.tools != .off, actor?.capabilities?.denied.contains("consult_expert_squad") != true else { return nil }
        let local = origin.localOnly
        func profile(_ member: GroupMember, localOnly: Bool) -> [String: Any] {
            let settings = (member.settings ?? AgentSettings()).effectiveProfile(defaults: defaults, localOnly: localOnly)
            return ["id": member.id, "name": member.name, "role": member.role,
                    "department":member.settings?.departmentName ?? "",
                    "style": member.style, "portraitIndex": member.portraitIndex, "settings": settings.payload]
        }
        let squads = groups.compactMap { chat -> [String: Any]? in
            guard let group = chat.requestGroup(defaults: defaults, forceLocal: local)?.distinctPortraits else { return nil }
            return ["id": chat.id.uuidString, "title": group.title, "mode": group.mode.rawValue,
                    "workspaceTools": group.workspaceTools == true, "localOnly": chat.localOnly,
                    "members": group.members.map { profile($0, localOnly: local || chat.localOnly) }]
        }
        let experts = specialists.map { member -> [String: Any] in
            var result = profile(member, localOnly: local)
            result["builtin"] = member.agentID == nil
            return result
        }
        return ["squads": squads, "specialists": experts, "localOnly": local,
                "localSettings": AgentSettings().effectiveProfile(defaults: defaults, localOnly: true).payload]
    }

    // A one-to-one request can start from any active private chat, including
    // a non-shared member reached via a group avatar. Never offer templates
    // that don't actually belong to an existing group.
    func delegationPayload(defaults: AgentSettings?, includeAssistant: Bool = false,
                           localPeers: Set<UUID> = [], letters: [UUID:[[String:Any]]] = [:],
                           manualLetter: Bool = false) -> [String: Any]? {
        guard origin.group == nil, !origin.isArchivedDirect, !origin.memoryOnly else { return nil }
        let actor = origin.contact == nil ? defaults : origin.contact?.member.settings
        guard actor?.tools != .off else { return nil }
        let department = manualLetter ? "" : actor?.departmentName ?? ""
        let limited = !department.isEmpty && actor?.departmentOnly == true
        // The broad expert pool can include built-ins and mixed teams. Keep it
        // out of an exclusive directory even when single-peer help is off.
        let squad = limited ? nil : squadPayload(defaults: defaults)
        guard actor?.capabilities?.denied.contains("ask_agent") != true else { return squad }
        let local = origin.localOnly
        var peers = [[String: Any]]()
        let ownKey: String? = origin.contact.flatMap { me in
            me.member.agentID.map { "agent/" + $0.uuidString } ?? me.groupID.map { $0.uuidString + "/" + me.member.id }
        }
        func add(_ member: GroupMember, source: String, room: Chat? = nil) {
            guard !limited || member.settings?.inDepartment(department) == true else { return }
            let key = member.agentID.map { "agent/" + $0.uuidString }
                ?? room.map { $0.id.uuidString + "/" + member.id } ?? "assistant"
            guard key != ownKey else { return }
            let localOnly = local || room?.localOnly == true || member.agentID.map(localPeers.contains) == true
            let settings = room?.modelProfile(member: member, defaults: defaults, forceLocal: localOnly)
                ?? (member.settings ?? AgentSettings()).effectiveProfile(defaults: defaults, localOnly: localOnly)
            var peer = member.payload
            peer["key"] = key
            peer["source"] = source
            peer["department"] = member.settings?.departmentName
            peer["groupID"] = room?.id.uuidString
            peer["portraitIndex"] = member.portraitIndex
            peer["settings"] = settings.payload
            peer["localOnly"] = localOnly
            if let id = member.agentID, let history = letters[id] { peer["letters"] = history }
            peers.append(peer)
        }
        for member in specialists where member.agentID != nil { add(member, source: "我的 Agent") }
        for room in groups {
            guard let group = room.group?.distinctPortraits else { continue }
            for member in group.members where member.agentID == nil { add(member, source: group.title, room: room) }
        }
        if includeAssistant, origin.contact != nil {
            add(GroupMember(id: "assistant", name: "本地助手", role: "通用助手，处理文件、代码和 Mac 任务",
                            style: 0, settings: defaults), source: "默认助手")
        }
        guard !peers.isEmpty || !department.isEmpty else { return squad }
        var directory = squad ?? ["peerOnly": true, "localOnly": local,
                                  "localSettings": AgentSettings().effectiveProfile(defaults: defaults, localOnly: true).payload]
        if !department.isEmpty {
            directory["department"] = department
            directory["departmentOnly"] = limited
            let same: ([String:Any]) -> Bool = { row in
                (row["department"] as? String)?.caseInsensitiveCompare(department) == .orderedSame
            }
            peers = peers.filter(same) + peers.filter { !same($0) }
        }
        directory["peers"] = peers
        directory["selfKey"] = ownKey
        return directory
    }

    private func member(_ selector: String) throws -> GroupMember {
        if let exact = candidates.first(where: { $0.key == selector }) { return exact.member }
        let named = candidates.filter { $0.member.name == selector }
        guard let selected = named.first else { throw ChatActionIssue("找不到成员「\(selector)」。请先查看可邀请成员。") }
        guard named.count == 1 else { throw ChatActionIssue("有多位成员叫「\(selector)」，请指定来源：" + named.map(\.source).joined(separator: "、")) }
        return selected.member
    }

    private func target(_ selector: String) throws -> Chat {
        let matches = groups.filter { chat in
            if selector.isEmpty { return chat.id == sourceGroup || (sourceGroup == nil && groups.count == 1) }
            return chat.id.uuidString.caseInsensitiveCompare(selector) == .orderedSame || chat.group?.title == selector
        }
        guard let one = matches.first else { throw ChatActionIssue(selector.isEmpty ? "请告诉我要操作哪个群。" : "当前工作区找不到群聊「\(selector)」。") }
        guard matches.count == 1 else { throw ChatActionIssue("有多个同名群聊「\(selector)」，请按成员名单选择目标群。") }
        return one
    }

    func plan(_ command: ChatGroupCommand, speaker: String?, createID: UUID = UUID()) throws -> ChatGroupPlan {
        let name = command.group.trimmingCharacters(in: .whitespacesAndNewlines)
        let selectors = command.members ?? []
        guard selectors.count <= GroupDefinition.memberLimit else { throw ChatActionIssue("一个群最多有 \(GroupDefinition.memberLimit) 位成员。") }
        let message = command.message?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let message, message.isEmpty || message.unicodeScalars.count > 4000 { throw ChatActionIssue("群消息需要 1 至 4000 个字符。") }
        var group: GroupDefinition
        let id: UUID
        var added = [GroupMember]()
        switch command.kind {
        case .create:
            guard !name.isEmpty, name.count <= 40 else { throw ChatActionIssue("请提供 1 至 40 个字符的群名。") }
            guard !groups.contains(where: { $0.group?.title == name }) else { throw ChatActionIssue("已有群聊「\(name)」，请使用现有群或换一个名字。") }
            group = .standard
            group.title = name
            if !selectors.isEmpty { group.members = try selectors.map(member) }
            group.modeChosen = true
            id = createID
        case .invite, .post:
            let chat = try target(name)
            guard let existing = chat.group else { throw ChatActionIssue("群聊已移除。") }
            group = existing
            id = chat.id
            if command.kind == .invite {
                guard !selectors.isEmpty else { throw ChatActionIssue("请指定要邀请的成员。") }
                added = try selectors.map(member)
                for candidate in added {
                    guard !group.members.contains(where: { $0.id == candidate.id || $0.name == candidate.name }) else {
                        throw ChatActionIssue("「\(group.title)」已有成员「\(candidate.name)」。")
                    }
                    group.members.append(candidate)
                }
            } else if message == nil || !selectors.isEmpty {
                throw ChatActionIssue("发送群消息需要正文。")
            }
        }
        if let issue = group.validation { throw ChatActionIssue(issue) }
        let actor: GroupMember
        if let roster = origin.group?.members {
            guard let member = roster.first(where: { $0.id == speaker }) else { throw ChatActionIssue("发起操作的群成员已变更。") }
            actor = member
        } else {
            actor = origin.contact?.member ?? GroupMember(id: "assistant", name: "本地助手", role: "本地助手", style: 0)
        }
        var writer = actor.publicIdentity
        let isMember = group.members.contains { candidate in
            if let shared = actor.agentID { return candidate.agentID == shared }
            return (origin.group == nil ? origin.contact?.groupID : origin.id) == id && candidate.id == actor.id
        }
        if !isMember {
            writer.id = "delegate/" + (actor.agentID ?? sourceGroup ?? origin.id).uuidString + "/" + actor.id
            if group.members.contains(where: { $0.name == writer.name }) { writer.name += "（代发）" }
        }
        return ChatGroupPlan(command: command, target: id, group: group, added: added.map(\.name),
                             writer: writer, message: message, speaker: speaker,
                             inviteReplies: group.allowsReplies(to: message, request: origin.turns.last?.question))
    }
}

extension AgentSettings {
    // Resolve a request snapshot without changing the saved Agent. A cloud
    // model identifier must never be submitted to the loopback provider.
    func effectiveProfile(defaults: AgentSettings?, localOnly: Bool) -> AgentSettings {
        var result = resolved(using: defaults)
        if localOnly && result.source.cloud {
            result.model = defaults?.source == .local ? defaults?.model ?? "" : ""
            result.provider = .local
            result.effort = defaults?.source == .local ? defaults?.effort : nil
        }
        if result.source == .inherit || result.provider == nil { result.provider = .local }
        return result
    }
}

struct ChatGroupPlan {
    let command: ChatGroupCommand
    let target: UUID
    let group: GroupDefinition
    let added: [String]
    let writer: GroupMember
    let message: String?
    let speaker: String?
    let inviteReplies: Bool
    var privateTask = false

    var button: String {
        switch command.kind { case .create: return "确认建群"; case .invite: return "确认邀请"; case .post: return "确认发送" }
    }
    var tool: String {
        switch command.kind { case .create: return "create_group_chat"; case .invite: return "invite_group_members"; case .post: return "send_group_message" }
    }
    var preview: String {
        var lines = [String]()
        switch command.kind {
        case .create: lines = ["创建「\(group.title)」", "群成员：" + group.members.map(\.name).joined(separator: "、")]
        case .invite: lines = ["邀请" + added.joined(separator: "、") + "加入「\(group.title)」"]
        case .post: lines = ["发消息到「\(group.title)」"]
        }
        if let message { lines.append("\(writer.name) 将发送：\n\(message)") }
        if privateTask { lines.append("使用成员绑定的临时工作区，查询前会单独确认。") }
        if inviteReplies { lines.append(privateTask ? "首条任务交给绑定的 Agent 处理，结果仅在目标群内临时显示。" : GroupDefinition.replyNotice) }
        return lines.joined(separator: "\n")
    }
    var receipt: String {
        switch command.kind {
        case .create: return "已创建「\(group.title)」，成员：" + group.members.map(\.name).joined(separator: "、") + (message.map { "。已发送首条消息：\($0)" } ?? "。")
        case .invite: return "已将" + added.joined(separator: "、") + "加入「\(group.title)」。" + (message.map { "已发送：\($0)" } ?? "")
        case .post: return "已发送到「\(group.title)」：" + (message ?? "")
        }
    }
}

extension GroupDefinition {
    static let replyNotice = "其他成员可以用本机模型回应，只能看到群内消息。"
    func allowsReplies(to body: String?, request: String?) -> Bool {
        guard peerInitiative, let body else { return false }
        let silent = #"(?:无需|不用|不要|不必|请勿|禁止|别)(?:再|让(?:其他|群里)?成员)?(?:回[复应]|接话|讨论)|(?:只|仅)(?:转发|转达|代发)|静默发送"#
        return [body, request ?? ""].allSatisfy { $0.range(of: silent, options: .regularExpression) == nil }
    }
}
