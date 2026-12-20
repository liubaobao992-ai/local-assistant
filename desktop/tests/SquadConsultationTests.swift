import Foundation
@testable import LocalAgentDesktop

private func squadEvents() throws -> Turn {
    func decode(_ json: String) throws -> EngineEvent.SquadEvent {
        let event = try JSONDecoder().decode(EngineEvent.self, from: Data(json.utf8))
        guard let value = event.squadEvent else { throw CheckpointIssue("会诊事件解码失败") }
        return value
    }
    var turn = Turn(question: "中断的会诊")
    let legacy = try JSONDecoder().decode(Turn.self, from: JSONEncoder().encode(turn))
    precondition(legacy.consultations == nil)
    let start = try decode(#"{"kind":"squadStart","id":"a","name":"测试编队","phase":"parallel_research","detail":"确认方案"}"#)
    let reply = try decode(#"{"kind":"squadReply","id":"a","member":"工程师","label":"研究","phase":"research","code":"13","text":"证据"}"#)
    let done = try decode(#"{"kind":"squadDone","id":"a","ok":true,"text":"已确认"}"#)
    precondition(!turn.applySquadEvent(reply) && turn.applySquadEvent(start) && !turn.applySquadEvent(start))
    turn.applySquadEvent(try decode(#"{"kind":"squadStart","id":"b","name":"第二组","phase":"smart","detail":"检查分工"}"#))
    turn.applySquadEvent(reply)
    turn.applySquadEvent(done)
    precondition(!turn.applySquadEvent(reply) && !turn.applySquadEvent(done))
    turn.applySquadEvent(try decode(#"{"kind":"squadDone","id":"b","ok":false,"text":"模型未返回结果"}"#))
    turn.applySquadEvent(try decode(#"{"kind":"squadStart","id":"c","name":"第三组","phase":"debate","detail":"尚未完成"}"#))
    let decoded = try JSONDecoder().decode(Turn.self, from: JSONEncoder().encode(turn))
    precondition(decoded.consultations == turn.consultations)
    let cards = decoded.consultations!
    precondition(cards.map(\.state) == [.complete, .failed, .working])
    precondition(cards.map(\.modeLabel) == ["并行调研会诊", "专家联席会诊", "红蓝辩论会诊"])
    precondition(cards[0].consensus == "已确认" && cards[0].opinions.first?.stage == "调研取证")
    precondition(cards[0].opinions.first?.portraitIndex == 13 && cards[0].opinions.first?.role == "研究")
    precondition(cards[1].consensus == "模型未返回结果" && cards[1].opinions.isEmpty)
    return decoded
}

private func squadDirectoryChecks() {
    typealias Payload = [String: Any]
    let defaults = AgentSettings(model: "cloud-placeholder", temperature: 0.25, maxTokens: 2048, provider: .openai)
    let independent = PersonalAgent(name: "审计", role: "复核依据", style: 11, settings: defaults)
    let origin = Chat(workspace: "/tmp/demo")
    var group = GroupDefinition.standard
    group.mode = .debate
    group.workspaceTools = true
    group.members[1] = independent.member
    let room = Chat(workspace: origin.workspace, turns: [Turn(question: "不应传递")], draft: "草稿", group: group)
    group.rules = TeamRules(localOnly: true)
    let localRoom = Chat(workspace: origin.workspace, group: group)
    let other = Chat(workspace: "/tmp/unrelated", group: group)
    func payload(_ caller: Chat, _ settings: AgentSettings? = defaults) -> Payload? {
        ChatGroupDirectory(origin: caller, chats: [room, localRoom, other], agents: [independent]).squadPayload(defaults: settings)
    }
    let ordinary = payload(origin)!
    let squads = ordinary["squads"] as! [Payload]
    precondition(squads.compactMap { $0["id"] as? String } == [room.id.uuidString, localRoom.id.uuidString])
    precondition(squads[0]["mode"] as? String == "debate" && squads[0]["workspaceTools"] as? Bool == true)
    precondition(squads[0]["history"] == nil && squads[0]["draft"] == nil)
    func profiles(_ group: Payload) -> [Payload] {
        (group["members"] as! [Payload]).map { $0["settings"] as! Payload }
    }
    precondition(profiles(squads[0]).allSatisfy { $0["model"] as? String == defaults.model && $0["maxTokens"] as? Int == 2048 })
    precondition(profiles(squads[1]).allSatisfy { $0["provider"] as? String == "local" && $0["model"] as? String == "" })
    let specialists = ordinary["specialists"] as! [Payload]
    precondition(specialists.count == 4 && specialists[0]["portraitIndex"] as? Int == 11)
    precondition(specialists[0]["id"] as? String == independent.id.uuidString)
    precondition(specialists.dropFirst().allSatisfy { $0["builtin"] as? Bool == true })
    precondition(payload(room) == nil && payload(Chat(workspace: room.workspace, contact: room.memberContacts[0])) == nil)
    let host = Chat(workspace: room.workspace, contact: room.memberContacts[0])
    let directory = ChatGroupDirectory(origin: host, chats: [room, other], agents: [independent])
    let help = directory.delegationPayload(defaults: defaults)!
    precondition(help["peerOnly"] as? Bool == true)
    precondition((help["peers"] as! [Payload]).compactMap { $0["name"] as? String } == ["审计", "评审员"])
    precondition(room.group?.peerInitiative == false && GroupDefinition.standard.peerInitiative)
    precondition(!GroupDefinition.standard.allowsReplies(to: "通知", request: "只转发，不用讨论"))
    precondition(payload(origin, AgentSettings(tools: .off)) == nil)
    precondition(payload(origin, AgentSettings(tools: .readOnly)) != nil)
    var caller = Chat(workspace: room.workspace, contact: independent.contact)
    caller.directLocalOnly = true
    let forced = payload(caller)!
    precondition(forced["localOnly"] as? Bool == true)
    precondition((forced["localSettings"] as! Payload)["provider"] as? String == "local")
    let forcedSquads = forced["squads"] as! [Payload]
    precondition(forcedSquads.flatMap(profiles).allSatisfy { $0["provider"] as? String == "local" })
    precondition((forced["specialists"] as! [Payload]).allSatisfy { ($0["settings"] as! Payload)["provider"] as? String == "local" })
    caller.contact?.member.settings?.tools = .off
    precondition(payload(caller) == nil && independent.settings == defaults)
}

@MainActor func checkSquadConsultation() async throws {
    squadDirectoryChecks()
    let interrupted = try squadEvents()
    let fm = FileManager.default
    let base = fm.temporaryDirectory.appendingPathComponent("squad-tests-\(UUID())").resolvingSymlinksInPath()
    let root = base.appendingPathComponent("workspace")
    let state = base.appendingPathComponent("server")
    let support = base.appendingPathComponent("store")
    let archive = support.appendingPathComponent("conversations.json")
    for directory in [root, state, support] { try fm.createDirectory(at: directory, withIntermediateDirectories: true) }
    defer { try? fm.removeItem(at: base) }
    let scripts = URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("desktop")
    let bridge = URL(fileURLWithPath: ProcessInfo.processInfo.environment["DESKTOP_TEST_ENGINE"] ??
                     scripts.appendingPathComponent("bridge.py").path)
    let pipe = Pipe(), server = Process()
    server.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
    server.arguments = ["-I", "-B", "-u", scripts.appendingPathComponent("tests/desktop_fixture.py").path, state.path]
    server.standardOutput = pipe
    try server.run()
    defer { if server.isRunning { server.terminate(); server.waitUntilExit() } }
    let address = String(decoding: pipe.fileHandleForReading.availableData, as: UTF8.self)
        .trimmingCharacters(in: .whitespacesAndNewlines)
    guard address.hasPrefix("http://127.0.0.1:") else { throw CheckpointIssue("未启动会诊测试模型") }
    var team = GroupDefinition.standard
    team.title = "测试编队"
    team.rules = TeamRules(localOnly: true)
    let room = Chat(workspace: root.path, group: team)
    var old = Chat(workspace: root.path, contact: room.memberContacts[0])
    old.contact?.sourceLocalOnly = nil
    let person = PersonalAgent(name: "经理", role: "整合会诊建议")
    let prior = Turn(question: "PRIVATE_HISTORY", answer: "仅供主助手", state: .complete)
    let direct = Chat(workspace: root.path, turns: [prior, interrupted])
    let fixture = Archive(selected: direct.id, chats: [direct, room, old], personalAgents: [person])
    try JSONEncoder().encode(fixture).write(to: archive)
    let store = Workspace(supportDirectory: support, engineScript: bridge, initialLocalEndpoint: address + "/v1")
    defer { store.shutdown() }
    precondition(store.storageError.isEmpty && store.chat.turns.last?.state == .stopped)
    precondition(store.chat.turns.last?.consultations?.map(\.state) == [.complete, .failed, .stopped])
    store.select(old.id)
    store.setDirectLocalOnly(false)
    precondition(store.chat.localOnly)
    store.select(room.id)
    store.changeRules(TeamRules(localOnly: false))
    precondition(!store.chats.first(where: { $0.id == old.id })!.localOnly)
    store.changeRules(TeamRules(localOnly: true))
    store.select(direct.id)
    store.setDirectLocalOnly(true)
    precondition(store.chat.localOnly)
    func wait(_ label: String, until predicate: () -> Bool) async throws {
        let end = Date().addingTimeInterval(15)
        while !predicate() {
            if Date() >= end { throw CheckpointIssue("等待超时，" + label) }
            try await Task.sleep(for: .milliseconds(20))
        }
    }
    store.connect()
    try await wait("连接回环服务") { store.connection == .ready }
    try await checkAgentLetters(root: root, state: state, script: bridge, address: address)
    let hold = state.appendingPathComponent("hold-consensus")
    try Data().write(to: hold)
    store.updateDraft("FIXTURE_SQUAD 请专家会诊")
    store.send()
    try await wait("专家已发言") { store.chat.turns.last?.consultations?.first?.opinions.count == 4 || !store.busyHere }
    let live = store.chat.turns.last!
    precondition(live.state == .working && live.consultations?.first?.speakers.count == 2, live.answer)
    let snapshot = try JSONDecoder().decode(Archive.self, from: Data(contentsOf: archive))
    precondition(snapshot.chats.first(where: { $0.id == direct.id })?.turns.last?.consultations == live.consultations)
    try fm.removeItem(at: hold)
    try await wait("主持裁决") { !store.busyHere }
    let finished = store.chat.turns.last!
    precondition(finished.state == .complete && finished.answer == "主助手采纳了建议。", finished.answer)
    precondition(finished.usage?.calls == 7 && toolTitles["consult_expert_squad"] == "专家编队会诊")
    let card = finished.consultations!.first!
    precondition(card.state == .complete && card.squadTitle == team.title && card.consensus == "先在隔离环境验证，再逐步推广。")
    precondition(card.opinions.map(\.stage) == ["独立立论", "独立立论", "交叉质询", "交叉质询", "主持裁决"])
    precondition(card.speakers.count == 3 && card.opinions.last?.memberName == "主持人")
    precondition(!fm.fileExists(atPath: state.appendingPathComponent("unexpected-expert-context").path))
    precondition(store.chats.first(where: { $0.id == room.id })?.turns.isEmpty == true)

    // A group-owned member can privately ask one colleague and then, only
    // with approval, post a different message for the group to react to.
    store.select(room.id)
    store.updateDraft("USER_DRAFT_SENTINEL")
    store.select(old.id)
    store.updateDraft("FIXTURE_PEER 请评审员复核")
    store.send()
    try await wait("一对一求助") { !store.busyHere }
    let privateTurn = store.chat.turns.last!
    precondition(privateTurn.answer == "收到建议。" && privateTurn.usage?.calls == 3, privateTurn.answer)
    let request = privateTurn.consultations!.first!
    precondition(request.isPeer && request.squadTitle == "评审员" && request.opinions.count == 1)
    precondition(request.state == .complete && request.consensus == "验证同一编号只保存一次。")
    precondition(store.chats.first(where: { $0.id == room.id })?.turns.isEmpty == true)
    store.updateDraft("在测试编队里发消息：重复提交也直接保存。")
    store.send()
    try await wait("待确认") { store.runs[old.id]?.approval != nil || !store.busyHere }
    guard let preview = store.runs[old.id]?.approval else { throw CheckpointIssue(store.chat.turns.last!.answer) }
    precondition(preview.command.contains(GroupDefinition.replyNotice))
    precondition(store.chats.first(where: { $0.id == room.id })?.turns.isEmpty == true)
    precondition(store.decide(true, for: preview.id))
    try await wait("目标群回应") { !store.busyHere && !store.isRunning(room.id) }
    let destination = store.chats.first(where: { $0.id == room.id })!
    let sent = destination.turns.last!
    precondition(store.selected == old.id && destination.draft == "USER_DRAFT_SENTINEL")
    precondition(sent.state == .complete && sent.isMemberPost == true && sent.question.isEmpty)
    precondition(sent.replies?.map(\.member.id) == ["host", "reviewer"])
    precondition(sent.replies?.last?.peerTarget == "主持人" && sent.replies?.last?.interaction == "supervise")
    precondition(sent.replies?.last?.voluntary == true && sent.replies?.first?.handoff == nil)
    precondition(!fm.fileExists(atPath: state.appendingPathComponent("unexpected-expert-context").path))
    precondition(store.chat.turns.last?.postedMessageID == sent.id)
    print("PASS native group-owned DM, private peer receipt, approved post, independent group reply and preserved draft")

    // A personal Agent can call the same tool. Stop before the verdict and
    // verify that restarting the app does not fabricate a successful result.
    store.openPrivateChat(workspace: root.path, contact: person.contact, createNew: true)
    try Data().write(to: hold)
    store.updateDraft("FIXTURE_SQUAD 请专家会诊")
    store.send()
    try await wait("独立 Agent 发起会诊") { store.chat.turns.last?.consultations?.first?.opinions.count == 4 || !store.busyHere }
    precondition(store.busyHere)
    store.stop(chatID: store.selected)
    try await wait("停止会诊") { !store.busyHere }
    let restored = Workspace(supportDirectory: support)
    let stopped = restored.chat.turns.last?.consultations?.first
    precondition(stopped?.state == .stopped && stopped?.opinions.count == 4 && stopped?.consensus == "")
    restored.select(direct.id)
    precondition(restored.chat.localOnly && restored.chat.turns.last?.consultations == [card])
    print("PASS native squad directory, event recovery, loopback debate, consensus, interruption and persisted opinions")
}

@MainActor private func checkAgentLetters(root: URL, state: URL, script: URL, address: String) async throws {
    let fm = FileManager.default
    let support = state.appendingPathComponent("letters")
    let file = support.appendingPathComponent("conversations.json")
    let hold = state.appendingPathComponent("hold-letter")
    try fm.createDirectory(at: support, withIntermediateDirectories: true)
    let a = PersonalAgent(name: "小舟", role: "协调", style: 0)
    let b = PersonalAgent(name: "阿岚", role: "编辑", style: 2)
    let other = PersonalAgent(name: "旁观者", role: "复核")
    let prior = Turn(question: "PRIVATE_HISTORY", answer: "old", state: .complete)
    let origin = Chat(workspace: root.path, turns: [prior], draft: "USER_DRAFT_SENTINEL", contact: a.contact)
    let seed = Archive(selected: origin.id, chats: [origin], personalAgents: [a,b,other])
    try JSONEncoder().encode(seed).write(to: file)
    let store = Workspace(supportDirectory: support, engineScript: script, initialLocalEndpoint: address + "/v1")
    defer { store.shutdown() }
    func wait(_ ready: () -> Bool) async throws {
        let end = Date().addingTimeInterval(15)
        while !ready() {
            if Date() > end { throw CheckpointIssue("等待独立 Agent 传信超时") }
            try await Task.sleep(for: .milliseconds(20))
        }
    }
    store.connect()
    try await wait { store.connection == .ready }
    precondition(store.chats.count == 1 && Set(store.letterRecipients.map(\.id)) == Set([b.id,other.id]))
    precondition(!store.sendLetter(from: origin.id, to: a.id, text: "自己"))
    precondition(!store.sendLetter(from: origin.id, to: UUID(), text: "不存在"))
    precondition(!store.sendLetter(from: origin.id, to: b.id, text: String(repeating: "长", count: 801)))
    precondition(!store.sendLetter(from: origin.id, to: b.id, text: "   "))
    try Data().write(to: hold)
    precondition(store.sendLetter(from: origin.id, to: b.id, text: "FIXTURE_LETTER_FIRST"))
    try await wait { store.chat.turns.last?.consultations?.first != nil || !store.busyHere }
    guard let live = store.chat.turns.last?.consultations?.first else {
        throw CheckpointIssue(store.chat.turns.last?.answer ?? "未投信")
    }
    precondition(store.busyHere && store.agentIsBusy(.agent(b.id)) && store.chats.count == 1)
    precondition(live.letter?.sender.id == a.id && live.letter?.recipient.id == b.id)
    precondition(live.letter?.explicit == true && live.letter?.repliedAt == nil)
    precondition(!store.sendLetter(from: origin.id, to: b.id, text: "重复投信"))
    store.openPrivateChat(workspace: root.path, contact: b.contact)
    let receiverID = store.selected
    store.updateDraft("B 的原草稿")
    try fm.removeItem(at: hold)
    try await wait { !store.isRunning(origin.id) }
    let sent = store.chats.first { $0.id == origin.id }!
    let turn = sent.turns.last!
    precondition(turn.state == .complete && turn.needsReviewBeforeRetry && turn.usage?.calls == 1, turn.answer)
    precondition(sent.draft == "USER_DRAFT_SENTINEL" && sent.modelTurns.map(\.id) == [prior.id])
    precondition(sent.activityMessages.last?["speaker"] == b.name && sent.activityMessages.last?["text"] == "雨窗共读")
    precondition(store.selected == receiverID && store.chat.draft == "B 的原草稿" && store.chat.turns.isEmpty)
    let inbox = AgentLetter.mailbox(for: store.chat, in: store.chats)
    precondition(inbox.count == 1 && inbox.first?.letter?.repliedAt != nil && inbox.first?.consensus == "雨窗共读")
    precondition(AgentLetter.mailbox(for: Chat(workspace: root.path, contact: other.contact), in: store.chats).isEmpty)
    var fork = sent
    fork.id = UUID()
    precondition(AgentLetter.mailbox(for: store.chat, in: store.chats + [fork]).count == 1)
    fork.workspace = state.path
    precondition(AgentLetter.mailbox(for: fork, in: [fork]).isEmpty)
    fork.workspace = root.path
    fork.privateSession = true
    precondition(AgentLetter.mailbox(for: fork, in: store.chats).isEmpty)
    fork = sent
    fork.turns.append(Turn(question: "new", answer: "ok", state: .complete))
    precondition(fork.compactedContext()?.summary.contains("FIXTURE_LETTER_FIRST") == false)
    store.updateDraft("@小舟 FIXTURE_LETTER_RETURN")
    store.send()
    try await wait { !store.busyHere }
    let back = store.chat.turns.last!
    precondition(back.consultations?.first?.consensus == "往来正确", back.answer)
    precondition(back.consultations?.first?.letter?.sender.id == b.id)
    precondition(store.chats.allSatisfy { $0.group == nil } && store.chats.count == 2)
    precondition(!fm.fileExists(atPath: state.appendingPathComponent("unexpected-expert-context").path))
    try Data().write(to: hold)
    precondition(store.sendLetter(from: receiverID, to: a.id, text: "FIXTURE_LETTER_STOP"))
    try await wait { store.chat.turns.last?.consultations?.first != nil || !store.busyHere }
    store.stop(chatID: receiverID)
    try await wait { !store.busyHere }
    try fm.removeItem(at: hold)
    let restored = try JSONDecoder().decode(Archive.self, from: Data(contentsOf: file))
    let mail = AgentLetter.mailbox(for: origin, in: restored.chats)
    precondition(mail.map(\.state) == [.stopped, .complete, .complete])
    precondition(mail[0].letter?.repliedAt == nil && mail[2].letter?.recipient.name == "阿岚")
    precondition(AgentLetter.context(for: origin, in: restored.chats)[b.id]?.count == 2)
    print("PASS independent Agent letters, both directions, real events, scoped context, drafts, no group, stop and reload")
}
