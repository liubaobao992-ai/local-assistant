import AppKit
import Foundation

/// Exercises the production MacControl implementation only on the two fixture bundles.
@main struct BackgroundInputTests {
    static func require(_ value:Bool,_ message:String) {
        if !value { print("FAIL",message);exit(1) }
    }
    static func wait(_ name:String,_ predicate:()->Bool) {
        let deadline=Date().addingTimeInterval(8)
        while !predicate() {
            if Date()>deadline { print("FAIL timeout",name);exit(1) }
            Thread.sleep(forTimeInterval:0.04)
        }
    }
    static func main() throws {
        guard MacControl.authorized else {
            print("SKIP no Accessibility permission in this test host. No requests made.")
            exit(77)
        }
        guard CommandLine.arguments.count==3 else {exit(2)}
        let base=URL(fileURLWithPath:CommandLine.arguments[1])
        let id=CommandLine.arguments[2]
        require(base.lastPathComponent.hasPrefix("LA-input.") && id.hasPrefix("org.localassistant.fixture.target."),"disposable test only")
        func file(_ name:String)->URL { base.appendingPathComponent(name) }
        func read(_ name:String)->String { (try? String(contentsOf:file(name),encoding:.utf8)) ?? "" }
        func mark(_ name:String) throws { try "1".write(to:file(name),atomically:true,encoding:.utf8) }
        wait("fixtures") { !read("target.txt").isEmpty && read("writer.txt").count>2 }
        guard let app=NSRunningApplication.runningApplications(withBundleIdentifier:id).first,
              app.bundleURL?.resolvingSymlinksInPath().deletingLastPathComponent()==base.resolvingSymlinksInPath() else {
            print("FAIL fixture identity");exit(1)
        }
        let before=NSWorkspace.shared.frontmostApplication?.processIdentifier
        let count=read("writer.txt").count
        func inspect()->(String,String) {
            let result=MacControl.response(MacUIRequest(app:id,action:"inspect",background:true))
            let elements=(result["elements"] as? [[String:Any]]) ?? []
            guard let window=result["windowID"] as? String,
                  let entry=elements.first(where: { ($0["actions"] as? [String])?.contains("set_text")==true }),
                  let key=entry["id"] as? String else {
                print("FAIL synthetic editor not accessible",result["code"] ?? "",result["hasWindow"] ?? "",elements.count)
                exit(1)
            }
            require(elements.allSatisfy { Set($0["actions"] as? [String] ?? []).isSubset(of:["set_text","insert_text"]) },"no frontmost actions offered")
            return (window,key)
        }
        func request(_ target:(String,String),_ value:String)->MacUIRequest {
            MacUIRequest(app:id,action:"set_text",element:target.1,text:value,windowID:target.0,background:true)
        }
        let first=inspect()
        let neutral=request(first,"不应写入")
        require(MacControl.response(neutral,cancelled:{true})["code"] as? String=="cancelled","cancel before action")
        do {
            let selected=try MacControl.captureSelection(pid:app.processIdentifier)
            require(selected.original=="合成选区","captured exact selected text")
            try MacControl.replaceSelection(selected,with:"原生回写")
            wait("selection readback"){ read("target.txt")=="前缀·原生回写·后缀" }
            require((try? MacControl.replaceSelection(selected,with:"过期写入"))==nil,"expired selection rejected")
            print("PASS selection replacement and stale selection")
        } catch { print("SELECTION unavailable",error.localizedDescription); exit(3) }
        for i in 0..<8 {
            let text="本机自动输入 \(i)"
            let response=MacControl.response(request(inspect(),text))
            require(response["verified"] as? Bool==true,"background edit \(i) "+(response["code"] as? String ?? ""))
            wait("readback"){read("target.txt")==text}
        }
        let old=inspect()
        try mark("modify")
        wait("manual input"){read("target.txt")=="此处已有人修改"}
        let stale=MacControl.response(request(old,"不应覆盖"))
        require(stale["code"] as? String=="stale_window" || stale["code"] as? String=="stale_element","stale input rejected")
        let another=inspect()
        try mark("rename")
        wait("window change"){read("renamed")=="1"}
        require(MacControl.response(request(another,"不应误入"))["code"] as? String=="stale_window","changed window rejected")
        Thread.sleep(forTimeInterval:0.15)
        let typed=read("writer.txt")
        let after=NSWorkspace.shared.frontmostApplication?.processIdentifier
        require(read("target.txt")=="此处已有人修改","protected human edit")
        require(typed.count>count && typed.allSatisfy{$0=="文"},"concurrent typing retained")
        require(read("activated").isEmpty && before==after,"no foreground changes")
        print("PASS 8 real AX edits, \(typed.count-count) concurrent characters, cancellation, stale content and stale window, same foreground PID")
    }
}
