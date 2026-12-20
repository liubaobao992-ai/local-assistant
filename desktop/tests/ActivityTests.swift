import Foundation
import AppKit
import Combine
@testable import LocalAgentDesktop

@main struct ActivityTests {
    @MainActor static func main() async throws {
        try await checkHermesLearningSearchAndRPC()
        try await checkFolderAttachmentsAndContextCompaction()
        try await checkMissionControlAndSquadConsultation()
        try await checkWorkflowGraphAndBlueprints()
        try await checkRoundtableAndBlackboard()
        checkInterruptedSummary()
        try await checkCheckpointsAndDeliveryGates()
        try checkCommandPolicy()
        try await checkCommandApprovalPipe()
        try checkChatGroupActions()
        try checkPersonalAgents()
        try checkAgentDeletion()
        try checkInitialRoster()
        try await checkMultiSessionAgents()
        let priorSettings = Data(#"{"model":"qwen","temperature":0,"maxTokens":4096,"prompt":"","tools":"inherit"}"#.utf8)
        var profile = try JSONDecoder().decode(AgentSettings.self, from: priorSettings)
        precondition(profile.source == .local)
        profile.provider = .codex
        profile.model = "gpt-test"
        precondition(profile.payload["provider"] as? String == "codex")
        let savedProfile = try JSONDecoder().decode(AgentSettings.self, from: JSONEncoder().encode(profile))
        precondition(savedProfile == profile && savedProfile.source == .codex)
        profile.provider = .openai
        profile.model = ""
        precondition(profile.validation != nil)
        precondition(AgentSettings().source == .inherit && AgentSettings().payload["provider"] == nil)
        let team = GroupDefinition.standard
        let host = team.members[0], engineer = team.members[1], reviewer = team.members[2]
        let generated = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"reply","member":"builder","replyModel":{"name":"Qwen3-8B","provider":"local"}}"#.utf8))
        var attributed = GroupReply(member: engineer.publicIdentity, text: "历史答复", summary: false, replyModel: generated.replyModel)
        let archived = try JSONEncoder().encode(attributed)
        attributed.member.settings = AgentSettings(model: "next", provider: .codex)
        let replayed = try JSONDecoder().decode(GroupReply.self, from: archived)
        precondition(attributed.modelCaption == "Qwen3-8B · 本机" && replayed.modelCaption == attributed.modelCaption)
        let receipt = GroupReply(member: attributed.member, text: "已发送", summary: false)
        precondition(receipt.modelCaption == nil)
        let legacyCloud = GroupReply(member: host, text: "旧答复", summary: true, cloudLabel: "Codex · gpt-old")
        precondition(legacyCloud.modelCaption == "gpt-old · Codex")
        precondition(team.mode == .smart && GroupMode.allCases.count == 7)
        precondition(GroupMode.discussion.label == "全员讨论" && GroupMode.debate.label == "辩论共识")
        precondition(GroupMode.team.label == "团队自治" && GroupMode.team.explanation.contains("自主认领"))
        let unknownMode = try JSONDecoder().decode(GroupMode.self, from: Data("\"future\"".utf8))
        precondition(unknownMode == .smart)
        let defaultRules = TeamRules()
        precondition(defaultRules.maxTasks == 8 && defaultRules.maxTeamRounds == 6 && defaultRules.maxConsults == 6)
        precondition(defaultRules.kickoff && defaultRules.peerReview && defaultRules.askTimeout == 90)
        precondition(defaultRules.payload["maxTasks"] as? Int == 8)
        precondition(defaultRules.payload["kickoff"] as? Bool == true)
        precondition(defaultRules.payload["peerReview"] as? Bool == true)
        precondition(defaultRules.payload["askTimeout"] as? Int == 90)
        let boardEvent = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"team_board","tasks":[{"id":"T1","title":"核对","status":"blocked","depends_on":["T0"],"assignee":"reviewer","assignee_name":"评审员","unreachable":true}]}"#.utf8))
        precondition(boardEvent.tasks?.first?.unreachable == true && boardEvent.tasks?.first?.dependsOn == ["T0"])
        let messageEvent = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"team_message","from":"builder","to":"reviewer","from_name":"工程师","to_name":"评审员","text":"请帮忙复核"}"#.utf8))
        precondition(messageEvent.from == engineer.id && messageEvent.to == reviewer.id && messageEvent.fromName == engineer.name)
        precondition(messageEvent.messageKind == nil && messageEvent.replyTo == nil)
        let questionEvent = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"team_message","id":"M1","message_kind":"question","reply_to":null,"from":"builder","to":"reviewer","from_name":"工程师","to_name":"评审员","text":"依据是什么？"}"#.utf8))
        precondition(questionEvent.id == "M1" && questionEvent.messageKind == "question" && questionEvent.replyTo == nil)
        let answerEvent = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"team_message","id":"M2","message_kind":"answer","reply_to":"M1","from":"reviewer","to":"builder","text":"见测试回执"}"#.utf8))
        precondition(answerEvent.messageKind == "answer" && answerEvent.replyTo == "M1")
        let consultEvent = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"team_consult","id":"M1","mode":"live","reply_to":"M1","from":"builder","to":"reviewer","question":"依据是什么？","answer":"见测试回执"}"#.utf8))
        precondition(consultEvent.mode == "live" && consultEvent.replyTo == "M1")
        let failedConsultEvent = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"team_consult","mode":"failed","from":"builder","to":"reviewer","question":"依据是什么？","error":"被咨询会话超过小步数上限"}"#.utf8))
        precondition(failedConsultEvent.mode == "failed" && failedConsultEvent.error?.contains("小步数") == true)
        let phaseEvent = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"team_phase","phase":"review"}"#.utf8))
        precondition(phaseEvent.phase == "review")
        var teamTurn = Turn(question: "团队任务", state: .complete)
        teamTurn.teamPhase = "review"
        teamTurn.teamBoard = [TeamTaskSnapshot(id: "T1", title: "核对", status: "blocked", dependsOn: ["T0"], result: "等待输入", unreachable: true)]
        teamTurn.teamMessages = [
            TeamMessage(id: "M1", from: engineer.id, to: reviewer.id, text: "依据是什么？", fromName: engineer.name, toName: reviewer.name, kind: "question"),
            TeamMessage(id: "M2", from: reviewer.id, to: engineer.id, text: "见任务结果", fromName: reviewer.name, toName: engineer.name, kind: "answer", replyTo: "M1"),
            TeamMessage(from: engineer.id, to: reviewer.id, text: "请帮忙复核", fromName: engineer.name, toName: reviewer.name)
        ]
        teamTurn.teamConsults = [
            TeamConsult(id: "M1", from: reviewer.id, to: engineer.id, question: "依据是什么？", answer: "见任务结果", fromName: reviewer.name, toName: engineer.name, mode: "live", replyTo: "M1"),
            TeamConsult(id: "M3", from: engineer.id, to: reviewer.id, question: "失败问题", answer: "", fromName: engineer.name, toName: reviewer.name, mode: "failed", error: "咨询失败")
        ]
        let teamArchive = Chat(workspace: "/tmp/project", turns: [teamTurn], group: team)
        let restoredTeam = try JSONDecoder().decode(Chat.self, from: JSONEncoder().encode(teamArchive))
        precondition(restoredTeam.turns[0].teamPhase == "review")
        precondition(restoredTeam.turns[0].teamBoard?.first?.unreachable == true)
        precondition(restoredTeam.turns[0].teamMessages?.first?.kind == "question")
        precondition(restoredTeam.turns[0].teamMessages?[1].replyTo == "M1")
        precondition(restoredTeam.turns[0].teamConsults?.first?.answer == "见任务结果")
        precondition(restoredTeam.turns[0].teamConsults?.first?.mode == "live")
        precondition(restoredTeam.turns[0].teamConsults?[1].mode == "failed")
        precondition(restoredTeam.turns[0].teamConsults?[1].error == "咨询失败")
        precondition(restoredTeam.activityMessages.contains { $0["kind"] == "team_phase" && $0["text"] == "互评" })
        precondition(restoredTeam.activityMessages.contains { $0["kind"] == "team_message" })
        precondition(restoredTeam.activityMessages.contains { $0["kind"] == "team_consult" })
        // Message numbers are local to an engine turn. A second M1 must
        // never steal an earlier quote, even across a save and reload.
        var pending = Turn(question: "独立核对", answer: "已汇总", state: .complete)
        let request = TeamMessage(id: "M1", from: engineer.id, to: reviewer.id, text: "17 加 25", kind: "request")
        let mail = TeamMessage(id: "M2", from: reviewer.id, to: engineer.id, text: "42 人", kind: "answer", replyTo: "M1")
        pending.teamMessages = [request]
        precondition(pending.pendingTeamRequests == [request] && pending.deskBlocker != nil)
        var other = mail
        other.from = host.id
        precondition(!other.answers(request))
        pending.teamMessages?.append(mail)
        precondition(pending.pendingTeamRequests.isEmpty && pending.deskBlocker == nil)
        var threaded = Chat(workspace: "/tmp/project", turns: [teamTurn, pending], draft:"保留", group:team)
        threaded.draftReplyID = mail.quoteID
        var replyDraft = try JSONDecoder().decode(Chat.self, from: JSONEncoder().encode(threaded))
        precondition(replyDraft.draftQuote?.text == "42 人" && replyDraft.draftQuote?.memberID == reviewer.id)
        precondition(replyDraft.draft == "保留")
        replyDraft.group?.removeMember(reviewer.id)
        precondition(replyDraft.draftQuote == nil)
        let legacyMessage = try JSONDecoder().decode(TeamMessage.self, from: Data(#"{"id":"M1","from":"builder","to":"reviewer","text":"旧留言","kind":"message"}"#.utf8))
        let unchanged = try JSONEncoder().encode(legacyMessage)
        precondition(legacyMessage.quoteID == nil && !String(decoding: unchanged, as: UTF8.self).contains("quoteID"))
        var observed = Turn(question: "看有没有遗漏", state: .working)
        observed.teamPhase = "execute"
        observed.teamBoard = [TeamTaskSnapshot(id: "T1", title: "起草", assignee: engineer.id, status: "done", result: "初稿")]
        let eventForBoard = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"team_board"}"#.utf8))
        precondition(observed.trackTeamWorkflow(eventForBoard, group: team))
        let lateReply = GroupReply(member: reviewer, text: "还要说明时间", summary: false, phase: "assist", voluntary: true)
        observed.replies = [lateReply]
        let postEvent = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"reply"}"#.utf8))
        precondition(observed.trackTeamWorkflow(postEvent, group: team))
        observed.teamPhase = "summary"
        precondition(observed.trackTeamWorkflow(phaseEvent, group: team))
        let graph = observed.workflow!
        let voice = graph.nodes.first { $0.replyID == lateReply.id }!
        precondition(voice.status == .completed && voice.readOnly)
        precondition(graph.edges.contains { $0.from == "team-task-T1" && $0.to == voice.id })
        precondition(graph.edges.contains { $0.from == voice.id && $0.to.hasPrefix("team-summary-") })
        let privateEvent = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"peer_board","tasks":[{"id":"T1","assignee_name":"文案","creator_name":"主持人","status":"done","title":"拟稿","result":"周六见"},{"id":"T2","title":"核实","status":"pending","depends_on":["T1"],"assignee_name":"复核员"}]}"#.utf8))
        var privateTurn = Turn(question: "帮我分工", answer: "交回", state: .complete)
        privateTurn.teamPhase = "peer"
        privateTurn.teamBoard = privateEvent.tasks
        precondition(privateTurn.teamBoard?[1].dependsOn == ["T1"] && privateTurn.deskBlocker != nil)
        privateTurn.teamBoard?[1].status = "done"
        precondition(privateTurn.deskBlocker == nil)
        let batchChat = Chat(workspace:"/tmp/project", turns:[privateTurn])
        precondition(batchChat.activityMessages.contains { $0["text"]?.hasPrefix("私聊分工") == true })
        let oldRules = try JSONDecoder().decode(TeamRules.self, from: Data(#"{"localOnly":true,"parallelism":1}"#.utf8))
        precondition(oldRules.maxTasks == 8 && oldRules.maxTeamRounds == 6 && oldRules.maxConsults == 6)
        precondition(oldRules.kickoff && oldRules.peerReview && oldRules.askTimeout == 90)
        let oldMessage = try JSONDecoder().decode(TeamMessage.self, from: Data(#"{"from":"builder","to":"reviewer","text":"旧留言"}"#.utf8))
        precondition(oldMessage.kind == "message" && oldMessage.replyTo == nil && !oldMessage.id.isEmpty)
        let oldConsult = try JSONDecoder().decode(TeamConsult.self, from: Data(#"{"from":"builder","to":"reviewer","question":"旧问题","answer":"旧答案"}"#.utf8))
        precondition(oldConsult.mode == "consult" && oldConsult.replyTo == nil && oldConsult.error == nil && !oldConsult.id.isEmpty)
        var legacy = team
        legacy.mode = .discussion
        legacy.adoptSmartDefault()
        precondition(legacy.mode == .smart)
        legacy.mode = .discussion
        legacy.modeChosen = true
        legacy.adoptSmartDefault()
        precondition(legacy.mode == .discussion)
        precondition(team.hasRecipient("＠全体成员 都来") && team.hasRecipient("@everyone 进展"))
        precondition(!team.hasRecipient("foo@everyone.com"))
        let handoff = GroupHandoff(recipient: reviewer.name, task: "核对编号")
        let write = ToolStep(name: "write_file", label: "编号.txt", ok: true, detail: "private-result",
                             speaker: engineer.name)
        let read = ToolStep(name: "read_file", label: "编号.txt", ok: true, detail: "private-result",
                            speaker: reviewer.name)
        let turn = Turn(question: "整理编号", steps: [write, read], state: .complete, replies: [
            GroupReply(member: engineer, text: "已写入", summary: false, handoff: handoff, completedSteps: 1),
            GroupReply(member: reviewer, text: "已核对", summary: false, completedSteps: 2),
            GroupReply(member: host, text: "已交付", summary: true, completedSteps: 2),
        ])
        var chat = Chat(workspace: "/tmp/project", turns: [turn], group: team)
        chat.draftReplyID = turn.replies![1].id
        let quote = chat.draftQuote!
        precondition(quote.memberID == reviewer.id && quote.text == "已核对")
        let roundtripQuote = try JSONDecoder().decode(Chat.self, from: JSONEncoder().encode(chat))
        precondition(roundtripQuote.draftQuote?.replyID == quote.replyID)
        chat.group?.members.removeLast()
        precondition(chat.draftQuote == nil)
        chat.group = team
        chat.draftReplyID = nil
        let expected = ["user", "tool", "reply", "handoff", "tool", "reply", "summary"]
        let messages = chat.activityMessages
        precondition(messages.compactMap { $0["kind"] } == expected)
        precondition(messages[4]["speaker"] == reviewer.name)
        precondition(!messages.contains { ($0["text"] ?? "").contains("private-result") })
        let saved = try JSONEncoder().encode(chat)
        chat = try JSONDecoder().decode(Chat.self, from: saved)
        precondition(chat.activityMessages == messages)

        var live = chat
        live.turns[0].ownerID = engineer.id
        live.pinnedReplyID = turn.replies!.last!.id
        live.turns[0].notes = [GroupNote(text: "优先核对", afterReplies: 1, completedSteps: 1, accepted: true),
                               GroupNote(text: "尚未接收", afterReplies: 2, completedSteps: 2)]
        let restored = try JSONDecoder().decode(Chat.self, from: JSONEncoder().encode(live))
        precondition(restored.pinnedReply?.summary == true)
        precondition(restored.turns[0].groupHistory.last?["owner"] as? String == engineer.id)
        precondition(restored.turns[0].groupHistory.compactMap { $0["speaker"] as? String } ==
                     ["用户", engineer.name, "用户", reviewer.name, host.name])
        precondition(restored.activityMessages[4]["text"] == "优先核对")
        precondition(!restored.activityMessages.contains { $0["text"] == "尚未接收" })
        let fork = restored.branch(through: turn.replies![0].id)!
        precondition(fork.id != live.id && fork.group?.workspaceTools == false && fork.draft.isEmpty)
        precondition(fork.turns.last?.replies?.count == 1 && fork.turns.last?.steps.count == 1)
        precondition(fork.turns.last?.notes?.isEmpty != false && fork.pinnedReply == nil)
        precondition(fork.turns.last?.replies?.first?.handoff == nil)
        precondition(restored.turns.last?.replies?.count == 3 && restored.turns.last?.steps.count == 2)
        precondition(GroupCommand(" 等一下！") == .pause && GroupCommand("继续") == .resume)
        precondition(GroupCommand("@工程师 继续") == .steer && GroupCommand("给我结论") == .summary)
        precondition(GroupCommand("先不要写代码") == .steer)

        // Legacy turns have named tools but no recorded boundary.
        chat.turns[0].replies = turn.replies?.map {
            var old = $0
            old.completedSteps = nil
            return old
        }
        precondition(chat.activityMessages == messages)
        chat.turns[0].replies = Array(turn.replies!.prefix(1))
        precondition(chat.activityMessages.last?["speaker"] == reviewer.name)

        let many = (1...30).map { Turn(question: "问题\($0)", answer: "完成", state: .complete) }
        let direct = Chat(workspace: "/tmp/project", turns: many)
        precondition(direct.activityMessages.count == 48 && direct.activityMessages.first?["text"] == "问题7")
        let another = Chat(workspace: "/tmp/another", group: team)
        let privateChat = Chat(workspace: chat.workspace, contact: chat.memberContacts[1])
        let directory = PrivateRecipient.remoteDirectory(chats: [chat, another, privateChat], current: chat)
        let engineers = directory.filter { $0["name"] == engineer.name }
        precondition(engineers.count == 2 && engineers[0]["source"] != engineers[1]["source"])
        precondition(engineers[0]["chat"] == privateChat.id.uuidString && engineers[1]["chat"] == nil)
        precondition(engineers[1]["id"] == another.memberContacts[1].remoteID)
        precondition(!directory.flatMap(\.values).contains("/tmp/project"))
        let post = Turn(question: "", state: .complete, replies: [
            GroupReply(member: host, text: "你好", summary: false)
        ], isMemberPost: true)
        let publicMessages = Chat(workspace: "/tmp", turns: [post], group: team).activityMessages
        precondition(publicMessages == [["kind": "reply", "speaker": "主持人", "text": "你好"]])
        var configured = team
        configured.members[0].settings = AgentSettings(model: "local", temperature: 0.3, maxTokens: 1024,
                                                        prompt: "私有角色要求", tools: .readOnly)
        let configuredChat = Chat(workspace: "/tmp", group: configured)
        let roundtrip = try JSONDecoder().decode(Chat.self, from: JSONEncoder().encode(configuredChat))
        precondition(roundtrip.memberContacts[0].member.settings == configured.members[0].settings)
        precondition(roundtrip.memberContacts[1].member.settings == nil)
        precondition(configured.members[0].publicIdentity.settings == nil)
        let roster = configured.payload["members"] as! [[String: Any]]
        precondition((roster[0]["settings"] as? [String: Any])?["maxTokens"] as? Int == 1024)
        precondition(roster[1]["settings"] == nil)
        precondition(AgentSettings(temperature: 3).validation != nil && AgentSettings().validation == nil)
        var journalChat = Chat(workspace: "/tmp/project", turns: [turn], group: team)
        var book = Notebook()
        book.items = [
            TeamEntry(text: "群目标"),
            TeamEntry(text: "工程专用", memberID: engineer.id),
            TeamEntry(text: "待核对", kind: .task, memberID: reviewer.id),
            TeamEntry(text: "已完成的任务", kind: .task, status: .done)
        ]
        book.projectPath = journalChat.projectKey
        book.grants = [reviewer.id]
        book.useDecisions = true
        journalChat.notebook = book
        let project = [TeamEntry(text: "项目要求")]
        let context = journalChat.context(project: project)
        precondition(context.shared.contains { $0.contains("群目标") })
        precondition(context.shared.contains { $0.contains("待核对") })
        precondition(context.shared.contains { $0.contains("已交付") })
        precondition(!context.shared.contains { $0.contains("工程专用") || $0.contains("已完成的任务") || $0.contains("项目要求") })
        precondition(context.personal[engineer.id]!.joined().contains("工程专用"))
        precondition(!context.personal[engineer.id]!.joined().contains("项目要求"))
        precondition(context.personal[reviewer.id]!.joined().contains("项目要求"))
        journalChat.workspace = "/tmp/different"
        precondition(!journalChat.context(project: project).personal.values.flatMap { $0 }.joined().contains("项目要求"))
        journalChat.notebook?.enabled = false
        precondition(journalChat.context(project: project).shared.isEmpty && journalChat.context(project: project).personal.isEmpty)
        journalChat.notebook?.cutAfter = turn.id
        precondition(journalChat.contextTurns.isEmpty && journalChat.turns.count == 1)
        let restoredJournal = try JSONDecoder().decode(Chat.self, from: JSONEncoder().encode(journalChat))
        precondition(restoredJournal.notebook?.items.count == 4 && restoredJournal.decisions.count == 1)
        precondition(restoredJournal.branch(through: turn.replies![0].id)?.notebook == nil)
        let privateDirectory = PrivateRecipient.quickDirectory(chats: [chat, another, privateChat], current: chat)
        precondition(privateDirectory.first?.contact?.groupID == chat.id)
        precondition(privateDirectory.first?.savedID == privateChat.id)
        var profileTeam = configured
        profileTeam.workspaceTools = true
        profileTeam.rules = TeamRules(localOnly: true)
        let copy = TeamTemplate(name: "测试组", group: profileTeam).instantiate()
        precondition(copy.members[0].settings == configured.members[0].settings && copy.workspaceTools == false && copy.rules?.localOnly == true)
        precondition(copy.firstExecutor?.id == profileTeam.firstExecutor?.id)
        precondition(AgentSettings(effort: "high").payload["effort"] as? String == "high")
        let defaultBase = AgentSettings(model: "gpt-x", temperature: 0.6, maxTokens: 8192, provider: .codex, effort: "high")
        let inheritedAll = AgentSettings().resolved(using: defaultBase)
        precondition(inheritedAll.source == .codex && inheritedAll.model == "gpt-x" && inheritedAll.effort == "high")
        precondition(inheritedAll.temperature == 0.6 && inheritedAll.maxTokens == 8192)
        let memberOverride = AgentSettings(temperature: 0.2, prompt: "只复核", tools: .readOnly, effort: "low").resolved(using: defaultBase)
        precondition(memberOverride.source == .codex && memberOverride.model == "gpt-x" && memberOverride.effort == "low")
        precondition(memberOverride.prompt == "只复核" && memberOverride.tools == .readOnly && memberOverride.temperature == 0.2)
        precondition(GroupHandoff(recipient: "工程师", task: "修缺陷", phase: "revision").title == "退回工程师修正")
        var usage = ModelUsage()
        usage.record(input: 100, output: 20)
        usage.record(input: nil, output: nil)
        precondition(usage.total == 120 && usage.calls == 2 && usage.json["partial"] as? Bool == true)
        let screen = CGRect(x: -900, y: 28, width: 900, height: 590)
        for edge in HUDPlacement.allCases {
            for size in [CGSize(width: 224, height: 40), CGSize(width: 352, height: 390)] {
                let frame = edge.frame(size: size, in: screen)
                precondition(screen.contains(frame) && frame.size == size)
            }
        }
        precondition(HUDMode.automatic.isVisible(running: true, recent: false))
        precondition(!HUDMode.automatic.isVisible(running: false, recent: false))
        precondition(HUDMode.always.isVisible(running: false, recent: false))
        precondition(!HUDMode.hidden.isVisible(running: true, recent: true))
        precondition(StudioSection.allCases.map(\.rawValue) == ["对话", "Agent", "多任务", "定制", "监控"])
        precondition(StudioSection.orchestration.helpText.contains("⌘5"))
        for symbol in [StudioSection.orchestration.symbol, "rectangle.badge.plus", "rectangle.split.2x1"] {
            precondition(NSImage(systemSymbolName:symbol, accessibilityDescription:nil) != nil, "Missing " + symbol)
        }
        precondition(InspectorSnap.collapsed.width == 0 && InspectorSnap.compact.width == 336 && InspectorSnap.expanded.width == 432)
        let rulePayload = Data(##"{"id":"workspace:rule:agents","kind":"rule","name":"AGENTS","source":"/tmp/p/AGENTS.md","enabled":true,"active":true,"parentEnabled":true,"editable":true,"bundled":false,"tools":[],"components":[],"detail":"规范","body":"# 规范","scope":"workspace","priority":1,"trigger":"always_on","disclosure":"always_on"}"##.utf8)
        let decodedRule = try JSONDecoder().decode(ExtensionEntry.self, from: rulePayload)
        precondition(decodedRule.kind == .rule && decodedRule.scopeLabel == "P1 工作区" && decodedRule.disclosureLabel == "常驻注入")
        let globPayload = Data(##"{"id":"ws:rule:glob","kind":"rule","name":"swift-ui","source":"/tmp/p/s.md","enabled":true,"active":true,"parentEnabled":true,"editable":true,"bundled":false,"tools":[],"components":[],"scope":"workspace","priority":1,"trigger":"glob","disclosure":"glob","globs":["desktop/*.swift"]}"##.utf8)
        let decodedGlob = try JSONDecoder().decode(ExtensionEntry.self, from: globPayload)
        precondition(decodedGlob.disclosureLabel == "路径匹配" && decodedGlob.globs == ["desktop/*.swift"])
        precondition(ModelSource.compatible.cloud && AgentSettings(model: "deepseek-chat", provider: .compatible).cloudLabel == "兼容 API · deepseek-chat")
        try checkSessionLifecycleAndRouting()
        print("Activity snapshot, legacy archive, handoff order and usage checks passed")
    }
    static func checkChatGroupActions() throws {
        let profile = PersonalAgent(name: "排期师", role: "安排日程")
        let origin = Chat(workspace: "/tmp/work", contact: profile.contact)
        let existing = Chat(workspace: origin.workspace, group: .standard)
        let other = Chat(workspace: "/tmp/other", group: .standard)
        let directory = ChatGroupDirectory(origin: origin, chats: [origin, existing, other], agents: [profile])
        let six = (1...7).map { PersonalAgent(name: "伙伴\($0)", role: "复核\($0)") }
        let full = ChatGroupDirectory(origin: origin, chats: [existing], agents: six)
        let complete = try full.plan(ChatGroupCommand(kind: .create, group: "协作", members: six.prefix(6).map(\.name)), speaker: nil)
        precondition(complete.group.members.count == 6 && complete.group.validation == nil)
        precondition(complete.group.joinIssue(six[6]) == "群已满")
        precondition((try? full.plan(ChatGroupCommand(kind: .create, group: "协作", members: six.map(\.name)), speaker: nil)) == nil)
        var permissions = MemberAccess()
        precondition(permissions.blocked("delegate_tasks", policy: .readOnly) == nil)
        permissions.denied = ["ask_agent"]
        precondition(permissions.blocked("delegate_tasks", policy: .inherit) != nil)
        precondition(directory.groups.map(\.id) == [existing.id])
        let create = try directory.plan(ChatGroupCommand(kind: .create, group: "晨会", members: ["工程师", "排期师"], message: "九点见"), speaker: nil)
        precondition(create.group.mode == .smart && create.group.members.last?.agentID == profile.id && create.message == "九点见")
        let invite = ChatGroupCommand(kind: .invite, group: existing.id.uuidString, members: ["排期师"])
        let plan = try directory.plan(invite, speaker: nil)
        precondition(plan.group.members.count == 4 && existing.group?.members.count == 3)
        let post = try directory.plan(ChatGroupCommand(kind: .post, group: existing.id.uuidString, message: "测试"), speaker: nil)
        precondition(post.writer.name == profile.name && post.target == existing.id)
        let twin = Chat(workspace: origin.workspace, group: .standard)
        let dup = ChatGroupDirectory(origin: origin, chats: [existing, twin], agents: [])
        precondition((try? dup.plan(ChatGroupCommand(kind: .post, group: "协作小组", message: "测试"), speaker: nil)) == nil)
        precondition((try? directory.plan(ChatGroupCommand(kind: .post, group: other.id.uuidString, message: "测试"), speaker: nil)) == nil)
        precondition((try? directory.plan(ChatGroupCommand(kind: .invite, group: existing.id.uuidString, members: ["主持人"]), speaker: nil)) == nil)
    }

    @MainActor static func checkHermesLearningSearchAndRPC() async throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("hermes-\(UUID())").resolvingSymlinksInPath()
        let project = root.appendingPathComponent("project"), support = root.appendingPathComponent("support")
        let skill = support.appendingPathComponent("skills/rpc-demo/SKILL.md")
        let soul = support.appendingPathComponent("memories/SOUL.md")
        defer { try? fm.removeItem(at: root) }
        for directory in [project, skill.deletingLastPathComponent(), soul.deletingLastPathComponent()] {
            try fm.createDirectory(at: directory, withIntermediateDirectories: true)
        }
        try "---\nname: rpc-demo\ndescription: SKILL_SUMMARY\n---\nSKILL_DETAILS".write(
            to: skill, atomically: true, encoding: .utf8)
        try "SOUL_TEST_BODY".write(to: soul, atomically: true, encoding: .utf8)
        let bridge = URL(fileURLWithPath: ProcessInfo.processInfo.environment["DESKTOP_TEST_ENGINE"] ??
            URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("desktop/bridge.py").path)
        func entries(_ action: [String: Any] = ["action": "list"]) async throws -> [ExtensionEntry] {
            var request = action
            request["op"] = "extensions"
            request["workspace"] = project.path
            let event = try await Engine(script: bridge, supportDirectory: support).once(request, expecting: "extensions")
            guard let rows = event.entries else { throw CheckpointIssue("未收到扩展列表") }
            return rows
        }
        let skillKey = "global:skill:rpc-demo", ruleKey = "global:rule:SOUL.md"
        let expected: [(String, ExtensionKind, URL)] = [(skillKey, .skill, skill), (ruleKey, .rule, soul)]
        let found = try await entries()
        for (key, kind, source) in expected {
            let matches = found.filter { $0.id == key }
            guard matches.count == 1, let entry = matches.first else { throw CheckpointIssue("未唯一识别 " + key) }
            precondition(entry.kind == kind && entry.issue == nil)
            precondition(URL(fileURLWithPath: entry.source).resolvingSymlinksInPath() == source.resolvingSymlinksInPath())
            precondition(entry.autoDiscovered == true && entry.scope == "global" && entry.priority == 2)
            precondition(entry.enabled && entry.active)
            precondition(entry.scopeLabel == "P2 全局")
            if kind == .skill { precondition(entry.body == "SKILL_DETAILS") }
            if kind == .rule { precondition(entry.editable && entry.disclosureLabel == "会话快照") }
        }
        let savedRule = try await entries(["action": "saveRule", "id": ruleKey, "body": "SOUL_TEST_BODY 修订"])
        precondition(savedRule.contains { $0.id == ruleKey && $0.body == "SOUL_TEST_BODY 修订" })
        for enabled in [false, true] {
            for (key, _, _) in expected {
                let changed = try await entries(["action": "toggle", "id": key, "enabled": enabled])
                precondition(changed.contains { $0.id == key && $0.enabled == enabled && $0.active == enabled })
            }
            let reopened = try await entries()
            for (key, _, _) in expected {
                precondition(reopened.contains { $0.id == key && $0.enabled == enabled && $0.active == enabled })
            }
        }

        func conversation(_ marker: String) -> Chat {
            Chat(workspace: project.path, turns: [Turn(question: "hermesneedle " + marker, answer: "收到", state: .complete)])
        }
        let current = conversation("CURRENT_CHAT")
        var ordinary = conversation("PUBLIC_MATCH")
        ordinary.draft = "hermesneedle UNSENT_DRAFT"
        var restricted = conversation("PRIVATE_MATCH")
        restricted.directLocalOnly = true
        let archive = support.appendingPathComponent("conversations.json")
        try JSONEncoder().encode(Archive(selected: current.id, chats: [current, ordinary, restricted])).write(to: archive)

        // Only the model is synthetic. Inspect the actual tool messages received over HTTP.
        let model = #"""
        import json, signal
        from http.server import BaseHTTPRequestHandler, HTTPServer

        def call(key, name, **args):
            return {"id":key, "type":"function", "function":{"name":name, "arguments":json.dumps(args)}}

        def respond(request):
            messages = request["messages"]
            cloud = any(m["role"] == "user" and m["content"] == "CLOUD_RECALL" for m in messages)
            tools = {t["function"]["name"] for t in request["tools"]}
            assert "session_search" in tools
            assert "UNSENT_DRAFT" not in json.dumps(request)
            if cloud:
                assert "PRIVATE_MATCH" not in json.dumps(request)
            else:
                system = messages[0]["content"]
                assert system.count("SOUL_TEST_BODY") == 1
                assert "SKILL_SUMMARY" in system and "SKILL_DETAILS" not in system
                assert "execute_code" in tools
            receipts = {m["tool_call_id"]:json.loads(m["content"]) for m in messages if m["role"] == "tool"}
            if not receipts:
                calls = [call("lookup", "session_search", query="hermesneedle")]
                if not cloud:
                    code = "tools.write_file(path='rpc.txt', content='receipt')\nprint('RPC_OK')"
                    calls.append(call("rpc", "execute_code", code=code))
                return {"content":None, "tool_calls":calls}
            result = receipts["lookup"]
            assert result["ok"] and result["mode"] == "DISCOVERY"
            snippets = [row["snippet"] for row in result["results"]]
            assert len(snippets) == (1 if cloud else 2) and any("PUBLIC_MATCH" in text for text in snippets)
            assert "CURRENT_CHAT" not in json.dumps(result)
            if cloud:
                return {"content":"filtered"}
            assert any("PRIVATE_MATCH" in text for text in snippets)
            assert receipts["rpc"]["ok"] and receipts["rpc"]["stdout"].strip() == "RPC_OK"
            return {"content":"已写入 rpc.txt。"}

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args): pass
            def send_json(self, data):
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps(data).encode())
            def do_GET(self):
                self.send_json({"data":[{"id":"qwen-hermes-fixture"}]})
            def do_POST(self):
                reply = respond(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
                self.send_json({"choices":[{"message":{"role":"assistant", **reply}}]})

        signal.alarm(60)
        with HTTPServer(("127.0.0.1", 0), Handler) as server:
            print(server.server_port, flush=True)
            server.serve_forever()
        """#
        let pipe = Pipe(), server = Process()
        server.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        server.arguments = ["-I", "-B", "-u", "-c", model]
        server.standardOutput = pipe
        try server.run()
        defer { if server.isRunning { server.terminate(); server.waitUntilExit() } }
        let address = String(decoding: pipe.fileHandleForReading.availableData, as: UTF8.self)
        guard let port = UInt16(address.trimmingCharacters(in: .whitespacesAndNewlines)), port != 0 else {
            throw CheckpointIssue("未启动 Hermes 回环模型")
        }
        let endpoint = "http://127.0.0.1:\(port)/v1"
        // Exercise the cloud disclosure policy without any provider credentials or external requests.
        let cloud = try await Engine(script: bridge, supportDirectory: support).once([
            "op": "run", "workspace": project.path, "chatID": current.id.uuidString, "allowCloud": true,
            "localUrl": endpoint, "prompt": "CLOUD_RECALL"
        ], expecting: "answer")
        precondition(cloud.text == "filtered")

        let store = Workspace(supportDirectory: support, engineScript: bridge, initialLocalEndpoint: endpoint)
        defer { store.shutdown() }
        func wait(_ ready: () -> Bool) async throws {
            let end = Date().addingTimeInterval(15)
            while !ready() {
                if Date() >= end { throw CheckpointIssue("等待 Hermes 回环测试超时") }
                try await Task.sleep(for: .milliseconds(20))
            }
        }
        store.connect()
        try await wait { store.connection == .ready }
        store.updateDraft("搜索历史并写入 rpc.txt")
        store.send()
        try await wait { !store.busyHere }
        let turn = store.chat.turns.last!
        precondition(turn.state == .complete && turn.answer == "已写入 rpc.txt。", turn.answer)
        for name in ["session_search", "write_file", "execute_code"] {
            precondition(turn.steps.filter { $0.name == name && $0.ok }.count == 1, name)
            precondition(toolTitles[name] != nil, name)
        }
        let output = project.appendingPathComponent("rpc.txt")
        precondition((try? Data(contentsOf: output)) == Data("receipt".utf8))
        precondition(turn.checkpoint?.id == turn.id.uuidString)
        precondition(turn.checkpoint?.files == [CheckpointFile(path: "rpc.txt", action: "created", bytes: 7)])
        let saved = try JSONDecoder().decode(Archive.self, from: Data(contentsOf: archive))
        let persisted = saved.chats.first(where: { $0.id == current.id })?.turns.last
        precondition(persisted?.steps.map(\.name) == turn.steps.map(\.name) && persisted?.checkpoint == turn.checkpoint)
        precondition(saved.chats.first(where: { $0.id == ordinary.id })?.draft == ordinary.draft)
        try await store.restoreCheckpoint(chatID: current.id, turnID: turn.id)
        precondition(!fm.fileExists(atPath: output.path) && store.chat.turns.last?.checkpoint?.restoredAt != nil)
        print("PASS Hermes global skills and SOUL, local and cloud history filtering, RPC receipts and checkpoint restore")
    }

    @MainActor static func checkCheckpointsAndDeliveryGates() async throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let project = root.appendingPathComponent("项目")
        let support = root.appendingPathComponent("隔离存档")
        try fm.createDirectory(at: project, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }
        let decoder = JSONDecoder(), encoder = JSONEncoder()
        let id = UUID(), turnID = UUID()
        let old = """
        {"id":"\(id)","workspace":"/tmp","draft":"保留旧草稿","turns":[
         {"id":"\(turnID)","question":"旧请求","answer":"旧回复","state":"complete","steps":[]}]}
        """
        let legacy = try decoder.decode(Chat.self, from: Data(old.utf8))
        precondition(legacy.draft == "保留旧草稿" && legacy.verificationGate == nil)
        precondition(legacy.turns[0].checkpoint == nil && legacy.turns[0].deliveryReport == nil)
        let event = try decoder.decode(EngineEvent.self, from: Data(#"""
        {"kind":"delivery","report":{"status":"repaired","command":"pytest -q","exitCode":0,
        "durationMs":420,"repairAttempts":1,"changedFiles":[{"path":"foo.py","action":"modified"}],
        "diffSummary":"+28 -6","outputExcerpt":"1 passed","reviewerVerdict":"复核通过"}}
        """#.utf8))
        let report = event.report!
        let decoded = try decoder.decode(DeliveryReport.self, from: encoder.encode(report))
        precondition(decoded == report && decoded.changedFiles[0].bytes == nil && decoded.reviewerVerdict == "复核通过")
        precondition(decoded.activitySummary.contains("返工 1 次"))
        var fileCheck = report
        fileCheck.status = "verified_files"
        fileCheck.exitCode = nil
        precondition(fileCheck.activitySummary.contains("未运行测试") && !fileCheck.activitySummary.contains("测试全绿"))
        fileCheck.status = "failed"
        precondition(fileCheck.activitySummary.contains("验收未通过"))

        let existing = project.appendingPathComponent("value.py")
        let created = project.appendingPathComponent("note.txt")
        let original = Data("value = 0\r\n".utf8)
        try original.write(to: existing)
        try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: existing.path)
        let suite = """
        import unittest
        from value import value
        class ValueTests(unittest.TestCase):
            def test_value(self): self.assertEqual(value, 42)
        """
        try suite.write(to: project.appendingPathComponent("test_value.py"), atomically: true, encoding: .utf8)
        // Only replace inference. Run the real bridge, tools, gate and disk storage
        // in the Engine child process with the test's isolated support directory.
        let worker = root.appendingPathComponent("worker.py")
        let script = #"""
        import json, os, sys
        sys.path.insert(0, os.getcwd())
        from desktop import bridge
        class Fixture:
            model, models = "fixture", ["fixture"]
            def chat(self, messages, schemas):
                if messages[-1]["role"] == "tool":
                    return {"content": "更新了 value.py。"}
                return {"tool_calls": [
                    {"function":{"name":"edit_file","arguments":{"path":"value.py","old":"= 0","new":"= 42"}}},
                    {"function":{"name":"write_file","arguments":{"path":"note.txt","content":"new"}}}
                ]}
        bridge.LocalModel = lambda **kwargs: Fixture()
        lines = bridge.input_lines()
        req = json.loads(next(lines))
        if req["op"] == "run":
            assert req["verificationGate"] == {"enabled": True, "autoRepair": True, "command": ""}
            assert req["checkpointID"]
        bridge.run_request(req, inbox=lines)
        """#
        try script.write(to: worker, atomically: true, encoding: .utf8)
        func waitFor(_ condition: () -> Bool) async throws {
            let deadline = Date().addingTimeInterval(15)
            while !condition(), Date() < deadline { try await Task.sleep(nanoseconds: 20_000_000) }
            precondition(condition(), "Checkpoint worker timed out")
        }
        let store = Workspace(supportDirectory: support, engineScript: worker)
        store.connect()
        try await waitFor { store.connection == .ready }
        let groupID = store.selected
        let config = VerificationGateConfig(enabled: true)
        store.setVerificationGate(config, for: groupID)
        store.openPrivateChat(workspace: project.path)
        precondition(store.chat.verificationGate == nil)
        let chatID = store.selected
        store.setVerificationGate(config, for: chatID)
        store.updateDraft("更新文件")
        store.send()
        let key = store.chat.turns.last!.id
        precondition(!store.canRestoreCheckpoint(chatID: chatID, turnID: key))
        try await waitFor { !store.isRunning(chatID) }
        let turn = store.chat.turns.last!
        precondition(turn.state == .complete && turn.checkpoint?.id == key.uuidString, turn.answer)
        let cp = turn.checkpoint!
        let roundtrip = try decoder.decode(TurnCheckpoint.self, from: encoder.encode(cp))
        precondition(cp == roundtrip && cp.files.map(\.action) == ["modified", "created"])
        precondition(cp.files.last?.bytes == 3 && cp.restoredAt == nil)
        precondition(turn.deliveryReport?.changedFiles == cp.files && turn.deliveryReport?.status == "passed")
        precondition(turn.deliveryReport?.outputExcerpt.contains("Ran 1 test") == true)
        let messages = store.chat.activityMessages
        precondition(messages.last?["text"] == "交付验收通过 · 改动 2 个文件 · 测试全绿")
        precondition(!messages.contains { ($0["text"] ?? "").contains("Ran 1 test") })
        precondition(!messages.contains { ($0["text"] ?? "").contains("unittest discover") })
        let markdown = store.markdownTranscript(for: chatID)
        for expected in ["交付验收报告", "验收通过", "新建 1 · 修改 1", "退出码 0", "unittest discover", "Ran 1 test", "检查点", "note.txt", "value.py"] {
            precondition(markdown.contains(expected), expected)
        }
        let bridge = URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("desktop/bridge.py")
        let reloaded = Workspace(supportDirectory: support, engineScript: bridge)
        precondition(reloaded.chat.verificationGate == config && reloaded.chat.turns.last?.deliveryReport == turn.deliveryReport)
        precondition(reloaded.chats.first { $0.id == groupID }?.verificationGate == config)
        // The restore worker runs with no inference endpoint. A different path
        // list must be rejected before replacing even one file.
        var bad = cp
        bad.files.removeLast()
        do {
            try await Engine(script: bridge, supportDirectory: support).restore(bad, workspace: project.path, link: nil)
            preconditionFailure("A stale receipt was accepted")
        } catch is CheckpointIssue {}
        precondition(fm.fileExists(atPath: created.path) && (try? Data(contentsOf: existing)) == Data("value = 42\r\n".utf8))
        try Data("external edit".utf8).write(to: existing)
        try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: existing.path)
        do {
            try await reloaded.restoreCheckpoint(chatID: chatID, turnID: key)
            preconditionFailure("Manual edits should block whole-turn restore")
        } catch is CheckpointIssue {}
        precondition((try? Data(contentsOf: existing)) == Data("external edit".utf8))
        let preview = try await Engine(script: bridge, supportDirectory: support).localReply(
            ["op":"reviewChange","id":cp.id,"workspace":project.path,"path":cp.files[0].path], as: ChangePreview.self)
        precondition(preview.changed)
        try await reloaded.restoreCheckpoint(chatID: chatID, turnID: key, file: preview.path, confirmation: preview.confirmation)
        precondition(fm.fileExists(atPath: created.path))
        try await reloaded.restoreCheckpoint(chatID: chatID, turnID: key)
        let mode = try fm.attributesOfItem(atPath: existing.path)[.posixPermissions] as? Int
        precondition(mode == 0o755 && (try? Data(contentsOf: existing)) == original)
        precondition(!fm.fileExists(atPath: created.path))
        let finalStore = Workspace(supportDirectory: support)
        precondition(!finalStore.canRestoreCheckpoint(chatID: chatID, turnID: key))
        precondition(finalStore.chat.turns.last?.checkpoint?.restoredAt != nil)
        precondition(finalStore.chat.activityMessages.last?["text"] == "已回滚至提问前状态")
        precondition(finalStore.markdownTranscript(for: chatID).contains("已回滚至提问前状态"))
        finalStore.branchDirect(through: key)
        precondition(finalStore.chat.turns.last?.checkpoint == nil && finalStore.chat.verificationGate == nil)
        print("Checkpoint, live bridge restore, delivery gate, activity and Markdown checks passed")
    }

    @MainActor static func checkCommandPolicy() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = Workspace(supportDirectory: folder)
        precondition(store.commandPolicy == .smart)
        store.updateDraft("保留旧会话的草稿")
        for mode in [CommandPolicyMode.workspace, .strict, .smart] {
            store.setCommandPolicy(mode)
            precondition(Workspace(supportDirectory: folder).commandPolicy == mode)
        }
        let archive = folder.appendingPathComponent("conversations.json")
        var legacy = try JSONSerialization.jsonObject(with: Data(contentsOf: archive)) as! [String: Any]
        legacy.removeValue(forKey: "commandPolicy")
        try JSONSerialization.data(withJSONObject: legacy).write(to: archive)
        let migrated = Workspace(supportDirectory: folder)
        precondition(migrated.commandPolicy == .smart && migrated.selected == store.selected)
        precondition(migrated.chat.draft == "保留旧会话的草稿" && migrated.storageError.isEmpty)

        let resolved = realpath(folder.path, nil)!
        defer { free(resolved) }
        let key = String(cString: resolved)
        let rules: [String: Any] = ["version": 1, "workspaces": [key: [["pytest"], ["npm", "test"]], "/other": [["pytest"]]]]
        let file = folder.appendingPathComponent("command_rules.json")
        try JSONSerialization.data(withJSONObject: rules).write(to: file)
        precondition(store.trustedPrefixes(for: folder.path) == [["pytest"], ["npm", "test"]])
        let alias = folder.appendingPathComponent("alias")
        try FileManager.default.createSymbolicLink(at: alias, withDestinationURL: folder)
        store.addTrustedPrefix(["npm", "run", "check docs"], for: alias.path)
        store.addTrustedPrefix(["npm", "run", "check docs"], for: key)
        store.removeTrustedPrefix(["pytest"], for: key)
        let restored = Workspace(supportDirectory: folder)
        precondition(restored.trustedPrefixes(for: key) == [["npm", "test"], ["npm", "run", "check docs"]])
        let attrs = try FileManager.default.attributesOfItem(atPath: file.path)
        precondition(attrs[.posixPermissions] as? Int == 0o600)
        store.clearTrustedPrefixes(for: alias.path)
        precondition(restored.trustedPrefixes(for: key).isEmpty && restored.trustedPrefixes(for: "/other") == [["pytest"]])
        let event = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"approval","prefix":["npm","test"]}"#.utf8))
        let pending = Approval(id: "a", command: "npm test", speaker: "", question: "", isMCP: false, commandPrefix: event.prefix)
        precondition(pending.commandPrefix == ["npm", "test"] && pending.prefixDisplay == "npm test")
        let unsafe = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"approval","name":"command"}"#.utf8))
        precondition(unsafe.prefix == nil)
        let empty = try JSONDecoder().decode(EngineEvent.self, from: Data(#"{"kind":"approval","prefix":[]}"#.utf8))
        precondition(empty.prefix == nil)
    }

    @MainActor static func checkFolderAttachmentsAndContextCompaction() async throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString).resolvingSymlinksInPath()
        let support = root.appendingPathComponent("state"), project = root.appendingPathComponent("project")
        let folder = root.appendingPathComponent("参考资料"), file = project.appendingPathComponent("说明.txt")
        for dir in [support, project, folder] { try fm.createDirectory(at: dir, withIntermediateDirectories: true) }
        defer { try? fm.removeItem(at: root) }
        try "原文件".write(to: file, atomically: true, encoding: .utf8)
        try "目录资料".write(to: folder.appendingPathComponent("README.md"), atomically: true, encoding: .utf8)
        let legacy = try JSONDecoder().decode(ComposerAttachment.self, from: Data(
            #"{"id":"B4DF1ED8-740D-487A-8AC8-75D804B3877A","path":"旧文件","userSelected":true}"#.utf8))
        precondition(legacy.isDirectory == nil && legacy.expandFoldersForTable == nil)
        let old = (1...6).map { Turn(question: "题\($0)", answer: "答\($0)" + String(repeating: "详细内容", count: 100), state: .complete) }
        let direct = Chat(workspace: project.path, turns: old)
        let team = GroupDefinition.standard
        let group = Chat(workspace: project.path, turns: (1...2).map {
            Turn(question: "群问题\($0)", state: .complete, replies: [
                GroupReply(member: team.members[0], text: "群结论\($0)", summary: true)])
        }, group: team)
        let archive = Archive(selected: direct.id, chats: [direct, group])
        try JSONEncoder().encode(archive).write(to: support.appendingPathComponent("conversations.json"))
        let worker = root.appendingPathComponent("worker.py")
        let script = """
        import json, sys, os
        req = json.loads(input())
        def emit(kind, **kwargs):
            print(json.dumps(dict(kind=kind, **kwargs)), flush=True)
        if req["op"] == "check":
            emit("model", text="fixture")
        elif req["op"] == "materials":
            mode = "expanded" if req.get("expandFoldersForTable") else "outline"
            emit("materials", materials=[dict(id=i, name=os.path.basename(a["path"]), state="ready",
                notes=[], length=8, included=8, digest=mode) for i, a in enumerate(req["attachments"], 1)])
        elif "group" in req:
            rows = req["groupHistory"]
            assert len(rows) == 3 and "[CONTEXT COMPACTION]" in rows[0]["text"]
            assert "群结论1" in rows[0]["text"] and rows[-1]["text"] == "群结论2"
            emit("done")
        else:
            rows = req["history"]
            assert req["prompt"] == "继续" and len(rows) == 6
            assert [r["role"] for r in rows] == ["user", "assistant"] * 3
            assert "[CONTEXT COMPACTION]" in rows[0]["content"]
            assert "答1" in rows[1]["content"] and len(rows[1]["content"]) < 1200
            assert rows[2]["content"] == "题5" and rows[-1]["content"].startswith("答6")
            assert req.get("expandFoldersForTable") and req["attachments"][0]["isDirectory"]
            assert req["attachments"][0]["digest"] == "expanded"
            emit("answer", text="verified")
        """
        try script.write(to: worker, atomically: true, encoding: .utf8)
        func waitFor(_ condition: () -> Bool) async throws {
            let deadline = Date().addingTimeInterval(8)
            while !condition(), Date() < deadline { try await Task.sleep(for: .milliseconds(25)) }
            precondition(condition(), "Attachment or context fixture timed out")
        }
        let store = Workspace(supportDirectory: support, engineScript: worker)
        let link = root.appendingPathComponent("link")
        try fm.createSymbolicLink(at: link, withDestinationURL: folder)
        precondition(store.handleDroppedURLs([folder]))
        precondition(store.selected == direct.id && store.chat.workspace == project.path)
        precondition(store.handleDroppedURLs([file, folder, link, link.appendingPathComponent("README.md")]))
        store.appendAttachments([folder, file], to: direct.id)
        let files = store.chat.draftAttachments!
        precondition(files.count == 2 && files.map(\.isDirectory) == [true, false])
        store.loadDrop([NSItemProvider(object: folder as NSURL), NSItemProvider(object: file as NSURL)], into: group.id)
        try await waitFor { store.chats.first { $0.id == group.id }?.draftAttachments?.count == 2 }
        let dropped = store.chats.first { $0.id == group.id }!
        precondition(dropped.draftAttachments?.map(\.path) == files.map(\.path) && dropped.workspace == project.path)
        store.updateDraft("  /compress\n")
        store.send()
        precondition(!store.busyHere && store.chat.draft.isEmpty && store.chat.draftAttachments == files)
        precondition(store.chat.turns.map(\.answer) == old.map(\.answer))
        let anchor = store.chat.activeCompaction
        precondition(anchor?.throughTurnID == old[3].id && store.chat.modelTurns.map(\.id) == old.suffix(2).map(\.id))
        precondition(store.compactContext() && store.chat.activeCompaction == anchor)
        store.shutdown()
        let reopened = Workspace(supportDirectory: support, engineScript: worker)
        precondition(reopened.chat.activeCompaction == anchor && reopened.chat.draftAttachments == files)
        precondition(reopened.chat.turns.map(\.id) == old.map(\.id))
        reopened.editBook { $0.historyCount = 0 }
        precondition(reopened.chat.activeCompaction == nil && reopened.chat.modelTurns.isEmpty)
        reopened.editBook { $0.historyCount = 8; $0.cutAfter = old.last!.id }
        precondition(reopened.chat.activeCompaction == nil && reopened.chat.modelTurns.isEmpty)
        reopened.editBook { $0.cutAfter = nil }
        await reopened.assess(reopened.chat)
        precondition(reopened.materialSelection(reopened.chat)?.entry(0)?.digest == "outline")
        reopened.setGoal(DeliveryGoal(format: .book))
        precondition(!reopened.materialsCanSend)
        await reopened.assess(reopened.chat)
        precondition(reopened.materialsCanSend && reopened.materialSelection(reopened.chat)?.entries.count == 2)
        let reviewed = reopened.materialSelection(reopened.chat)!.entries
        precondition(reviewed[0].digest == "expanded")
        reopened.connect()
        try await waitFor { reopened.connection == .ready }
        reopened.updateDraft("继续")
        reopened.send()
        try await waitFor { !reopened.busyHere }
        let sent = reopened.chat.turns.last!
        precondition(sent.answer == "verified" && sent.sourceFiles?.first?.expandFoldersForTable == true)
        precondition(reopened.stageReview([reviewed[0]], sources: sent.sourceFiles!, turn: sent, member: nil, continuing: true))
        precondition(reopened.chat.expandFoldersForTable && reopened.chat.draftGoal == nil)
        reopened.select(group.id)
        for item in dropped.draftAttachments! { reopened.removeAttachment(item.id) }
        precondition(reopened.compactContext() && reopened.chat.modelTurns.count == 1)
        reopened.updateDraft("继续讨论")
        reopened.send()
        try await waitFor { !reopened.busyHere }
        precondition(reopened.chat.turns.count == 3 && reopened.chat.turns.last?.state == .complete)
        reopened.openPrivateChat(workspace: project.path, createNew: true)
        reopened.addAttachment(folder)
        let source = reopened.selected
        reopened.useAttachmentAsWorkspace(reopened.chat.draftAttachments!.first!.id, in: source)
        precondition(reopened.chat.workspace == files[0].path && reopened.chat.draftAttachments == nil)
        reopened.shutdown()
        print("PASS folder attachments, drop routing, preflight modes, history compaction, restart and engine payloads")
    }

    @MainActor static func checkCommandApprovalPipe() async throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let project = root.appendingPathComponent("project")
        try FileManager.default.createDirectory(at: project, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let worker = root.appendingPathComponent("worker.py")
        let script = """
        import json, os, sys
        sys.path.insert(0, os.getcwd())
        from command_policy import CommandPolicy
        def send(**event):
            print(json.dumps(event), flush=True)
        req = json.loads(input())
        if req["op"] == "check":
            send(kind="model", text="fixture")
        else:
            assert req["commandPolicy"] == "workspace"
            policy = CommandPolicy(req["workspace"], req["commandPolicy"])
            prefix = ["fixture-tool"]
            send(kind="approval", name="command", id="normal", command="fixture-tool", prefix=prefix)
            assert json.loads(input()) == {"op":"decision", "id":"normal", "allow":True, "rememberPrefix":True}
            policy.remember_prefix(prefix)
            send(kind="commandRulesChanged")
            send(kind="approval", name="command", id="single", command="env")
            assert json.loads(input()) == {"op":"decision", "id":"single", "allow":False}
            send(kind="answer", text="verified")
        """
        try script.write(to: worker, atomically: true, encoding: .utf8)
        let store = Workspace(supportDirectory: root.appendingPathComponent("support"), engineScript: worker)
        func waitFor(_ condition: () -> Bool) async throws {
            let deadline = Date().addingTimeInterval(8)
            while !condition(), Date() < deadline { try await Task.sleep(nanoseconds: 20_000_000) }
            precondition(condition(), "Command approval pipe timed out")
        }
        store.connect()
        try await waitFor { store.connection == .ready }
        store.openPrivateChat(workspace: project.path)
        store.setCommandPolicy(.workspace)
        let chatID = store.selected
        store.updateDraft("检查策略")
        store.send()
        try await waitFor { store.approval(for: chatID)?.prefixDisplay == "fixture-tool" }
        store.openPrivateChat(workspace: root.path)
        precondition(store.selected != chatID)
        let revision = store.commandRulesRevision
        precondition(store.decide(true, for: "normal", rememberPrefix: true))
        try await waitFor { store.commandRulesRevision != revision && store.approval(for: chatID)?.id == "single" }
        precondition(store.trustedPrefixes(for: project.path) == [["fixture-tool"]])
        precondition(store.trustedPrefixes(for: store.chat.workspace).isEmpty)
        precondition(store.approval(for: chatID)?.prefixDisplay == nil)
        precondition(store.decide(false, for: "single", rememberPrefix: true))
        try await waitFor { store.chats.first(where: { $0.id == chatID })?.turns.last?.answer == "verified" }
    }

    @MainActor static func checkMultiSessionAgents() async throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString).resolvingSymlinksInPath()
        let project = root.appendingPathComponent("project"), other = root.appendingPathComponent("other")
        let alias = root.appendingPathComponent("alias"), support = root.appendingPathComponent("support")
        for url in [project, other, support] { try fm.createDirectory(at: url, withIntermediateDirectories: true) }
        defer { try? fm.removeItem(at: root) }
        try fm.createSymbolicLink(at: alias, withDestinationURL: project)
        let file = project.appendingPathComponent("notes.txt")
        try "测试附件".write(to: file, atomically: true, encoding: .utf8)
        let author = PersonalAgent(name: "文案", role: "编写说明")
        var team = GroupDefinition.standard
        team.members.append(author.member)
        let room = Chat(workspace: project.path, group: team)
        let anotherRoom = Chat(workspace: project.path, group: GroupDefinition.standard)
        let host = room.memberContacts[0]
        struct Legacy: Encodable {
            let version = 1
            let selected: UUID
            let chats: [Chat]
            let personalAgents: [PersonalAgent]
        }
        let archive = support.appendingPathComponent("conversations.json")
        try JSONEncoder().encode(Legacy(selected: room.id, chats: [room, anotherRoom], personalAgents: [author])).write(to: archive)
        let worker = root.appendingPathComponent("worker.py")
        let script = """
        import json, os, time
        from pathlib import Path
        req = json.loads(input())
        def emit(**event):
            print(json.dumps(event), flush=True)
        if req["op"] == "check":
            emit(kind="model", text="fixture")
        else:
            prompt = req["prompt"]
            if prompt.startswith("审批"):
                emit(kind="approval", id=prompt, name="command", command="fixture")
                decision = json.loads(input())
                assert decision["id"] == prompt
            if prompt == "前台挂起":
                deadline = time.monotonic() + 20
                while not Path(__file__).with_name("release").exists() and time.monotonic() < deadline:
                    time.sleep(.02)
            emit(kind="answer", text=json.dumps({"context": req.get("context"), "history": req.get("history"),
                                                 "group": req.get("group"),
                                                 "pid": os.getpid()}, ensure_ascii=False))
        """
        try script.write(to: worker, atomically: true, encoding: .utf8)
        let store = Workspace(supportDirectory: support, engineScript: worker)
        defer { store.shutdown() }
        func waitFor(_ condition: () -> Bool) async throws {
            let limit = Date().addingTimeInterval(10)
            while !condition() && Date() < limit { try await Task.sleep(nanoseconds: 20_000_000) }
            precondition(condition(), "Multi-session worker timed out")
        }
        func thread(_ id: UUID) -> Chat { store.chats.first { $0.id == id }! }
        func post(_ id: UUID, _ prompt: String) -> Int {
            store.postRemoteMessage(["chat": id.uuidString, "text": prompt, "requestID": UUID().uuidString]).0
        }
        func delivered(_ id: UUID) throws -> [String: Any] {
            try JSONSerialization.jsonObject(with: Data(thread(id).turns.last!.answer.utf8)) as! [String: Any]
        }
        precondition(store.storageError.isEmpty && store.agentMemories.isEmpty)
        store.connect()
        try await waitFor { store.connection == .ready }

        var authorThreads = [UUID]()
        for contact: DirectContact? in [author.contact, host, nil] {
            store.select(room.id)
            store.openPrivateChat(contact: contact, createNew: true)
            let first = store.selected
            store.updateDraft(" \n ")
            store.startNewSessionWithCurrentAgent()
            precondition(first == store.selected && store.siblingDirectChats(for: store.chat).count == 1)
            let question = "核对\n" + String(repeating: "目录", count: 18)
            precondition(post(first, question) == 200)
            try await waitFor { !store.isRunning(first) }
            let topic = thread(first).firstQuestionTopic
            precondition(store.displayTitle(for: thread(first)) == (contact?.member.name ?? topic))
            store.startNewSessionWithCurrentAgent()
            let second = store.selected
            let expected = contact.map { $0.member.name + " · " + String(topic.prefix(28)) } ?? topic
            precondition(first != second && store.displayTitle(for: thread(first)) == expected)
            precondition(store.displayTitle(for: store.chat) == (contact.map { $0.member.name + " · 新对话" } ?? "新的私聊"))
            store.startNewSessionWithCurrentAgent()
            precondition(store.selected == second)
            store.addAttachment(file)
            store.startNewSessionWithCurrentAgent()
            let third = store.selected
            precondition(Set([first, second, third]).count == 3 && thread(second).draftAttachments?.count == 1)
            store.updateDraft("第三段的草稿")
            store.select(room.id)
            if let contact { store.messageMember(contact.member.id) } else { store.openPrivateChat() }
            precondition(store.selected == first)
            precondition(post(second, "第二个话题") == 200)
            try await waitFor { !store.isRunning(second) }
            let person = store.privateRecipients.first { $0.remoteID == (contact?.remoteID ?? "assistant") }!
            precondition(person.sessionCount == 3 && person.savedID == second)
            store.openAgent(person)
            precondition(store.selected == second && thread(third).draft == "第三段的草稿")
            precondition(store.chat.draftAttachments?.count == 1)
            store.renameChat(second, title: "手动标题")
            precondition(store.displayTitle(for: store.chat) == "手动标题")
            let snapshot = store.activityState()
            let directory = snapshot["recipients"] as! [[String: String]]
            let row = person.id == .assistant ? snapshot["assistant"] as! [String: String] : directory.first { $0["id"] == person.remoteID }!
            precondition(row["chat"] == second.uuidString && row["sessionCount"] == "3")
            if contact?.member.agentID == author.id {
                authorThreads = [first, second, third]
            } else {
                var request: [String: Any] = ["text": "移动端新话题", "requestID": UUID().uuidString,
                                               "recipient": person.remoteID, "newSession": true]
                let (status, receipt) = store.postRemoteMessage(request)
                precondition(status == 200 && store.selected == second)
                let id = UUID(uuidString: receipt["chat"] as! String)!
                precondition(![first, second, third].contains(id) && thread(id).agentMemoryKey == person.remoteID)
                if person.id == .assistant { request.removeValue(forKey: "recipient") }
                precondition(store.postRemoteMessage(request).1["chat"] as? String == id.uuidString)
                try await waitFor { !store.isRunning(id) }
            }
        }

        let first = authorThreads[0], second = authorThreads[1], third = authorThreads[2]
        store.select(first)
        let local = TeamEntry(text: "只在第一段")
        let task = TeamEntry(text: "核对排版", kind: .task)
        var shared = TeamEntry(text: "初始偏好")
        store.saveEntry(local); store.saveEntry(task)
        store.saveAgentMemory(shared, for: store.chat)
        shared.text = "简体中文"
        store.saveAgentMemory(shared, for: thread(second))
        store.saveAgentMemory(task, for: thread(second))
        precondition(store.agentMemoryEntries(for: thread(third)) == [shared])
        store.openPrivateChat(workspace: other.path, contact: author.contact)
        let elsewhere = store.chat
        let longTerm = "Agent 长期记忆 · " + shared.text
        precondition(elsewhere.book.items.isEmpty && store.agentMemoryEntries(for: elsewhere) == [shared])
        let groupContext = room.context(project: [], agentMemories: store.agentMemories)
        precondition(groupContext.shared.isEmpty && groupContext.personal == [author.member.id: [longTerm]])
        precondition(post(room.id, "群内参考") == 200)
        try await waitFor { !store.isRunning(room.id) }
        let groupRequest = try delivered(room.id)["group"] as! [String: Any]
        precondition(groupRequest["memberContext"] as? [String: [String]] == groupContext.personal)
        precondition(groupRequest["context"] as? [String] == [])
        var paused = room
        paused.notebook = Notebook(enabled: false)
        precondition(paused.context(project: [], agentMemories: store.agentMemories).personal.isEmpty)
        for chat in store.chats where chat.kind == .direct && chat.agentMemoryKey != author.contact.remoteID {
            precondition(store.agentMemoryEntries(for: chat).isEmpty && chat.book.items.isEmpty)
        }
        precondition(thread(first).agentMemoryKey == "agent/" + author.id.uuidString)
        precondition(store.chats.first { $0.contact?.remoteID == host.remoteID }?.agentMemoryKey == room.id.uuidString + "/" + host.member.id)
        let hostThread = store.chats.first { $0.contact?.remoteID == host.remoteID }!
        store.saveAgentMemory(TeamEntry(text: "本群主持人的偏好"), for: hostThread)
        store.select(anotherRoom.id)
        store.messageMember(host.member.id)
        precondition(store.chat.recipient == hostThread.recipient && store.agentMemoryEntries(for: store.chat).isEmpty)
        store.select(elsewhere.id)
        precondition(store.chats.first { $0.kind == .direct && $0.contact == nil }?.agentMemoryKey == "assistant")
        let restored = Workspace(supportDirectory: support, engineScript: worker)
        precondition(restored.agentMemoryEntries(for: elsewhere) == [shared])
        precondition(restored.chats.first { $0.id == first }?.book.items.count == 2)
        precondition(post(first, "检查上下文") == 200 && post(elsewhere.id, "不同目录") == 200)
        try await waitFor { !store.isRunning(first) && !store.isRunning(elsewhere.id) }
        let firstNotes = try delivered(first)["context"] as! [String]
        precondition(firstNotes.contains(longTerm) && firstNotes.contains("本会话记忆 · 只在第一段") && firstNotes.contains { $0.contains(task.text) })
        let elsewhereAnswer = try delivered(elsewhere.id)
        precondition(elsewhereAnswer["context"] as? [String] == [longTerm] && (elsewhereAnswer["history"] as! [Any]).isEmpty)
        store.editBook { $0.enabled = false }
        precondition(post(elsewhere.id, "暂停记忆") == 200)
        try await waitFor { !store.isRunning(elsewhere.id) }
        let pausedAnswer = try delivered(elsewhere.id)
        precondition((pausedAnswer["context"] as! [String]).isEmpty)

        store.select(first)
        precondition(post(first, "前台挂起") == 200 && store.isRunning(first))
        func newRequest(_ prompt: String) -> [String: Any] {
            ["recipient": author.contact.remoteID, "text": prompt, "requestID": UUID().uuidString, "newSession": true]
        }
        func submitNew(_ body: [String: Any]) -> UUID {
            let (status, response) = store.postRemoteMessage(body)
            precondition(status == 200 && response["ok"] as? Bool == true)
            return UUID(uuidString: response["chat"] as! String)!
        }
        let body = newRequest("审批甲")
        let fourth = submitNew(body), fifth = submitNew(newRequest("审批乙"))
        precondition(submitNew(body) == fourth && thread(fourth).turns.count == 1)
        precondition(store.selected == first && !authorThreads.contains(fourth) && fifth != fourth)
        precondition(store.runs.count == 3 && post(first, "忙碌") == 409)
        try await waitFor { store.pendingApprovals.count == 2 }
        let state = store.activityState()
        let approvals = state["approvals"] as! [[String: String]]
        precondition(Set(approvals.compactMap { $0["chat"] }) == Set([fourth.uuidString, fifth.uuidString]))
        precondition((state["approval"] as! [String: String]) == approvals.first && state["running"] as? String == approvals.first?["chat"])
        let rows = state["chats"] as! [[String: Any]]
        precondition(rows.first { $0["id"] as? String == fourth.uuidString }?["title"] as? String == "文案 · 审批甲")
        precondition(JSONSerialization.isValidJSONObject(state))
        let aliasChat = Chat(workspace: alias.path, contact: author.contact)
        precondition(store.concurrentSameWorkspaceChats(for: aliasChat).count == 3)
        precondition(store.concurrentSameWorkspaceChats(for: elsewhere).isEmpty)
        let link = GitWorkspace(repository: project.path, commonDir: project.path, base: "base", branch: "branch", path: other.path, gitDir: other.path)
        let isolated = Chat(workspace: other.path, gitWorkspace: link, contact: author.contact)
        precondition(store.concurrentSameWorkspaceChats(for: isolated).isEmpty)
        precondition(store.siblingDirectChats(for: thread(first)).prefix(3).allSatisfy { store.isRunning($0.id) })
        store.select(room.id)
        store.messageMember(author.member.id)
        precondition(store.selected == fifth)
        store.openPrivateChat(workspace: alias.path, contact: author.contact)
        precondition(store.selected == fifth)
        store.showGitWorkspaceCreator(forCurrentAgent: true)
        precondition(store.gitWorkspacePreselectedRecipient == .agent(author.id))
        store.choosingGitWorkspace = false
        store.showGitWorkspaceCreator()
        precondition(store.gitWorkspacePreselectedRecipient == nil)
        store.choosingGitWorkspace = false
        precondition(store.remoteRequest("POST", "/v1/decision", ["chat": fourth.uuidString, "id": "审批乙", "allow": true]).0 == 409)
        for (id, label) in [(fourth, "审批甲"), (fifth, "审批乙")] {
            precondition(store.remoteRequest("POST", "/v1/decision", ["chat": id.uuidString, "id": label, "allow": false]).0 == 200)
        }
        try Data().write(to: root.appendingPathComponent("release"))
        try await waitFor { store.runs.isEmpty }
        let workers = try [first, fourth, fifth].map { try delivered($0)["pid"] as! Int }
        precondition(Set(workers).count == 3)
        let parallelAnswer = try delivered(fourth)
        precondition(parallelAnswer["context"] as? [String] == [longTerm] && (parallelAnswer["history"] as! [Any]).isEmpty)
        store.startNewSessionWithCurrentAgent()
        let blank = store.selected
        precondition(submitNew(newRequest("复用空会话")) == blank)
        let legacySend: [String: Any] = ["recipient": author.contact.remoteID, "text": "空闲续聊", "requestID": UUID().uuidString]
        precondition(submitNew(legacySend) == fifth)
        try await waitFor { store.runs.isEmpty }
        precondition(thread(second).draftAttachments?.count == 1 && thread(third).draft == "第三段的草稿")
        store.deleteAgentMemory(shared.id, for: elsewhere)
        precondition(Workspace(supportDirectory: support).agentMemoryEntries(for: thread(first)).isEmpty)
        precondition(thread(first).book.items.contains(local) && thread(second).book.items.isEmpty)
        print("Multi-session routing, scoped memories, independent workers, remote concurrency and approval ownership passed")
    }

    @MainActor static func checkPersonalAgents() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = Workspace(supportDirectory: folder)
        store.deleteChat(store.selected)
        precondition(store.chats.allSatisfy { $0.group == nil })
        let original = store.selected
        store.updateDraft("保留原草稿")
        var author = PersonalAgent(name: "文案", role: "编写说明", style: 2)
        precondition(store.savePersonalAgent(author) == nil)
        precondition(store.savePersonalAgent(PersonalAgent(name: author.name, role: "重复")) != nil)
        precondition(store.savePersonalAgent(PersonalAgent(name: "全体", role: "占位")) != nil)
        precondition(store.selected == original && store.chat.draft == "保留原草稿")
        store.openPrivateChat(contact: author.contact)
        let direct = store.selected
        precondition(store.chat.contact?.groupID == nil && store.currentAgentID == .agent(author.id))
        store.updateDraft("仅限私聊")
        store.saveGroup(.standard, editing: nil)
        let first = store.selected
        precondition(store.addPersonalAgent(author.id, to: first) == nil)
        precondition(store.chat.memberContacts.last?.member.portraitIndex == author.style)
        precondition(store.chat.memberContacts.first(where: { $0.member.id == "reviewer" })?.member.portraitIndex == 2)
        precondition(store.addPersonalAgent(author.id, to: first) != nil)
        var group = GroupDefinition.standard
        group.title = "另一组"
        store.saveGroup(group, editing: nil)
        let second = store.selected
        precondition(store.addPersonalAgent(author.id, to: second) == nil)
        store.messageMember(author.member.id)
        precondition(store.selected == direct && store.chat.draft == "仅限私聊")
        let custom = AgentSettings(model: "model-test", provider: .local, effort: "low")
        precondition(store.saveAgent(.agent(author.id), value: custom) == nil)
        author.name = "编辑"
        precondition(store.savePersonalAgent(author) == nil)
        let reload = Workspace(supportDirectory: folder)
        precondition(reload.personalAgents.count == 1 && reload.chat.draft == "仅限私聊")
        precondition(reload.settings(for: .agent(author.id)) == custom)
        let linked = reload.chats.compactMap { $0.group?.members.first { $0.agentID == author.id } }
        precondition(linked.count == 2 && linked.allSatisfy { $0.name == "编辑" && $0.settings == custom })
        let roster = PrivateRecipient.quickDirectory(chats: reload.chats, current: reload.chat, agents: reload.personalAgents)
        precondition(roster.filter { $0.id == .agent(author.id) }.count == 1)
        precondition(roster.first { $0.id == .agent(author.id) }?.savedID == direct)
        precondition(reload.chat.contact?.groupID == second)
        reload.openAgent(roster.first { $0.id == .agent(author.id) }!)
        precondition(reload.selected == direct && reload.chat.draft == "仅限私聊")
        precondition(reload.chat.contact?.groupID == nil)
        let remote = PrivateRecipient.remoteDirectory(chats: reload.chats, current: reload.chat, agents: reload.personalAgents)
        precondition(remote.filter { $0["name"] == "编辑" && $0["chat"] == direct.uuidString }.count == 1)
        reload.deleteChat(first)
        reload.deleteChat(second)
        reload.deleteChat(direct)
        let clean = Workspace(supportDirectory: folder)
        precondition(clean.personalAgents.first?.name == "编辑" && clean.chats.first?.draft == "保留原草稿")
        print("Independent Agent creation, shared identity, settings, persistence and isolation passed")
    }
    @MainActor static func checkInitialRoster() throws {
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: dir) }
        let store = Workspace(supportDirectory: dir)
        let room = store.selected
        let host = store.chat.memberContacts[0]
        let engineer = store.chat.memberContacts[1]
        let assistant = store.privateRecipients.first { $0.id == .assistant }!
        let shared = AgentSettings(model: "fixture-model", provider: .local)
        precondition(store.saveAgent(.assistant, value: shared) == nil)
        store.openPrivateChat()
        let direct = store.selected
        store.updateDraft("助手草稿")
        store.openPrivateChat(contact: host)
        let hostDM = store.selected
        store.updateDraft("主持人草稿")
        store.select(room)
        var updated = store.chat.group!
        updated.members[0].style = 15
        updated.executorID = engineer.member.id
        precondition(store.saveGroup(updated, editing: room) == nil)
        precondition(store.chats.first { $0.id == hostDM }?.contact?.member.style == 15)
        let sameName = GroupDefinition.standard
        store.saveGroup(sameName, editing: nil)
        let otherRoom = store.selected

        let file = dir.appendingPathComponent("conversations.json"), prior = dir.appendingPathComponent("prior.json")
        try fm.moveItem(at: file, to: prior)
        try fm.createDirectory(at: file, withIntermediateDirectories: false)
        precondition(store.removeAgent(assistant) != nil && !store.defaultAgentRemoved)
        func recipient(_ contact: DirectContact) -> PrivateRecipient {
            PrivateRecipient(contact: contact, workspace: dir.path, source: contact.groupTitle)
        }
        precondition(store.removeAgent(recipient(host)) != nil)
        precondition(store.groupContaining(host) != nil && store.chats.first { $0.id == hostDM }?.isArchivedDirect == false)
        try fm.removeItem(at: file)
        try fm.moveItem(at: prior, to: file)

        precondition(store.removeAgent(assistant) == nil && store.assistantSettings == shared)
        precondition(store.removeAgent(recipient(host)) == nil)
        let restored = Workspace(supportDirectory: dir)
        precondition(restored.defaultAgentRemoved && !restored.privateRecipients.contains { $0.id == .assistant })
        precondition(restored.chats.first { $0.id == direct }?.draft == "助手草稿")
        precondition(restored.chats.first { $0.id == hostDM }?.draft == "主持人草稿")
        let snapshot = restored.activityState()
        precondition(snapshot["defaultAgentAvailable"] as? Bool == false)
        for id in [direct, hostDM] {
            let saved = restored.chats.first { $0.id == id }!
            precondition(saved.isArchivedDirect && !restored.canRun(saved))
            precondition(restored.postRemoteMessage(["chat": id.uuidString, "text": "test", "requestID": UUID().uuidString]).0 == 409)
        }
        let payload = ["text": "test", "requestID": UUID().uuidString]
        precondition(restored.postRemoteMessage(payload).0 == 409)
        precondition(restored.groupContaining(host) == nil && restored.privateRecipients.contains { $0.contact?.groupID == otherRoom && $0.name == host.member.name })
        restored.select(room)
        precondition(restored.chat.group?.members.first?.id == engineer.member.id && restored.chat.group?.firstExecutor?.id == "reviewer")
        let removed = restored.chat.memberContacts
        for contact in removed { precondition(restored.removeAgent(recipient(contact)) == nil) }
        precondition(restored.chat.group?.members.isEmpty == true && restored.chat.sendingUnavailableReason != nil)
        restored.openPrivateChat(contact: engineer)
        precondition(restored.selected == room)
        let first = PersonalAgent(name: "资料员", role: "整理", style: 9)
        let second = PersonalAgent(name: "排版师", role: "排版", style: 12)
        for agent in [first, second] {
            precondition(restored.savePersonalAgent(agent) == nil && restored.addPersonalAgent(agent.id, to: room) == nil)
        }
        precondition(restored.chat.sendingUnavailableReason == nil && restored.chat.memberContacts.map(\.member.style) == [9, 12])
        precondition(Set(MemberPortrait.all.map(\.name)).count == GroupMember.portraitCount && GroupMember.portraitCount >= 16)
        for symbol in MemberPortrait.all.compactMap(\.symbol) { precondition(NSImage(systemSymbolName: symbol, accessibilityDescription: nil) != nil) }
        let every = (0..<GroupMember.portraitCount).map { GroupMember(id: String($0), name: "成员", role: "", style: $0) }
        precondition(GroupMember.unusedStyle(in: Array(every.prefix(12))) == 12)
        precondition(GroupMember.unusedStyle(in: every + [every[0]]) == 1)
        precondition(Set(restored.suggestedNewGroup.members.map(\.style)).count == 3)
        print("Initial assistant and host deletion, rollback, restart, historical drafts, remote routing and 16 portraits passed")
    }
    @MainActor static func checkAgentDeletion() throws {
        struct Fixture: Encodable {
            let version = 1
            let selected: UUID
            let chats: [Chat]
            let personalAgents: [PersonalAgent]
            let templates: [TeamTemplate]
        }
        let fm = FileManager.default
        let folder = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: folder) }
        let target = PersonalAgent(name: "排期师", role: "排期")
        let other = PersonalAgent(name: "资料员", role: "整理")
        var group = GroupDefinition.standard
        group.members = [group.members[0], target.member]
        group.executorID = target.member.id
        let reply = GroupReply(member: target.member.publicIdentity, text: "历史发言", summary: false)
        let original = Turn(question: "排期", state: .complete, replies: [reply])
        let shared = Chat(workspace: folder.path, turns: [original], draft: "群聊草稿", group: group, draftReplyID: reply.id)
        let room = shared.id
        let template = TeamTemplate(name: "两人组", group: group)
        var separate = GroupDefinition.standard
        separate.members[1].name = target.name
        let unrelated = Chat(workspace: folder.path, group: separate)
        let dmTurn = Turn(question: "私聊问题", answer: "私聊回答", state: .complete)
        let dm = Chat(workspace: folder.path, turns: [dmTurn], draft: "私聊草稿", contact: target.contact)
        let direct = dm.id
        let fixture = Fixture(selected: direct, chats: [shared, unrelated, dm], personalAgents: [target, other], templates: [template])
        try fm.createDirectory(at: folder, withIntermediateDirectories: true)
        let archive = folder.appendingPathComponent("conversations.json")
        try JSONEncoder().encode(fixture).write(to: archive)
        let store = Workspace(supportDirectory: folder)
        store.agentSelection = .agent(target.id)
        store.agentDrafts[.agent(other.id)] = AgentSettings(prompt: "其他人的配置草稿")
        store.agentDrafts[.agent(target.id)] = AgentSettings(prompt: "待删草稿")

        // A failed atomic replacement must leave the previous profiles, chats and settings editable.
        let backup = folder.appendingPathComponent("previous.json")
        try fm.moveItem(at: archive, to: backup)
        try fm.createDirectory(at: archive, withIntermediateDirectories: false)
        precondition(store.deletePersonalAgent(target.id) != nil)
        precondition(store.personalAgents.contains { $0.id == target.id } && store.chat.contact?.archived != true)
        precondition(store.agentSelection == .agent(target.id) && store.agentDrafts.count == 2)
        try fm.removeItem(at: archive)
        try fm.moveItem(at: backup, to: archive)

        precondition(store.deletePersonalAgent(target.id) == nil)
        precondition(store.agentSelection == .agent(other.id) && store.agentDrafts.count == 1)
        precondition(store.agentDrafts[.agent(other.id)]?.prompt == "其他人的配置草稿")
        let reload = Workspace(supportDirectory: folder)
        precondition(reload.selected == direct && reload.personalAgents.map(\.id) == [other.id])
        precondition(reload.chat.contact?.archived == true && reload.chat.contact?.member.name == target.name)
        precondition(reload.chat.turns.first?.id == dmTurn.id && reload.chat.draft == "私聊草稿" && !reload.canRun(reload.chat))
        let remaining = reload.chats.first { $0.id == room }!
        precondition(remaining.group?.members.count == 1 && remaining.group?.executorID == nil && !reload.canRun(remaining))
        precondition(remaining.turns.first?.replies?.first?.id == reply.id && remaining.draft == "群聊草稿" && remaining.draftReplyID == nil)
        precondition(reload.templates.first?.id == template.id && reload.templates.first?.group.members.count == 1)
        precondition(reload.chats.first { $0.id == unrelated.id }?.group?.members[1].name == target.name)
        let picker = PrivateRecipient.quickDirectory(chats: reload.chats, current: reload.chat, agents: reload.personalAgents)
        precondition(!picker.contains { $0.id == .agent(target.id) } && picker.contains { $0.name == target.name })
        let remote = PrivateRecipient.remoteDirectory(chats: reload.chats, current: reload.chat, agents: reload.personalAgents)
        precondition(!remote.contains { $0["chat"] == direct.uuidString || $0["id"] == target.contact.remoteID })
        let message = ["chat": direct.uuidString, "text": "测试", "requestID": UUID().uuidString]
        precondition(reload.postRemoteMessage(message).0 == 409)
        reload.openPrivateChat(contact: target.contact)
        precondition(reload.chats.count == store.chats.count && reload.chat.contact?.archived == true)
        precondition(reload.addPersonalAgent(other.id, to: room) == nil)
        precondition(reload.chats.first { $0.id == room }!.sendingUnavailableReason == nil)

        let former = unrelated.memberContacts[1]
        precondition(reload.archiveFormerMember(former) != nil)
        reload.openPrivateChat(workspace: folder.path, contact: former)
        let oldDM = reload.selected
        reload.updateDraft("原群成员的草稿")
        reload.deleteChat(unrelated.id)
        precondition(reload.groupContaining(former) == nil && reload.archiveFormerMember(former) == nil)
        let closed = Workspace(supportDirectory: folder)
        precondition(closed.selected == oldDM && closed.chat.draft == "原群成员的草稿")
        precondition(closed.chat.contact?.archiveLabel == "成员已移出名单" && !closed.canRun(closed.chat))
        let visible = PrivateRecipient.quickDirectory(chats: closed.chats, current: closed.chat, agents: closed.personalAgents)
        precondition(!visible.contains { $0.contact?.remoteID == former.remoteID })
        closed.openPrivateChat(contact: former)
        precondition(closed.chats.count == reload.chats.count && closed.chat.contact?.archived == true)
        print("Agent deletion, rollback, group repair, former member removal and archived history checks passed")
    }

    @MainActor static func checkSessionLifecycleAndRouting() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = Workspace(supportDirectory: folder)
        let firstID = store.selected
        store.renameChat(firstID, title: "核心架构组")
        store.toggleChatPin(firstID)
        precondition(store.chat.title == "核心架构组" && store.chat.isPinned == true)

        // Inspector unification routing
        let entry = TeamEntry(text: "统一抽屉记忆", kind: .memory)
        store.openInspector(tab: .tasks, entry: entry)
        precondition(store.inspectorSnap == .compact && store.inspectorRequest.tab == .tasks && store.inspectorRequest.entry?.text == "统一抽屉记忆")

        // Mixed group offline local detection vs all-cloud group readiness
        var mixedGroup = GroupDefinition.standard
        mixedGroup.members[0].settings = AgentSettings(model: "deepseek-chat", provider: .compatible)
        store.saveGroup(mixedGroup, editing: firstID)
        precondition(store.needsLocalEngine(store.chat) == true)
        for idx in mixedGroup.members.indices {
            mixedGroup.members[idx].settings = AgentSettings(model: "deepseek-chat", provider: .compatible)
        }
        store.saveGroup(mixedGroup, editing: firstID)
        precondition(store.needsLocalEngine(store.chat) == false && store.canRun(store.chat) == true)

        // Direct chat branching, attachment chips, and markdown export
        let sampleFile = folder.appendingPathComponent("notes.md")
        try "测试附件".write(to: sampleFile, atomically: true, encoding: .utf8)
        store.openPrivateChat(workspace: folder.path)
        let dmID = store.selected
        store.addAttachment(sampleFile, to: dmID)
        precondition(store.chat.draftAttachments?.count == 1 && store.chat.draftAttachments?.first?.isInside(workspace: folder.path) == true)
        store.renameChat(dmID, title: "架构私聊")
        precondition(store.chat.title == "架构私聊")
        let md = store.markdownTranscript(for: dmID)
        precondition(md.contains("# 架构私聊") && md.contains(folder.path))

        // Work plan decoding, persistence, markdown export, and preset template checks
        precondition(TeamTemplate.presets.contains { $0.group.mode == .debate })
        let planEventJSON = Data(##"{"kind":"plan","detail":"分三步完成重构","plan":[{"id":"s1","title":"梳理接口","status":"completed","owner":"工程师"},{"id":"s2","title":"编写实现","status":"in_progress","owner":"工程师"},{"id":"s3","title":"运行测试","status":"pending","owner":"评审员"}]}"##.utf8)
        let decodedPlanEvent = try JSONDecoder().decode(EngineEvent.self, from: planEventJSON)
        precondition(decodedPlanEvent.kind == "plan" && decodedPlanEvent.plan?.count == 3 && decodedPlanEvent.plan?[1].status == .inProgress)
        var plannedTurn = Turn(question: "重构模块", answer: "已完成", state: .complete)
        plannedTurn.plan = decodedPlanEvent.plan
        plannedTurn.planNote = decodedPlanEvent.detail
        let plannedChat = Chat(workspace: folder.path, turns: [plannedTurn], group: .standard)
        let roundtripPlanned = try JSONDecoder().decode(Chat.self, from: JSONEncoder().encode(plannedChat))
        precondition(roundtripPlanned.turns.first?.plan?.count == 3)
        precondition(roundtripPlanned.activityMessages.contains { ($0["text"] ?? "").contains("工作规划 (1/3)") })
    }

    @MainActor static func checkRoundtableAndBlackboard() async throws {
        let encoder = JSONEncoder(), decoder = JSONDecoder()
        let mode = try encoder.encode(GroupMode.roundtable)
        precondition(String(decoding: mode, as: UTF8.self) == #""roundtable""#)
        let decoded = try decoder.decode(GroupMode.self, from: mode)
        precondition(decoded == .roundtable && decoded.label == "自由圆桌")

        let fm = FileManager.default
        let base = fm.temporaryDirectory.appendingPathComponent("roundtable-\(UUID())").resolvingSymlinksInPath()
        let project = base.appendingPathComponent("project"), support = base.appendingPathComponent("support")
        let archive = support.appendingPathComponent("conversations.json")
        defer { try? fm.removeItem(at: base) }
        for dir in [project, support] { try fm.createDirectory(at: dir, withIntermediateDirectories: true) }
        var team = GroupDefinition.standard
        team.members.append(GroupMember(id: "design", name: "设计师", role: "核对输入规范", style: 3))
        team.rules = TeamRules(localOnly: true)
        let old = GroupReply(member: team.members[1], text: "收到", summary: false)
        let history = Turn(question: "你好", state: .complete, replies: [old])
        let room = Chat(workspace: project.path, turns: [history], group: team)
        let legacy = try encoder.encode(Archive(selected: room.id, chats: [room]))
        let raw = String(decoding: legacy, as: UTF8.self)
        precondition(!raw.contains(#""blackboard""#) && !raw.contains(#""interaction""#))
        try legacy.write(to: archive)

        // Keep the production Engine, bridge, tool loop and archive. Only the
        // model endpoint is replaced, and only for this Workspace instance.
        let desktop = URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("desktop")
        let bridge = URL(fileURLWithPath: ProcessInfo.processInfo.environment["DESKTOP_TEST_ENGINE"] ??
                         desktop.appendingPathComponent("bridge.py").path)
        let pipe = Pipe(), server = Process()
        server.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        server.arguments = ["-I", "-B", "-u", desktop.appendingPathComponent("tests/roundtable_fixture.py").path]
        server.standardOutput = pipe
        try server.run()
        defer { if server.isRunning { server.terminate(); server.waitUntilExit() } }
        let endpoint = String(decoding: pipe.fileHandleForReading.availableData, as: UTF8.self)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard endpoint.hasPrefix("http://127.0.0.1:") else { throw CheckpointIssue("未启动圆桌测试模型") }
        let store = Workspace(supportDirectory: support, engineScript: bridge, initialLocalEndpoint: endpoint)
        defer { store.shutdown() }
        precondition(store.storageError.isEmpty && store.chat.id == room.id && store.chat.group?.mode == .smart)
        let prior = store.chat.turns[0]
        precondition(prior.blackboard == nil && prior.replies?.first?.id == old.id && prior.replies?.first?.interaction == nil)
        precondition(store.setGroupMode(.roundtable, in: room.id) == nil)
        precondition(store.chat.group?.payload["mode"] as? String == "roundtable")
        var snapshots = [TeamBlackboard]()
        let observation = store.$chats.compactMap { $0.first?.turns.last?.blackboard }
            .removeDuplicates().sink { snapshots.append($0) }
        defer { observation.cancel() }
        func wait(_ ready: () -> Bool) async throws {
            let end = Date().addingTimeInterval(15)
            while !ready() {
                if Date() >= end { throw CheckpointIssue("等待圆桌模型超时，" + store.connectionError) }
                try await Task.sleep(for: .milliseconds(20))
            }
        }
        store.connect()
        try await wait { store.connection == .ready }
        store.updateDraft("请工程师分析输入范围，讨论上限和边界。")
        store.send()
        precondition(store.busyHere && store.setGroupMode(.discussion, in: room.id) != nil)
        try await wait { !store.busyHere }
        guard let turn = store.chat.turns.last, turn.id != prior.id, turn.state == .complete,
              let board = turn.blackboard, let replies = turn.replies, let graph = turn.workflow else {
            throw CheckpointIssue("圆桌未完成，" + (store.chat.turns.last?.answer ?? store.storageError))
        }
        let states = Dictionary(uniqueKeysWithValues: board.items.map { ($0.id, $0.status) })
        precondition(states == ["R1": "fulfilled", "I1": "verified", "H1": "answered"])
        precondition(board.items.allSatisfy(\.isClosed) && snapshots.last == board)
        precondition(board.summary == "需求 1/1 已落实 · 监督问题 1/1 已闭环 · 互助 1 次")
        func changes(_ id: String) -> [BlackboardItem] {
            let revisions = snapshots.compactMap { $0.items.first { $0.id == id } }
            return revisions.reduce(into: []) { if $0.last != $1 { $0.append($1) } }
        }
        let issue = changes("I1"), help = changes("H1")
        precondition(changes("R1").map(\.status) == ["open", "fulfilled"])
        precondition(issue.map(\.status) == ["open", "improved", "verified"] && !issue[1].isClosed)
        precondition(issue.last?.from == "评审员" && issue.last?.to == "工程师")
        precondition(help.map(\.status) == ["open", "answered"] && help.last?.from == "工程师" && help.last?.to == "设计师")

        let phases = ["reply", "supervise", "ask_help", "assist", "improve", "verify", "summary"]
        let members = ["builder", "reviewer", "builder", "design", "builder", "reviewer", "host"]
        precondition(replies.map(\.member.id) == members && replies.compactMap(\.phase) == phases)
        precondition(replies.compactMap(\.interaction) == Array(phases[1...5]))
        precondition(replies[1...5].compactMap(\.peerTarget) == ["工程师", "设计师", "工程师", "评审员", "工程师"])
        let badges = replies.compactMap { reply in
            reply.interaction.flatMap { RoundtableInteraction(rawValue: $0)?.badge(peer: reply.peerTarget) }
        }
        precondition(badges.count == 5 && badges[0].contains("监督质询") && badges[0].contains("工程师"))
        precondition(badges[1].contains("求助") && badges[1].contains("设计师") && badges[2].contains("协助"))
        precondition(badges[3].contains("改进") && badges[4].contains("闭环"))
        precondition(replies.last?.summary == true && replies.last?.text.contains("42") == true)

        let nodes = graph.nodes
        precondition(nodes.map(\.phase) == ["plan"] + phases && nodes.map(\.layer) == Array(0...7))
        precondition(nodes.allSatisfy { $0.status == .completed } && Set(nodes.map(\.id)).count == nodes.count)
        precondition(nodes.dropFirst().compactMap(\.memberID) == members && nodes.compactMap(\.replyID) == replies.map(\.id))
        precondition(nodes.dropFirst().map { turn.workflowOutput(for: $0) } == replies.map(\.text))
        precondition(nodes.dropFirst().compactMap(\.tokens) == [12, 44, 64, 84, 104, 124, 72])
        precondition(nodes.dropFirst().map(\.toolCount) == [0, 2, 1, 1, 2, 1, 0])
        precondition(nodes.flatMap(\.toolIDs) == turn.steps.map(\.id))
        precondition(nodes[2...6].map(\.phaseLabel) == ["监督质询", "向同事求助", "协助支援", "改进落实", "复核闭环"])
        precondition(graph.edges.map(\.from) == nodes.dropLast().map(\.id) && graph.edges.map(\.to) == nodes.dropFirst().map(\.id))
        precondition(graph.edges[2...5].map(\.kind) == ["supervise", "assist", "improve", "verify"])
        let loop = graph.edges[2]
        precondition(loop.loopLabel == "监督质询" && loop.reason?.contains("上限偏低") == true)
        precondition(loop.reason == replies[1].handoff?.task && nodes[3].incoming == replies[1].handoff && nodes[3].title == loop.reason)
        let replay = SOPBlueprint.template(nodes: nodes, direct: false)
        precondition(replay.map(\.phase) == ["reply", "review", "reply", "reply", "repair", "review", "summary"])

        let saved = try decoder.decode(Archive.self, from: Data(contentsOf: archive))
        let restored = saved.chats[0], persisted = restored.turns[1]
        precondition(restored.group?.mode == .roundtable && persisted.blackboard == board && persisted.workflow == graph)
        precondition(persisted.replies?.map(\.interaction) == replies.map(\.interaction))
        precondition(persisted.replies?.map(\.peerTarget) == replies.map(\.peerTarget))
        let branch = restored.branch(through: replies[3].id)
        precondition(branch?.turns.last?.blackboard == nil && branch?.turns.last?.workflow?.nodes.count == 5)
        let peerOnly = Turn(question: "核对并行方案", state: .complete, replies: [
            GroupReply(member: team.members[2], text: "确认输入范围", summary: false, interaction: "requirement"),
            GroupReply(member: team.members[1], text: "已确认", summary: false, interaction: "reply_peer")
        ])
        let inferred = peerOnly.inferredWorkflow(group: team)
        precondition(inferred?.nodes.map(\.phaseLabel) == ["调度规划", "提出需求", "回复同事"])
        precondition(inferred?.nodes.map(\.layer) == [0, 1, 2])
        print("PASS native roundtable, live blackboard, interaction badges, supervision loop and archived workflow")
    }

    @MainActor static func checkInterruptedSummary() {
        var team = GroupDefinition.standard
        let host = team.members[0], engineer = team.members[1], reviewer = team.members[2]
        var summary = EngineEvent(kind: "speaking")
        summary.member = host.id
        summary.phase = "summary"
        // A smart plan can also enter a roundtable. On exhaustion there is no
        // intermediate reply or schedule event before the fallback summary.
        for (mode, speaker) in [(GroupMode.roundtable, engineer), (.smart, host)] {
            team.mode = mode
            var turn = Turn(question: "核对边界", replies: [])
            var start = EngineEvent(kind: "speaking")
            start.member = speaker.id
            start.phase = "improve"
            turn.trackWorkflow(start, group: team, direct: nil)
            var usage = EngineEvent(kind: "usage")
            usage.member = speaker.id
            usage.inputTokens = 8
            usage.outputTokens = 3
            turn.trackWorkflow(usage, group: team, direct: nil)
            let receipt = ToolStep(name: "read_file", label: "limit.txt", ok: true, detail: "42", speaker: speaker.name)
            turn.steps.append(receipt)
            turn.trackWorkflow(EngineEvent(kind: "tool"), group: team, direct: nil)
            var tool = EngineEvent(kind: "toolStart")
            tool.name = "search_text"
            turn.trackWorkflow(tool, group: team, direct: nil)
            turn.trackWorkflow(summary, group: team, direct: nil)
            let reply = GroupReply(member: host, text: "讨论预算已用尽。", summary: true, phase: "summary")
            turn.replies?.append(reply)
            turn.trackWorkflow(EngineEvent(kind: "reply"), group: team, direct: nil)
            turn.state = .complete
            turn.finishWorkflow()
            let nodes = turn.workflow!.nodes
            precondition(nodes.map(\.phase) == ["plan", "improve", "summary"])
            precondition(nodes.map(\.status) == [.completed, .blocked, .completed])
            precondition(nodes[1].replyID == nil && nodes[1].activeTool == nil)
            precondition(nodes[1].toolIDs == [receipt.id] && nodes[1].tokens == 11)
            precondition(nodes[2].replyID == reply.id && nodes[2].toolIDs.isEmpty && nodes[2].tokens == nil)
        }
        // The last worker of a parallel layer is still a parallel worker.
        team.mode = .independent
        var parallel = Turn(question: "分别分析", replies: [])
        var start = EngineEvent(kind: "parallel")
        start.models = [engineer.id, reviewer.id]
        parallel.trackWorkflow(start, group: team, direct: nil)
        parallel.replies?.append(GroupReply(member: engineer, text: "完成", summary: false, phase: "independent"))
        parallel.trackWorkflow(EngineEvent(kind: "reply"), group: team, direct: nil)
        parallel.trackWorkflow(summary, group: team, direct: nil)
        precondition(parallel.workflow?.nodes.first(where: { $0.memberID == reviewer.id })?.status == .inProgress)
    }

    @MainActor static func checkWorkflowGraphAndBlueprints() async throws {
        let team = GroupDefinition.standard
        let host = team.members[0], engineer = team.members[1], reviewer = team.members[2]
        let tool = ToolStep(name: "read_file", label: "upstream.txt", ok: true, detail: "已读取", speaker: engineer.name)
        let laterTool = ToolStep(name: "search_text", label: "discard-tool", ok: true, detail: "下游", speaker: reviewer.name)
        let replies = [
            GroupReply(member: engineer, text: "UPSTREAM", summary: false,
                       handoff: GroupHandoff(recipient: reviewer.name, task: "检查边界", phase: "planned"), completedSteps: 1),
            GroupReply(member: reviewer, text: "discard-review", summary: false,
                       handoff: GroupHandoff(recipient: engineer.name, task: "空输入会失败", phase: "revision"), completedSteps: 2),
            GroupReply(member: engineer, text: "discard-fix", summary: false,
                       handoff: GroupHandoff(recipient: reviewer.name, task: "复核空输入", phase: "recheck"), completedSteps: 2),
            GroupReply(member: reviewer, text: "discard-recheck", summary: false, completedSteps: 2),
            GroupReply(member: host, text: "discard-summary", summary: true, completedSteps: 2)
        ]
        var turn = Turn(question: "检查实现", steps: [tool, laterTool], state: .complete, replies: replies)
        turn.notes = [GroupNote(text: "保留插话", afterReplies: 1, completedSteps: 1, accepted: true),
                      GroupNote(text: "discard-note", afterReplies: 2, completedSteps: 2, accepted: true)]
        turn.plan = [WorkPlanStep(id: "a", title: "实现", status: .completed, owner: engineer.name),
                     WorkPlanStep(id: "b", title: "复核", status: .completed, owner: reviewer.name),
                     WorkPlanStep(id: "c", title: "交付总结", status: .completed, owner: host.name)]
        let graph = turn.inferredWorkflow(group: team)!
        precondition(graph.nodes.map(\.phase) == ["plan", "reply", "review", "repair", "review", "summary"])
        precondition(graph.nodes.map(\.layer) == Array(0...5))
        precondition(graph.nodes.compactMap(\.replyID) == replies.map(\.id))
        precondition(graph.nodes[1].toolIDs == [tool.id] && graph.nodes[2].toolIDs == [laterTool.id])
        precondition(graph.edges.map(\.kind) == ["planned", "planned", "revision", "recheck", "consensus"])
        precondition(graph.edges[2].reason == "空输入会失败" && graph.edges[2].from == graph.nodes[2].id &&
                     graph.edges[2].to == graph.nodes[3].id)

        var debate = Turn(question: "讨论两种方案", state: .complete, replies: [engineer, reviewer, engineer, reviewer, host].map {
            GroupReply(member: $0, text: $0.name, summary: $0.id == host.id)
        })
        debate.plan = [WorkPlanStep(id: "a", title: "独立立论 A", status: .completed, owner: engineer.name),
                       WorkPlanStep(id: "b", title: "独立立论 B", status: .completed, owner: reviewer.name),
                       WorkPlanStep(id: "c", title: "交叉质询", status: .completed),
                       WorkPlanStep(id: "d", title: "共识裁决", status: .completed, owner: host.name)]
        let parallel = debate.inferredWorkflow(group: team)!
        precondition(parallel.nodes.map(\.layer) == [0,1,1,2,2,3] && parallel.edges.count == 8)
        precondition(parallel.edges.filter { $0.kind == "consensus" }.count == 2)
        precondition(parallel.nodes[3].phase == "review")
        var unplanned = debate
        unplanned.plan = nil
        precondition(unplanned.inferredWorkflow(group: team) == unplanned.inferredWorkflow(group: team))
        var batched = WorkflowGraph.planning(team)
        let batchSteps = [engineer, reviewer, host].enumerated().map { offset, m in
            SOPStep(id: "batch-\(offset)", title: m.name, memberID: m.id, role: "expert",
                    phase: "independent", instruction: m.role, layer: 1, parallel: true)
        }
        batched.seed(batchSteps, group: team)
        batched.parallel([engineer.id, reviewer.id], group: team)
        for (index, m) in [engineer, reviewer].enumerated() {
            batched.complete(GroupReply(member: m, text: "完成", summary: false,
                                        phase: "independent", stepID: batchSteps[index].id), group: team)
        }
        batched.parallel([host.id], group: team)
        precondition(batched.nodes.map(\.layer) == [0,1,1,1] && batched.nodes.last?.phase == "independent")
        var direct = Turn(question: "私聊计划", answer: "最终结果", state: .complete)
        direct.plan = turn.plan
        let directGraph = direct.inferredWorkflow(group: nil, direct: engineer)!
        precondition(directGraph.nodes.count == 3 && directGraph.edges.count == 2)
        precondition(directGraph.nodes.allSatisfy { $0.memberID == engineer.id })

        let root = FileManager.default.temporaryDirectory.appendingPathComponent("workflow-\(UUID())")
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let tail = Turn(question: "discard-later", answer: "discard-answer", state: .complete)
        let chat = Chat(workspace: root.path, turns: [debate, turn, tail], draft: "保留草稿", group: team)
        let url = root.appendingPathComponent("conversations.json")
        let legacy = Archive(selected: chat.id, chats: [chat])
        let data = try JSONEncoder().encode(legacy)
        precondition(!String(decoding: data, as: UTF8.self).contains("blueprints"))
        try data.write(to: url)
        let worker = root.appendingPathComponent("worker.py")
        // Keep the native Engine pipe, real Python bridge and scheduler. Stub only inference.
        let script = #"""
        import json, os, sys, time
        from pathlib import Path
        sys.path.insert(0, os.getcwd())
        from desktop import bridge
        class Fixture:
            model, models = "fixture", ["fixture"]
            def chat(self, messages, schemas=None):
                self.on_usage({"prompt_tokens":7,"completion_tokens":5})
                if getattr(self, "on_delta", None):
                    self.on_delta("实时片段")
                if req.get("prompt") == "比较方案":
                    end = time.monotonic() + 6
                    while not (base / "continue").exists() and time.monotonic() < end:
                        time.sleep(.02)
                return {"content":"步骤完成"}
        bridge.LocalModel = lambda **kwargs: Fixture()
        lines = bridge.input_lines()
        req = json.loads(next(lines))
        base = Path(__file__).parent
        if req["op"] == "run":
            (base / "request.json").write_text(json.dumps(req, ensure_ascii=False))
        bridge.run_request(req, inbox=lines)
        """#
        try script.write(to: worker, atomically: true, encoding: .utf8)
        let store = Workspace(supportDirectory: root, engineScript: worker)
        let old = store.chat.turns[1]
        precondition(store.storageError.isEmpty && store.blueprints.isEmpty && old.workflow?.nodes.count == 6)
        let review = old.workflow!.nodes[2]
        let restart = store.chat.workflowRestart(turnID: old.id, nodeID: review.id)!
        precondition(restart.history.map(\.id) == [debate.id] && restart.steps.map(\.phase) == ["review", "summary"])
        precondition(restart.inputs.count == 1 && restart.inputs[0].contains("UPSTREAM"))
        precondition(restart.prompt.contains("保留插话") && !restart.prompt.contains("discard"))
        let parallelRestart = store.chat.workflowRestart(turnID: debate.id, nodeID: parallel.nodes[1].id)!
        precondition(parallelRestart.inputs.isEmpty && parallelRestart.peers.count == 1 && parallelRestart.peers[0].contains(reviewer.name))
        precondition(parallelRestart.steps.count == 4 && !parallelRestart.steps[0].parallel)
        var verbose = debate
        for k in verbose.replies!.indices {
            verbose.replies?[k].text = "result-\(k)" + String(repeating: "长文本", count: 1000)
        }
        let earlier = Chat(workspace: root.path, turns: [verbose], group: team)
        let excerpts = earlier.workflowRestart(turnID: verbose.id, nodeID: parallel.nodes.last!.id)!.inputs
        precondition(excerpts.count == 4 && excerpts.joined().unicodeScalars.count <= 6000)
        precondition(excerpts.enumerated().allSatisfy { $0.element.contains("result-\($0.offset)") })
        precondition(SOPBlueprint.presets.map(\.stages) == [4,3,3])
        precondition(SOPBlueprint.presets[1].steps.prefix(4).allSatisfy { $0.parallel && $0.readOnly })
        precondition(store.saveBlueprint(name: "测试模板", turn: old) == nil)
        precondition(store.blueprints.first?.steps.count == 3)
        let custom = store.blueprints[0]
        store.attachBlueprint(custom.id)
        let restored = Workspace(supportDirectory: root)
        precondition(restored.selectedBlueprint == custom && restored.chat.turns[1].workflow == old.workflow)
        store.deleteBlueprint(custom.id)
        let deleted = Workspace(supportDirectory: root)
        precondition(deleted.blueprints.isEmpty && deleted.selectedBlueprint == nil)
        func waitFor(_ condition: () -> Bool) async throws {
            let deadline = Date().addingTimeInterval(15)
            while !condition() && Date() < deadline { try await Task.sleep(nanoseconds: 20_000_000) }
            precondition(condition(), "工作流事件未到达")
        }
        store.connect()
        try await waitFor { store.connection == .ready }
        precondition(store.rerunWorkflow(turnID: old.id, nodeID: review.id, replacement: engineer) == nil)
        try await waitFor { !store.busyHere }
        let request = try String(contentsOf: root.appendingPathComponent("request.json"), encoding: .utf8)
        precondition(request.contains("UPSTREAM") && !request.contains("discard") && !request.contains("保留草稿"))
        let rerun = store.chat.turns.last!
        precondition(rerun.state == .complete && rerun.workflowSourceID == old.id && store.chat.draft == "保留草稿", rerun.answer)
        precondition(rerun.replies?.map(\.member.id) == [engineer.id, host.id])
        precondition(store.chat.turns[1].replies?.count == 5 && store.chat.turns[2].id == tail.id)
        store.attachBlueprint(SOPBlueprint.presets[1].id)
        store.updateDraft("比较方案")
        store.send()
        try await waitFor {
            store.chat.turns.last?.workflow?.nodes.filter { $0.status == .inProgress && $0.outputPreview == "实时片段" }.count == 2
        }
        try Data().write(to: root.appendingPathComponent("continue"))
        try await waitFor { !store.busyHere }
        let live = store.chat.turns.last!
        precondition(live.state == .complete && store.selectedBlueprint == nil, live.answer)
        precondition(live.workflow?.nodes.map(\.layer) == [0,1,1,2,2,3])
        precondition(live.workflow!.nodes.dropFirst().allSatisfy { $0.status == .completed && $0.tokens == 12 && $0.replyID != nil })
        store.openPrivateChat(workspace: root.path, createNew: true)
        store.attachBlueprint(SOPBlueprint.presets[2].id)
        store.updateDraft("分析缺陷")
        store.send()
        try await waitFor { !store.busyHere }
        let privateTurn = store.chat.turns.last!
        precondition(privateTurn.workflow?.nodes.map(\.status) == [.completed, .completed, .blocked], privateTurn.answer)
        precondition(privateTurn.workflow?.nodes.first?.output == "步骤完成")
        print("Workflow history, revision, live parallel streams, rerun boundaries and SOP archive checks passed")
    }
}

extension ActivityTests {
    @MainActor static func checkMissionControlAndSquadConsultation() async throws {
        try await checkSquadConsultation()
        let fm = FileManager.default
        let tmp = fm.temporaryDirectory.appendingPathComponent("missions-\(UUID())").resolvingSymlinksInPath()
        let folder = tmp.appendingPathComponent("one")
        let other = tmp.appendingPathComponent("two")
        let support = tmp.appendingPathComponent("support")
        defer { try? fm.removeItem(at: tmp) }
        for url in [folder, other, support] { try fm.createDirectory(at: url, withIntermediateDirectories: true) }

        let expert = PersonalAgent(name: "设计评审", role: "验证假设")
        var group = Chat(workspace: folder.path, draft: "本地未发送", group: .standard,
                         draftBlueprintID: SOPBlueprint.presets[1].id)
        group.group?.title = String(repeating: "组", count: 48)
        group.verificationGate = VerificationGateConfig(enabled: true, command: "original verification")
        let old = Chat(workspace: folder.path, turns: [Turn(question: "核查输入", answer: "完成", state: .complete)])
        let otherTeam = Chat(workspace: other.path, group: .standard)
        let legacy = Archive(selected: old.id, chats: [old, group, otherTeam], personalAgents: [expert])
        let file = support.appendingPathComponent("conversations.json")
        let bytes = try JSONEncoder().encode(legacy)
        let json = String(decoding: bytes, as: UTF8.self)
        precondition(!json.contains("\"missions\"") && !json.contains("\"consultations\""))
        try bytes.write(to: file)

        let worker = tmp.appendingPathComponent("fixture.py")
        try #"""
        import json, sys
        def emit(kind, **fields):
            print(json.dumps(dict(kind=kind, **fields)), flush=True)
        req = json.loads(sys.stdin.readline())
        if req["op"] == "check":
            emit("model", text="fixture")
        else:
            prompt = req["prompt"]
            if prompt == "待审批":
                assert req["verificationGate"]["command"] == "fixture verify"
                assert req["sopSteps"][0]["id"] == "implement"
                emit("approval", id="mission-command", name="command", command="fixture verify", prefix=["fixture"])
                reply = json.loads(sys.stdin.readline())
                assert reply["allow"] and reply["id"] == "mission-command"
            if prompt == "已有群":
                assert "本地未发送" not in str(req) and "sopSteps" not in req["group"]
                assert req["verificationGate"]["command"] == "single verification"
            if prompt == "新群":
                assert len(req["group"]["members"]) == 3 and req["group"]["workspaceTools"]
            if prompt == "个人":
                assert req["contact"]["name"] == "设计评审" and "squadDirectory" in req
            emit("usage", inputTokens=5, outputTokens=7)
            emit("delivery", report=dict(status="failed" if prompt == "失败" else "passed",
                command="fixture verify", durationMs=5, repairAttempts=0, changedFiles=[], outputExcerpt=""))
            if "group" in req:
                emit("reply", member="host", text="已汇总", phase="summary")
                emit("done")
            else:
                emit("answer", text="已回答")
        """#.write(to: worker, atomically: true, encoding: .utf8)
        let store = Workspace(supportDirectory: support, engineScript: worker)
        defer { store.shutdown() }
        precondition(store.missions.isEmpty && store.chat.turns.first?.consultations == nil)
        store.connect()
        func wait(_ test: () -> Bool) async throws {
            let deadline = Date().addingTimeInterval(12)
            while !test(), Date() < deadline { try await Task.sleep(for: .milliseconds(15)) }
            precondition(test(), "看板事件等待超时")
        }
        try await wait { store.connection == .ready }
        store.addMission(from: old.turns[0], chatID: old.id)
        precondition(store.studioSection == .monitor && store.monitorSection == "看板")
        let fromQuestion = store.missions[0]
        precondition(fromQuestion.workspace == folder.path && fromQuestion.prompt == "核查输入")
        var card = fromQuestion
        card.prompt = "待审批"
        card.verificationEnabled = true
        card.verificationCommand = "fixture verify"
        card.blueprintID = SOPBlueprint.presets[0].id
        try store.storeMission(card)
        let archive = try JSONDecoder().decode(Archive.self, from: Data(contentsOf: file))
        precondition(archive.missions == store.missions)
        precondition(MissionCard(title: String(repeating: "测", count: 81), prompt: "核对", workspace: folder.path).validation != nil)
        precondition(MissionCard(title: "有效", prompt: String(repeating: "测", count: 8001), workspace: folder.path).validation != nil)
        func row(_ id: UUID) -> MissionRow { store.missionRows().first { $0.id == id }! }
        do {
            try await store.dispatchMission(card.id, to: .group(otherTeam.id))
            preconditionFailure("跨项目群派发应被拒绝")
        } catch { precondition(row(card.id).stage == .backlog) }
        try await store.dispatchMission(card.id, to: .assistant)
        let owner = row(card.id).chat!
        precondition(owner.id != old.id && row(card.id).stage == .inProgress)
        precondition(owner.verificationGate?.enabled == true && owner.turns[0].sopSteps?.count == 4)
        precondition(row(card.id).card.linkedTurnID == owner.turns[0].id && store.missionRows().count == 1)
        try await wait { store.approval(for: owner.id) != nil }
        precondition(store.missions[0].stage == .review && row(card.id).approvals.first?.command == "fixture verify")
        do {
            try await store.acceptMission(card.id)
            preconditionFailure("未审批不能交付")
        } catch { precondition(store.isRunning(owner.id)) }
        precondition(store.decide(true, for: "mission-command"))
        precondition(row(card.id).stage == .inProgress && !store.decide(true, for: "mission-command"))
        try await wait { !store.isRunning(owner.id) }
        precondition(row(card.id).stage == .review && row(card.id).usage.total == 12)
        try await store.acceptMission(card.id)
        precondition(Workspace(supportDirectory: support).missions.first?.stage == .shipped)
        try store.removeMission(row(card.id), requeue: true)
        precondition(row(card.id).stage == .backlog && row(card.id).chat == nil && store.missionRows().count == 1)

        for (name, target) in [("已有群", MissionTarget.group(group.id)), ("新群", .standardGroup), ("个人", .agent(expert.id))] {
            let task = MissionCard(title: name, prompt: name, workspace: folder.path,
                                   verificationEnabled: name == "已有群", verificationCommand: "single verification")
            try store.storeMission(task)
            try await store.dispatchMission(task.id, to: target)
            let chatID = row(task.id).chat!.id
            precondition(row(task.id).stage == .inProgress && store.selected == old.id)
            try await wait { !store.isRunning(chatID) }
            let result = row(task.id)
            precondition(result.turn?.state == .complete && result.stage == .review)
            if name == "已有群" {
                precondition(chatID == group.id && result.chat?.draft == group.draft)
                precondition(result.chat?.verificationGate == group.verificationGate)
                precondition(result.chat?.group?.title == group.group?.title)
                precondition(result.chat?.draftBlueprintID == group.draftBlueprintID && result.turn?.sopSteps == nil)
            }
            try await store.acceptMission(task.id)
            try store.removeMission(row(task.id))
            precondition(store.missionRows().count == 1)
        }
        store.select(old.id)
        store.updateDraft("成功")
        store.send()
        precondition(store.missionRows().first { $0.live }?.stage == .inProgress)
        try await wait { !store.busyHere }
        precondition(store.missionRows().first { $0.live }?.stage == .shipped)
        precondition(store.missionRows(now: Date().addingTimeInterval(8 * 86400)).count == 1)
        store.select(otherTeam.id)
        store.updateDraft("失败")
        store.send()
        try await wait { !store.busyHere }
        let otherRows = store.missionRows(project: other.path)
        precondition(otherRows.count == 1 && otherRows[0].live && otherRows[0].stage == .review)
        precondition(store.missionRows(includeLive: false).count == 1)
        try store.removeMission(otherRows[0])
        let reopened = Workspace(supportDirectory: support)
        precondition(reopened.missionRows().count == 2 && reopened.missionRows(project: other.path).isEmpty)
        precondition(reopened.chat.turns.last?.deliveryReport?.status == "failed")
        print("PASS mission archive, private and group dispatch, approval, verification, live projection, sign-off and requeue")
    }
}
