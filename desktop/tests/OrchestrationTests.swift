import AppKit
import Foundation
import SwiftUI
@testable import LocalAgentDesktop

@main @MainActor
struct OrchestrationTests {
    struct Failure: Error, CustomStringConvertible { let description: String }
    static func check(_ ok: Bool, _ label: String) throws {
        if !ok { throw Failure(description: label) }
    }
    static func until(_ name: String, _ predicate: () -> Bool) async throws {
        let limit = Date().addingTimeInterval(10)
        while !predicate() {
            if Date() > limit { throw Failure(description: "timeout " + name) }
            try await Task.sleep(for: .milliseconds(20))
        }
    }

    static func main() async {
        do { try await run() }
        catch { print("FAIL orchestration:", error); exit(1) }
    }

    // Verify the native editor, not only the selected ID. NSButtons on
    // macOS normally leave first responder in the previous text view.
    static func checkEditorFocus(in root: URL) async throws {
        let dir = root.appendingPathComponent("Keyboard")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let a = Chat(workspace: dir.path, draft: "A", customTitle: "甲")
        let b = Chat(workspace: dir.path, draft: "B", customTitle: "乙")
        let c = Chat(workspace: dir.path, draft: "C", customTitle: "丙")
        try JSONEncoder().encode(Archive(selected: a.id, chats: [a,b,c]))
            .write(to: dir.appendingPathComponent("conversations.json"))
        let store = Workspace(supportDirectory: dir, engineScript: nil)
        store.studioSection = .orchestration
        NSApplication.shared.setActivationPolicy(.prohibited)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1094, height: 690),
                              styleMask: .borderless, backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.isRestorable = false
        window.contentView = NSHostingView(rootView: OrchestrationView(store: store))
        defer { window.close(); store.shutdown() }
        for chat in [a,b,a,b,c,a,b,c] {
            store.focusDesk(chat.id, beside: true)
            window.contentView?.layoutSubtreeIfNeeded()
            window.displayIfNeeded()
            try await until("native editor follows selection") {
                let editor = window.firstResponder as? NSTextView
                return store.selected == chat.id && editor?.string == chat.draft &&
                    editor?.accessibilityHelp() == "多任务 · " + chat.title
            }
        }
        try check(store.chats.map(\.draft) == ["A","B","C"] && store.runs.isEmpty, "focus changed drafts")
        print("PASS native keyboard destination and independent drafts across eight pane selections")
    }

    static func run() async throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("DeskTests-" + UUID().uuidString)
        try fm.createDirectory(at: root, withIntermediateDirectories: false)
        defer { try? fm.removeItem(at: root) }
        let paths = ["A","B","C","D"].map { root.appendingPathComponent($0).path }
        for path in paths { try fm.createDirectory(atPath: path, withIntermediateDirectories: true) }
        setenv("LOCAL_AGENT_SUPPORT_DIR", root.path, 1)
        let a = Chat(workspace: paths[0], customTitle: "同名会话")
        let b = Chat(workspace: paths[1], draft: "原草稿", customTitle: "同名会话")
        let c = Chat(workspace: paths[2], group: .standard, privateSession: true)
        let d = Chat(workspace: paths[3], group: .standard)
        let e = Chat(workspace: paths[0], customTitle: "同目录")
        let saved = Archive(selected: a.id, chats: [a, b, c, d, e],
                            assistantSettings: AgentSettings(model: "fixture", provider: .codex))
        let archive = root.appendingPathComponent("conversations.json")
        try JSONEncoder().encode(saved).write(to: archive)
        let worker = root.appendingPathComponent("fixture.py")
        // This test engine has no network, model, tools or filesystem side effects.
        try #"""
        import json,sys,time
        r=json.loads(sys.stdin.buffer.readline())
        def send(kind,**kw): print(json.dumps(dict(kind=kind,**kw)),flush=True)
        if r.get("op")!="run":
            send("models",models=["fixture"])
            sys.exit()
        p=r["prompt"]
        assert not r.get("attachments") and not r.get("goal")
        if p.startswith("volatile"):
            assert r["memoryOnly"] and r["localOnly"] and not any(k in r for k in ("chatDirectory","history","checkpointID"))
        if p.startswith("gate"):
            send("approval",id="req-"+r["chatID"],name="mcp",command="fixture read")
            response=json.loads(sys.stdin.buffer.readline())
            assert response["id"]=="req-"+r["chatID"]
        if p.startswith("slow"): time.sleep(0.6)
        if p=="fail":
            send("error",text="model failed")
            sys.exit()
        if p=="bad-tool":
            send("tool",name="read_file",ok=False,label="test",detail="")
        if p=="bad-plan":
            send("plan",plan=[{"id":"a","title":"not completed","status":"blocked"}])
        if "group" in r:
            members=[m["id"] for m in r["group"]["members"]]
            if p=="rolling":
                host,a,b=members[:3]
                tasks=[dict(id="T"+str(i),title="job-"+str(i),assignee=who,status="pending",attempts=0,depends_on=deps)
                       for i,(who,deps) in enumerate([(a,[]),(b,[]),(b,["T2"]),(a,["T1","T3"])],1)]
                def status(n,state):
                    task=tasks[n-1]
                    task.update(status=state,attempts=1)
                    send("team_board",tasks=tasks)
                    if state=="in_progress":
                        send("schedule",models=[task["assignee"]],target=task["assignee"],name="team",
                             phase="reply",stepID="team-T%d-1"%n)
                def reply(n):
                    send("reply",member=tasks[n-1]["assignee"],phase="reply",stepID="team-T%d-1"%n,text="reply-%d"%n)
                send("team_phase",phase="plan")
                send("team_board",tasks=tasks)
                send("team_phase",phase="execute")
                status(1,"in_progress")
                send("delta",member=a,text="slow")
                status(2,"in_progress")
                status(2,"done")
                status(3,"in_progress")
                send("delta",member=b,text="new work")
                send("approval",id="inspect",name="mcp",command="synthetic hold")
                assert json.loads(sys.stdin.buffer.readline())["allow"]
                status(1,"done")
                reply(1)
                reply(2)
                send("approval",id="inspect-late",name="mcp",command="synthetic hold")
                assert json.loads(sys.stdin.buffer.readline())["allow"]
                status(3,"done")
                reply(3)
                status(4,"in_progress")
                status(4,"done")
                reply(4)
                send("team_phase",phase="summary")
                send("speaking",member=host,phase="summary")
                send("reply",member=host,phase="summary",text="summary")
                send("done")
                sys.exit()
            if p in ("cancelled-assignment", "finished-assignment"):
                # The general plan records cancellation as a terminal, completed
                # step. The team board still carries the actual outcome.
                cancelled = p=="cancelled-assignment"
                send("plan",plan=[{"id":"T1","title":"audit","status":"completed"}])
                send("team_board",tasks=[{"id":"T1","title":"audit","assignee":members[0],
                    "status":"cancelled" if cancelled else "done","unreachable":cancelled,
                    "result":"withdrawn" if cancelled else "verified"}])
            send("parallel" if p=="partial-team" else "schedule",models=members)
            for k in members:
                if p=="partial-team" and k==members[-1]: break
                send("speaking",member=k,phase="reply")
                send("reply",member=k,phase="reply",text=k+" "+p)
                time.sleep(.07)
            send("done")
        else:
            send("answer",text="received "+p+" "+r["chatID"])
        if p=="bad-exit": sys.exit(7)
        """#.write(to: worker, atomically: true, encoding: .utf8)
        let s = Workspace(supportDirectory: root, engineScript: worker)
        defer { s.shutdown() }
        let ids = [a.id,b.id,c.id,d.id]
        s.studioSection = .orchestration
        try check(s.deskColumns.ids == [ids[0]], "first render must contain selected chat")
        s.focusDesk(b.id, beside: true)
        s.focusDesk(c.id, beside: true)
        s.focusDesk(b.id, beside: true)
        try check(s.deskColumns.ids == [a.id,b.id,c.id] && s.selected == b.id, "stable IDs and no duplicate lane")
        s.focusDesk(d.id)
        try check(s.deskColumns.ids == [a.id,d.id,c.id], "replace only focused pane")
        s.closeDesk(d.id)
        try check(s.selected == a.id && s.deskColumns.ids == [a.id,c.id], "close without deleting")
        for width in stride(from: 655.0, through: 2260, by: 5) {
            for n in 1...3 {
                let layout = DeskLayout(width: width, count: n)
                let visible = min(layout.capacity, n)
                try check(width - layout.listWidth - layout.inspectorWidth - 4 >= Double(visible) * 284, "pane overflow")
                try check(visible >= min(n, 2), "lost side-by-side")
            }
        }
        let sentry = "volatile-" + UUID().uuidString
        func send(_ id: UUID, _ prompt: String) throws {
            s.updateDraft(prompt, in: id)
            try s.sendDeskDraft(id)
        }
        func queue(_ id: UUID, _ prompt: String) throws {
            s.updateDraft(prompt, in: id)
            try s.enqueueDeskDraft(id)
        }
        func chat(_ id: UUID) -> Chat { s.chats.first { $0.id == id }! }
        try send(a.id, "gate-A")
        try check(chat(b.id).draft == "原草稿", "unrelated draft changed")
        try send(b.id, "gate-B")
        try await until("two approvals") { s.pendingApprovals.count == 2 }
        try check(s.deskStatus(chat(a.id)) == .approval && s.deskStatus(chat(b.id)) == .approval, "approval routing")
        try queue(a.id,"A-2")
        try queue(a.id,"A-3")
        try queue(b.id,"B-2")
        s.startDeskQueue(a.id)
        s.startDeskQueue(a.id)
        s.startDeskQueue(b.id)
        s.updateDraft("B-draft-retained", in: b.id)
        s.updateDraft("A-draft-retained", in: a.id)
        s.focusDesk(c.id)
        try check(s.decide(true, for: "req-" + a.id.uuidString), "approval A")
        try check(!s.decide(true, for: "req-" + a.id.uuidString), "approval replay")
        try await until("queue A") { !s.isRunning(a.id) && chat(a.id).turns.count == 3 }
        try check(chat(a.id).turns.map(\.question) == ["gate-A","A-2","A-3"], "FIFO same chat")
        try check(chat(a.id).turns.allSatisfy { $0.answer.contains(a.id.uuidString) }, "wrong recipient")
        try check(chat(b.id).turns.count == 1 && s.approval(for: b.id) != nil, "B was released by A")
        try check(s.selected == c.id && chat(a.id).draft == "A-draft-retained", "background focus or draft stolen")
        try check(s.decide(false, for: "req-" + b.id.uuidString), "reject B")
        try await until("B pause") { !s.isRunning(b.id) }
        try check(chat(b.id).turns.count == 1 && s.deskQueues[b.id]?.armed == false, "rejection ignored")
        s.startDeskQueue(b.id)
        try await until("resume B") { !s.isRunning(b.id) }
        try check(chat(b.id).turns.count == 2 && chat(b.id).draft == "B-draft-retained", "resume B")
        print("PASS two concurrent sessions, exact approval/rejection, FIFO and independent drafts")

        try queue(c.id,sentry)
        try queue(c.id,sentry+"-2")
        s.startDeskQueue(c.id)
        try await until("first reply") { chat(c.id).turns.first?.replies?.isEmpty == false }
        try check(chat(c.id).turns.count == 1 && s.isRunning(c.id), "premature group advance")
        try await until("complete team") { !s.isRunning(c.id) }
        try check(chat(c.id).turns.count == 2 && chat(c.id).turns.allSatisfy { $0.replies?.count == 3 },
                  "multi-agent queue did not wait for final receipts")
        s.addMission(from: chat(c.id).turns[0], chatID: c.id)
        try check(s.missions.isEmpty, "private prompt escaped to persistent board")
        let snapshot = try await DeskGitSnapshot.read(chat(c.id), service: GitService(script: nil))
        try check(snapshot == nil,"private Git lookup")
        try queue(c.id,sentry+"-pending")
        s.save()
        let stored = String(decoding: try Data(contentsOf: archive), as: UTF8.self)
        try check(!stored.contains(sentry), "private content persisted")
        print("PASS group waits for 3 replies per turn, volatile transcript and pending queue stay in memory")

        try queue(d.id,"partial-team")
        try queue(d.id,"hold for missing speaker")
        s.startDeskQueue(d.id)
        try await until("partial group") { !s.isRunning(d.id) }
        try check(chat(d.id).turns.count == 1 && chat(d.id).turns.last?.replies?.count == 2 &&
                  s.deskQueues[d.id]?.notice.isEmpty == false, "last speaker was scheduled but never replied")
        try s.changeDeskItem(s.deskQueues[d.id]!.items[0].id, in:d.id, action:.remove)
        print("PASS incomplete parallel group cannot release the next task")

        let countBeforeBoard = chat(d.id).turns.count
        try queue(d.id, "cancelled-assignment")
        try queue(d.id, "finished-assignment")
        try queue(d.id, "after-team")
        s.startDeskQueue(d.id)
        try await until("cancelled assignment") { !s.isRunning(d.id) }
        try check(chat(d.id).turns.count == countBeforeBoard + 1 &&
                  chat(d.id).turns.last?.teamBoard?.first?.status == "cancelled" &&
                  s.deskQueues[d.id]?.items.count == 2 && s.deskQueues[d.id]?.notice.isEmpty == false,
                  "cancelled team task was treated as a successful delivery")
        s.startDeskQueue(d.id)
        try await until("finished assignment") { !s.isRunning(d.id) }
        try check(s.deskQueues[d.id] == nil && chat(d.id).turns.suffix(2).map(\.question) ==
                  ["finished-assignment","after-team"], "completed team task did not release dependent task")
        print("PASS team board overrides completed plan on cancellation, explicit restart handles success")

        let initialB = chat(b.id).turns.count
        try send(a.id, "gate-shared")
        try await until("shared gate") { s.approval(for: a.id) != nil }
        try queue(e.id, "after-shared")
        s.startDeskQueue(e.id)
        try check(s.deskQueues[e.id]?.armed == true && !s.isRunning(e.id), "parallel queued writes in same directory")
        try queue(b.id,"after-all")
        s.configureDeskWait(true, in:b.id)
        s.focusDesk(a.id)
        s.focusDesk(b.id)
        try check(s.deskQueues[b.id]?.waitUntilIdle == true && s.deskQueues[e.id]?.waitUntilIdle == false,
                  "wait preference must follow its session")
        s.startDeskQueue(b.id)
        s.configureDeskWait(false, in:b.id)
        try check(s.deskQueues[b.id]?.waitUntilIdle == true, "armed queue must preserve its start condition")
        try check(s.deskQueues[b.id]?.armed == true && !s.isRunning(b.id), "all-idle gate did not wait")
        try check(s.decide(true, for:"req-"+a.id.uuidString), "allow shared")
        try await until("shared then idle") { s.runs.isEmpty }
        try check(chat(e.id).turns.count == 1 && chat(b.id).turns.count == initialB + 1 &&
                  chat(e.id).turns.last!.finishedAt! <= chat(b.id).turns.last!.startedAt!, "all-idle ran before shared directory")

        try send(a.id,"gate-one")
        try send(e.id,"gate-two")
        try await until("two blockers") { s.pendingApprovals.count == 2 }
        try queue(b.id,"requires-both")
        s.startDeskQueue(b.id, whenIdle:true)
        try check(s.decide(true, for:"req-"+e.id.uuidString), "allow one of two")
        try await until("one remaining") { !s.isRunning(e.id) }
        try check(!s.isRunning(b.id) && s.deskQueues[b.id]?.armed == true, "premature all-idle release")
        try check(s.decide(false, for:"req-"+a.id.uuidString), "deny last blocker")
        try await until("blocked all") { s.runs.isEmpty }
        try check(chat(b.id).turns.count == initialB + 1 && s.deskQueues[b.id]?.armed == false &&
                  s.deskQueues[b.id]?.notice.isEmpty == false, "denied dependency released queue")
        try send(a.id, "gate-again")
        try await until("wait with interrupt") { s.approval(for: a.id) != nil }
        s.startDeskQueue(b.id, whenIdle:true)
        try send(b.id, "manual-first")
        try await until("manual sent") { !s.isRunning(b.id) }
        try check(s.decide(true, for:"req-"+a.id.uuidString), "finish previous dependency")
        try await until("manual protected") { s.runs.isEmpty }
        try check(chat(b.id).turns.last?.question == "manual-first" && s.deskQueues[b.id]?.armed == false,
                  "manual turn was followed by a stale queued request")
        try s.changeDeskItem(s.deskQueues[b.id]!.items[0].id, in:b.id, action:.remove)
        print("PASS same-directory sequencing, wait for all, denied dependency and manual intervention")

        // Two explicit sources, one not started yet. A later task on the
        // same source and an unrelated open approval must not delay release.
        try send(a.id, "gate-source")
        try send(e.id, "gate-unrelated")
        try queue(d.id, "gate-queued")
        try queue(b.id, "merge")
        try s.addDeskPrerequisite(a.id, to: b.id)
        try s.addDeskPrerequisite(d.id, to: b.id)
        try queue(d.id, "gate-later")
        do {
            try s.addDeskPrerequisite(b.id, to: d.id)
            throw Failure(description: "allowed queue cycle")
        } catch is GitIssue {}
        s.startDeskQueue(b.id)
        s.startDeskQueue(b.id)
        s.startDeskQueue(d.id)
        try await until("three open gates") { s.pendingApprovals.count == 3 }
        try check(s.decide(true, for:"req-"+d.id.uuidString), "allow named source")
        try await until("later work") { chat(d.id).turns.last?.question == "gate-later" && s.approval(for:d.id) != nil }
        try check(s.deskQueues[b.id]?.armed == true && !s.isRunning(b.id), "fan-in released too early")
        try check(s.decide(true, for:"req-"+a.id.uuidString), "allow final source")
        try await until("only selected sources") { chat(b.id).turns.last?.question == "merge" && !s.isRunning(b.id) }
        try check(s.pendingApprovals.count == 2 && s.deskQueues[b.id] == nil, "waited for unrelated or appended jobs")
        try check(s.decide(true, for:"req-"+d.id.uuidString) && s.decide(true, for:"req-"+e.id.uuidString), "cleanup gates")
        try await until("after selected") { s.runs.isEmpty }
        print("PASS exact running and queued prerequisites, fan-in, cycle guard and snapshot isolation")

        try queue(a.id,"fail")
        try queue(b.id,"keep held")
        try s.addDeskPrerequisite(a.id, to:b.id)
        s.startDeskQueue(b.id)
        s.startDeskQueue(a.id)
        try await until("blocked prerequisite") { s.runs.isEmpty }
        try send(a.id, "different work")
        try await until("manual success unrelated") { s.runs.isEmpty }
        s.startDeskQueue(b.id)
        try check(!s.isRunning(b.id) && s.deskQueues[b.id]?.hasFailedPrerequisite == true,
                  "a new attempt satisfied a failed prerequisite")
        s.removeDeskPrerequisite(a.id, from:b.id)
        try queue(a.id,"remove me")
        try s.addDeskPrerequisite(a.id, to:b.id)
        s.startDeskQueue(b.id)
        try s.changeDeskItem(s.deskQueues[a.id]!.items[0].id, in:a.id, action:.remove)
        try check(s.deskQueues[b.id]?.hasFailedPrerequisite == true && s.deskQueues[b.id]?.armed == false,
                  "lost prerequisite did not pause the dependent")
        s.removeDeskPrerequisite(a.id, from:b.id)
        try send(a.id,"gate-rejected")
        try s.addDeskPrerequisite(a.id, to:b.id)
        s.startDeskQueue(b.id)
        try await until("approval source") { s.approval(for:a.id) != nil }
        try check(s.decide(false, for:"req-"+a.id.uuidString), "deny source")
        try await until("after rejected source") { s.runs.isEmpty }
        try check(s.deskQueues[b.id]?.hasFailedPrerequisite == true && !s.isRunning(b.id), "denied prerequisite")
        s.removeDeskPrerequisite(a.id, from:b.id)
        try s.addDeskPrerequisite(c.id, to:b.id)
        s.startDeskQueue(b.id)
        s.pauseDeskQueue(b.id)
        s.startDeskQueue(c.id)
        try await until("paused follower") { s.runs.isEmpty }
        try check(s.deskQueues[b.id]?.prerequisites.first?.satisfied == true && chat(b.id).turns.last?.question == "merge",
                  "paused follower ran or lost its receipt")
        s.startDeskQueue(b.id)
        try await until("user unpause") { s.runs.isEmpty }
        try check(chat(b.id).turns.last?.question == "keep held", "no release after manual unpause")
        s.save()
        let storedAfter = String(decoding: try Data(contentsOf: archive), as: UTF8.self)
        try check(!storedAfter.contains(sentry) && !storedAfter.contains("prerequisites"), "dependency leaked private data")
        print("PASS failure, wrong receipt, deleted item, rejected approval, pause and private status-only bridge")

        try queue(d.id, "rolling")
        try queue(d.id, "after-rolling")
        s.startDeskQueue(d.id)
        try await until("rolling first gate") { s.approval(for:d.id)?.id == "inspect" }
        let actors = chat(d.id).group!.members
        let live = s.liveState(for: d.id)
        try check(Set(live.concurrent) == Set(actors.dropFirst().map(\.id)) &&
                  live.fragments[actors[1].id] == "slow" && live.fragments[actors[2].id] == "new work",
                  "refill cleared another worker's stream")
        try check(s.decide(true, for:"inspect"), "release inspection")
        try await until("rolling late gate") { s.approval(for:d.id)?.id == "inspect-late" }
        try check(s.liveState(for:d.id).fragments[actors[2].id] == "new work", "late result cleared next dispatch")
        try check(s.decide(true, for:"inspect-late"), "release late inspection")
        try await until("rolling completion") { s.runs.isEmpty }
        let rolled = chat(d.id).turns.last(where: { $0.question == "rolling" })!
        try check(rolled.discussionExpanded(latest:rolled.id, choice:nil) &&
                  !rolled.discussionExpanded(latest:rolled.id, choice:false) &&
                  !rolled.discussionExpanded(latest:UUID(), choice:nil) &&
                  rolled.discussionExpanded(latest:UUID(), choice:true),
                  "a summary hid the latest workers or ignored the user's disclosure choice")
        try check(rolled.deskBlocker == nil && chat(d.id).turns.last?.question == "after-rolling",
                  "rolling completion failed to release queue")
        guard let graph = rolled.workflow else { throw Failure(description:"no task graph") }
        func upstream(_ step: String) -> Set<String> {
            let node = graph.nodes.first { $0.stepID == step }
            return Set(graph.edges.filter { $0.to == node?.id }.compactMap { edge in
                graph.nodes.first { $0.id == edge.from }?.stepID
            })
        }
        try check(upstream("team-T3-1") == ["team-T2-1"] && upstream("team-T4-1") == ["team-T1-1","team-T3-1"],
                  "workflow inferred false edges from reply order")
        for n in 1...4 {
            let node = graph.nodes.first { $0.stepID == "team-T\(n)-1" }
            try check(node.map { rolled.workflowOutput(for: $0) } == "reply-\(n)", "reply bound to wrong attempt")
        }
        var missing = rolled
        missing.replies?.removeAll { $0.stepID == "team-T3-1" }
        try check(missing.deskBlocker != nil, "missing evidence released downstream despite a green task board")
        missing = rolled
        missing.teamBoard?[2].attempts = 2
        try check(missing.deskBlocker != nil, "stale attempt satisfied a retry")
        missing = rolled
        missing.replies?.removeAll { $0.summary }
        try check(missing.deskBlocker != nil, "team summary never arrived")
        var corrected = rolled
        corrected.steps.append(ToolStep(name:"plan_tasks", label:"", ok:false, detail:"bad dependency"))
        try check(corrected.deskBlocker != nil, "invalid batch allowed")
        corrected.steps.append(ToolStep(name:"plan_tasks", label:"", ok:true, detail:""))
        try check(corrected.deskBlocker == nil, "corrected atomic plan cannot release")
        corrected.steps.append(ToolStep(name:"read_file", label:"", ok:false, detail:"read failed"))
        try check(corrected.deskBlocker != nil, "planner suppressed unrelated failure")
        print("PASS rolling streams, stable per-attempt replies, exact split/join edges and terminal release")

        for name in ["bad-exit","bad-tool","bad-plan","fail","slow-stop"] {
            try queue(a.id,name)
            try queue(a.id,"DO NOT START")
            let before = chat(a.id).turns.count
            s.startDeskQueue(a.id)
            if name == "slow-stop" { s.stop(chatID: a.id) }
            try await until("failure " + name) { !s.isRunning(a.id) }
            try check(chat(a.id).turns.count == before + 1 && s.deskQueues[a.id]?.items.count == 1 &&
                      s.deskQueues[a.id]?.armed == false, "queue failed to hold after " + name)
            try s.changeDeskItem(s.deskQueues[a.id]!.items[0].id, in: a.id, action: .remove)
        }
        try queue(a.id,"first")
        try queue(a.id,"second")
        let task = s.deskQueues[a.id]!.items[1].id
        try s.changeDeskItem(task, in:a.id, action:.moveUp)
        try check(s.deskQueues[a.id]?.items.first?.prompt == "second", "reorder")
        try s.changeDeskItem(task, in:a.id, action:.restore)
        try check(chat(a.id).draft == "second", "restore")
        s.setVerificationGate(VerificationGateConfig(enabled:true), for: a.id)
        s.startDeskQueue(a.id)
        try check(!s.isRunning(a.id) && s.deskQueues[a.id]?.notice.isEmpty == false, "route drift")
        let beforePause = chat(d.id).turns.count
        try queue(d.id,"slow-pause")
        try queue(d.id,"held")
        s.startDeskQueue(d.id)
        s.pauseDeskQueue(d.id)
        try await until("paused queue") { !s.isRunning(d.id) }
        try check(chat(d.id).turns.count == beforePause + 1 && s.deskQueues[d.id]?.items.count == 1,"pause future only")
        try queue(b.id,"never replay")
        try s.addDeskPrerequisite(d.id, to:b.id)
        s.startDeskQueue(b.id)
        try check(s.deleteChat(d.id) && s.deskQueues[d.id] == nil, "orphan queue")
        try check(s.deskQueues[b.id]?.hasFailedPrerequisite == true && !s.isRunning(b.id), "deleted chat released follower")
        s.shutdown()
        let reopened = Workspace(supportDirectory: root, engineScript: worker)
        try check(reopened.runs.isEmpty && reopened.deskQueues.isEmpty &&
                  reopened.chats.first(where: { $0.id == c.id })?.turns.isEmpty == true,"replayed after launch")
        reopened.shutdown()
        print("PASS stop/failure/denial, pause, reorder, restore, route drift, removal and no replay")
        try await checkEditorFocus(in:root)
    }
}
