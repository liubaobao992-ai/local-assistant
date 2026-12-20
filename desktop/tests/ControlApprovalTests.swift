import AppKit
import Foundation
@testable import LocalAgentDesktop

/// A deterministic worker drives the actual Workspace pipe and AX queue. The two
/// test applications are the only participants. No Frontmost or Pasteboard writes.
@main @MainActor struct ControlApprovalTests {
    private static func require(_ condition: Bool,_ description: String) {
        if !condition { print("FAIL",description);exit(1) }
    }
    private static func wait(_ name:String, until condition:()->Bool) async throws {
        let deadline=Date().addingTimeInterval(8)
        while !condition() {
            require(Date() < deadline, "timeout "+name)
            try await Task.sleep(for:.milliseconds(35))
        }
    }

    static func main() async throws {
        guard MacControl.authorized else {
            print("SKIP no Accessibility permission in this test host. No requests made.")
            exit(77)
        }
        guard CommandLine.arguments.count == 3 else {exit(2)}
        _ = NSApplication.shared
        NSApp.setActivationPolicy(.prohibited)
        let base=URL(fileURLWithPath:CommandLine.arguments[1]).resolvingSymlinksInPath()
        let appID=CommandLine.arguments[2]
        require(base.lastPathComponent.hasPrefix("LA-input.") && appID.hasPrefix("org.localassistant.fixture.target."),"disposable fixtures only")
        func file(_ name:String)->URL {base.appendingPathComponent(name)}
        func read(_ name:String)->String {(try? String(contentsOf:file(name),encoding:.utf8)) ?? ""}
        try await wait("editor fixtures"){ !read("target.txt").isEmpty && read("writer.txt").count>2 }
        let apps=NSRunningApplication.runningApplications(withBundleIdentifier:appID)
        require(apps.count==1 && apps.first?.bundleURL?.resolvingSymlinksInPath().path==file("target.app").path,"test app identity")
        let before=NSWorkspace.shared.frontmostApplication?.processIdentifier
        let original=read("target.txt")
        let count=read("writer.txt").count
        let script=file("approval.py")
        let worker = #"""
        import json, sys
        from pathlib import Path
        base=Path(__file__).resolve().parent
        app=(base/"app.txt").read_text()
        assert app.startswith("org.localassistant.fixture.target.")
        def emit(kind,**kwargs):
            print(json.dumps(dict(kind=kind,**kwargs)),flush=True)
        req=json.loads(input())
        if req["op"]=="check":
            emit("model",text="fixture")
            sys.exit()
        assert req["op"]=="run"
        def ask(key,action,**data):
            body=dict(app=app,action=action,background=True,**data)
            emit("approval",name="macControl",id=key,label="synthetic",command=json.dumps(body))
            while True:
                result=json.loads(input())
                if result["op"]=="control":
                    assert result["action"]=="pause"
                    emit("paused")
                    continue
                assert result["op"]=="decision" and result["id"]==key
                return result
        def resume():
            signal=json.loads(input())
            assert signal["op"]=="control" and signal["action"]=="resume"
            emit("resumed")
        def target(key):
            result=ask(key,"inspect")
            assert result["allow"]
            receipt=result["native"]
            node=next(e for e in receipt["elements"] if "set_text" in e["actions"])
            return dict(windowID=receipt["windowID"],element=node["id"])
        location=target("inspect-first")
        def reject(key,code=None):
            result=ask(key,"set_text",text="不应写入",**location)
            assert not result["allow"]
            if code:
                assert result["native"]["code"]==code, result.get("native",{}).get("code")
            (base/(key+".ok")).touch()
        reject("deny")
        reject("queue","cancelled")
        resume()
        reject("revoke","cancelled")
        reject("stale","stale_window")
        resume()
        location=target("refresh")
        final=ask("fresh","set_text",text="复核后仅写入一次",**location)
        assert final["allow"] and final["native"]["verified"]
        emit("answer",text="APPROVAL_OK")
        """#
        try worker.write(to:script,atomically:true,encoding:.utf8)
        try appID.write(to:file("app.txt"),atomically:true,encoding:.utf8)
        let store=Workspace(supportDirectory:file("profile"),engineScript:script)
        defer {store.shutdown()}
        store.openPrivateChat(workspace:base.path,createNew:true)
        let id=store.selected
        store.connect()
        try await wait("connected"){store.connection == .ready}
        store.updateDraft("本机批准与暂停验证")
        store.send()

        func proposal(_ key:String) async throws {
            try await wait("approval "+key){store.approval(for:id)?.id == key}
            require(store.approval(for:id)?.macRequest?.app==appID,"fixture-only proposal")
            require(read("target.txt")==original,"no unapproved change before "+key)
        }
        func queued(_ key:String, pause:Bool) {
            let blocker=DispatchSemaphore(value:0)
            MacControl.queue.async { _ = blocker.wait(timeout:.now()+4) }
            defer {blocker.signal()}
            require(store.decide(true,for:key),"approve "+key)
            require(store.runs[id]?.macOperation != nil,"must enqueue")
            if pause {store.pauseWork(true,chatID:id)}
            else {store.revokeControl(MacEditGrant(app:appID,member:nil),chatID:id)}
        }
        try await proposal("deny")
        require(store.decide(false,for:"deny"),"deny single action")
        try await proposal("queue")
        queued("queue",pause:true)
        try await wait("cancelled receipt"){store.runs[id]?.live.paused == true && FileManager.default.fileExists(atPath:file("queue.ok").path)}
        require(store.runs[id]?.macOperation == nil && read("target.txt")==original,"no queued write after pause")
        store.pauseWork(false,chatID:id)
        try await proposal("revoke")
        queued("revoke",pause:false)
        try await proposal("stale")
        try "1".write(to:file("rename"),atomically:true,encoding:.utf8)
        try await wait("changed window"){read("renamed")=="1"}
        require(store.decide(true,for:"stale"),"submit obsolete selection")
        try await wait("stale-window automatic pause"){
            store.runs[id]?.live.paused == true && FileManager.default.fileExists(atPath:file("stale.ok").path)
        }
        require(store.runs[id]?.pauseReason?.isEmpty == false && read("target.txt")==original,"stale pause preserves document")
        store.pauseWork(false,chatID:id)
        try await proposal("fresh")
        require(store.decide(true,for:"fresh"),"allow re-inspected target")
        try await wait("verified fresh target"){ !store.isRunning(id) && read("target.txt")=="复核后仅写入一次" }
        require(store.chat.turns.last?.answer=="APPROVAL_OK","worker finished exactly once")
        let typed=read("writer.txt").count-count
        require(typed>0 && read("activated").isEmpty && NSWorkspace.shared.frontmostApplication?.processIdentifier==before,"no focus changes")
        print("PASS Workspace denial, queued pause, revoke, stale window, re-inspect, resume and one verified edit. Concurrent characters",typed)
    }
}
