import Foundation
import AppKit
@testable import LocalAgentDesktop

@main struct VolatileWorkspaceTests {
    @MainActor static func main() async throws {
        let fm = FileManager.default
        let support = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at: support, withIntermediateDirectories: false)
        defer { try? fm.removeItem(at: support) }
        let root = support.appendingPathComponent("private")
        try fm.createDirectory(at: root, withIntermediateDirectories: false)
        setenv("LOCAL_AGENT_SUPPORT_DIR", support.path, 1)
        let policy = support.appendingPathComponent("memory-only-workspaces.json")
        try JSONEncoder().encode([root.path:["local-test"]]).write(to:policy)
        let sentry = "DO_NOT_PERSIST_" + UUID().uuidString
        let turn = Turn(question:sentry, answer:sentry, state:.complete)
        let ordinary = Chat(workspace:support.path, draft:"ordinary")
        let group = Chat(workspace:root.path, turns:[turn], draft:sentry, group:.standard, customTitle:sentry)
        let direct = Chat(workspace:root.path, turns:[turn], draft:sentry)
        precondition(group.localOnly && direct.memoryOnly && !ordinary.memoryOnly)
        let archive = support.appendingPathComponent("conversations.json")
        // Seed only empty shells, then exercise real draft saves.
        let saved = Archive(selected:group.id, chats:[ordinary, group.forStorage, direct.forStorage])
        let projected = try JSONEncoder().encode([direct.forStorage, group.forStorage])
        precondition(!String(decoding:projected, as:UTF8.self).contains(sentry))
        try JSONEncoder().encode(saved).write(to:archive)
        let store = Workspace(supportDirectory:support, engineScript:nil)
        for owner in [group,direct] {
            store.updateDraft(sentry,in:owner.id)
            store.save()
            precondition(store.chats.first(where:{$0.id==owner.id})?.draft == sentry)
            precondition(store.remoteRequest("GET","/v1/chats/"+owner.id.uuidString,[:]).0 == 404)
        }
        store.shutdown()
        let bytes = try Data(contentsOf:archive)
        let after = try JSONDecoder().decode(Archive.self,from:bytes)
        precondition(!String(decoding:bytes,as:UTF8.self).contains(sentry))
        precondition(after.chats.contains { $0.id==ordinary.id && $0.draft=="ordinary" })
        precondition(after.chats.contains { $0.id==group.id && $0.group != nil && $0.turns.isEmpty })
        let worker = support.appendingPathComponent("fixture.py")
        let stub = #"""
        import sys, os, json
        r=json.loads(sys.stdin.buffer.readline())
        assert r["memoryOnly"] and r["localOnly"]
        assert "old task" not in r.get("volatileRequests",[])
        assert os.path.realpath(os.environ["LOCAL_AGENT_MEMORY_WORKSPACE"])==os.path.realpath(r["workspace"])
        assert not any(k in r for k in ("history","groupHistory","chatDirectory","squadDirectory","checkpointID"))
        def send(kind,**kwargs):print(json.dumps(dict(kind=kind,**kwargs)),flush=True)
        member=r["group"]["members"][1]["id"] if "group" in r else None
        if r["prompt"].endswith("_quoted"):
            assert not r.get("directUserRead") and not r["group"].get("goalDispatch")
            assert r.get("volatileReplyMember")==member and "replyTo" not in r["group"]
            assert all("text" not in row for row in r["group"]["members"])
            send("reply",member=member,phase="reply",text="quoted speaker")
            send("done")
            sys.exit(0)
        assert not r.get("volatileReplyMember")
        if r["prompt"].endswith(("_same_read", "_changed_source", "_paused")):
            assert r["group"].get("goalDispatch") is True
            assert bool(r.get("directUserRead")) != r["prompt"].endswith("_paused")
            member=r["group"]["members"][0]["id"]
            scope = ("a" if r["prompt"].endswith("_same_read") else "b")*64
            send("approval",id="scope",command="synthetic",name="mcp",member=member,readScope=scope)
            assert json.loads(sys.stdin.buffer.readline())["allow"]
            send("reply",member=member,phase="reply",text="verified")
            send("done")
            sys.exit(0)
        if r["prompt"].endswith("_follow"):
            assert r.get("volatileScope")==r["prompt"][:-7]+"_scope"
            assert r.get("volatileScopeCurrent") is True
        else:
            assert "volatileScope" not in r
        if member:send("speaking",member=member,phase="reply",text="")
        send("approval",id="synthetic",command=r["prompt"],name="mcp",member=member)
        assert json.loads(sys.stdin.buffer.readline())["allow"]
        send("tool",name="mcp",label="test",ok=True,member=member,detail=r["prompt"])
        if member:
            send("reply",member=member,phase="reply",text=r["prompt"],detail=r["prompt"]+"_scope")
            send("done")
        else:
            send("answer",text=r["prompt"],detail=r["prompt"]+"_scope")
        """#
        try stub.write(to:worker,atomically:true,encoding:.utf8)
        let active = Workspace(supportDirectory:support,engineScript:worker)
        func until(_ condition: () -> Bool) async throws {
            let end = Date().addingTimeInterval(10)
            while !condition() && Date()<end { try await Task.sleep(nanoseconds: 15_000_000) }
            if !condition() {
                let state = active.chat.turns.last?.state.rawValue ?? "absent"
                let error = active.chat.turns.last?.answer ?? ""
                throw NSError(domain: "VolatileWorkspaceTests", code: 1, userInfo: [NSLocalizedDescriptionKey:"Worker timeout \(state): \(error)"])
            }
        }
        for (id, follow) in [(group.id,false),(direct.id,false),(group.id,true),(direct.id,true)] {
            let sentry = sentry + id.uuidString + (follow ? "_follow" : "")
            active.select(id)
            active.updateDraft(sentry)
            precondition(active.canRun(active.chat) && active.selected == id)
            active.send()
            precondition(active.isRunning(id))
            try await until { active.approval(for:id) != nil }
            precondition(active.approval(for:id)?.command == sentry)
            precondition(active.decide(true,for:"synthetic"))
            try await until { !active.isRunning(id) }
            let turn = active.chat.turns.last!
            precondition(turn.state == .complete && turn.steps.last?.detail == sentry)
            precondition((id == group.id ? turn.replies?.last?.text : turn.answer)==sentry)
            let persisted = try Data(contentsOf:archive)
            precondition(!String(decoding:persisted,as:UTF8.self).contains(sentry))
        }
        active.select(group.id)
        let quoted = active.chat.turns.last!.replies!.last!
        active.quoteReply(quoted)
        active.updateDraft(sentry + "_quoted")
        active.send()
        try await until { !active.isRunning(group.id) }
        precondition(active.chat.turns.last?.replies?.last?.text == "quoted speaker")
        let quoteArchive = try Data(contentsOf:archive)
        precondition(!String(decoding:quoteArchive,as:UTF8.self).contains(sentry))
        active.shutdown()
        let reopened = Workspace(supportDirectory:support, engineScript:nil)
        precondition(reopened.chats.filter { $0.memoryOnly }.allSatisfy { $0.turns.isEmpty && $0.draft.isEmpty })
        reopened.shutdown()
        // A shared Agent carries its app-approved workspace with it, even when
        // a group is created by a different chat. Display names grant nothing.
        let reader = PersonalAgent(name:"Reader",role:"Read approved records")
        let writer = PersonalAgent(name:"Writer",role:"Draft responses")
        let bindings = [root.path:["executorID":reader.id.uuidString,"reasoningModel":"gpt-6-luna",
                                   "directReadPin":String(repeating:"a",count:64)]]
        let routes = support.appendingPathComponent("private-mcp-routes.json")
        try JSONEncoder().encode(bindings).write(to:routes)
        try fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:routes.path)
        var assigned = GroupDefinition(title:"Fixture",members:[reader.member,writer.member],mode:.smart)
        let existing = Chat(workspace:support.path,turns:[Turn(question:"old task",answer:"old answer",state:.complete)],group:assigned)
        let newArchive = Archive(selected:ordinary.id,chats:[ordinary,existing],personalAgents:[reader,writer])
        try JSONEncoder().encode(newArchive).write(to:archive)
        let fresh = Workspace(supportDirectory:support,engineScript:worker)
        precondition(fresh.saveGroup(assigned,editing:nil) == nil)
        if !(fresh.chat.memoryOnly && fresh.chat.projectKey == Chat.canonicalDirectory(root.path)) {
            print("FAIL shared Agent inherited the launching chat's ordinary directory")
            exit(1)
        }
        precondition(fresh.chat.group?.workspaceTools == true)
        let temporaryID = fresh.chat.id
        for (n, key) in ["_same_read","_same_read","_changed_source","_paused","_same_read"].enumerated() {
            if n >= 3 { fresh.toggleDirectRead(fresh.chat) }
            fresh.updateDraft(sentry + key)
            if n == 1 { try fresh.sendDeskDraft(temporaryID) } else { fresh.send() }
            try await until { !fresh.isRunning(temporaryID) || fresh.approval(for: temporaryID) != nil }
            if key == "_same_read" {
                precondition(fresh.approval(for: temporaryID) == nil && fresh.directReadEnabled(fresh.chat))
            } else {
                precondition(fresh.approval(for: temporaryID)?.isMCP == true)
                precondition(fresh.decide(true, for: "scope"))
                try await until { !fresh.isRunning(temporaryID) }
            }
            precondition(fresh.chat.turns.last?.replies?.last?.text == "verified")
        }
        precondition(fresh.directReadEnabled(fresh.chat))
        fresh.updateDraft(sentry)
        fresh.save()
        let onDisk = try Data(contentsOf:archive)
        precondition(!String(decoding:onDisk,as:UTF8.self).contains(String(repeating:"a",count:64)))
        precondition(!String(decoding:onDisk,as:UTF8.self).contains(sentry))
        fresh.select(ordinary.id)
        fresh.openPrivateChat(contact:reader.contact,behavior:.createNew)
        precondition(fresh.chat.memoryOnly && fresh.chat.projectKey == Chat.canonicalDirectory(root.path))
        fresh.select(ordinary.id)
        assigned.members[0] = GroupMember(id:"other",name:"Reader",role:"no link",style:1)
        precondition(fresh.saveGroup(assigned,editing:nil) == nil && !fresh.chat.memoryOnly)
        let unprivilegedID = fresh.chat.id
        assigned.members[0] = reader.member
        assigned.workspaceTools = false
        precondition(fresh.saveGroup(assigned,editing:unprivilegedID) == nil)
        precondition(fresh.chat.memoryOnly && fresh.chat.group?.workspaceTools == false)
        fresh.select(existing.id)
        precondition(fresh.chat.memoryOnly && fresh.chat.turns.count == 1)
        precondition(fresh.currentSession(fresh.chat).turns.isEmpty && fresh.deskStatus(fresh.chat) == .idle)
        fresh.updateDraft(sentry)
        fresh.send()
        let deadline = Date().addingTimeInterval(8)
        while fresh.approval(for:existing.id) == nil && Date() < deadline {
            try await Task.sleep(nanoseconds:15_000_000)
        }
        precondition(fresh.decide(true,for:"synthetic"))
        while fresh.isRunning(existing.id) && Date() < deadline {
            try await Task.sleep(nanoseconds:15_000_000)
        }
        precondition(fresh.chat.turns.count == 2 && fresh.chat.turns.last?.state == .complete)
        precondition(fresh.currentSession(fresh.chat).turns.map(\.question) == [sentry])
        precondition(fresh.deskStatus(fresh.chat) == .finished)
        fresh.shutdown()
        let savedAgain = try Data(contentsOf:archive)
        precondition(!String(decoding:savedAgain,as:UTF8.self).contains(sentry))
        let readAgain = Workspace(supportDirectory:support,engineScript:nil)
        precondition(readAgain.chat.id == existing.id && readAgain.chat.turns.count == 1)
        precondition(readAgain.chat.turns.first?.question == "old task" && readAgain.chat.turns.first?.answer == "old answer")
        precondition(readAgain.currentSession(readAgain.chat).turns.isEmpty && readAgain.deskStatus(readAgain.chat) == .idle)
        readAgain.shutdown()
        print("PASS private Agent binding on create, edit and direct chats, explicit off and unrelated names")

        print("PASS native Swift send, approval, receipt, independent group and direct follow-ups, restart")
        print("PASS volatile conversations, drafts, remote access, shutdown, ordinary chat")
    }
}
