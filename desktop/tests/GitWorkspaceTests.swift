import Foundation
@testable import LocalAgentDesktop

@main struct GitWorkspaceTests {
    static func git(_ directory: URL, _ args: [String]) throws -> String {
        let process = Process(), output = Pipe()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/git")
        process.environment = ProcessInfo.processInfo.environment.filter { !$0.key.hasPrefix("GIT_") }
        process.arguments = ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false",
                             "-c", "user.name=Fixture", "-c", "user.email=fixture@localhost", "-C", directory.path] + args
        process.standardOutput = output
        try process.run()
        let bytes = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        precondition(process.terminationStatus == 0)
        return String(decoding: bytes, as: UTF8.self)
    }

    @MainActor static func waitFor(_ condition: () -> Bool) async throws {
        let deadline = Date().addingTimeInterval(8)
        while !condition(), Date() < deadline { try await Task.sleep(nanoseconds: 20_000_000) }
        precondition(condition(), "Timed out waiting for the native worker")
    }

    @MainActor static func ordinaryDelivery(_ tmp: URL, repo: URL, service: GitService) async throws {
        let nested = repo.appendingPathComponent("nested")
        try FileManager.default.createDirectory(at: nested, withIntermediateDirectories: true)
        let script = tmp.appendingPathComponent("worker.py")
        let source = """
        import json, sys
        from pathlib import Path
        request = json.loads(sys.stdin.readline())
        if request["op"] == "check":
            print(json.dumps({"kind": "model", "text": "fixture"}))
        else:
            Path(__file__).with_suffix(".json").write_text(json.dumps(request))
            print(json.dumps({"kind":"answer","text":"ok"}))
        """
        try source.write(to: script, atomically: true, encoding: .utf8)
        let store = Workspace(supportDirectory: tmp.appendingPathComponent("ordinary-profile"), gitService: service, engineScript: script)
        store.connect()
        try await waitFor { store.connection == .ready }
        store.openPrivateChat(workspace: nested.path)
        precondition(store.chat.group == nil)
        let link = try await service.request(GitWorkspace.self, GitRequest(op: "ordinary", source: nested.path))
        for name in ["same.txt", "other.txt"] {
            try "ready\n".write(to: repo.appendingPathComponent(name), atomically: true, encoding: .utf8)
        }
        var drafts = [GitReviewDraft]()
        for name in ["same.txt", "other.txt"] {
            let page = try await service.request(GitDiffPage.self, GitRequest(op: "lines", link: link, file: name))
            drafts.append(GitReviewDraft(file: name, line: page.lines.last!, comment: "修改 \(name)", baseline: "HEAD",
                                         branch: link.branch, gitDir: link.gitDir))
        }
        for group in [false, true] {
            if group { store.saveGroup(.standard, editing: nil) }
            let id = store.selected
            store.updateDraft("保留输入框文字")
            store.addAttachment(repo.appendingPathComponent("same.txt"))
            for draft in drafts {
                store.setReviewDraft(draft, chatID: id)
                store.enqueueReview(in: id)
            }
            store.editQueuedReview(at: 1, in: id)
            precondition(store.chat.gitReviewQueue == [drafts[0]] && store.chat.gitReviewDraft == drafts[1])
            store.enqueueReview(in: id)
            store.setReviewDraft(drafts[0], chatID: id)
            try await store.sendReviewFeedback(in: id, batch: true, expected: link)
            try await waitFor { !store.isRunning(id) }
            let payload = try JSONSerialization.jsonObject(with: Data(contentsOf: tmp.appendingPathComponent("worker.json"))) as! [String: Any]
            precondition(payload["workspace"] as? String == link.path && payload["gitReview"] as? Bool == true)
            precondition((payload["gitWorkspace"] as? [String: String]) == link.payload)
            precondition((payload["group"] != nil) == group && payload["attachments"] == nil)
            precondition((payload["prompt"] as? String) == GitReviewDraft.batchPrompt(drafts, branch: link.branch))
            precondition(store.chat.turns.count == 1 && store.chat.gitReviewQueue == [] && store.chat.gitReviewDraft == drafts[0])
            precondition(store.chat.workspace == nested.path && store.chat.draft == "保留输入框文字" && store.chat.draftAttachments?.count == 1)
        }
        let id = store.selected
        store.enqueueReview(in: id)
        try FileManager.default.removeItem(at: script)
        do {
            try await store.sendReviewFeedback(in: id, batch: true, expected: link)
            preconditionFailure("A worker that failed to launch consumed the queue")
        } catch {
            let saved = Workspace(supportDirectory: tmp.appendingPathComponent("ordinary-profile"), gitService: service)
            precondition(saved.chat.gitReviewQueue == [drafts[0]])
        }
    }

    @MainActor static func checkArenaWorkflow() async throws {
        let legacy = #"{"id":"E14B017D-F36F-42A1-A913-DBD560AE2E04","question":"old","answer":"ok","steps":[],"state":"complete"}"#
        let prior = try JSONDecoder().decode(Turn.self, from: Data(legacy.utf8))
        precondition(prior.arena == nil && prior.answer == "ok" && prior.state == .complete)

        let fm = FileManager.default
        let tmp = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString).resolvingSymlinksInPath()
        let repo = tmp.appendingPathComponent("project"), profile = tmp.appendingPathComponent("profile")
        try fm.createDirectory(at: repo, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: tmp) }
        _ = try git(repo, ["init", "-q"])
        _ = try git(repo, ["config", "--local", "user.name", "Fixture"])
        _ = try git(repo, ["config", "--local", "user.email", "fixture@localhost"])
        _ = try git(repo, ["config", "--local", "commit.gpgsign", "false"])
        let seed = repo.appendingPathComponent("seed.txt")
        try "base\n".write(to: seed, atomically: true, encoding: .utf8)
        _ = try git(repo, ["add", "seed.txt"])
        _ = try git(repo, ["commit", "-qm", "base"])
        let service = GitService(script: URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("desktop/git_workspace.py"))
        let info = try await service.request(GitRepository.self, GitRequest(op: "info", source: repo.path))

        let script = tmp.appendingPathComponent("arena.py")
        let source = #"""
        import json, sys, time
        from pathlib import Path

        request = json.loads(sys.stdin.readline())
        if request["op"] == "check":
            print(json.dumps({"kind": "model", "text": "fixture"}))
        elif request["op"] == "run":
            assert request["arenaContender"] and request["verificationGate"]["enabled"]
            assert not request["nativeMacControl"] and "chatDirectory" not in request
            assert "sourceGroup" not in request["contact"] and not request["history"]
            assert request["prompt"] == "生成独立文件"
            member = request["contact"]["id"]
            peer = {"host": "builder", "builder": "host"}[member]
            root = Path(__file__).resolve().parent
            checkout = Path(request["workspace"])
            assert str(checkout) == request["gitWorkspace"]["path"]
            assert checkout.resolve().parent == root / "profile" / "GitWorktrees"
            # Neither process can produce an answer until the other process has started.
            (root / (member + ".ready")).touch(exist_ok=False)
            deadline = time.monotonic() + 5
            while not ((root / (peer + ".ready")).exists() and (root / "resume").exists()):
                assert time.monotonic() < deadline, "Arena workers did not overlap"
                time.sleep(0.01)
            count = 2 if member == "builder" else 1
            name = member + ".txt"
            (checkout / name).write_text((member + "\n") * count)
            print(json.dumps({"kind": "usage", "inputTokens": 11, "outputTokens": count}))
            print(json.dumps({"kind": "delivery", "report": {"status": "passed", "command": "fixture",
                "exitCode": 0, "durationMs": 12, "repairAttempts": 0, "outputExcerpt": "private-test-output",
                "changedFiles": [{"path": name, "action": "created"}]}}))
            print(json.dumps({"kind": "answer", "text": name}))
        else:
            assert request["op"] == "arenaJudge" and not {"workspace", "gitWorkspace", "history"} & request.keys()
            assert request["settings"]["tools"] == "off"
            assert "private-test-output" not in request["prompt"] and "GitWorktrees" not in request["prompt"]
            job = json.loads(request["prompt"])
            entries = job["contenders"]
            assert job["task"] == "生成独立文件" and len(entries) == 2
            for c in entries:
                assert c["eligible"] and c["verification"]["status"] == "passed"
                assert c["stats"]["files"] == [c["summary"]] and c["usage"]["input"] == 11
            winner = next(c["chatID"] for c in entries if "builder.txt" in c["summary"])
            scores = [{"chatID": c["chatID"], "score": 93 if c["chatID"] == winner else 61,
                       "comment": c["summary"]} for c in reversed(entries)]
            result = {"recommendedChatID": winner, "reason": "两行内容", "scores": scores}
            print(json.dumps({"kind": "answer", "text": json.dumps(result)}))
        """#
        try source.write(to: script, atomically: true, encoding: .utf8)
        let store = Workspace(supportDirectory: profile, gitService: service, engineScript: script)
        store.connect()
        try await waitFor { store.connection == .ready }
        store.applyWorkspacePath(repo.path)
        let origin = store.selected
        store.updateDraft("原会话草稿")
        let players = store.privateRecipients.filter { ["host", "builder"].contains($0.contact?.member.id ?? "") }
        let judge = store.privateRecipients.first { $0.contact?.member.id == "reviewer" }!
        try await store.startArena(repository: info, recipients: players, prompt: "生成独立文件", verification: true, judge: judge)
        let controller = store.selected
        precondition(controller != origin && store.chat.gitWorkspace == nil)
        try await waitFor { ["host.ready", "builder.ready"].allSatisfy { fm.fileExists(atPath: tmp.appendingPathComponent($0).path) } }
        let active = store.chats.filter { $0.arenaParentID == controller }
        precondition(active.count == 2 && store.isRunning(controller) && !store.deleteChat(controller))
        for child in active {
            precondition(store.isRunning(child.id) && !store.canRun(child) && !store.canWriteCheckout(child.gitWorkspace!))
        }
        // Simulate reopening an archive after an interruption without disturbing the live run.
        let recovery = tmp.appendingPathComponent("recovery")
        try fm.createDirectory(at: recovery, withIntermediateDirectories: true)
        try fm.copyItem(at: profile.appendingPathComponent("conversations.json"), to: recovery.appendingPathComponent("conversations.json"))
        let interrupted = Workspace(supportDirectory: recovery, gitService: service, engineScript: nil)
        let stopped = interrupted.chat.turns.last!
        precondition(stopped.state == .stopped && stopped.arena?.contenders.map(\.state) == [.stopped, .stopped])
        precondition(interrupted.runs.isEmpty && stopped.arena?.winnerChatID == nil)
        try Data().write(to: tmp.appendingPathComponent("resume"))
        try await waitFor { store.chat.turns.last?.state != .working }
        guard let turn = store.chat.turns.last, turn.state == .complete, let battle = turn.arena else {
            preconditionFailure("Arena failed: \(store.chat.turns.last?.answer ?? "missing controller turn")")
        }
        precondition(battle.contenders.count == 2 && battle.winnerChatID == nil && battle.commitHash == nil)
        precondition(battle.repository == info && battle.verification && battle.reason == "两行内容")
        let children = battle.contenders.map { entry in store.chats.first { $0.id == entry.chatID }! }
        precondition(Set(children.map(\.workspace)).count == 2 && Set(children.compactMap { $0.gitWorkspace?.branch }).count == 2)
        for (entry, child) in zip(battle.contenders, children) {
            let member = child.contact!.member.id, name = member + ".txt"
            let count = member == "builder" ? 2 : 1
            precondition(child.gitWorkspace?.base == info.base && child.gitWorkspace?.path == child.workspace)
            precondition(entry.state == .complete && child.turns.last?.id == entry.turnID && !store.isRunning(child.id))
            precondition(child.turns.last?.answer == name && entry.summary == name && entry.comment == name)
            precondition(entry.elapsed != nil && entry.eligible)
            precondition(entry.deliveryReport?.status == "passed" && entry.deliveryReport?.changedFiles.map(\.path) == [name])
            precondition(entry.usage?.input == 11 && entry.usage?.output == count && entry.usage?.calls == 1)
            precondition(entry.stats?.files.map(\.path) == [name] && entry.stats?.changedFiles == 1)
            precondition(entry.stats?.addedLines == count && entry.stats?.removedLines == 0 && entry.stats?.commits == 0)
            precondition(entry.score == (member == "builder" ? 93 : 61))
            precondition(!fm.fileExists(atPath: repo.appendingPathComponent(name).path))
        }
        let winner = children.first { $0.contact?.member.id == "builder" }!
        let loser = children.first { $0.contact?.member.id == "host" }!
        precondition(battle.recommendedChatID == winner.id)

        // Invalid recommendations or incomplete/ambiguous score tables must never
        // modify a receipt, even if some of the individual scores are valid.
        var invalid = battle
        let winningID = winner.id.uuidString, losingID = loser.id.uuidString
        for (choice, second, points) in [(UUID().uuidString, losingID, 85), (winningID, winningID, 80), (winningID, losingID, 101)] {
            let verdict = """
            {"recommendedChatID":"\(choice)","reason":"untrusted","scores":[
                {"chatID":"\(winningID)","score":\(points),"comment":"test"},
                {"chatID":"\(second)","score":30,"comment":"test"}]}
            """
            do {
                try invalid.applyVerdict(verdict)
                preconditionFailure("Accepted an invalid judge response")
            } catch {
                precondition(invalid.recommendedChatID == winner.id && invalid.reason == battle.reason)
                precondition(invalid.contenders.map(\.score) == battle.contenders.map(\.score))
            }
        }

        // Reopen the archive before using the recommendation. No engine should need to run again.
        let restored = Workspace(supportDirectory: profile, gitService: service, engineScript: nil)
        precondition(restored.selected == controller && restored.chats.first { $0.id == origin }?.draft == "原会话草稿")
        let saved = restored.chat.turns.last!.arena!
        precondition(saved.recommendedChatID == winner.id && saved.reason == battle.reason)
        precondition(saved.contenders.map(\.chatID) == battle.contenders.map(\.chatID))
        for (entry, original) in zip(saved.contenders, battle.contenders) {
            precondition(entry.deliveryReport == original.deliveryReport && entry.score == original.score)
            precondition(entry.stats?.addedLines == original.stats?.addedLines && entry.usage?.total == original.usage?.total)
        }
        try "local\n".write(to: seed, atomically: true, encoding: .utf8)
        let blocked = try await restored.checkArenaMerge(turnID: turn.id, chatID: winner.id)
        precondition(!blocked.canApply && !blocked.reason.isEmpty)
        let local = try String(contentsOf: seed, encoding: .utf8)
        precondition(local == "local\n")
        try "base\n".write(to: seed, atomically: true, encoding: .utf8)
        let check = try await restored.checkArenaMerge(turnID: turn.id, chatID: winner.id)
        precondition(check.canApply && !check.snapshot.isEmpty)
        let candidate = URL(fileURLWithPath: winner.workspace).appendingPathComponent("builder.txt")
        let expected = try String(contentsOf: candidate, encoding: .utf8)
        precondition(expected == "builder\nbuilder\n")
        try "changed\n".write(to: candidate, atomically: true, encoding: .utf8)
        do {
            _ = try await restored.adoptArenaWinner(turnID: turn.id, chatID: winner.id, expectedSnapshot: check.snapshot)
            preconditionFailure("Applied a contender changed after confirmation")
        } catch {
            let head = try git(repo, ["rev-parse", "HEAD"])
            let status = try git(repo, ["status", "--porcelain"])
            precondition(head == info.base + "\n" && status.isEmpty && restored.chat.turns.last?.arena?.winnerChatID == nil)
        }
        try expected.write(to: candidate, atomically: true, encoding: .utf8)
        let fresh = try await restored.checkArenaMerge(turnID: turn.id, chatID: winner.id)
        precondition(fresh.canApply)
        let receipt = try await restored.adoptArenaWinner(turnID: turn.id, chatID: winner.id, expectedSnapshot: fresh.snapshot)
        let head = try git(repo, ["rev-parse", "HEAD"]).trimmingCharacters(in: .newlines)
        let changed = try git(repo, ["diff", "--name-only", info.base, "HEAD"])
        let status = try git(repo, ["status", "--porcelain"])
        let actual = try String(contentsOf: repo.appendingPathComponent("builder.txt"), encoding: .utf8)
        precondition(!receipt.commitHash.isEmpty && head.hasPrefix(receipt.commitHash) && receipt.changedFiles == 1)
        precondition(status.isEmpty && changed == "builder.txt\n" && actual == expected)
        precondition(fm.fileExists(atPath: loser.workspace))
        do {
            _ = try await restored.checkArenaMerge(turnID: turn.id, chatID: loser.id)
            preconditionFailure("An already decided battle reopened for a second adoption")
        } catch {
            precondition(restored.chat.turns.first?.arena?.winnerChatID == winner.id)
        }
        let warnings = try await restored.cleanupArenaLosers(turnID: turn.id)
        precondition(warnings.isEmpty && !fm.fileExists(atPath: loser.workspace) && fm.fileExists(atPath: winner.workspace))
        let reopened = Workspace(supportDirectory: profile, gitService: service, engineScript: nil)
        let result = reopened.chat.turns.last!.arena!
        precondition(result.winnerChatID == winner.id && result.commitHash == receipt.commitHash)
        precondition(reopened.chats.first { $0.id == winner.id }?.gitWorkspace == winner.gitWorkspace)
        precondition(!reopened.chats.contains { $0.gitWorkspace?.path == loser.workspace })
        let retired = reopened.chats.first { $0.id == loser.id }!
        precondition(retired.arenaRetired == true && !reopened.canRun(retired))
        precondition(retired.turns.first?.answer == "host.txt" && retired.turns.first?.deliveryReport?.status == "passed")
        print("Arena legacy decoding, overlapping workers, isolated files, delivery, usage, statistics, judge scores, merge confirmation, cleanup and archive reload passed")
    }

    @MainActor static func checkMissionGitDispatch() async throws {
        let fm = FileManager.default
        let tmp = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString).resolvingSymlinksInPath()
        let repo = tmp.appendingPathComponent("project"), profile = tmp.appendingPathComponent("profile")
        try fm.createDirectory(at: repo, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: tmp) }
        _ = try git(repo, ["init", "-q"])
        _ = try git(repo, ["config", "--local", "user.name", "Fixture"])
        _ = try git(repo, ["config", "--local", "user.email", "fixture@localhost"])
        _ = try git(repo, ["config", "--local", "commit.gpgsign", "false"])
        let seed = repo.appendingPathComponent("seed.txt")
        try "base\n".write(to: seed, atomically: true, encoding: .utf8)
        _ = try git(repo, ["add", "seed.txt"])
        _ = try git(repo, ["commit", "-qm", "base"])
        try "unsaved\n".write(to: seed, atomically: true, encoding: .utf8)
        func snapshot() throws -> [String] {
            try [["rev-parse", "HEAD"], ["branch", "--show-current"], ["status", "--porcelain"],
                 ["diff", "--no-ext-diff"], ["diff", "--cached"]].map { try git(repo, $0) }
        }
        let before = try snapshot()
        let service = GitService(script: URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("desktop/git_workspace.py"))
        let script = tmp.appendingPathComponent("worker.py")
        // Keep the actual process pipe, archive, worktree creation, stats, merge
        // preflight and adoption. Control only model responses and their timing.
        let source = #"""
        import json, time
        from pathlib import Path
        root = Path(__file__).resolve().parent
        req = json.loads(input())
        def emit(kind, **data):
            print(json.dumps(dict(kind=kind, **data)), flush=True)
        def wait(name):
            end = time.monotonic() + 20
            while not (root / name).exists():
                assert time.monotonic() < end
                time.sleep(.02)
        if req["op"] == "check":
            emit("model", text="fixture")
        elif req["op"] == "arenaJudge":
            entries = json.loads(req["prompt"])["contenders"]
            assert len(entries) == 3 and all(c["eligible"] for c in entries)
            winner = next(c["chatID"] for c in entries if c["summary"] == "builder.txt")
            scores = [dict(chatID=c["chatID"], score=90 if c["chatID"] == winner else 70,
                           comment=c["summary"]) for c in entries]
            emit("answer", text=json.dumps(dict(recommendedChatID=winner, reason="fixture", scores=scores)))
        elif req["prompt"] == "同项目其他会话":
            emit("approval", id="other", command="fixture", name="command")
            assert not json.loads(input())["allow"]
            emit("done")
        else:
            checkout = Path(req["workspace"])
            assert checkout.resolve().parent == root / "profile" / "GitWorktrees"
            assert req["gitWorkspace"]["path"] == str(checkout)
            assert (checkout / "seed.txt").read_text() == "base\n"
            assert req["verificationGate"] == dict(enabled=True, command="fixture check", autoRepair=True)
            archive = json.loads((root / "profile" / "conversations.json").read_text())
            card = next(m for m in archive["missions"] if m["prompt"] == req["prompt"])
            owner = next(c for c in archive["chats"] if c["id"] == card["linkedChatID"])
            assert owner["turns"][0]["id"] == card["linkedTurnID"]
            if req.get("arenaContender"):
                assert not req["nativeMacControl"] and "sopSteps" not in req
                assert req["checkpointID"] in [e["turnID"] for e in owner["turns"][0]["arena"]["contenders"]]
                member = req["contact"]["id"]
                wait("begin-race")
                if member == "builder":
                    emit("approval", id="player", command="fixture", name="command")
                    assert not json.loads(input())["allow"]
                wait("finish-race")
                name = member + ".txt"
            else:
                assert req["checkpointID"] == card["linkedTurnID"] and req["sopSteps"][0]["id"] == "locate"
                wait("finish-solo")
                name = "solo.txt"
            (checkout / name).write_text(req["prompt"])
            emit("answer", text=name)
        """#
        try source.write(to: script, atomically: true, encoding: .utf8)
        let store = Workspace(supportDirectory: profile, gitService: service, engineScript: script)
        defer { store.shutdown() }
        store.connect()
        try await waitFor { store.connection == .ready }
        store.applyWorkspacePath(repo.path)
        let origin = store.selected
        store.updateDraft("同项目其他会话")
        store.send()
        try await waitFor { store.approval(for: origin)?.id == "other" }
        store.updateDraft("保留草稿")
        store.showMissionControl()
        let solo = MissionCard(title: "独立分支", prompt: "独立执行", workspace: repo.path,
                               verificationEnabled: true, verificationCommand: "fixture check",
                               blueprintID: SOPBlueprint.presets[2].id, localOnly: true)
        let race = MissionCard(title: "三方竞赛", prompt: "并行执行", workspace: repo.path,
                               verificationEnabled: true, verificationCommand: "fixture check", localOnly: true)
        func row(_ card: MissionCard) -> MissionRow { store.missionRows().first { $0.id == card.id }! }
        try store.storeMission(solo)
        try store.storeMission(race)
        let ids = store.arenaCandidates(in: repo.path).filter { $0.contact != nil }.map(\.remoteID)
        precondition(ids.count == 3 && row(solo).stage == .backlog && row(race).stage == .backlog)
        let initialWorktrees = try git(repo, ["worktree", "list", "--porcelain"])
        do {
            try await store.dispatchMission(solo.id, to: .arena(ids))
            preconditionFailure("Dispatched an unsupported arena SOP")
        } catch { precondition(error.localizedDescription.contains("SOP")) }
        do {
            try await store.dispatchMission(race.id, to: .arena([ids[0], ids[0]]))
            preconditionFailure("Accepted duplicate contestants")
        } catch { precondition(row(race).card.linkedChatID == nil) }
        let afterRejection = try git(repo, ["worktree", "list", "--porcelain"])
        precondition(initialWorktrees == afterRejection && store.chats.count == 1 && store.dispatchingMissions.isEmpty)

        try await store.dispatchMission(solo.id, to: .worktree)
        let task = row(solo)
        guard let thread = task.chat, let link = thread.gitWorkspace else { preconditionFailure("Missing checkout") }
        precondition(task.stage == .inProgress && store.isRunning(thread.id) && thread.localOnly)
        precondition(link.branch.hasPrefix("local-agent/mission-" + solo.id.uuidString.prefix(8).lowercased()))
        precondition(task.turn?.id == task.card.linkedTurnID && task.turn?.sopSteps?.first?.id == "locate")
        precondition(store.selected == origin && store.chat.draft == "保留草稿" && store.studioSection == .monitor)
        precondition(store.approval(for: origin)?.id == "other" && task.approvals.isEmpty)
        do {
            try await store.dispatchMission(solo.id, to: .worktree)
            preconditionFailure("Dispatched an already bound task")
        } catch { precondition(store.chats.count == 2) }
        try Data().write(to: tmp.appendingPathComponent("finish-solo"))
        try await waitFor { !store.isRunning(thread.id) }
        precondition(row(solo).stage == .review && row(solo).turn?.answer == "solo.txt")
        let output = try String(contentsOf: URL(fileURLWithPath: link.path).appendingPathComponent("solo.txt"), encoding: .utf8)
        precondition(output == solo.prompt && !fm.fileExists(atPath: repo.appendingPathComponent("solo.txt").path))
        try await store.acceptMission(solo.id)
        precondition(row(solo).stage == .shipped && store.decide(false, for: "other"))
        try await waitFor { !store.isRunning(origin) }

        try await store.dispatchMission(race.id, to: .arena(ids))
        let racing = row(race)
        guard let parent = racing.chat, let turn = racing.turn, let battle = turn.arena else {
            preconditionFailure("Missing linked arena")
        }
        precondition(racing.stage == .inProgress && store.isRunning(parent.id) && battle.contenders.count == 3)
        let players = store.chats.filter { $0.arenaParentID == parent.id }
        precondition(Set(players.map(\.workspace)).count == 3 && Set(players.compactMap { $0.gitWorkspace?.branch }).count == 3)
        precondition(players.allSatisfy { store.isRunning($0.id) && $0.localOnly && $0.workspace != link.path })
        precondition(store.selected == origin && store.chat.draft == "保留草稿" && store.studioSection == .monitor)
        try Data().write(to: tmp.appendingPathComponent("begin-race"))
        try await waitFor { row(race).approvals.first?.id == "player" }
        precondition(row(race).stage == .review && store.missionRows().count == 2)
        precondition(store.decide(false, for: "player") && row(race).stage == .inProgress)
        try Data().write(to: tmp.appendingPathComponent("finish-race"))
        try await waitFor { !store.isRunning(parent.id) }
        let finished = row(race)
        guard let winner = finished.turn?.arena?.recommendedChatID else { preconditionFailure("Missing judge verdict") }
        precondition(finished.stage == .review && finished.turn?.arena?.winnerChatID == nil)
        store.select(parent.id)
        let blocked = try await store.checkArenaMerge(turnID: turn.id, chatID: winner)
        let afterExecution = try snapshot()
        precondition(!blocked.canApply && before == afterExecution && row(race).stage == .review)
        // Only the fixture restores its own dirty file and confirms the exact snapshot.
        try "base\n".write(to: seed, atomically: true, encoding: .utf8)
        let check = try await store.checkArenaMerge(turnID: turn.id, chatID: winner)
        precondition(check.canApply && !check.snapshot.isEmpty)
        let receipt = try await store.adoptArenaWinner(turnID: turn.id, chatID: winner, expectedSnapshot: check.snapshot)
        let changed = try git(repo, ["diff", "--name-only", battle.repository.base, "HEAD"])
        precondition(changed == "builder.txt\n" && row(race).stage == .shipped)
        let reopened = Workspace(supportDirectory: profile, gitService: service, engineScript: nil)
        let persisted = reopened.missionRows()
        precondition(persisted.count == 2 && persisted.allSatisfy { $0.stage == .shipped && !$0.live })
        let result = persisted.first { $0.id == race.id }!
        precondition(result.chat?.id == parent.id && result.turn?.id == turn.id && result.turn?.arena?.commitHash == receipt.commitHash)
        print("Mission Git dispatch, isolation, SOP rejection, independent approvals, arena adoption and persisted stages passed")
    }

    @MainActor static func main() async throws {
        try await checkMissionGitDispatch()
        try await checkArenaWorkflow()
        let fm = FileManager.default
        let tmp = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString).resolvingSymlinksInPath()
        let repo = tmp.appendingPathComponent("project"), profile = tmp.appendingPathComponent("profile")
        try fm.createDirectory(at: repo, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: tmp) }
        let script = URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("desktop/git_workspace.py")
        let service = GitService(script: script)
        let store = Workspace(supportDirectory: profile, gitService: service)
        _ = try git(repo, ["init", "-q"])
        try "base\n".write(to: repo.appendingPathComponent("same.txt"), atomically: true, encoding: .utf8)
        _ = try git(repo, ["add", "."])
        _ = try git(repo, ["commit", "-qm", "base"])
        let info = try await service.request(GitRepository.self, GitRequest(op: "info", source: repo.path))
        store.applyWorkspacePath(repo.path)
        let choices = Array(PrivateRecipient.directory(chats: store.chats, current: store.chat).filter { $0.contact != nil }.prefix(2))
        let oldID = store.selected
        try await store.createGitChats(repository: info, recipients: choices, title: "并行任务")
        let tasks = store.chats.filter { $0.gitWorkspace != nil }
        precondition(tasks.count == 2 && tasks[0].id == store.selected && tasks[0].workspace != tasks[1].workspace)
        store.startNewSessionWithCurrentAgent()
        let ordinary = store.selected
        precondition(store.chat.workspace == tasks[0].workspace && store.chat.gitWorkspace == nil)
        precondition(Set(store.siblingDirectChats(for: store.chat).map(\.id)) == Set([ordinary, tasks[0].id]))
        store.select(tasks[0].id)
        store.startNewSessionWithCurrentAgent()
        precondition(store.selected == ordinary)
        do {
            _ = try await store.removeManagedChat(tasks[0].id)
            preconditionFailure("Removed a checkout still used by an ordinary session")
        } catch {
            precondition(fm.fileExists(atPath: tasks[0].workspace) && store.chats.contains { $0.id == tasks[0].id })
        }
        precondition(store.deleteChat(ordinary))
        store.select(tasks[0].id)
        for (index, task) in tasks.enumerated() {
            precondition(task.gitWorkspace?.base == info.base && task.contact?.remoteID == choices[index].contact?.remoteID)
            try "worker \(index)\n".write(to: URL(fileURLWithPath: task.workspace).appendingPathComponent("same.txt"), atomically: true, encoding: .utf8)
        }
        let first = tasks[0], second = tasks[1]
        let patch = try await service.request(GitDiffPage.self, GitRequest(op: "lines", link: first.gitWorkspace, file: "same.txt"))
        let line = patch.lines.first { $0.kind == "add" }!
        let feedback = GitReviewDraft(file: "same.txt", line: line, comment: "再改这一行")
        store.updateDraft("原聊天草稿")
        store.setReviewDraft(feedback, chatID: first.id)
        store.select(second.id)
        precondition(store.chat.gitReviewDraft == nil)
        let restored = Workspace(supportDirectory: profile, gitService: service)
        restored.select(first.id)
        precondition(restored.chat.gitWorkspace == first.gitWorkspace && restored.chat.gitReviewDraft == feedback)
        precondition(restored.chat.draft == "原聊天草稿")
        restored.select(second.id)
        do {
            try await restored.sendReviewFeedback(in: first.id)
            preconditionFailure("Cross-chat feedback delivered")
        } catch { precondition(restored.chat.turns.isEmpty) }
        restored.select(first.id)
        restored.enqueueReview(in: first.id)
        let other = URL(fileURLWithPath: first.workspace).appendingPathComponent("other.txt")
        try "other\n".write(to: other, atomically: true, encoding: .utf8)
        let otherPatch = try await service.request(GitDiffPage.self, GitRequest(op: "lines", link: first.gitWorkspace, file: "other.txt"))
        let another = GitReviewDraft(file: "other.txt", line: otherPatch.lines.last!, comment: "第二处")
        restored.setReviewDraft(another, chatID: first.id)
        restored.enqueueReview(in: first.id)
        let persisted = Workspace(supportDirectory: profile, gitService: service)
        let queue = persisted.chat.gitReviewQueue!
        precondition(queue == [feedback, another])
        let prompt = GitReviewDraft.batchPrompt(queue, branch: first.gitWorkspace!.branch)
        precondition(prompt.contains("same.txt") && prompt.contains("other.txt") && prompt.contains("第二处"))
        try "changed\n".write(to: other, atomically: true, encoding: .utf8)
        do {
            try await persisted.sendReviewFeedback(in: first.id, batch: true)
            preconditionFailure("Stale review delivered")
        } catch {
            precondition(error.localizedDescription.contains("第 2 条") && error.localizedDescription.contains("other.txt"))
            precondition(persisted.chat.gitReviewQueue == queue && persisted.chat.turns.isEmpty)
        }
        // Seed a completed turn in the fixture archive so branching exercises the normal store entry point.
        let fixtureURL = profile.appendingPathComponent("conversations.json")
        var fixture = try JSONSerialization.jsonObject(with: Data(contentsOf: fixtureURL)) as! [String: Any]
        var records = fixture["chats"] as! [[String: Any]]
        let turn = Turn(question: "测试分支", state: .complete)
        records[records.firstIndex { $0["id"] as? String == first.id.uuidString }!]["turns"] = try JSONSerialization.jsonObject(with: JSONEncoder().encode([turn]))
        let fixtureIndex = records.firstIndex { $0["id"] as? String == first.id.uuidString }!
        records[fixtureIndex].removeValue(forKey: "gitReviewQueue")
        records[fixtureIndex]["gitReviewDraft"] = try JSONSerialization.jsonObject(with: JSONEncoder().encode(feedback))
        var legacyCopy = records[fixtureIndex]
        let legacyID = UUID()
        legacyCopy["id"] = legacyID.uuidString
        records.insert(legacyCopy, at: 0)
        fixture["chats"] = records
        try JSONSerialization.data(withJSONObject: fixture).write(to: fixtureURL)
        let branchStore = Workspace(supportDirectory: profile, gitService: service)
        precondition(branchStore.chats.first { $0.id == legacyID }?.gitWorkspace == nil)
        precondition(branchStore.chats.first { $0.id == legacyID }?.workspace == first.projectDirectory)
        precondition(branchStore.chats.first { $0.id == legacyID }?.gitReviewQueue?.first?.gitDir == first.gitWorkspace?.gitDir)
        precondition(branchStore.chat.gitReviewDraft == nil && branchStore.chat.gitReviewQueue == [feedback])
        branchStore.branchDirect(through: turn.id)
        precondition(branchStore.selected != first.id && branchStore.chat.gitWorkspace == nil && branchStore.chat.workspace == first.projectDirectory)
        restored.select(oldID)
        let before = try git(repo, ["worktree", "list", "--porcelain"])
        let archive = profile.appendingPathComponent("conversations.json")
        try fm.removeItem(at: archive)
        try fm.createDirectory(at: archive, withIntermediateDirectories: false)
        do {
            try await restored.createGitChats(repository: info, recipients: choices, title: "rollback")
            preconditionFailure("Creation should have failed to save")
        } catch {
            let after = try git(repo, ["worktree", "list", "--porcelain"])
            precondition(before == after && restored.selected == oldID && restored.chats.count == store.chats.count)
        }
        do {
            try await restored.removeManagedChat(first.id)
            preconditionFailure("Checkout deleted while archive unavailable")
        } catch {
            precondition(fm.fileExists(atPath: first.workspace) && restored.chats.contains { $0.id == first.id })
        }
        try fm.removeItem(at: archive)
        restored.save()
        _ = try git(URL(fileURLWithPath: first.workspace), ["switch", "--detach", "-q"])
        do {
            try await restored.removeManagedChat(first.id)
            preconditionFailure("Removed a checkout on a different branch")
        } catch {
            let saved = Workspace(supportDirectory: profile, gitService: service)
            precondition(saved.chats.first { $0.id == first.id }?.gitWorkspace == first.gitWorkspace)
        }
        _ = try git(URL(fileURLWithPath: first.workspace), ["switch", "-q", first.gitWorkspace!.branch])
        try await restored.removeManagedChat(first.id)
        precondition(!fm.fileExists(atPath: first.workspace) && !restored.chats.contains { $0.id == first.id })
        precondition(restored.deleteChat(second.id) && fm.fileExists(atPath: second.workspace))
        precondition(toolTitles["mac_ui"] == "操作界面" && toolTitles["list_chat_directory"] == "查看群目录")
        restored.showMacControl()
        precondition(restored.studioSection == .monitor && restored.monitorSection == "电脑控制")
        try await ordinaryDelivery(tmp, repo: repo, service: service)
        print("Git isolation, legacy migration, ordinary private/group dispatch, cross-file queues, stale anchors, worker launch failure, archive rollback, cleanup and monitor routing passed")
    }
}
