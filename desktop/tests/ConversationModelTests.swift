import AppKit
@testable import LocalAgentDesktop

@main @MainActor struct ConversationModelTests {
    static func wait(_ label: String, until complete: () -> Bool) async throws {
        let deadline = Date().addingTimeInterval(15)
        while !complete() {
            guard Date() < deadline else { throw CheckpointIssue(label + " timeout") }
            try await Task.sleep(for: .milliseconds(20))
        }
    }

    static func main() async throws {
        _ = NSApplication.shared
        NSApp.setActivationPolicy(.prohibited)
        let fm = FileManager.default, source = URL(fileURLWithPath: fm.currentDirectoryPath)
        let temp = fm.temporaryDirectory.appendingPathComponent("conversation-models-" + UUID().uuidString)
        let root = temp.appendingPathComponent("work"), support = temp.appendingPathComponent("store")
        let state = temp.appendingPathComponent("fixture")
        for folder in [root, support, state] { try fm.createDirectory(at: folder, withIntermediateDirectories: true) }
        defer { try? fm.removeItem(at: temp) }
        setenv("LOCAL_AGENT_SUPPORT_DIR", support.path, 1)
        let server = Process(), pipe = Pipe()
        try Data().write(to: state.appendingPathComponent("multiple-models"))
        server.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        server.arguments = ["-I", "-B", "-u", source.appendingPathComponent("desktop/tests/desktop_fixture.py").path, state.path]
        server.standardOutput = pipe
        try server.run()
        defer { if server.isRunning { server.terminate(); server.waitUntilExit() } }
        let host = String(decoding: pipe.fileHandleForReading.availableData, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        precondition(host.hasPrefix("http://127.0.0.1:"))
        let script = URL(fileURLWithPath: ProcessInfo.processInfo.environment["DESKTOP_TEST_ENGINE"] ??
                            source.appendingPathComponent("desktop/bridge.py").path)
        let first = "qwen-test-first", second = "qwen-test-second"
        let defaults = AgentSettings(model: first, provider: .local)
        let persona = AgentSettings(temperature: 0.4, prompt: "仅做校对", tools: .off)
        let a = PersonalAgent(name: "小舟", role: "检查文字", settings: persona)
        let b = PersonalAgent(name: "小满", role: "准备文案", style: 1, settings: defaults)
        let c = PersonalAgent(name: "阿岚", role: "整理资料", style: 2)
        let team = GroupDefinition(title: "甲组", members: [a.member, b.member, c.member], mode: .mention)
        var other = team
        other.title = "乙组"
        let group = Chat(workspace: root.path, group: team), sibling = Chat(workspace: root.path, group: other)
        let direct = Chat(workspace: root.path, contact: a.contact)
        let archive = Archive(selected: group.id, chats: [group, sibling, direct], assistantSettings: defaults, personalAgents: [a,b,c])
        let url = support.appendingPathComponent("conversations.json")
        try JSONEncoder().encode(archive).write(to: url)
        let store = Workspace(supportDirectory: support, engineScript: script, initialLocalEndpoint: host + "/v1")
        defer { store.shutdown() }
        store.connect()
        try await wait("connect") { store.connection == .ready }
        precondition(Set(store.models) == [first, second])
        let key = store.routineOwnerKey(group)
        func choose(_ choice: ConversationModel?, _ member: GroupMember? = nil) {
            let issue = store.chooseConversationModel(choice, in: store.selected, memberID: member?.id)
            precondition(issue == nil, issue ?? "")
        }
        func send(_ draft: String, expecting model: String) async throws {
            let id = store.selected
            store.updateDraft(draft)
            store.send()
            precondition(store.isRunning(id))
            precondition(store.chooseConversationModel(nil, in: id) != nil)
            try await wait("reply") { !store.isRunning(id) }
            let turn = store.chat.turns.last!
            precondition(turn.state == .complete, turn.answer)
            let line = try String(contentsOf: state.appendingPathComponent("calls"), encoding: .utf8).split(separator: "\n").last!
            let request = try JSONSerialization.jsonObject(with: Data(line.utf8)) as! [String:Any]
            precondition(request["model"] as? String == model, "requested \(line), expected \(model)")
            if store.chat.group != nil {
                precondition(turn.replies?.last?.modelCaption == model + " · 本机")
            }
        }
        precondition(group.followsGroup(a.member) && !group.followsGroup(b.member) && !group.followsGroup(c.member))
        precondition(store.chooseConversationModel(.localAuto, in: sibling.id) != nil)
        precondition(store.chooseConversationModel(.followGroup, in: group.id, memberID: "removed") != nil)
        precondition(store.chooseConversationModel(ConversationModel(.codex), in: group.id) != nil)
        choose(ConversationModel(.local, second))
        precondition(store.routineOwnerKey(store.chat) != key)
        let current = store.chat.requestGroup(defaults: defaults)!.members
        precondition(current[0].settings?.model == second && current[0].settings?.prompt == persona.prompt)
        precondition(current[0].settings?.temperature == persona.temperature && current[0].settings?.tools == .off)
        precondition(current[1].settings?.model == first && current[2].settings?.model == "")
        try await send("@小舟 请检查文字", expecting: second)
        try await send("@小满 请写好文案", expecting: first)
        choose(.followGroup, b.member)
        try await send("@小满 请再核对一遍", expecting: second)
        choose(nil, b.member)
        choose(ConversationModel(.local, second), a.member)
        precondition(!store.chat.group!.members.contains(where: store.chat.followsGroup))
        choose(nil)
        precondition(store.effectiveProfile(for: store.chat, member: a.member).model == second)
        choose(nil, a.member)
        choose(ConversationModel(.codex, "test-cloud"))
        precondition(store.hasCloudMember(store.chat) && store.audience(store.chat).contains("test-cloud"))
        store.changeRules(TeamRules(localOnly: true))
        precondition(!store.hasCloudMember(store.chat) && !store.audience(store.chat).contains("test-cloud"))
        precondition(store.chooseConversationModel(ConversationModel(.codex, "blocked"), in: group.id) != nil)
        precondition(store.effectiveProfile(for: store.chat, member: a.member).source == .local)
        store.changeRules(TeamRules())
        precondition(store.hasCloudMember(store.chat))
        choose(ConversationModel(.local, second))
        choose(.followGroup, c.member)
        store.select(sibling.id)
        precondition(store.chat.modelOverride == nil && store.chat.memberModels == nil)
        precondition(store.effectiveProfile(for: store.chat, member: a.member).model == first)
        store.select(direct.id)
        precondition(store.chat.modelOverride == nil && store.effectiveProfile(for: store.chat).model == first)
        choose(ConversationModel(.local, second))
        try await send("请检查文案", expecting: second)
        choose(nil)
        precondition(store.effectiveProfile(for: store.chat).model == first)
        let auto = store.modelName
        let pinned = auto == first ? second : first
        precondition(store.saveAgent(.assistant, value: AgentSettings(model: pinned, provider: .local)) == nil)
        store.setDirectLocalOnly(true)
        choose(.localAuto)
        try await send("请使用本机模型核对", expecting: auto)
        let saved = try PortraitArchive.decode(Data(contentsOf: url))
        let restored = saved.chats.first { $0.id == group.id }!
        precondition(restored.memberModels == [c.member.id: .followGroup] && restored.modelOverride?.name == second)
        precondition(restored.group?.members[0].settings == persona && restored.group?.members[1].settings == defaults)
        precondition(saved.personalAgents?.first { $0.id == b.id }?.settings == defaults)
        precondition(restored.turns.compactMap { $0.replies?.last?.replyModel?.name } == [second, first, second])
        var legacy = GroupReply(member: a.member, text: "旧回复", summary: false)
        precondition(legacy.modelCaption == nil)
        legacy.cloudLabel = "Codex · legacy"
        precondition(legacy.modelCaption == "legacy · Codex")
        print("Conversation routing, isolated overrides, local-only and historical attribution passed")
    }
}
