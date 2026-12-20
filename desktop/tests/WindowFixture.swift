import AppKit

/// Two disposable editor processes. No system keystrokes, clipboard or calls to activate another app.
@main @MainActor
struct WindowFixture {
    static func main() {
        guard CommandLine.arguments.count==3, Bundle.main.bundleIdentifier?.hasPrefix("org.localassistant.fixture.") == true else { exit(1) }
        let role=CommandLine.arguments[1]
        let base=URL(fileURLWithPath:CommandLine.arguments[2])
        guard base.lastPathComponent.hasPrefix("LA-input."), ["target","writer"].contains(role) else { exit(2) }
        let app=NSApplication.shared
        app.setActivationPolicy(.accessory)
        let w=NSWindow(contentRect:NSRect(x:22,y:22,width:350,height:110),styleMask:[.titled],backing:.buffered,defer:false)
        let field=NSTextView(frame:NSRect(x:12,y:10,width:320,height:88))
        field.isRichText=false
        field.isEditable=true
        field.isSelectable=true
        field.isAutomaticTextReplacementEnabled=false
        field.string=role=="target" ? "前缀·合成选区·后缀" : ""
        field.setSelectedRange(role=="target" ? NSRange(location:3,length:4) : NSRange(location:0,length:0))
        field.setAccessibilityLabel("本机自动化测试文本")
        w.contentView=field
        w.title="隔离验证窗口 \(role) · 请勿输入"
        w.isReleasedWhenClosed=false
        let end=Date().addingTimeInterval(60)
        let target=base.appendingPathComponent(role+".txt")
        func file(_ suffix:String)->URL { base.appendingPathComponent(suffix) }
        func exists(_ token:String)->Bool { FileManager.default.fileExists(atPath:file(token).path) }
        var applied=false
        var alternate=false
        let tick=Timer(timeInterval:0.035,repeats:true) { _ in
            MainActor.assumeIsolated {
                if exists("done") || Date()>end || app.isActive {
                    if app.isActive { try? "activated".write(to:file("activated"),atomically:true,encoding:.utf8) }
                    app.terminate(nil)
                    return
                }
                if role=="writer" {
                    field.insertText("文",replacementRange:NSRange(location:(field.string as NSString).length,length:0))
                } else {
                    if exists("modify") && !applied {
                        applied=true
                        field.string="此处已有人修改"
                        try? "1".write(to:file("modified"),atomically:true,encoding:.utf8)
                    }
                    if exists("rename") && !alternate {
                        alternate=true
                        w.title="另一份测试文稿"
                        try? "1".write(to:file("renamed"),atomically:true,encoding:.utf8)
                    }
                }
                try? field.string.write(to:target,atomically:true,encoding:.utf8)
            }
        }
        DispatchQueue.main.async {
            w.orderBack(nil)
            w.makeMain()
            w.makeFirstResponder(field)
            if role=="target" {field.setSelectedRange(NSRange(location:3,length:4))}
            RunLoop.main.add(tick,forMode:.common)
        }
        app.run()
    }
}
