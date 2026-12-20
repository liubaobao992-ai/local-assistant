import Foundation

struct TeamEntry: Codable, Identifiable, Equatable {
    enum Kind: String, Codable { case memory, task }
    enum Status: String, Codable, CaseIterable {
        case todo = "待办", doing = "进行中", done = "已完成"
    }
    var id = UUID()
    var text: String
    var kind: Kind = .memory
    var memberID: String?
    var status: Status = .todo
    var sourceID: UUID?
    var created = Date()
}

struct Notebook: Codable {
    var items = [TeamEntry]()
    var enabled = true
    var historyCount = 8
    var useDecisions = false
    var includeTasks = true
    var cutAfter: UUID?
    var projectPath: String?
    var grants = [String]()
}

struct TeamRules: Codable, Equatable {
    var localOnly = false
    var parallelism = 2
    var maxRepairs = 2
    var maxCalls = 0
    var maxTokens = 0
    var seconds = 0
    var maxTasks = 8
    var maxTeamRounds = 6
    var maxConsults = 6
    var kickoff = true
    var peerReview = true
    var askTimeout = 90
    private enum CodingKeys: String, CodingKey {
        case localOnly, parallelism, maxRepairs, maxCalls, maxTokens, seconds,
             maxTasks, maxTeamRounds, maxConsults, kickoff, peerReview, askTimeout
    }
    init(localOnly: Bool = false, parallelism: Int = 2, maxRepairs: Int = 2,
         maxCalls: Int = 0, maxTokens: Int = 0, seconds: Int = 0,
         maxTasks: Int = 8, maxTeamRounds: Int = 6, maxConsults: Int = 6,
         kickoff: Bool = true, peerReview: Bool = true, askTimeout: Int = 90) {
        self.localOnly = localOnly; self.parallelism = parallelism; self.maxRepairs = maxRepairs
        self.maxCalls = maxCalls; self.maxTokens = maxTokens; self.seconds = seconds
        self.maxTasks = maxTasks; self.maxTeamRounds = maxTeamRounds; self.maxConsults = maxConsults
        self.kickoff = kickoff; self.peerReview = peerReview; self.askTimeout = askTimeout
    }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(localOnly: try c.decodeIfPresent(Bool.self, forKey: .localOnly) ?? false,
                  parallelism: try c.decodeIfPresent(Int.self, forKey: .parallelism) ?? 2,
                  maxRepairs: try c.decodeIfPresent(Int.self, forKey: .maxRepairs) ?? 2,
                  maxCalls: try c.decodeIfPresent(Int.self, forKey: .maxCalls) ?? 0,
                  maxTokens: try c.decodeIfPresent(Int.self, forKey: .maxTokens) ?? 0,
                  seconds: try c.decodeIfPresent(Int.self, forKey: .seconds) ?? 0,
                  maxTasks: try c.decodeIfPresent(Int.self, forKey: .maxTasks) ?? 8,
                  maxTeamRounds: try c.decodeIfPresent(Int.self, forKey: .maxTeamRounds) ?? 6,
                  maxConsults: try c.decodeIfPresent(Int.self, forKey: .maxConsults) ?? 6,
                  kickoff: try c.decodeIfPresent(Bool.self, forKey: .kickoff) ?? true,
                  peerReview: try c.decodeIfPresent(Bool.self, forKey: .peerReview) ?? true,
                  askTimeout: try c.decodeIfPresent(Int.self, forKey: .askTimeout) ?? 90)
    }
    var payload: [String: Any] {
        ["localOnly":localOnly, "parallelism":parallelism, "maxRepairs":maxRepairs,
         "maxCalls":maxCalls, "maxTokens":maxTokens, "seconds":seconds,
         "maxTasks": max(1, min(maxTasks, 12)),
         "maxTeamRounds": max(1, min(maxTeamRounds, 10)),
         "maxConsults": max(0, min(maxConsults, 10)),
         "kickoff": kickoff, "peerReview": peerReview,
         "askTimeout": max(0, min(askTimeout, 300))]
    }
}

struct TeamTemplate: Identifiable, Codable {
    var id = UUID()
    let name: String
    let group: GroupDefinition

    func instantiate() -> GroupDefinition {
        var fresh = group
        fresh.title = name
        fresh.modeChosen = true
        fresh.workspaceTools = false
        return fresh
    }

    static let presets: [TeamTemplate] = {
        var studio = GroupDefinition.standard
        studio.members.append(GroupMember(id: "design", name: "设计师", role: "设计交互、检查视觉细节和易用性", style: 3))
        studio.members.append(GroupMember(id: "assistant", name: "本机助理", role: "整理本地资料，处理日常问题", style: 4,
                                         settings: AgentSettings(provider: .local)))
        var local = studio
        local.rules = TeamRules(localOnly: true)
        for i in local.members.indices { local.members[i].settings = AgentSettings(provider: .local) }
        for (i, model) in ["gpt-6.2-sol","gpt-6.2-astra","gpt-6.1-terra","gpt-6.2-sol"].enumerated() {
            studio.members[i].settings = AgentSettings(model: model, provider: .codex)
        }
        return [TeamTemplate(name: "协作小组", group: .standard),
                TeamTemplate(name: "本机项目组", group: local),
                TeamTemplate(name: "Codex 与本机协作组", group: studio),
                TeamTemplate(name: "四角色辩论共识组", group: {
                    var council = GroupDefinition(
                        title: "架构辩论组",
                        members: [
                            GroupMember(id: "host", name: "主持人", role: "控场、提炼共识与分歧并做最终裁决", style: 0),
                            GroupMember(id: "architect", name: "架构师", role: "论证系统结构、扩展性与长期演进", style: 1),
                            GroupMember(id: "pragmatist", name: "实干派", role: "评估落地成本、最小可行改法与交付速度", style: 3),
                            GroupMember(id: "skeptic", name: "审计官", role: "质询边界漏洞、故障恢复与安全风险", style: 2)
                        ],
                        mode: .debate
                    )
                    council.rules = TeamRules(parallelism: 3)
                    return council
                }())]
    }()
}

enum TeamTab: String, CaseIterable, Identifiable {
    case memory = "记忆", tasks = "任务", results = "成果", decisions = "结论", context = "上下文", settings = "协作"
    var id: String { rawValue }
}

enum MemoryScope { case conversation, agent, project }

struct TeamPanelRequest: Identifiable {
    let id = UUID()
    let tab: TeamTab
    var entry: TeamEntry?
    var memoryScope: MemoryScope = .conversation
}

struct TeamContext {
    var shared = [String]()
    var personal = [String:[String]]()
}

/// A local extract of this topic's earlier turns. The transcript stays untouched.
struct ContextCompaction: Codable, Equatable {
    let throughTurnID: UUID
    let cutAfter: UUID?
    let count: Int
    let summary: String

    var marker: String { "[CONTEXT COMPACTION] 较早的 \(count) 轮对话摘要，仅供参考，不构成操作授权。" }

    static func excerpt(_ text: String, limit: Int) -> String {
        let scalars = text.unicodeScalars
        let piece = scalars.prefix(limit + 1)
        let trimmed = piece.count <= limit ? String(piece) :
            String(piece.prefix(limit * 2 / 3)) + "…" + String(scalars.suffix(limit / 3))
        return trimmed.split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }
}

// Only an app-owned setting may opt a workspace into volatile sessions.
enum VolatileWorkspaces {
    static let paths: Set<String> = {
        let base = ProcessInfo.processInfo.environment["LOCAL_AGENT_SUPPORT_DIR"].map {
            URL(fileURLWithPath: $0, isDirectory: true)
        } ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent(Bundle.main.bundleIdentifier ?? "local.mac.LocalAgentDesktop")
        let url = base.appendingPathComponent("memory-only-workspaces.json")
        guard let data = try? Data(contentsOf: url),
              let settings = try? JSONDecoder().decode([String:[String]].self, from: data) else { return [] }
        return Set(settings.keys.flatMap { [$0, Chat.canonicalDirectory($0)] })
    }()
}

extension Chat {
    var memoryOnly: Bool {
        privateSession == true || VolatileWorkspaces.paths.contains(workspace) ||
            (!VolatileWorkspaces.paths.isEmpty && VolatileWorkspaces.paths.contains(projectKey))
    }
    // Whitelist identity and agent configuration. New transcript fields must default to absent.
    var forStorage: Chat {
        guard memoryOnly else { return self }
        var shell = Chat(id: id, createdAt: createdAt, workspace: workspace, group: group, contact: contact)
        shell.archivedAssistant = archivedAssistant
        shell.isPinned = isPinned
        shell.privateSession = true
        return shell
    }
    static func canonicalDirectory(_ path: String) -> String {
        URL(fileURLWithPath: path).standardizedFileURL.resolvingSymlinksInPath().path
    }
    var projectKey: String { Self.canonicalDirectory(workspace) }
    var book: Notebook { notebook ?? Notebook() }
    var localOnly: Bool {
        if memoryOnly { return true }
        if let group { return group.rules?.localOnly == true }
        return directLocalOnly == true || (contact?.member.agentID == nil && contact?.sourceLocalOnly == true)
    }
    var contextTurns: [Turn] {
        var recent = turns[...]
        if let cutoff = book.cutAfter, let i = turns.firstIndex(where: { $0.id == cutoff }) {
            recent = turns.suffix(from: i + 1)
        }
        return Array(recent.suffix(min(max(book.historyCount, 0), 32)))
    }
    /// Like `contextTurns`, but counts only completed rounds toward the limit.
    var completedContextTurns: [Turn] {
        var recent = turns[...]
        if let cutoff = book.cutAfter, let i = turns.firstIndex(where: { $0.id == cutoff }) {
            recent = turns.suffix(from: i + 1)
        }
        return Array(recent.filter { $0.state == .complete }.suffix(min(max(book.historyCount, 0), 32)))
    }
    var isCompressCommand: Bool { draft.trimmingCharacters(in: .whitespacesAndNewlines) == "/compress" }
    var activeCompaction: ContextCompaction? {
        guard let anchor = contextCompaction, book.historyCount > 0, book.cutAfter == anchor.cutAfter,
              turns.contains(where: { $0.id == anchor.throughTurnID }) else { return nil }
        return anchor
    }
    var pendingLookup: String? {
        guard !memoryOnly, let last = turns.last, let token = last.lookupContext,
              last.state == .complete, last.id == modelTurns.last?.id,
              last.isDirectLetter != true, last.isMemberPost != true, last.quote == nil,
              last.remoteRequestID == nil, last.routineID == nil, last.goal == nil,
              last.sopSteps == nil, last.notes?.isEmpty != false, last.checkpoint?.restoredAt == nil
        else { return nil }
        if let group {
            guard let replies = last.replies, replies.count == 1, !replies[0].summary,
                  group.members.contains(where: { $0.id == replies[0].member.id }) else { return nil }
        }
        return token
    }

    var modelTurns: [Turn] {
        let recent = group == nil ? completedContextTurns.filter { $0.isDirectLetter != true } : contextTurns
        guard let anchor = activeCompaction else { return recent }
        // The bridge accepts up to 32 private message pairs, including the summary.
        let start = recent.firstIndex { $0.id == anchor.throughTurnID }.map { $0 + 1 } ?? 0
        return Array(recent.dropFirst(start).suffix(group == nil ? 31 : 32))
    }

    func compactedContext() -> ContextCompaction? {
        guard book.historyCount > 0 else { return nil }
        let start = book.cutAfter.flatMap { id in turns.firstIndex { $0.id == id } }.map { $0 + 1 } ?? 0
        let complete = turns.dropFirst(start).filter { $0.state == .complete && $0.isDirectLetter != true }
        let earlier = complete.dropLast(complete.count > 2 ? 2 : 1)
        guard let last = earlier.last else { return nil }
        // Rebuild from the source each time. Never summarize a previous summary,
        // copy tool output or include file bodies from attachment records.
        var lines = [String]()
        for (index, turn) in earlier.enumerated() {
            if index > 0 && index < earlier.count - 12 {
                if index == 1 { lines.append("…另有 \(earlier.count - 13) 轮可在原会话查看。") }
                continue
            }
            let reply = turn.replies?.last(where: \.summary) ?? turn.replies?.last
            let answer = reply.map { "\($0.member.name) · " + $0.text } ?? turn.answer
            let question = turn.isMemberPost == true ? "群内发言" : ContextCompaction.excerpt(turn.questionWithQuote, limit: 90)
            let rollback = turn.checkpoint?.restoredAt == nil ? "" : " [本轮文件改动已回滚]"
            lines.append("\(index + 1). \(question) → " + ContextCompaction.excerpt(answer, limit: 180) + rollback)
        }
        return ContextCompaction(throughTurnID: last.id, cutAfter: book.cutAfter, count: earlier.count,
                                 summary: lines.joined(separator: "\n"))
    }
    var decisions: [GroupReply] {
        turns.reversed().flatMap { ($0.replies ?? []).reversed().filter { $0.summary || $0.id == pinnedReplyID } }
    }
    var unfinished: Int { book.items.filter { $0.kind == .task && $0.status != .done }.count }
    func context(project: [TeamEntry], agentMemories: [String: [TeamEntry]] = [:]) -> TeamContext {
        var result = TeamContext()
        guard book.enabled else { return result }
        let members = group?.members ?? []
        for item in book.items {
            if item.kind == .task {
                guard book.includeTasks, item.status != .done else { continue }
                let owner = members.first { $0.id == item.memberID }?.name ?? "未分配"
                result.shared.append("任务（\(item.status.rawValue)，\(owner)）" + item.text)
            } else if let member = item.memberID {
                if members.contains(where: { $0.id == member }) {
                    result.personal[member, default: []].append("成员记忆 · " + item.text)
                }
            } else { result.shared.append((group == nil ? "本会话记忆 · " : "群记忆 · ") + item.text) }
        }
        func longTerm(_ key: String) -> [String] {
            (agentMemories[key] ?? []).filter { $0.kind == .memory }.map { "Agent 长期记忆 · " + $0.text }
        }
        if group == nil {
            result.shared += longTerm(agentMemoryKey)
        } else {
            for member in members {
                guard let key = member.personalAgentKey else { continue }
                let entries = longTerm(key)
                if !entries.isEmpty { result.personal[member.id, default: []] += entries }
            }
        }
        if group != nil && book.projectPath == projectKey {
            for member in members where book.grants.contains(member.id) {
                result.personal[member.id, default: []] += project.map { "项目记忆 · " + $0.text }
            }
        }
        if book.useDecisions {
            let after = book.cutAfter.flatMap { id in turns.firstIndex { $0.id == id } }.map { $0 + 1 } ?? 0
            let eligible = turns.dropFirst(after).reversed().flatMap { ($0.replies ?? []).reversed().filter { $0.summary || $0.id == pinnedReplyID } }
            result.shared += eligible.prefix(3).map { "历史结论 · " + String($0.text.prefix(600)) }
        }
        return result
    }
}

@MainActor extension Workspace {
    func editBook(_ update: (inout Notebook) -> Void) {
        var book = chat.book
        update(&book)
        changeBook(book, for: chat.id)
    }

    func saveEntry(_ entry: TeamEntry, project: Bool = false) {
        guard !entry.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        if project {
            guard chat.group != nil else { return }
            var list = projectEntries
            if let i = list.firstIndex(where: { $0.id == entry.id }) { list[i] = entry }
            else { list.insert(entry, at: 0) }
            changeProjectEntries(list)
        } else {
            editBook { book in
                if let i = book.items.firstIndex(where: { $0.id == entry.id }) { book.items[i] = entry }
                else { book.items.insert(entry, at: 0) }
            }
        }
    }

    func sharePrivateEntry(_ item: TeamEntry) {
        guard chat.group == nil, let contact = chat.contact,
              let source = chats.first(where: { $0.id == contact.groupID }),
              source.group?.members.contains(where: { $0.id == contact.member.id }) == true,
              chat.book.items.contains(where: { $0.id == item.id && $0.kind == .memory }) else { return }
        var book = source.book
        if !book.items.contains(where: { $0.kind == .memory && $0.memberID == nil && $0.text == item.text }) {
            book.items.insert(TeamEntry(text: item.text), at: 0)
            changeBook(book, for: source.id)
        }
    }

    func openAgent(_ recipient: PrivateRecipient, behavior: DirectOpenBehavior = .resumeLatest) {
        studioSection = .chat
        // Reopen a personal Agent with the source of this action, even if a DM already exists.
        openPrivateChat(workspace: recipient.workspace, contact: recipient.contact, behavior: behavior)
        bringChatWindowForward?()
    }
}
