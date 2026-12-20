import Foundation

/// Display state lives in the running workspace. The selected chat stays the
/// same object used by the ordinary conversation and its approval bar.
struct DeskColumns: Equatable {
    static let limit = 3
    private(set) var ids: [UUID] = []
    var showSessions = true
    var showInspector = true

    mutating func reconcile(available: [UUID], selected: UUID) {
        let valid = Set(available)
        ids.removeAll { !valid.contains($0) }
        guard valid.contains(selected), !ids.contains(selected) else { return }
        if ids.isEmpty {
            ids = [selected]
        } else {
            ids[0] = selected
        }
    }

    mutating func open(_ id: UUID, beside: Bool, focused: UUID) {
        guard !ids.contains(id) else { return }
        if ids.isEmpty || (beside && ids.count < Self.limit) {
            ids.append(id)
        } else if let i = ids.firstIndex(of: focused) {
            ids[i] = id
        } else {
            ids[0] = id
        }
    }

    mutating func close(_ id: UUID) {
        guard ids.count > 1 else { return }
        ids.removeAll { $0 == id }
    }

    // When the window narrows, keep focus visible without losing hidden lanes.
    func visible(focused: UUID, count: Int) -> [UUID] {
        let slots = max(1, min(count, ids.count))
        let focus = ids.firstIndex(of: focused) ?? 0
        let start = max(0, focus - slots + 1)
        return Array(ids.dropFirst(start).prefix(slots))
    }
}

struct DeskLayout {
    let listWidth: CGFloat
    let inspectorWidth: CGFloat
    let capacity: Int

    // The navigation rail has already been deducted by Dashboard.
    init(width: CGFloat, count: Int, sessions: Bool = true, inspector: Bool = true) {
        let lanes = max(1, min(count, DeskColumns.limit))
        let compactSides = lanes == 2 && width >= 948 && width < 1008 && sessions && inspector
        let list: CGFloat = compactSides ? 160 : width >= 1240 ? 244 : width >= 1030 ? 210 : 188
        let side: CGFloat = compactSides ? 216 : width >= 1480 ? 336 : width >= 1120 ? 284 : 248
        let lane: CGFloat = 284
        let desired = lane * CGFloat(lanes)
        let available = width - 4
        // Keep two conversations visible even in a small window. If three
        // cannot fit, fall back to tabs for the hidden conversation.
        let budget = min(desired, max(lane, floor(available / lane) * lane))
        let listFits = sessions && available - list >= budget
        listWidth = listFits ? list : 0
        inspectorWidth = inspector && available - listWidth - side >= budget ? side : 0
        capacity = max(1, min(DeskColumns.limit, Int((available - listWidth - inspectorWidth) / lane)))
    }
}

enum DeskStatus: String, CaseIterable {
    case approval = "待确认", paused = "已暂停", stopping = "停止中", running = "执行中"
    case issue = "需处理", waiting = "待执行", stopped = "已停止", review = "待验收"
    case finished = "已完成", idle = "空闲", archived = "已归档"

    var attention: Bool { self == .approval || self == .issue || self == .review }
}

extension TeamTaskSnapshot {
    // The general plan maps a cancelled task to a terminal step. Keep the
    // original board disposition for both the inspector and queue handoff.
    var deskState: WorkPlanStatus {
        if unreachable { return .blocked }
        switch status {
        case "done": return .completed
        case "pending": return .pending
        case "in_progress": return .inProgress
        default: return .blocked
        }
    }

    var deskLabel: String {
        if status == "cancelled" { return "已取消" }
        if unreachable && status != "blocked" { return "依赖受阻" }
        return deskState.label
    }

    func deskDependencyHint(in tasks: [TeamTaskSnapshot]) -> String {
        let pending = dependsOn.filter { key in
            !tasks.contains { $0.id == key && $0.deskState == .completed }
        }
        var parts = [String]()
        if !pending.isEmpty && status != "cancelled" {
            parts.append((unreachable ? "受阻于 " : "等待 ") + pending.joined(separator: "、"))
        } else if !dependsOn.isEmpty {
            parts.append("依赖 " + dependsOn.joined(separator: "、"))
        }
        if attempts > 1 { parts.append("第 \(attempts) 次执行") }
        return parts.joined(separator: " · ")
    }
}

extension Turn {
    /// Do not treat the first reply, a stream ending, or a model's promise
    /// as a completed set of assignments.
    var deskBlocker: String? {
        switch state {
        case .working: return "上一轮还未结束"
        case .failed: return "上一轮执行失败"
        case .stopped: return "上一轮已停止"
        case .complete: break
        }
        if let report = deliveryReport, !["passed", "repaired", "verified_files"].contains(report.status) {
            return "交付验收未通过"
        }
        if checkpoint?.restoredAt != nil || checkpoint?.restoredPaths?.isEmpty == false { return "上轮改动已撤回" }
        // A rejected initial plan cannot have run a single assignment.
        // Only a later, committed plan can clear that particular rejection.
        if let failed = steps.lastIndex(where: { !$0.ok }) {
            let correctedPlan = steps[failed].name == "plan_tasks" &&
                steps.dropFirst(failed + 1).contains { $0.name == "plan_tasks" && $0.ok } &&
                !steps[..<failed].contains { !$0.ok && $0.name != "plan_tasks" }
            if !correctedPlan { return "有工具调用未成功，请核对结果" }
        }
        if let task = teamBoard?.first(where: { $0.deskState != .completed }) {
            return "团队任务 \(task.id) \(task.deskLabel)，请先核对分工。"
        }
        if let request = pendingTeamRequests.first {
            return "\(request.toName ?? "同事")还未回信，请先核对协作记录。"
        }
        if let board = teamBoard, workflow?.nodes.contains(where: { $0.id.hasPrefix("team-task-") }) == true {
            for task in board {
                let key = "team-\(task.id)-\(task.attempts)"
                guard replies?.contains(where: { $0.stepID == key && $0.member.id == task.assignee }) == true else {
                    return "任务 \(task.id) 缺少本次执行的成员回执"
                }
            }
            guard teamPhase == "summary", replies?.last?.summary == true else { return "主持人尚未完成汇总" }
        }
        if plan?.contains(where: { $0.status != .completed }) == true { return "还有未完成的工作步骤" }
        if workflow?.nodes.contains(where: { $0.phase != "plan" && $0.status != .completed }) == true {
            return "成员分工尚未完成"
        }
        if let replies, replies.contains(where: { $0.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }) {
            return "有成员没有返回内容"
        }
        if consultations?.contains(where: { $0.state != .complete }) == true { return "委派尚未完成" }
        if blackboard?.items.contains(where: { !$0.isClosed }) == true { return "协作问题尚未解决" }
        if answer.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
            replies?.contains(where: { !$0.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }) != true &&
            deliveryReport == nil { return "上一轮没有返回结果" }
        return nil
    }

    var deskFiles: [CheckpointFile] {
        var seen = Set<String>()
        return ((revisedFiles ?? []) + (checkpoint?.files ?? []) + (deliveryReport?.changedFiles ?? []))
            .filter { seen.insert($0.path).inserted }
    }
}

extension Chat {
    var deskNeedsFullEditor: Bool {
        draftAttachments?.isEmpty == false || draftGoal != nil || draftBlueprintID != nil ||
            draftReplyID != nil || isCompressCommand
    }
}

/// Capture the actual routing contract rather than looking up a person by
/// display name at execution time. No queued text is encoded into Archive.
struct DeskItem: Identifiable {
    let id = UUID()
    let prompt: String
    let route: Data
}

struct DeskQueue {
    var items: [DeskItem] = []
    // Monitor the exact chat + turn pairs. Only terminal receipts count.
    // Dependencies convey completion only, never content from another chat.
    var waitingFor: [UUID: UUID] = [:]
    var prerequisites: [DeskPrerequisite] = []
    var waitingOnPrerequisites = false
    var waitUntilIdle = false
    var requestedAt = Date.distantPast
    var notice = ""
    var armed: Bool { waitingOnPrerequisites || !waitingFor.isEmpty }
    var hasFailedPrerequisite: Bool { prerequisites.contains { $0.failure != nil } }

    mutating func pause(_ reason: String) {
        waitingFor.removeAll()
        waitingOnPrerequisites = false
        notice = reason
    }
}

@MainActor extension Workspace {
    func deskStatus(_ item: Chat) -> DeskStatus {
        if let run = runs[item.id] {
            if run.stopping { return .stopping }
            if run.approval != nil { return .approval }
            if run.live.isPaused { return .paused }
            return .running
        }
        if item.isArchivedDirect { return .archived }
        if let q = deskQueues[item.id], !q.items.isEmpty {
            return q.notice.isEmpty ? .waiting : .issue
        }
        guard let last = currentSession(item).turns.last else { return .idle }
        if last.state == .stopped { return .stopped }
        if last.deskBlocker != nil { return .issue }
        if missions.contains(where: { $0.linkedChatID == item.id && $0.linkedTurnID == last.id && $0.stage == .review }) {
            return .review
        }
        return .finished
    }

    var currentDeskColumns: DeskColumns {
        var value = deskColumns
        value.reconcile(available: chats.map(\.id), selected: selected)
        return value
    }

    func reconcileDesk() {
        let value = currentDeskColumns
        if value != deskColumns { deskColumns = value }
    }

    func focusDesk(_ id: UUID, beside: Bool = false) {
        guard chats.contains(where: { $0.id == id }) else { return }
        var columns = currentDeskColumns
        columns.open(id, beside: beside, focused: selected)
        if columns != deskColumns { deskColumns = columns }
        if selected != id { select(id) }
    }

    func closeDesk(_ id: UUID) {
        var columns = deskColumns
        columns.close(id)
        deskColumns = columns
        if selected == id, let next = columns.ids.first, next != id { select(next) }
    }

    private struct Route: Encodable {
        let id: UUID
        let directory: String
        let git: GitWorkspace?
        let contact: DirectContact?
        let group: GroupDefinition?
        let temporary: Bool
        let local: Bool
        let settings: AgentSettings?
        let modelOverride: ConversationModel?
        let memberModels: [String: ConversationModel]?
        let endpoint: String
        let policy: CommandPolicyMode
        let verification: VerificationGateConfig?
    }

    private func deskRoute(_ item: Chat) throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        return try encoder.encode(Route(id: item.id, directory: item.projectKey, git: item.gitWorkspace,
            contact: item.contact, group: item.group, temporary: item.memoryOnly, local: item.localOnly,
            settings: assistantSettings, modelOverride: item.modelOverride, memberModels: item.memberModels,
            endpoint: localEndpoint, policy: commandPolicy, verification: item.verificationGate))
    }

    private func textForDesk(_ item: Chat) throws -> String {
        if let issue = item.sendingUnavailableReason { throw GitIssue(issue) }
        guard !item.deskNeedsFullEditor else { throw GitIssue("此草稿需要在完整对话中确认。") }
        let prompt = item.draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !prompt.isEmpty else { throw GitIssue("请填写任务。") }
        guard prompt.utf8.count <= 32_768 else { throw GitIssue("请将单项任务控制在 32 KB 以内。") }
        if let room = item.group, room.mode == .mention, !room.hasRecipient(prompt) {
            throw GitIssue("请先 @ 一位群成员或全体。")
        }
        return prompt
    }

    // The caller supplies the lane ID even for keyboard submission. A late
    // focus change cannot redirect an in-flight keystroke to another chat.
    func sendDeskDraft(_ id: UUID) throws {
        guard let item = chats.first(where: { $0.id == id }) else { throw GitIssue("会话已移除。") }
        _ = try textForDesk(item)
        guard !isRunning(id) else { throw GitIssue("本轮仍在执行，可把新需求加入队列。") }
        guard canRun(item) else { throw GitIssue("请检查模型连接及工作目录。") }
        focusDesk(id)
        let last = item.turns.last?.id
        send()
        guard chat.turns.last?.id != last else { throw GitIssue("未能发送，请在完整对话中检查。") }
    }

    func enqueueDeskDraft(_ id: UUID) throws {
        guard let item = chats.first(where: { $0.id == id }) else { throw GitIssue("会话已移除。") }
        let prompt = try textForDesk(item)
        var queue = deskQueues[id] ?? DeskQueue()
        guard queue.items.count < 50 else { throw GitIssue("这个会话已有 50 项待办，请先处理一部分。") }
        queue.items.append(DeskItem(prompt: prompt, route: try deskRoute(item)))
        deskQueues[id] = queue
        updateDraft("", in: id)
    }

    func changeDeskItem(_ task: UUID, in id: UUID, action: DeskItemAction) throws {
        guard var q = deskQueues[id], let i = q.items.firstIndex(where: { $0.id == task }),
              let chat = chats.first(where: { $0.id == id }) else { return }
        let waitingHead = q.armed && !q.prerequisites.isEmpty ? q.items.first?.id : nil
        switch action {
        case .moveUp:
            if i > 0 { q.items.swapAt(i - 1, i) }
        case .restore:
            guard chat.draft.isEmpty && !chat.deskNeedsFullEditor else { throw GitIssue("请先处理此会话的草稿。") }
            updateDraft(q.items.remove(at: i).prompt, in: id)
        case .remove:
            q.items.remove(at: i)
        }
        if let waitingHead, waitingHead != q.items.first?.id {
            q.pause("首项已变化，请核对前置任务后再执行。")
        }
        deskQueues[id] = q.items.isEmpty ? nil : q
        if action != .moveUp { invalidateDeskPrerequisite(id, item: task) }
    }

    func pauseDeskQueue(_ id: UUID, reason: String = "") {
        guard var q = deskQueues[id] else { return }
        q.pause(reason)
        deskQueues[id] = q
    }

    func configureDeskWait(_ enabled: Bool, in id: UUID) {
        guard var queue = deskQueues[id], !queue.armed, queue.prerequisites.isEmpty else { return }
        queue.waitUntilIdle = enabled
        deskQueues[id] = queue
    }

    /// Start only on an explicit per-lane action or the exact end receipt
    /// captured by that action. Never resume a queue at app launch.
    func startDeskQueue(_ id: UUID, whenIdle: Bool? = nil) {
        advanceDeskQueue(id, whenIdle: whenIdle ?? deskQueues[id]?.waitUntilIdle ?? false, requestedAt: Date())
    }

    private func advanceDeskQueue(_ id: UUID, whenIdle: Bool, requestedAt: Date) {
        guard var q = deskQueues[id], let first = q.items.first, !q.armed,
              var item = chats.first(where: { $0.id == id }) else { return }
        do {
            guard first.route == (try deskRoute(item)) else {
                throw GitIssue("成员、模型、权限或目录已变化，请将任务放回输入框核对后重新入队。")
            }
            if let issue = item.sendingUnavailableReason { throw GitIssue(issue) }
            try validateDeskPrerequisites(q)
            q.waitingOnPrerequisites = q.prerequisites.contains { !$0.satisfied }
            q.waitUntilIdle = whenIdle && q.prerequisites.isEmpty
            q.requestedAt = requestedAt
            q.notice = ""
            // Queued jobs serialize when they share a working directory.
            // Optionally defer the first job until other active sessions drain.
            var blockers: Set<UUID> = [id]
            if q.waitUntilIdle {
                blockers.formUnion(runs.keys)
            } else if !item.memoryOnly {
                blockers.formUnion(concurrentSameWorkspaceChats(for: item).map(\.id))
            }
            for dependency in blockers {
                guard let run = runs[dependency] else { continue }
                guard !run.stopping, run.reactingTo == nil, run.arenaSession == nil,
                      let turn = chats.first(where: { $0.id == dependency })?.turns.last,
                      turn.id == run.turnID,
                      turn.state == .working || turn.state == .complete else {
                    throw GitIssue("有任务正在中断或收尾，请核对后继续。")
                }
                q.waitingFor[dependency] = turn.id
            }
            if q.armed {
                deskQueues[id] = q
                return
            }
            item.draft = first.prompt
            item.draftReplyID = nil
            item.draftBlueprintID = nil
            guard canRun(item) else { throw GitIssue("请检查模型连接及工作目录，再继续队列。") }
            let turnID = try launchDeskItem(id, prompt: first.prompt)
            q.items.removeFirst()
            q.prerequisites.removeAll()
            q.waitingFor[id] = turnID
            q.waitUntilIdle = false
            deskQueues[id] = q.items.isEmpty ? nil : q
            bindDeskPrerequisite(id, item: first.id, turn: turnID)
        } catch {
            pauseDeskQueue(id, reason: error.localizedDescription)
        }
    }

    func finishDeskTurn(_ id: UUID, run: ChatRun, exitCode: Int32) {
        guard let turnID = run.turnID, run.chatID == id else { return }
        let last = chats.first(where: { $0.id == id })?.turns.last
        let failure: String?
        if run.stopping || run.approval != nil || run.pendingPost != nil || run.deniedRequest ||
            !storageError.isEmpty || exitCode != 0 || last?.id != turnID {
            failure = "等待的任务中断、审批未通过或会话已变化，请先核对。"
        } else {
            failure = last?.deskBlocker
        }

        // Settle all references before launching anything. A new turn may
        // rebind the very next queued ID on several of these lanes.
        var ready = [(id: UUID, priority: Int, date: Date)]()
        for (target, var q) in deskQueues {
            let edge = q.prerequisites.firstIndex { $0.id == id && $0.executing == turnID && $0.failure == nil }
            let automatic = q.waitingFor[id] == turnID
            guard automatic || edge != nil else { continue }
            let wasArmed = q.armed
            if let edge {
                q.prerequisites[edge].finish(turnID, failure: failure == nil ? nil : "前置任务未成功完成")
                q.waitingOnPrerequisites = q.waitingOnPrerequisites && !q.prerequisites.allSatisfy(\.satisfied)
            }
            if automatic { q.waitingFor.removeValue(forKey: id) }
            if let failure {
                q.pause(target == id ? failure : edge == nil ? "其他会话未成功完成，请核对后继续。" :
                            "前置任务未通过，请核对后移除或重新选择。")
            } else if wasArmed && !q.armed {
                ready.append((target, q.waitUntilIdle ? 2 : target == id ? 0 : 1, q.requestedAt))
            }
            deskQueues[target] = q
        }
        for entry in ready.sorted(by: { ($0.priority, $0.date) < ($1.priority, $1.date) }) {
            guard let q = deskQueues[entry.id] else { continue }
            advanceDeskQueue(entry.id, whenIdle: q.waitUntilIdle, requestedAt: entry.date)
        }
    }
}

enum DeskItemAction { case moveUp, restore, remove }
