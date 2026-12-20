import AppKit
@testable import LocalAgentDesktop

@main @MainActor struct DepartmentMCPTests {
    static func main() throws {
        let files = FileManager.default
        let root = files.temporaryDirectory.appendingPathComponent(UUID().uuidString).resolvingSymlinksInPath()
        let profile = root.appendingPathComponent("support")
        let safe = root.appendingPathComponent("protected")
        let work = root.appendingPathComponent("ordinary")
        let project = ExtensionStore()
        project.workspace = work.path
        let connections = ExtensionStore(connectionsOnly:true)
        connections.workspace = work.path
        for action in ["list","refresh","toggle","edit","setAccess"] {
            let payload = connections.request(["action":action,"workspace":work.path])
            precondition(payload["connectionsOnly"] as? Bool == true && payload["workspace"] == nil)
            precondition(payload["action"] as? String == action && payload["op"] as? String == "extensions")
        }
        precondition(project.request(["action":"list"])["workspace"] as? String == work.path)
        for folder in [profile,safe,work] { try files.createDirectory(at:folder,withIntermediateDirectories:true) }
        defer { try? files.removeItem(at:root) }
        setenv("LOCAL_AGENT_SUPPORT_DIR",profile.path,1)
        _ = NSApplication.shared
        NSApp.setActivationPolicy(.prohibited)
        let lead = PersonalAgent(name:"负责人",role:"汇总结果",style:1)
        let checker = PersonalAgent(name:"复核",role:"核算数量",style:2)
        let writer = PersonalAgent(name:"文案",role:"起草文字",style:3)
        let owner = PersonalAgent(name:"查询员",role:"读取受保护的回执",style:4)
        let policy = profile.appendingPathComponent("memory-only-workspaces.json")
        let routes = profile.appendingPathComponent("private-mcp-routes.json")
        try JSONEncoder().encode([safe.path:["clock","clock/current_time"]]).write(to:policy)
        try JSONEncoder().encode([safe.path:["server":"clock","executorID":owner.id.uuidString,
                                             "directReadPin":String(repeating:"a",count:64)]]).write(to:routes)
        for file in [policy,routes] { try files.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path) }

        let original = Chat(workspace:work.path,draft:"保留草稿",contact:lead.contact)
        let lookupKey = "q1." + String(repeating:"b",count:64) + "." + String(repeating:"c",count:64)
        func lookupEvent(_ key: String, kind: String = "answer") throws -> EngineEvent {
            let data = try JSONSerialization.data(withJSONObject: ["kind":kind,"lookupContext":key])
            return try JSONDecoder().decode(EngineEvent.self, from:data)
        }
        let event = try lookupEvent(lookupKey)
        let invalidEvent = try lookupEvent("not-a-key")
        let otherEvent = try lookupEvent(lookupKey,kind:"approval")
        precondition(event.lookupContext == lookupKey && invalidEvent.lookupContext == nil && otherEvent.lookupContext == nil)
        var thread = original
        let clarification = Turn(question:"用 MCP 查询",answer:"请提供商品编号",lookupContext:event.lookupContext,state:.complete)
        thread.turns = [clarification]
        let reopened = try JSONDecoder().decode(Chat.self,from:JSONEncoder().encode(thread))
        precondition(reopened.pendingLookup == lookupKey)
        thread.notebook = thread.book
        thread.notebook?.historyCount = 0
        precondition(thread.pendingLookup == nil)
        thread.notebook?.historyCount = 8
        thread.notebook?.cutAfter = clarification.id
        precondition(thread.pendingLookup == nil)
        thread.notebook?.cutAfter = nil
        thread.turns.append(Turn(question:"later",state:.failed))
        precondition(thread.pendingLookup == nil)
        var group = GroupDefinition.standard
        group.members[0] = lead.member
        let room = Chat(workspace:work.path,group:group)
        let room2 = Chat(workspace:work.path,group:.standard)
        let archive = profile.appendingPathComponent("conversations.json")
        let seed = Archive(selected:original.id,chats:[original,room,room2],personalAgents:[lead,writer,checker,owner])
        try JSONEncoder().encode(seed).write(to:archive)
        let app = Workspace(supportDirectory:profile,engineScript:nil)
        let invalid = AgentSettings(department:"错误\n内容")
        precondition(invalid.validation != nil)
        precondition(AgentSettings(department:"    ",departmentOnly:true).normalizingDepartment() == AgentSettings())
        precondition(AgentSettings().resolved(using:AgentSettings(department:"默认部门")).department == nil)
        precondition(app.saveAgent(.agent(lead.id),value:AgentSettings(department:"  运营部 ",departmentOnly:true)) == nil)
        precondition(app.saveAgent(.agent(checker.id),value:AgentSettings(department:"运营部")) == nil)
        precondition(app.saveAgent(.agent(writer.id),value:AgentSettings(department:"创作部")) == nil)
        precondition(app.saveAgent(.assistant,value:AgentSettings(department:"总办")) == nil)
        precondition(app.saveAgent(.member(room.id,"builder",work.path),value:AgentSettings(department:"研发部")) == nil)
        precondition(app.departments.count == 4 && app.departments.contains("运营部"))
        precondition(PrivateRecipient.matches(app.agentDirectory,query:"运营部 复核").map(\.remoteID) == [checker.contact.remoteID])
        precondition(app.agentDirectory.filter { $0.remoteID == lead.contact.remoteID }.count == 1)
        precondition(app.chat.contact?.member.settings?.departmentName == "运营部")
        precondition(app.letterRecipients.map(\.id) == [checker.id,writer.id])
        let saved = app.chats.first { $0.id == room.id }!.group!
        precondition(saved.members[0].settings?.departmentOnly == true)
        let rows = saved.payload(in:room.id)["members"] as! [[String:Any]]
        let keys = rows.compactMap { ($0["settings"] as? [String:Any])?["mcpActor"] as? String }
        precondition(keys[0] == lead.contact.remoteID && keys[1] == room.id.uuidString + "/builder")
        precondition(agentPayload(nil,actor:"assistant")["mcpActor"] as? String == "assistant")
        let legacy2 = room2.memberContacts.first(where:{$0.member.id == "builder"})!
        precondition(legacy2.remoteID != keys[1])
        let directory = ChatGroupDirectory(origin:app.chat,chats:app.chats,agents:app.personalAgents)
        let limited = directory.delegationPayload(defaults:app.assistantSettings,includeAssistant:true)!
        let peers = limited["peers"] as! [[String:Any]]
        precondition(limited["departmentOnly"] as? Bool == true && limited["squads"] == nil)
        precondition(peers.count == 1 && peers[0]["key"] as? String == checker.contact.remoteID)
        let manual = directory.delegationPayload(defaults:app.assistantSettings,manualLetter:true)!
        precondition((manual["peers"] as! [[String:Any]]).contains { $0["key"] as? String == writer.contact.remoteID })
        let service: [String:Any] = ["id":"clock","kind":"mcp","name":"时钟","source":"","enabled":true,
            "active":true,"parentEnabled":true,"editable":false,"bundled":true,"tools":["current_time"],
            "components":[],"protected":true,"audience":"selected","agentKeys":[keys[0],keys[1]]]
        let mcp = try JSONDecoder().decode(ExtensionEntry.self,from:JSONSerialization.data(withJSONObject:service))
        precondition(mcp.permits(keys[1]) && !mcp.permits(legacy2.remoteID))
        let guest = app.agentDirectory.first { $0.remoteID == lead.contact.remoteID }!
        let proposed = app.departmentDiscussion(for:guest)!
        precondition(proposed.mode == .smart && proposed.workspaceTools == false)
        precondition(proposed.members.compactMap(\.agentID) == [lead.id,checker.id] && proposed.validation == nil)
        precondition(app.chats.count == 3)
        precondition(mcp.availability(for:guest,settings:nil) == nil)
        precondition(mcp.availability(for:guest,settings:AgentSettings(tools:.off)) != nil)
        app.openProtectedMCP(mcp.id,agent:guest)
        precondition(app.chat.id != original.id && app.chat.memoryOnly && app.chat.draft.isEmpty)
        precondition(!app.supportsDirectRead(app.chat))
        app.updateDraft("TEMPORARY_ONLY",in:app.chat.id)
        app.openProtectedMCP(mcp.id,agent:app.agentDirectory.first { $0.remoteID == owner.contact.remoteID }!)
        precondition(app.chat.memoryOnly && app.supportsDirectRead(app.chat))
        app.save()
        app.shutdown()
        let data = try Data(contentsOf:archive)
        precondition(!String(decoding:data,as:UTF8.self).contains("TEMPORARY_ONLY"))
        precondition(!String(decoding:data,as:UTF8.self).contains("mcpActor"))
        let restored = try JSONDecoder().decode(Archive.self,from:data)
        precondition(restored.chats.first { $0.id == original.id }?.draft == "保留草稿")
        precondition(restored.personalAgents?.first { $0.id == lead.id }?.settings?.departmentName == "运营部")
        print("Department membership, delegation, MCP identities and protected chat isolation passed")
    }
}
