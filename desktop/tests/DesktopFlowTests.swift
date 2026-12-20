import AppKit
import Foundation
import CryptoKit
@testable import LocalAgentDesktop

@main @MainActor
struct DesktopFlowTests {
    static let fm = FileManager.default
    static let sources = URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
    static func check(_ result: Bool,_ message:String) throws {
        if !result { throw CheckpointIssue(message) }
    }
    static func wait(_ label:String,seconds:Double=12, until predicate: () -> Bool) async throws {
        let deadline = Date().addingTimeInterval(seconds)
        while !predicate() {
            if Date() > deadline { throw CheckpointIssue("timeout waiting for " + label) }
            try await Task.sleep(for:.milliseconds(35))
        }
    }
    static func create(_ directory: URL) throws {
        try fm.createDirectory(at:directory,withIntermediateDirectories:true)
    }
    static func text(_ url:URL) throws -> String { try String(contentsOf:url,encoding:.utf8) }
    static func write(_ text:String,_ url:URL) throws {
        try text.write(to:url,atomically:true,encoding:.utf8)
        try fm.setAttributes([.modificationDate:Date().addingTimeInterval(-8)],ofItemAtPath:url.path)
    }
    static func digest(_ url:URL) throws -> String {
        SHA256.hash(data:try Data(contentsOf:url)).map{String(format:"%02x",$0)}.joined()
    }
    static func fixture(_ state:URL) throws -> (Process,String) {
        let pipe = Pipe(), server = Process()
        server.executableURL = URL(fileURLWithPath:"/usr/bin/python3")
        server.arguments = ["-I","-B","-u",sources.appendingPathComponent("desktop/tests/desktop_fixture.py").path,state.path]
        server.standardOutput = pipe
        try server.run()
        let address = String(data:pipe.fileHandleForReading.availableData,encoding:.utf8)?.trimmingCharacters(in:.whitespacesAndNewlines) ?? ""
        try check(address.hasPrefix("http://127.0.0.1:"),"unexpected test endpoint")
        return (server,address)
    }
    static func main() async {
        do { try await run() }
        catch { print("FAIL DesktopFlowTests",error.localizedDescription);exit(1) }
    }
    static func run() async throws {
        _ = NSApplication.shared
        NSApp.setActivationPolicy(.prohibited)
        let base = fm.temporaryDirectory.appendingPathComponent("LocalAssistantNative-\(UUID())").resolvingSymlinksInPath()
        try create(base)
        defer { try? fm.removeItem(at:base) }
        let settings = UserDefaults.standard
        let old = settings.object(forKey:"localModelEndpoint")
        defer { settings.set(old,forKey:"localModelEndpoint") }
        let state = base.appendingPathComponent("test-server")
        let (server,address) = try fixture(state)
        defer { if server.isRunning { server.terminate(); server.waitUntilExit() } }
        try clockTests()
        try sourcePreviewTests(base)
        try await browserChecks(address,state)
        let script = URL(fileURLWithPath:ProcessInfo.processInfo.environment["DESKTOP_TEST_ENGINE"] ??
                         sources.appendingPathComponent("desktop/bridge.py").path)
        let root = base.appendingPathComponent("work")
        let inbox = base.appendingPathComponent("inbox")
        let storage = base.appendingPathComponent("store")
        try create(root)
        try create(inbox)
        let store = Workspace(supportDirectory:storage,engineScript:script)
        store.localEndpoint = address+"/v1"
        store.openPrivateChat(workspace:root.path,createNew:true)
        let id = store.selected
        try check(store.chat.group == nil && store.chat.projectKey==root.path,"isolated direct destination")
        try serviceChecks(store,inbox)
        let draftFile = inbox.appendingPathComponent("已存在.txt")
        try write("已有资料",draftFile)
        let source = ComposerAttachment(path:draftFile.path)
        let goal = DeliveryGoal(format:.document,requirement:"保留目标")
        try check(store.stageWork("USER_DRAFT_SENTINEL",files:[source],goal:goal),"prepare draft")
        await store.assess(store.chat)
        try check(store.materialsCanSend && store.materialSelection(store.chat)?.allRead == true,"preflight")
        let info = store.materialSelection(store.chat)!.entries
        let extra = base.appendingPathComponent("临时资料.txt")
        try write("new",extra)
        store.materialDrafts[id]?.extraction="cache-placeholder"
        store.materialDrafts[id]?.confirmedCloud="old"
        store.materialDrafts[id]?.allowPartial=true
        store.addAttachment(extra)
        try check(!store.materialsCanSend && store.materialSelection(store.chat)?.confirmedCloud == "" &&
                  store.materialSelection(store.chat)?.allowPartial==false, "editing the list resets consent")
        try check(store.materialSelection(store.chat)?.extraction=="cache-placeholder","append preserves cached extraction for revalidation")
        store.removeAttachment(store.chat.draftAttachments!.last!.id)
        try check(!store.materialsCanSend && store.materialSelection(store.chat)?.extraction=="cache-placeholder","removal must recheck remaining files")
        await store.assess(store.chat)
        try check(store.materialsCanSend && store.materialSelection(store.chat)?.entries.count==1,"revalidate edited selection")
        try check(store.stageReview(info,sources:[source],turn:nil,member:nil),"review staging")
        try check(store.chat.draftAttachments?.first?.reviewOnly==true,"review is isolated")
        try check(store.chat.parkedDraft?.goal == goal && store.chat.parkedDraft?.files == [source],"park draft and attachments")
        store.restoreDraft()
        try check(store.chat.draft=="USER_DRAFT_SENTINEL" && store.chat.draftGoal == goal && store.chat.draftAttachments == [source],"draft restoration")
        print("PASS native menu icon with isolated file pasteboard, synthetic Finder and text services, attachment assessment and draft preservation")
        let runner=store.routineRunner
        runner.start(store)
        store.connect()
        try await wait("fixture local model"){ store.connection == .ready }
        var rule = DesktopRoutine()
        rule.title="追踪新资料"
        rule.prompt="核查新资料并生成一份清单。"
        rule.trigger = .folder
        rule.folder = inbox.path
        rule.allowNewFiles=true
        rule.goal=DeliveryGoal(format:.inventory)
        try await runner.configure(rule,for:id)
        let ruleID=rule.id
        func current()->DesktopRoutine { store.routine(ruleID,in:id)! }
        try check(current().seen.count==1 && current().active,"baseline contains the one pre-existing file")
        await runner.tick()
        try check(store.chat.turns.isEmpty,"baseline must not be submitted")
        let file=inbox.appendingPathComponent("合同.txt")
        try write("本地资料 08",file)
        let firstDigest=try digest(file)
        try fm.copyItem(at:file,to:inbox.appendingPathComponent("副本.txt"))
        try write("offline",state.appendingPathComponent("offline"))
        store.connect()
        try await wait("offline status"){store.connection == .offline}
        await runner.tick()
        try check(current().state == .offline && store.chat.turns.isEmpty,"offline does not start a turn")
        try fm.removeItem(at:state.appendingPathComponent("offline"))
        try await wait("connection probe"){store.connection != .checking}
        store.connect()
        try await wait("model recovery"){store.connection == .ready}
        async let one:Void = runner.tick()
        async let two:Void = runner.tick()
        _ = await (one,two)
        try await wait("folder task"){ !store.isRunning(id) }
        let completed=store.chat.turns.last
        try check(completed?.state == .complete,"scheduled task failed "+(completed?.answer ?? current().note))
        try check(current().state == .ready && current().seen.count==2 && current().submitted.isEmpty,
                  "settled state after deduplication "+current().note)
        try check(store.chat.turns.count==1 && completed?.sourceFiles?.count==1,"one run for two byte-identical inputs")
        try check(store.outstandingRoutines.count == 1 && store.keepForRoutines,"menu notification and stay active")
        try check(store.chat.draft=="USER_DRAFT_SENTINEL" && store.chat.draftAttachments == [source] && store.chat.draftGoal == goal,"schedule cannot consume draft")
        try check(try digest(file)==firstDigest,"unchanged input bytes")
        try check(completed?.resultFiles.count==1,"scheduled file receipt")
        let output=completed!.resultFiles[0]
        let url=root.appendingPathComponent(output.path)
        try check(output.path.hasPrefix("自动化成果/") && fm.fileExists(atPath:url.path),"new output only")
        let book=try await store.featureEngine().localReply(["op":"evidence","workspace":root.path,
                      "item":ComposerAttachment(path:url.path).payload()],as:EvidenceData.self)
        try check(book.rows.count==2 && book.rows[1].cells?["A2"] != nil,"real Excel preview")
        let lastNote=current().note
        await runner.tick()
        try check(store.chat.turns.count==1 && current().note==lastNote,"idle polling retains the result")
        let callLog=try text(state.appendingPathComponent("calls"))
        try check(!callLog.contains("true") && !callLog.contains("run_command") && !callLog.contains("web_page"),"no draft or foreground tools in request")
        let firstRun=completed!.id
        let revision=try await store.featureEngine().localReply(["op":"saveEdition","workspace":root.path,"path":output.path,"digest":book.digest,
               "location":"A2","original":book.rows[1].cells!["A2"]!,"new":"人工复核"],as:CheckpointFile.self)
        store.recordRevision(turnID:firstRun,file:revision,chatID:id)
        let revisedURL=root.appendingPathComponent(revision.path)
        try check(fm.fileExists(atPath:revisedURL.path) && fm.fileExists(atPath:url.path),"old and revised workbooks coexist")
        let changed=try await store.featureEngine().localReply(["op":"evidence","workspace":root.path,
                     "item":ComposerAttachment(path:revisedURL.path).payload()],as:EvidenceData.self)
        try check(changed.rows[1].cells?["A2"]=="人工复核","native revision readback")
        store.shutdown()
        print("PASS real bridge, offline / reconnect, concurrent timer deduplication, Excel receipt, revision and readback")
        let relaunched=Workspace(supportDirectory:storage,engineScript:script)
        relaunched.localEndpoint=address+"/v1"
        let next=relaunched.routineRunner
        next.start(relaunched)
        relaunched.connect()
        try await wait("relaunch model"){relaunched.connection == .ready}
        await next.tick()
        try check(relaunched.chat.turns.count==1 && relaunched.chat.turns.first?.resultFiles.count==2,"restart receipt and file deduplication")
        try check(relaunched.selected==id && relaunched.chat.draftGoal==goal && relaunched.chat.draftAttachments==[source],"restart draft and selected chat")
        try write("本地资料 09",file)
        await next.tick()
        try await wait("second folder task"){!relaunched.isRunning(id)}
        let rerun=relaunched.routine(ruleID,in:id)!
        try check(relaunched.chat.turns.count==2 && rerun.seen.count==3,
                  "new bytes with same name, turns \(relaunched.chat.turns.count) seen \(rerun.seen.count) \(rerun.state) \(rerun.note) \(relaunched.chat.turns.last?.answer ?? "")")
        try check(try digest(url)==book.digest,"second run did not overwrite the first")
        var pause=relaunched.routine(ruleID,in:id)!
        pause.state = .paused
        try check(relaunched.storeRoutine(pause,for:id),"pause routine")
        try write("本地资料 10",file)
        await next.tick()
        try check(relaunched.chat.turns.count==2,"no action while paused")
        var timed=DesktopRoutine()
        timed.title="间隔验收"
        timed.prompt="只返回一条状态。"
        timed.trigger = .interval
        timed.interval=1
        try await next.configure(timed,for:id,now:Date().addingTimeInterval(-600))
        await next.tick()
        let missed=relaunched.routine(timed.id,in:id)!
        try check(missed.state == .missed && relaunched.chat.turns.count==2,"wake must not burst-run missed periods")
        var catchup=missed
        catchup.acknowledge(retry:true,now:Date())
        try check(relaunched.storeRoutine(catchup,for:id),"confirm the missed run")
        await next.tick()
        try await wait("one catchup"){!relaunched.isRunning(id)}
        try check(relaunched.chat.turns.count==3 && relaunched.routine(timed.id,in:id)?.state == .ready,"exactly one catchup")
        var interrupted = relaunched.routine(timed.id,in:id)!
        interrupted.state = .running
        interrupted.lastTurnID=UUID()
        try check(relaunched.storeRoutine(interrupted,for:id),"stage crash data")
        relaunched.shutdown()
        let recovered=Workspace(supportDirectory:storage,engineScript:script)
        let unknown=recovered.routine(timed.id,in:id)!
        try check(unknown.state == .review && unknown.unread && !unknown.due(Date.distantFuture),"no replay after a crash")
        try check(recovered.chat.turns.count==3 && recovered.chat.draft=="USER_DRAFT_SENTINEL","safe reload")
        print("PASS restart, changed file, pause, sleep/wake simulation, missed catch-up once and interruption recovery")
        recovered.localEndpoint=address+"/v1"
        recovered.connect()
        try await wait("reload model"){ recovered.connection == .ready }
        recovered.routineRunner.start(recovered)
        let fresh = recovered.routine(ruleID,in:id)!
        var active=fresh
        active.state = .ready
        try check(recovered.storeRoutine(active,for:id),"reactivate rule")
        try fm.moveItem(at:inbox,to:base.appendingPathComponent("retired"))
        try create(inbox)
        await recovered.routineRunner.tick()
        try check(recovered.routine(ruleID,in:id)?.state == .review && recovered.chat.turns.count==3,"replaced directory blocks the job")
        recovered.openPrivateChat(workspace:root.path,createNew:true)
        let clean=recovered.selected
        recovered.updateDraft("FIXTURE_PAUSE 请用 write_file 创建 after-resume.txt")
        recovered.send()
        try await wait("model prepares tool"){fm.fileExists(atPath:state.appendingPathComponent("pre-tool").path)}
        recovered.pauseWork(true,chatID:clean)
        try await wait("worker paused"){recovered.runs[clean]?.live.paused == true}
        let resumed=root.appendingPathComponent("after-resume.txt")
        try write("release",state.appendingPathComponent("return-tool"))
        try await Task.sleep(for:.milliseconds(450))
        try check(!fm.fileExists(atPath:resumed.path) && recovered.isRunning(clean),"no write while paused")
        recovered.pauseWork(false,chatID:clean)
        try await wait("worker completes"){ !recovered.isRunning(clean) }
        try check(try text(resumed)=="resumed","resumed exactly once")
        try check(recovered.chat.turns.last?.steps.filter({$0.name=="write_file" && $0.ok}).count==1,"one confirmed write on resume")
        recovered.shutdown()
        print("PASS replaced directory blocked, pause before write and resume once")
        print("Desktop workflow checks passed")
    }

    static func sourcePreviewTests(_ root:URL) throws {
        let event = try JSONDecoder().decode(EngineEvent.self,from:Data(#"{"kind":"resultInfo","text":"10 份","materials":[{"id":2,"name":"test.pdf","notes":[],"state":"ready","length":111,"included":111,"assessment":"超出 10 天","inspect":true}]}"#.utf8))
        try check(event.materials?.first?.assessment == "超出 10 天" && event.materials?.first?.needsReview == true,"receive per-source verdict with final file receipt")
        let simple = try JSONDecoder().decode(EngineEvent.self,from:Data(#"{"kind":"resultInfo","text":"文稿已读回"}"#.utf8))
        try check(simple.materials==nil,"file-only receipt preserves original sources")
        let app="com.apple.TextEdit"
        try check(!MacUIRequest(app:app, action:"insert_text").routineEdit,"legacy members must approve each step")
        try check(!MacUIRequest(app:app,action:"set_text",takeover:false).routineEdit,"cooperative mode")
        try check(MacUIRequest(app:app,action:"set_text",takeover:true).routineEdit,"explicit front control")
        try check(!MacUIRequest(app:app,action:"click",takeover:true).routineEdit,"click never included in a typing grant")
        let url=root.appendingPathComponent("source.dat")
        try write("original",url)
        let expected=try digest(url)
        let original=try SourcePreview.snapshot(url,expected:expected)
        try check(original == Data("original".utf8),"correct original before preview")
        try write("other",url)
        let stale=try SourcePreview.snapshot(url,expected:expected)
        try check(stale==nil,"no stale source highlights")
        let link=root.appendingPathComponent("link.dat")
        try fm.createSymbolicLink(at:link,withDestinationURL:url)
        let bytes=try? SourcePreview.snapshot(link,expected:digest(url))
        try check(bytes==nil,"do not follow a replacement link")
        let fixture=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:60,pixelsHigh:40,bitsPerSample:8,
                         samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        let image=SourcePreview.image(fixture.representation(using:.png,properties:[:])!,ext:"png",location:"图像第 3 行")!
        try check(SourcePreview.detail(image,at:[0.05,0.6,0.75,0.1]) != nil,"crop recognized line")
        try check(SourcePreview.detail(image,at:[0.5,0.9,-1.0,0.2]) == nil,"reject invalid crop")
        print("PASS explicit desktop modes, verified source bytes, replacement, link refusal and OCR magnification")
    }

    static func clockTests() throws {
        var cal=Calendar(identifier:.gregorian)
        cal.timeZone=TimeZone(identifier:"Asia/Shanghai")!
        let now=cal.date(from:DateComponents(year:2026,month:12,day:12,hour:10))!
        var task=DesktopRoutine()
        task.trigger = .daily
        let day=task.nextTime(after:now,calendar:cal)!
        try check(cal.component(.day,from:day)==13 && cal.component(.hour,from:day)==9,"daily boundary")
        task.trigger = .weekly
        let week=task.nextTime(after:now,calendar:cal)!
        try check(cal.component(.weekday,from:week)==2 && cal.component(.day,from:week)==14,"weekly boundary")
        task.state = .running
        task.recover()
        try check(task.state == .review && !task.due(.distantFuture),"review lock")
        task.acknowledge(retry:false,now:now)
        try check(task.state == .ready && !task.unread,"skip and reschedule")
        task.state = .running
        var turn=Turn(question:"offline",state:.stopped)
        turn.routineID=task.id
        turn.routineOffline=true
        task.lastTurnID=turn.id
        task.settle(turn,now:now)
        try check(task.state == .offline,"offline before any action is retryable")
        turn.steps.append(ToolStep(name:"write_file",label:"file",ok:true,detail:""))
        task.state = .running
        task.settle(turn,now:now)
        try check(task.state == .review,"unknown outcome is not retried")
        print("PASS calendar, skip, offline and uncertain write transitions")
    }

    static func serviceChecks(_ store:Workspace,_ folder:URL) throws {
        let board=NSPasteboard.withUniqueName()
        defer { board.releaseGlobally() }
        let url=folder.appendingPathComponent("Service.txt")
        try write("text",url)
        board.writeObjects([url as NSURL])
        store.handoff.store=store
        let status = AssistantStatusItem(store:store)
        defer { status.shutdown() }
        try check(status.item.button?.subviews.contains(status.drop)==true,"drop zone attached to status button")
        try check(status.drop.registeredDraggedTypes.contains(.fileURL),"direct drop types")
        try check(status.drop.accept(board) && store.intake?.urls == [url],"files on closed status icon")
        store.intake=nil
        var problem:NSString?
        store.handoff.receiveFiles(board,userData:nil,error:&problem)
        try check(problem==nil && store.intake?.urls.first?.path==url.path,"Finder service accepts file URLs")
        board.clearContents()
        board.setString("合成选区",forType:.string)
        try check(!status.drop.accept(board),"icon accepts files only")
        store.handoff.receiveText(board,userData:nil,error:&problem)
        try check(problem==nil && store.pendingIntakes.count==1,"service queues rather than replacing the active request")
        store.intake=nil
        store.nextIntake()
        try check(store.intake?.text=="合成选区","queued text")
        store.intake=nil
        try fm.removeItem(at:url)
    }

    static func browserChecks(_ address:String,_ state:URL) async throws {
        let reader=BackgroundWeb()
        defer {reader.cancel()}
        let front=NSWorkspace.shared.frontmostApplication?.processIdentifier
        let source=try await reader.perform(WebAction(action:"open",url:address+"/"))
        let list=source["fields"] as? [[String:String]]
        let link=(source["links"] as? [[String:String]])?.first?["id"]
        guard list?.count==1,let field=list?.first?["id"],let link else {throw CheckpointIssue("field and link filtering failed")}
        let result=try await reader.perform(WebAction(action:"fill",element:field,text:"本地测试 01 ' ✓"))
        try check(result["submitted"] as? Bool == false && result["verified"] as? Bool == true,"verified isolated fill")
        let next=try await reader.perform(WebAction(action:"follow",element:link))
        try check((next["text"] as? String)?.contains("第二页")==true,"follow link")
        try check((try? reader.preview(WebAction(action:"fill",element:field,text:"x")))==nil,"stale controls")
        try check((try? await reader.perform(WebAction(action:"open",url:address+"/redirect")))==nil,"require new approval for redirect")
        let pages=try text(state.appendingPathComponent("pages"))
        try check(pages=="/\n/next\n/redirect\n","no image, script or automatic redirect")
        for key in ["unexpected-cookie","unexpected-submit"] {
            try check(!fm.fileExists(atPath:state.appendingPathComponent(key).path),"isolated page "+key)
        }
        for url in ["file:///tmp/demo","https://name:pass@localhost","http://example.test","https://10.0.0.1/"] {
            try check((try? BackgroundWeb.destination(url))==nil,"rejected URL")
        }
        print("PASS real WKWebView, fill and readback, no submission, no scripts, cookies or redirect. Same foreground PID",front==NSWorkspace.shared.frontmostApplication?.processIdentifier)
    }
}
