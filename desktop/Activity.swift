import Foundation

struct ModelUsage: Codable {
    var input = 0
    var output = 0
    var calls = 0
    var reported = 0

    var total: Int { input + output }
    var json: [String: Any] {
        ["input": input, "output": output, "calls": calls, "measurable": reported > 0,
         "partial": reported != calls]
    }

    mutating func record(input: Int?, output: Int?) {
        calls += 1
        if let input, let output, input >= 0, output >= 0 {
            self.input += input
            self.output += output
            reported += 1
        }
    }

    mutating func add(_ other: Self) {
        input += other.input
        output += other.output
        calls += other.calls
        reported += other.reported
    }
}

extension Chat {
    var projectName: String { (workspace as NSString).lastPathComponent }

    var activitySummary: String {
        guard let turn = turns.last else { return group?.members.map(\.name).joined(separator: "、") ?? recipient }
        if turn.checkpoint?.restoredAt != nil { return "已回滚至提问前状态" }
        if let report = turn.deliveryReport, turn.state == .complete { return report.activitySummary }
        let content = turn.state == .working ? turn.question : turn.replies?.last?.text ?? turn.answer
        return String(content.prefix(200)).replacingOccurrences(of: "\n", with: " ")
    }

    var activityMessages: [[String: String]] {
        var messages = [[String: String]]()
        func append(_ speaker: String, _ text: String, _ kind: String) {
            messages.append(["speaker": speaker, "text": text, "kind": kind])
        }
            for turn in turns.suffix(24) {
            if turn.isMemberPost != true { append("我", turn.questionWithQuote, "user") }
            if let plan = turn.plan, !plan.isEmpty {
                let done = plan.filter { $0.status == .completed }.count
                let current = plan.first { $0.status == .inProgress }?.title
                let summary = "工作规划 (\(done)/\(plan.count))" + (current.map { " · 进行中：\($0)" } ?? "")
                append(contact?.member.name ?? group?.members.first?.name ?? "本地助手", summary, "tool")
            }
            var index = 0
            func appendSteps(through count: Int) {
                while index < min(count, turn.steps.count) {
                    let step = turn.steps[index]
                    // A custom verification command can contain private arguments.
                    let action = step.name == "verify_gate" ? "验收门禁" : (toolTitles[step.name] ?? step.name) + " · " + step.label
                    append(step.speaker ?? contact?.member.name ?? "本地助手", (step.ok ? "完成 · " : "失败 · ") + action, "tool")
                    index += 1
                }
            }
            func appendNotes(at count: Int) {
                for note in turn.notes(at: count) where note.accepted {
                    appendSteps(through: note.completedSteps)
                    append("我", note.body, "user")
                }
            }
            for (offset, reply) in (turn.replies ?? []).enumerated() {
                appendNotes(at: offset)
                if let count = reply.completedSteps {
                    appendSteps(through: count)
                } else {
                    // Archives written before step counts retained the speaker on each tool event.
                    while index < turn.steps.count, turn.steps[index].speaker == reply.member.name {
                        appendSteps(through: index + 1)
                    }
                }
                append(reply.member.name, reply.text, reply.summary ? "summary" : "reply")
                if let handoff = reply.handoff {
                    append(reply.member.name, handoff.title + " · " + handoff.task, "handoff")
                }
            }
            appendNotes(at: turn.replies?.count ?? 0)
            appendSteps(through: turn.steps.count)
            if let board = turn.teamBoard, !board.isEmpty {
                let done = board.filter { $0.status == "done" }.count
                append(group?.members.first?.name ?? contact?.member.name ?? "本地助手",
                       (turn.teamPhase == "peer" ? "私聊分工" : "任务板") + " · " + String(done) + "/" + String(board.count) + " 项完成", "team_board")
            }
            if let phase = turn.teamPhase, phase != "peer" {
                let labels = ["kickoff":"并行脑暴", "plan":"规划", "execute":"执行", "review":"互评", "summary":"总结"]
                append(group?.members.first?.name ?? "团队自治", labels[phase] ?? phase, "team_phase")
            }
            for message in turn.teamMessages ?? [] {
                let from = message.fromName ?? group?.members.first(where: { $0.id == message.from })?.name ?? message.from
                let to = message.toName ?? group?.members.first(where: { $0.id == message.to })?.name ?? message.to
                let prefix = message.kind == "answer" ? "↳ " : ""
                append(from, prefix + from + " → " + to + "：" + message.text, "team_message")
            }
            for consult in turn.teamConsults ?? [] {
                let from = consult.fromName ?? group?.members.first(where: { $0.id == consult.from })?.name ?? consult.from
                let to = consult.toName ?? group?.members.first(where: { $0.id == consult.to })?.name ?? consult.to
                append(from, from + " 咨询 " + to + "：" + consult.question +
                       (consult.error.map { "（失败：" + $0 + "）" } ?? ""), "team_consult")
            }
            if let item = turn.consultations?.first, let letter = item.letter,
               letter.explicit, item.state == .complete {
                append(letter.recipient.name, item.consensus, "reply")
            } else if !turn.answer.isEmpty {
                append(contact?.member.name ?? "本地助手", turn.answer, turn.state == .complete ? "reply" : "error")
            }
            if let report = turn.deliveryReport {
                append("验收门禁", report.activitySummary, "summary")
            }
            if turn.checkpoint?.restoredAt != nil {
                append("检查点", "已回滚至提问前状态", "tool")
            }
        }
        return messages
    }
}

@MainActor extension Workspace {
    var activeChat: Chat? { chats.first { $0.id == running } }

    func speakerName(for chatID: UUID) -> String? {
        guard let item = chats.first(where: { $0.id == chatID }), let run = runs[chatID] else { return nil }
        return item.group?.members.first { $0.id == run.speaking }?.name ?? item.recipient
    }

    var activeSpeaker: String? {
        guard let activeChat else { return nil }
        return speakerName(for: activeChat.id)
    }

    func activityStatus(for chatID: UUID) -> String {
        guard let run = runs[chatID] else { return modelStatus }
        if run.stopping { return "正在停止" }
        if run.live.paused { return "已暂停" }
        if run.approval != nil { return run.live.pausing ? "已暂停 · 等待确认" : "等待确认" }
        if run.live.pausing { return run.activeTool == nil ? "正在暂停" : "当前步骤结束后暂停" }
        if run.live.redirecting { return "正在调整分工" }
        let item = chats.first(where: { $0.id == chatID })
        let planLabel: String = {
            guard let plan = item?.turns.last?.plan, !plan.isEmpty else { return "" }
            let done = plan.filter { $0.status == .completed }.count
            return " (\(done)/\(plan.count))"
        }()
        let peer = GroupMember.peerName(run.live.peerTarget, in: item?.group?.members ?? [])
        if let message = item?.turns.last?.consultations?.last, message.state == .working,
           let letter = message.letter, letter.explicit { return "正在等待" + letter.recipient.name + "回信" }
        if let activeTool = run.activeTool {
            if activeTool == "delegate_tasks", let tasks = item?.turns.last?.teamBoard {
                let names = tasks.filter { $0.status == "in_progress" }.compactMap(\.assigneeName)
                if let first = names.first {
                    return names.count > 1 ? "\(names.count) 位同事并行处理" : first + " 正在处理"
                }
            }
            if let peer {
                switch activeTool {
                case "ask_peer_help": return RoundtableInteraction.askHelp.progress(peer: peer) + planLabel
                case "propose_requirement": return RoundtableInteraction.requirement.progress(peer: peer) + planLabel
                case "raise_issue": return RoundtableInteraction.supervise.progress(peer: peer) + planLabel
                default: break
                }
            }
            return (toolTitles[activeTool] ?? activeTool) + planLabel
        }
        if !run.live.concurrent.isEmpty {
            if let turn = item?.turns.last, let phase = turn.teamPhase {
                let label = phase == "review" && run.live.phase == "review" ? "互评中" :
                    phase == "kickoff" ? "讨论中" : "执行中"
                return "\(run.live.concurrent.count) 位成员" + label + planLabel
            }
            return "并行分析中" + planLabel
        }
        if let action = RoundtableInteraction(rawValue: run.live.interaction ?? run.live.phase) {
            return action.progress(peer: peer) + planLabel
        }
        if run.live.phase == "repair" { return "正在修正" + planLabel }
        if run.live.phase == "review" { return "正在复核" + planLabel }
        if run.live.phase == "summary" { return "正在汇总" + planLabel }
        if let item, !run.live.roundtable, item.group?.mode != .roundtable,
           let host = item.group?.members.first, host.id == run.speaking,
           item.turns.last?.replies?.isEmpty == false {
            return "正在汇总" + planLabel
        }
        return "正在回复" + planLabel
    }

    var activityStatus: String {
        if let id = running {
            let base = activityStatus(for: id)
            let extra = max(0, runs.count - 1)
            return extra > 0 ? "\(base) · 另有 \(extra) 项并行" : base
        }
        return modelStatus
    }

    var recentChats: [Chat] {
        chats.enumerated().sorted { a, b in
            let aRun = isRunning(a.element.id)
            let bRun = isRunning(b.element.id)
            if aRun != bRun { return aRun }
            let aPin = a.element.isPinned == true
            let bPin = b.element.isPinned == true
            if aPin != bPin { return aPin }
            let first = a.element.turns.last?.startedAt ?? .distantPast
            let second = b.element.turns.last?.startedAt ?? .distantPast
            return first == second ? a.offset < b.offset : first > second
        }.map(\.element)
    }

    func usage(since cutoff: Date) -> ModelUsage {
        var total = ModelUsage()
        for chat in chats {
            for turn in chat.turns where (turn.startedAt ?? .distantPast) >= cutoff {
                if let usage = turn.usage { total.add(usage) }
            }
        }
        return total
    }

    func activityState() -> [String: Any] {
        let snapshots: [[String: Any]] = recentChats.filter { !$0.memoryOnly }.map { chat in
            let turn = chat.turns.last
            var row: [String: Any] = ["id": chat.id.uuidString, "title": displayTitle(for: chat), "canSend": canRun(chat),
                                      "kind": chat.kind.rawValue, "project": chat.projectName,
                                      "state": turn?.state.rawValue ?? "idle", "summary": chat.activitySummary]
            if let usage = turn?.usage, usage.reported > 0 { row["tokens"] = usage.total }
            row["readOnlyReason"] = chat.sendingUnavailableReason
            if isRunning(chat.id) {
                row["speaker"] = speakerName(for: chat.id)
                row["turn"] = turn?.id.uuidString
                row["activity"] = activityStatus(for: chat.id)
                if approval(for: chat.id) != nil { row["state"] = "waiting" }
            }
            return row
        }
        let directory = PrivateRecipient.remoteDirectory(chats: chats.filter { !$0.memoryOnly }, current: chat.forStorage, agents: personalAgents,
                                          includeAssistant: !defaultAgentRemoved, sessions: directSessions, canRun: canRun)
        let primary = runningChats.first { !$0.memoryOnly }
        var result: [String: Any] = ["model": shortModel, "connected": canRun(primary ?? chat), "chats": snapshots,
                                     "selected": selected.uuidString, "canFocus": bringChatWindowForward != nil,
                                     "defaultAgentAvailable": !defaultAgentRemoved,
                                     "recipients": directory.filter { $0["id"] != "assistant" },
                                     "usage": usage(since: Calendar.current.startOfDay(for: Date())).json,
                                     "providers": providers.jsonSummary,
                                     "runningCount": runs.count]
        // Earlier companions always insert their own assistant row.
        result["assistant"] = directory.first { $0["id"] == "assistant" }
        let pending = pendingApprovals.filter { !$0.0.memoryOnly }.map { owner, approval -> [String: String] in
            var row = ["id": approval.id, "chat": owner.id.uuidString, "speaker": approval.speaker,
                       "command": approval.command, "question": approval.question]
            row["prefix"] = approval.prefixDisplay
            return row
        }
        result["running"] = primary?.id.uuidString
        result["approvals"] = pending
        result["approval"] = pending.first
        return result
    }

    func remoteRequest(_ method: String, _ path: String, _ body: [String: Any]) -> (Int, [String: Any]) {
        let prefix = "/v1/chats/"
        if method == "GET" {
            if path == "/v1/state" { return (200, activityState()) }
            guard path.hasPrefix(prefix), let id = UUID(uuidString: String(path.dropFirst(prefix.count))),
                  let chat = chats.first(where: { $0.id == id && !$0.memoryOnly }) else { return (404, ["error": "找不到这段会话"]) }
            return (200, ["id": id.uuidString, "title": displayTitle(for: chat), "messages": chat.activityMessages])
        }
        guard method == "POST" else { return (405, ["error": "不支持的请求方式"]) }
        if path == "/v1/message" { return postRemoteMessage(body) }
        if path == "/v1/focus" {
            guard let raw = body["chat"] as? String, let id = UUID(uuidString: raw) else {
                return (400, ["error": "会话编号无效"])
            }
            guard chats.contains(where: { $0.id == id }) else { return (404, ["error": "会话已移除"]) }
            guard revealChat(id) else { return (409, ["error": "请先在 Mac 完成当前弹窗操作，再打开会话"]) }
            return (200, ["ok": true, "chat": id.uuidString])
        }
        guard let chatID = body["chat"] as? String, let id = UUID(uuidString: chatID), isRunning(id), !isStopping(id) else {
            return (409, ["error": "这个任务已经结束，请刷新状态"])
        }
        switch path {
        case "/v1/decision":
            guard let approvalID = body["id"] as? String, let allow = body["allow"] as? NSNumber,
                  CFGetTypeID(allow) == CFBooleanGetTypeID() else { return (400, ["error": "审批参数无效"]) }
            let remember: Bool
            if let rawRemember = body["rememberPrefix"] {
                guard let flag = rawRemember as? NSNumber, CFGetTypeID(flag) == CFBooleanGetTypeID() else {
                    return (400, ["error": "审批参数无效"])
                }
                remember = flag.boolValue
            } else {
                remember = false
            }
            guard approval(for: id)?.id == approvalID, decide(allow.boolValue, for: approvalID, rememberPrefix: remember) else {
                return (409, ["error": "这次审批已失效或已处理"])
            }
        case "/v1/stop":
            guard let raw = body["turn"] as? String, let turn = UUID(uuidString: raw),
                  chats.first(where: { $0.id == id })?.turns.last?.id == turn else {
                return (409, ["error": "任务已切换，请刷新状态"])
            }
            stop(chatID: id)
        default: return (404, ["error": "没有这项操作"])
        }
        return (200, ["ok": true])
    }
}
