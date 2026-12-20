import Foundation

enum MissionStage: String, Codable, CaseIterable {
    case backlog, inProgress, review, shipped

    var title: String {
        switch self {
        case .backlog: return "待办需求池"
        case .inProgress: return "执行中"
        case .review: return "待验收 / 待审批"
        case .shipped: return "已交付"
        }
    }
}

struct MissionCard: Codable, Identifiable, Equatable {
    var id = UUID()
    var title: String
    var prompt: String
    var workspace: String
    var stage: MissionStage = .backlog
    var verificationEnabled = false
    var verificationCommand: String?
    var blueprintID: UUID?
    var linkedChatID: UUID?
    var linkedTurnID: UUID?
    var dispatchLabel: String?
    var createdAt = Date()
    var updatedAt = Date()
    var localOnly: Bool?

    var validation: String? {
        if !(1...80).contains(title.trimmingCharacters(in: .whitespacesAndNewlines).count) {
            return "请填写 1 至 80 字的任务标题。"
        }
        if !(1...8000).contains(prompt.trimmingCharacters(in: .whitespacesAndNewlines).count) {
            return "请填写 1 至 8000 字的详细需求。"
        }
        if !workspace.hasPrefix("/") || workspace.utf8.contains(0) { return "请选择项目目录。" }
        if verificationCommand?.utf8.contains(0) == true { return "验收命令含有无效字符。" }
        return nil
    }
}

struct MissionDestination: Equatable {
    let chatID: UUID
    let turnID: UUID
    let review: Bool
}

/// A live projection never creates an archive card. Its actions still address one exact turn.
struct MissionRow: Identifiable {
    let card: MissionCard
    let live: Bool
    let chat: Chat?
    let turn: Turn?
    let approvals: [Approval]
    var id: UUID { card.id }
    var working: Bool { turn?.state == .working }
    var stage: MissionStage { card.stage }

    var usage: ModelUsage {
        var total = turn?.usage ?? ModelUsage()
        for player in turn?.arena?.contenders ?? [] {
            if let cost = player.usage { total.add(cost) }
        }
        return total
    }
}

private struct MissionLink: Hashable {
    let chat: UUID
    let turn: UUID
}

/// Resolve both IDs. A new message in a reused group must never move an earlier task
/// or grant access to a later approval from an old card.
private struct MissionIndex {
    let chats: [UUID: Chat]
    let runs: [UUID: ChatRun]

    @MainActor init(_ store: Workspace) {
        chats = Dictionary(uniqueKeysWithValues: store.chats.map { ($0.id, $0) })
        runs = store.runs
    }

    func pending(_ chat: Chat?, _ turn: Turn?) -> [Approval] {
        guard let chat, let turn, turn.state == .working, chat.turns.last?.id == turn.id else { return [] }
        var result = [Approval]()
        if let approval = runs[chat.id]?.approval { result.append(approval) }
        for entry in turn.arena?.contenders ?? [] {
            guard let child = chats[entry.chatID], child.arenaParentID == chat.id,
                  child.turns.last?.id == entry.turnID, let approval = runs[child.id]?.approval else { continue }
            result.append(approval)
        }
        return result
    }

    func resolve(_ source: MissionCard) -> MissionRow {
        let chat = source.linkedChatID.flatMap { chats[$0] }
        let turn = chat?.turns.last { $0.id == source.linkedTurnID }
        let approvals = pending(chat, turn)
        var card = source
        if source.linkedChatID != nil && source.stage != .shipped {
            if turn?.arena?.winnerChatID != nil { card.stage = .shipped }
            else if turn?.state == .working && approvals.isEmpty { card.stage = .inProgress }
            else { card.stage = .review }
        }
        return MissionRow(card: card, live: false, chat: chat, turn: turn, approvals: approvals)
    }

    func liveRow(_ chat: Chat, since: Date) -> MissionRow? {
        guard let turn = chat.turns.last, turn.missionDismissed != true else { return nil }
        // The controller presents all contestant approvals. Later private turns
        // in the same worktree are independent and remain discoverable.
        if let parent = chat.arenaParentID, let battle = chats[parent]?.turns.first?.arena,
           battle.contenders.contains(where: { $0.chatID == chat.id && $0.turnID == turn.id }) { return nil }
        let approvals = pending(chat, turn)
        let date = turn.arena?.mergedAt ?? turn.finishedAt ?? turn.startedAt ?? chat.createdAt ?? .distantPast
        let stage: MissionStage
        if !approvals.isEmpty { stage = .review }
        else if turn.state == .working { stage = .inProgress }
        else if let battle = turn.arena { stage = battle.winnerChatID == nil ? .review : .shipped }
        else if turn.deliveryReport?.status == "failed" { stage = .review }
        else if turn.state == .complete, date >= since, turn.checkpoint?.restoredAt == nil,
                ["passed", "repaired"].contains(turn.deliveryReport?.status ?? "") { stage = .shipped }
        else { return nil }
        let topic = turn.question.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        let card = MissionCard(id: chat.id, title: String((topic.isEmpty ? chat.title : topic).prefix(80)),
            prompt: turn.question, workspace: chat.projectDirectory, stage: stage,
            linkedChatID: chat.id, linkedTurnID: turn.id,
            dispatchLabel: turn.arena.map { "赛马竞技 · \($0.contenders.count) 选手" } ?? chat.recipient,
            createdAt: turn.startedAt ?? date, updatedAt: date, localOnly: chat.localOnly)
        return MissionRow(card: card, live: true, chat: chat, turn: turn, approvals: approvals)
    }
}

@MainActor extension Workspace {
    @discardableResult func syncMissionStages() -> Bool {
        guard !missions.isEmpty else { return false }
        let index = MissionIndex(self)
        var changed = false
        for i in missions.indices where missions[i].linkedChatID != nil && missions[i].stage != .shipped {
            var next = index.resolve(missions[i]).card
            guard next.stage != missions[i].stage else { continue }
            next.updatedAt = Date()
            missions[i] = next
            changed = true
        }
        return changed
    }

    func missionRows(project: String? = nil, includeLive: Bool = true, now: Date = Date()) -> [MissionRow] {
        let index = MissionIndex(self)
        var rows = missions.map(index.resolve)
        if includeLive {
            let bound = Set(missions.compactMap { card -> MissionLink? in
                guard let chat = card.linkedChatID, let turn = card.linkedTurnID else { return nil }
                return MissionLink(chat: chat, turn: turn)
            })
            let cutoff = now.addingTimeInterval(-7 * 86400)
            for item in chats {
                guard let turn = item.turns.last, !bound.contains(MissionLink(chat: item.id, turn: turn.id)),
                      let row = index.liveRow(item, since: cutoff) else { continue }
                rows.append(row)
            }
        }
        if let project { rows.removeAll { $0.card.workspace != project } }
        return rows.sorted { a, b in
            if a.approvals.isEmpty != b.approvals.isEmpty { return !a.approvals.isEmpty }
            if a.card.updatedAt != b.card.updatedAt { return a.card.updatedAt > b.card.updatedAt }
            return a.id.uuidString < b.id.uuidString
        }
    }

    func storeMission(_ draft: MissionCard) throws {
        var card = draft
        card.title = card.title.trimmingCharacters(in: .whitespacesAndNewlines)
        card.prompt = card.prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        card.verificationCommand = card.verificationCommand?.trimmingCharacters(in: .whitespacesAndNewlines)
        if card.verificationCommand?.isEmpty == true { card.verificationCommand = nil }
        if let issue = card.validation { throw ChatActionIssue(issue) }
        guard card.stage == .backlog, card.linkedChatID == nil, card.linkedTurnID == nil,
              !dispatchingMissions.contains(card.id) else { throw ChatActionIssue("仅可编辑尚未派发的任务。") }
        if let key = card.blueprintID, !(blueprints + SOPBlueprint.presets).contains(where: { $0.id == key }) {
            throw ChatActionIssue("蓝图已移除，请重新选择。")
        }
        let previous = missions
        card.updatedAt = Date()
        if let i = missions.firstIndex(where: { $0.id == card.id }) {
            guard missions[i].stage == .backlog, missions[i].updatedAt == draft.updatedAt else {
                throw ChatActionIssue("任务已变化，请从看板重新打开。")
            }
            missions[i] = card
        } else {
            missions.insert(card, at: 0)
        }
        try persistMissions(previous)
    }

    func addMission(from turn: Turn, chatID: UUID) {
        guard let origin = chats.first(where: { $0.id == chatID && $0.turns.contains(where: { $0.id == turn.id }) }) else { return }
        guard !origin.memoryOnly else {
            missionNotice = "临时会话不写入任务看板，请使用「多任务」中的临时队列。"
            return
        }
        let title = turn.question.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        let card = MissionCard(title: String(title.prefix(60)), prompt: String(turn.question.prefix(8000)),
                               workspace: origin.workspace, localOnly: origin.localOnly)
        do {
            try storeMission(card)
            missionNotice = turn.question.count > 8000 ? "已加入待办，保留了提问前 8000 字。派发前请核对。" : "已将提问加入待办需求池。"
        } catch { missionNotice = error.localizedDescription }
        showMissionControl()
    }

    private func persistMissions(_ previous: [MissionCard]) throws {
        save()
        if !storageError.isEmpty {
            missions = previous
            throw ChatActionIssue(storageError)
        }
    }

    /// Acknowledge the actual on-disk card before triggering completion feedback.
    func acceptMission(_ id: UUID) async throws {
        guard let i = missions.firstIndex(where: { $0.id == id }),
              !dispatchingMissions.contains(id), let owner = missions[i].linkedChatID,
              !arenaWrites.contains(owner) else { throw ChatActionIssue("请等待派发或合入完成。") }
        let row = MissionIndex(self).resolve(missions[i])
        guard row.stage == .review, row.approvals.isEmpty, !row.working, row.turn != nil else {
            throw ChatActionIssue("请先完成执行和审批，再签收本轮交付。")
        }
        let previous = missions
        missions[i].stage = .shipped
        missions[i].updatedAt = Date()
        try persistMissions(previous)
        let url = featureDirectory.appendingPathComponent("conversations.json")
        let expected = missions[i]
        let verified = try await Task.detached(priority: .userInitiated) {
            struct Receipt: Decodable { let missions: [MissionCard]? }
            let archive = try JSONDecoder().decode(Receipt.self, from: Data(contentsOf: url))
            return archive.missions?.contains(expected) == true
        }.value
        guard verified, missions.contains(expected) else { throw ChatActionIssue("签收记录已变化，请核对看板。") }
    }

    func openMission(_ row: MissionRow, workflow: Bool = false, review: Bool = false) {
        guard let chat = row.chat, let turn = row.turn, chats.contains(where: { $0.id == chat.id }) else { return }
        select(chat.id)
        workflowChatID = nil
        if workflow { showWorkflow(turn.id) }
        missionDestination = MissionDestination(chatID: chat.id, turnID: turn.id, review: review)
        studioSection = .chat
    }
}
