import AppKit
import ApplicationServices
import CryptoKit

struct MacUIRequest: Codable {
    let app: String
    let action: String
    var element: String?
    var text: String?
    var key: String?
    var menu: String?
    var windowID: String?
    var menuScope: Bool?
    var expectedTitle: String?
    var background: Bool?
    var takeover: Bool?
    var observes: Bool { action == "inspect" || action == "menus" }
    var routineEdit: Bool {
        // Per-turn editing is offered in document apps. Other apps keep per-action review.
        let editors = ["com.apple.textedit", "com.apple.iwork.pages", "com.apple.iwork.numbers", "com.apple.iwork.keynote",
                       "com.apple.preview", "com.microsoft.word", "com.microsoft.excel", "com.microsoft.powerpoint", "org.libreoffice.script"]
        return (takeover == true || background == true) && editors.contains(app.lowercased()) && ["set_text", "insert_text", "focus", "scroll_up", "scroll_down"].contains(action)
    }
}

private struct MacUIError: LocalizedError {
    let code: String
    let message: String
    init(_ message: String, code: String = "window_unavailable") { self.message = message; self.code = code }
    var errorDescription: String? { message }
}

/// Both the desktop host and the command-line helper use the same native implementation.
enum MacControl {
    private static let inputRoles = [kAXTextFieldRole,kAXTextAreaRole,kAXComboBoxRole]
    static let queue = DispatchQueue(label: "localagent.mac-control", qos: .userInitiated)
    static var authorized: Bool { AXIsProcessTrusted() }
    static let permissionError = "请在「系统设置 → 隐私与安全性 → 辅助功能」中允许本地助手，再重新执行任务。"
    static func response(_ request: MacUIRequest, cancelled: () -> Bool = { false }) -> [String: Any] {
        do { return try perform(request, cancelled: cancelled) }
        catch let error as MacUIError { return ["code": error.code, "error": error.message] }
        catch { return ["error": error.localizedDescription] }
    }

    private static func attr(_ node: AXUIElement, _ field: String) -> CFTypeRef? {
        var result: CFTypeRef?
        guard AXUIElementCopyAttributeValue(node, field as CFString, &result) == .success else { return nil }
        return result
    }
    private static func string(_ node: AXUIElement, _ field: String) -> String { attr(node, field) as? String ?? "" }
    private static func element(_ node: AXUIElement, _ field: String) -> AXUIElement? {
        guard let raw = attr(node, field), CFGetTypeID(raw) == AXUIElementGetTypeID() else { return nil }
        return (raw as! AXUIElement)
    }
    private static func kids(_ node: AXUIElement) -> [AXUIElement] { attr(node, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
    private static func rect(_ node: AXUIElement) -> CGRect? {
        guard let p = attr(node, kAXPositionAttribute), let s = attr(node, kAXSizeAttribute),
              CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
        var point = CGPoint.zero, size = CGSize.zero
        guard AXValueGetValue(p as! AXValue, .cgPoint, &point), AXValueGetValue(s as! AXValue, .cgSize, &size),
              size.width >= 1, size.height >= 1 else { return nil }
        return CGRect(origin: point, size: size)
    }
    private static func secure(_ node: AXUIElement) -> Bool {
        let parts = [string(node, kAXRoleAttribute), string(node, kAXSubroleAttribute), string(node, kAXRoleDescriptionAttribute)]
        return parts.contains { value in ["secure", "password", "密码"].contains { value.localizedCaseInsensitiveContains($0) } }
    }
    private static func settable(_ node: AXUIElement, _ field: String) -> Bool {
        var answer = DarwinBoolean(false)
        return AXUIElementIsAttributeSettable(node, field as CFString, &answer) == .success && answer.boolValue
    }
    private static func name(_ node: AXUIElement) -> String {
        let title = string(node, kAXTitleAttribute)
        if !title.isEmpty { return title }
        let description = string(node, kAXDescriptionAttribute)
        if !description.isEmpty { return description }
        return string(node, kAXRoleAttribute) == kAXStaticTextRole ? string(node, kAXValueAttribute) : ""
    }
    private static func token(_ fields: [String]) -> String {
        SHA256.hash(data: Data(fields.joined(separator: "\u{1f}").utf8)).prefix(12).map { String(format: "%02x", $0) }.joined()
    }
    private static let keys: [String: (CGKeyCode, CGEventFlags)] = [
        "cmd+n": (45,.maskCommand), "cmd+s": (1,.maskCommand), "cmd+f": (3,.maskCommand),
        "cmd+a": (0,.maskCommand), "cmd+z": (6,.maskCommand), "cmd+shift+z": (6,[.maskCommand,.maskShift]),
        "tab": (48,[]), "shift+tab": (48,.maskShift), "return": (36,[]), "escape": (53,[]),
        "left": (123,[]), "right": (124,[]), "down": (125,[]), "up": (126,[]),
        "pageup": (116,[]), "pagedown": (121,[]), "space": (49,[])
    ]
    private static func menuCommand(_ key: String, in root: AXUIElement) -> AXUIElement? {
        let pieces = key.split(separator: "+")
        guard pieces.first == "cmd", let last = pieces.last, last.count == 1,
              let bar = element(root,kAXMenuBarAttribute) else { return nil }
        let modifiers = pieces.contains("shift") ? 1 : 0  // AX menu command modifiers imply Command unless bit 3 is set.
        for top in kids(bar).dropFirst() {
            guard let menu = kids(top).first(where: { string($0,kAXRoleAttribute) == kAXMenuRole }) else { continue }
            if let item = kids(menu).first(where: {
                string($0,kAXMenuItemCmdCharAttribute).lowercased() == String(last)
                    && (attr($0,kAXMenuItemCmdModifiersAttribute) as? NSNumber)?.intValue == modifiers
                    && (attr($0,kAXEnabledAttribute) as? Bool) == true
            }) { return item }
        }
        return nil
    }
    private static func perform(_ request: MacUIRequest, cancelled: () -> Bool) throws -> [String: Any] {
        func checkCancellation() throws {
            if cancelled() { throw MacUIError("任务已停止。", code: "cancelled") }
        }
        try checkCancellation()
        let id = request.app.lowercased()
        guard !["shadowrocket","shadworket","shadworet"].contains(where: { id.contains($0) }),
              !id.hasPrefix("local.mac.localagentdesktop"), !["com.apple.securityagent","com.apple.coreautha","com.apple.loginwindow"].contains(id)
        else { throw MacUIError("此窗口需要你本人操作。") }
        guard authorized else { throw MacUIError(permissionError, code: "accessibility_denied") }
        let candidates = NSRunningApplication.runningApplications(withBundleIdentifier: request.app)
        guard candidates.count == 1, let app = candidates.first else { throw MacUIError("请打开目标应用，并确认只有一个运行实例。") }
        let root = AXUIElementCreateApplication(app.processIdentifier)
        AXUIElementSetMessagingTimeout(root, 0.8)
        func window() -> AXUIElement? { element(root,kAXFocusedWindowAttribute) ?? element(root,kAXMainWindowAttribute) }
        func windowToken(_ w: AXUIElement?) -> String {
            token([request.app,String(app.processIdentifier),w.map { String(CFHash($0)) + "|" + string($0,kAXTitleAttribute) } ?? "no-window"])
        }
        let active = window()
        let windowID = windowToken(active)
        let title = active.map { string($0,kAXTitleAttribute) } ?? ""
        if let expected = request.expectedTitle, !title.contains(expected) {
            throw MacUIError("等待指定的文稿窗口。", code: "stale_window")
        }
        let isMenu = request.action == "menus" || request.menuScope == true
        if !request.observes {
            guard request.windowID == windowID else { throw MacUIError("窗口已切换，请重新查看目标窗口。", code: "stale_window") }
            guard id != "com.apple.systempreferences" else { throw MacUIError("系统设置中的更改需由你本人确认。") }
        }
        var rows = [[String: Any]](), count = 0, readChars = 0
        var match: AXUIElement?, supported = [String]()
        func visit(_ node: AXUIElement, _ path: String, _ depth: Int) {
            guard !cancelled(), count < 300, depth <= 22 else { return }
            count += 1
            guard !secure(node) else { return }
            let role = string(node,kAXRoleAttribute)
            let label = String(name(node).prefix(140))
            let enabled = attr(node,kAXEnabledAttribute) as? Bool ?? true
            var available: CFArray?
            AXUIElementCopyActionNames(node,&available)
            let actions = available as? [String] ?? []
            var ops = [String]()
            if enabled {
                if actions.contains(kAXPressAction) { ops.append("press") }
                if !isMenu {
                    if inputRoles.contains(role) {
                        if settable(node,kAXValueAttribute) { ops.append("set_text") }
                        if settable(node,kAXSelectedTextRangeAttribute) {
                            if !ops.contains("set_text") { ops.append("set_text") }
                            ops.append("insert_text")
                        }
                        if settable(node,kAXFocusedAttribute) { ops.append("focus") }
                    }
                    if role == kAXScrollAreaRole && rect(node) != nil { ops += ["scroll_up","scroll_down"] }
                    if ![kAXWindowRole,kAXGroupRole,kAXScrollAreaRole,kAXSplitGroupRole].contains(role),
                       (!label.isEmpty || inputRoles.contains(role)), rect(node) != nil { ops += ["click","double_click"] }
                }
            }
            if request.background == true {
                let canSet = settable(node,kAXValueAttribute)
                let canInsert = settable(node,kAXSelectedTextAttribute)
                ops = ops.filter {
                    ($0 == "set_text" && canSet) || ($0 == "insert_text" && canInsert)
                }
            }
            if !label.isEmpty || !ops.isEmpty {
                var fields = [windowID,isMenu ? (request.menu ?? "") + "/menu" : "window",path,role,string(node,kAXIdentifierAttribute),label]
                if inputRoles.contains(role), request.background == true {
                    // Never replace newer typing that happened while the approval was open.
                    fields.append(token([string(node,kAXValueAttribute)]))
                    if let raw = attr(node,kAXSelectedTextRangeAttribute), CFGetTypeID(raw) == AXValueGetTypeID() {
                        var selection = CFRange()
                        if AXValueGetValue(raw as! AXValue,.cfRange,&selection) {
                            fields.append("\(selection.location)-\(selection.length)")
                        }
                    }
                }
                let key = token(fields)
                var item: [String: Any] = ["id":key,"role":role,"label":label,"actions":ops]
                if request.action == "inspect", inputRoles.contains(role), readChars < 5000 {
                    let sample = String(string(node,kAXValueAttribute).prefix(min(1000,5000-readChars)))
                    if !sample.isEmpty { item["value"] = sample; readChars += sample.count }
                }
                rows.append(item)
                if request.element == key { match = node; supported = ops }
            }
            if !isMenu {
                for (i, child) in kids(node).enumerated() where count < 300 { visit(child,path + "/\(i)",depth+1) }
            }
        }
        if isMenu {
            guard var parent = element(root,kAXMenuBarAttribute) else { throw MacUIError("没有可读取的菜单栏。") }
            let parts = (request.menu ?? "").split(separator:"/").map(String.init)
            guard parts.count <= 6 else { throw MacUIError("菜单路径过长。") }
            for part in parts {
                guard let target = kids(parent).first(where:{ name($0) == part }),
                      let submenu = kids(target).first(where:{ string($0,kAXRoleAttribute) == kAXMenuRole }) else {
                    throw MacUIError("菜单已变更，请先读取上一层菜单。")
                }
                parent = submenu
            }
            for (i, child) in kids(parent).prefix(100).enumerated() { visit(child,"m/\(i)",0) }
        } else if request.action != "key", let active { visit(active,"w",0) }
        try checkCancellation()
        if request.observes {
            return ["window":title,"windowID":windowID,"elements":rows,"limited":count >= 300,"hasWindow":active != nil,
                    "edited":active.flatMap { attr($0,kAXEditedAttribute) as? Bool } ?? false]
        }
        func bringForward() throws {
            try checkCancellation()
            if !app.isActive {
                guard app.activate(options: []) else { throw MacUIError("无法切换到目标应用。") }
                for _ in 0..<20 where !app.isActive { Thread.sleep(forTimeInterval:0.025) }
            }
            try checkCancellation()
            guard app.isActive, windowToken(window()) == windowID else { throw MacUIError("目标窗口已变化，请重新查看。", code:"stale_window") }
            if let focused = element(root,kAXFocusedUIElementAttribute), secure(focused) { throw MacUIError("密码等受保护输入请由你本人完成。") }
        }
        try checkCancellation()
        if request.background == true {
            guard !isMenu, let node = match, supported.contains(request.action),
                  windowToken(window()) == windowID, !secure(node) else {
                throw MacUIError("该控件不支持可靠的后台操作，或窗口已变化。请重新检查。",code:"stale_window")
            }
            guard let text = request.text, text.utf8.count <= 16384 else { throw MacUIError("请指定 16 KB 以内的文字。") }
            let prior = string(node,kAXValueAttribute) as NSString
            let field: String
            let expected: String
            if request.action == "insert_text" {
                var range = CFRange()
                guard let selected = attr(node,kAXSelectedTextRangeAttribute),CFGetTypeID(selected) == AXValueGetTypeID(),
                      AXValueGetValue(selected as! AXValue,.cfRange,&range),range.location >= 0, range.length >= 0,
                      range.location <= prior.length,range.length <= prior.length - range.location else {
                    throw MacUIError("后台无法核实文字选区，请重新选择。",code:"stale_element")
                }
                expected = prior.replacingCharacters(in:NSRange(location:range.location,length:range.length),with:text)
                field = kAXSelectedTextAttribute
            } else {
                expected = text
                field = kAXValueAttribute
            }
            try checkCancellation()
            guard windowToken(window()) == windowID,string(node,kAXValueAttribute) == prior as String else {
                throw MacUIError("文稿已变化，请先检查。",code:"stale_window")
            }
            try checkCancellation()
            guard AXUIElementSetAttributeValue(node,field as CFString,text as CFString) == .success,
                  string(node,kAXValueAttribute) == expected else {
                throw MacUIError("后台写入未得到完整回执，请核对目标。",code:"outcome_unknown")
            }
            return ["performed":request.action,"window":title,"background":true,"verified":true]
        }
        if request.action == "key" {
            guard let value = request.key, let (code,flags) = keys[value] else { throw MacUIError("不支持该快捷键。") }
            try bringForward()
            if let command = menuCommand(value, in: root) {
                try checkCancellation()
                let status = AXUIElementPerformAction(command,kAXPressAction as CFString)
                guard status == .success else {
                    throw MacUIError("菜单没有确认快捷键的执行结果，请重新查看窗口。", code: status == .cannotComplete ? "outcome_unknown" : "window_unavailable")
                }
                return ["performed":request.action,"key":value,"window":title,"verify":true]
            }
            guard let down = CGEvent(keyboardEventSource:nil,virtualKey:code,keyDown:true),
                  let up = CGEvent(keyboardEventSource:nil,virtualKey:code,keyDown:false) else { throw MacUIError("无法创建键盘事件。") }
            try checkCancellation()
            guard app.isActive, windowToken(window()) == windowID else {
                throw MacUIError("快捷键的目标已变化，请重新查看。",code:"stale_window")
            }
            for event in [down,up] { event.flags = flags; event.postToPid(app.processIdentifier) }
            return ["performed":request.action,"key":value,"window":title,"verify":true]
        }
        guard let node = match, supported.contains(request.action) else { throw MacUIError("控件已变更或不支持此操作，请重新查看。", code:"stale_element") }
        var result = AXError.success
        guard windowToken(window()) == windowID else { throw MacUIError("窗口已切换，请重新查看。",code:"stale_window") }
        try checkCancellation()
        switch request.action {
        case "press": result = AXUIElementPerformAction(node,kAXPressAction as CFString)
        case "focus": result = AXUIElementSetAttributeValue(node,kAXFocusedAttribute as CFString,kCFBooleanTrue)
        case "set_text", "insert_text":
            guard let text = request.text, text.utf8.count <= 16_384 else { throw MacUIError("请输入 16 KB 以内的文字。") }
            if settable(node,kAXSelectedTextRangeAttribute) {
                try bringForward()
                func focused() -> Bool { element(root,kAXFocusedUIElementAttribute).map { CFEqual($0,node) } ?? false }
                if !focused() { _ = AXUIElementSetAttributeValue(node,kAXFocusedAttribute as CFString,kCFBooleanTrue) }
                guard focused() else { throw MacUIError("目标输入框还没有键盘焦点，请重新查看。") }
                let prior = string(node,kAXValueAttribute) as NSString
                var range = CFRange()
                if request.action == "set_text" {
                    if prior as String == text { return ["performed":request.action,"window":title,"unchanged":true] }
                    range = CFRange(location:0,length:prior.length)
                    try checkCancellation()
                    guard let selection = AXValueCreate(.cfRange,&range),
                          AXUIElementSetAttributeValue(node,kAXSelectedTextRangeAttribute as CFString,selection) == .success else {
                        throw MacUIError("无法选中要替换的文字。")
                    }
                }
                guard let selected = attr(node,kAXSelectedTextRangeAttribute), CFGetTypeID(selected) == AXValueGetTypeID(),
                      AXValueGetValue(selected as! AXValue,.cfRange,&range), range.location >= 0, range.length >= 0,
                      range.location <= prior.length, range.length <= prior.length - range.location,
                      request.action != "set_text" || (range.location == 0 && range.length == prior.length) else {
                    throw MacUIError("选区已改变，请重新查看。")
                }
                let expected = prior.replacingCharacters(in:NSRange(location:range.location,length:range.length),with:text)
                // Deliver real text input so document apps mark their undo history and file as modified.
                var chunks = [[UInt16]](), chunk = [UInt16]()
                for scalar in text.unicodeScalars {
                    let units = Array(String(scalar).utf16)
                    if chunk.count + units.count > 18 { chunks.append(chunk); chunk = [] }
                    chunk.append(contentsOf:units)
                }
                if !chunk.isEmpty || range.length > 0 { chunks.append(chunk) }
                for units in chunks {
                    guard !cancelled(), app.isActive, focused(), windowToken(window()) == windowID else {
                        throw MacUIError("输入已停止，请重新查看文稿中的实际内容。",code:"outcome_unknown")
                    }
                    for down in [true,false] {
                        guard let event = CGEvent(keyboardEventSource:nil,virtualKey:units.isEmpty ? 51 : 0,keyDown:down) else {
                            throw MacUIError("输入回执不完整，请核对文稿。",code:"outcome_unknown")
                        }
                        event.flags = []
                        if !units.isEmpty { event.keyboardSetUnicodeString(stringLength:units.count,unicodeString:units) }
                        event.postToPid(app.processIdentifier)
                    }
                }
                for _ in 0..<20 where string(node,kAXValueAttribute) != expected && !cancelled() { Thread.sleep(forTimeInterval:0.025) }
                guard string(node,kAXValueAttribute) == expected else { throw MacUIError("已发送输入，文字未完全核实，请重新查看。",code:"outcome_unknown") }
            } else {
                try checkCancellation()
                result = AXUIElementSetAttributeValue(node,kAXValueAttribute as CFString,text as CFString)
                if result == .success && string(node,kAXValueAttribute) != text {
                    throw MacUIError("填写结果尚未核实，请重新查看窗口。",code:"outcome_unknown")
                }
            }
        case "click","double_click","scroll_up","scroll_down":
            try bringForward()
            guard let frame = rect(node), let active, let windowRect = rect(active) else { throw MacUIError("控件位置不可用。") }
            let area = frame.intersection(windowRect)
            guard !area.isNull, !area.isEmpty else { throw MacUIError("控件不在可见窗口内。") }
            let point = CGPoint(x:area.midX,y:area.midY)
            var hit: AXUIElement?, pid: pid_t = 0
            guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(),Float(point.x),Float(point.y),&hit) == .success,
                  let hit, !secure(hit), AXUIElementGetPid(hit,&pid) == .success, pid == app.processIdentifier else { throw MacUIError("控件被其他窗口遮挡，请重新查看。") }
            var ancestor: AXUIElement? = hit
            var inside = false
            for _ in 0..<24 {
                guard let item = ancestor, !secure(item) else { break }
                if CFEqual(item,node) { inside = true; break }
                ancestor = element(item,kAXParentAttribute)
            }
            guard inside else { throw MacUIError("控件位置已变化，请重新查看。", code:"stale_element") }
            try checkCancellation()
            let source = CGEventSource(stateID:.hidSystemState)
            // WindowServer routes physical mouse events using the on-screen hit target.
            // Check its owner again after moving the pointer, before emitting any button or wheel event.
            CGEvent(mouseEventSource:source,mouseType:.mouseMoved,mouseCursorPosition:point,mouseButton:.left)?.post(tap:.cghidEventTap)
            Thread.sleep(forTimeInterval:0.025)
            var underPointer: AXUIElement?
            guard !cancelled(), app.isActive, windowToken(window()) == windowID,
                  AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(),Float(point.x),Float(point.y),&underPointer) == .success,
                  let underPointer, CFEqual(underPointer,hit) else { throw MacUIError("鼠标目标已变化，请重新查看。",code:"stale_element") }
            if request.action.hasPrefix("scroll_") {
                guard let ev = CGEvent(scrollWheelEvent2Source:source,units:.line,wheelCount:1,wheel1:request.action == "scroll_up" ? 6 : -6,wheel2:0,wheel3:0) else { throw MacUIError("无法创建滚动事件。") }
                ev.location = point; ev.post(tap:.cghidEventTap)
            } else {
                for n in 1...(request.action == "double_click" ? 2 : 1) {
                    // Keep each down/up pair intact, but revalidate between clicks.
                    guard !cancelled(),app.isActive,windowToken(window()) == windowID else {
                        throw MacUIError("点击已暂停，请先检查目标窗口。",code:"outcome_unknown")
                    }
                    for type in [CGEventType.leftMouseDown,.leftMouseUp] {
                        guard let ev = CGEvent(mouseEventSource:source,mouseType:type,mouseCursorPosition:point,mouseButton:.left) else {
                            throw MacUIError("点击结果待核对。", code:"outcome_unknown")
                        }
                        ev.setIntegerValueField(.mouseEventClickState,value:Int64(n)); ev.post(tap:.cghidEventTap)
                        Thread.sleep(forTimeInterval:0.035)
                    }
                }
            }
        default: throw MacUIError("不支持此窗口操作。")
        }
        if result == .cannotComplete { throw MacUIError("目标应用没有返回确认，请先核对结果。",code:"outcome_unknown") }
        guard result == .success else { throw MacUIError("macOS 未接受操作（\(result.rawValue)）。") }
        return ["performed":request.action,"window":title,"verify":true]
    }
}

/// An in-memory handle to the exact editor and range selected by a person. Never archived.
struct SelectedRange {
    let pid: pid_t
    let app: String
    let window: AXUIElement
    let node: AXUIElement
    let range: NSRange
    let original: String
    let canReplace: Bool
}

extension MacControl {
    private static func selectedRange(_ node: AXUIElement) -> NSRange? {
        var range = CFRange()
        guard let raw = attr(node,kAXSelectedTextRangeAttribute),CFGetTypeID(raw) == AXValueGetTypeID(),
              AXValueGetValue(raw as! AXValue,.cfRange,&range),range.location >= 0,range.length > 0,
              range.length <= 100000 else {return nil}
        return NSRange(location:range.location,length:range.length)
    }
    static func captureSelection(pid:pid_t) throws -> SelectedRange {
        guard authorized else { throw MacUIError(permissionError,code:"accessibility_denied") }
        guard let app = NSRunningApplication(processIdentifier:pid),let key = app.bundleIdentifier?.lowercased(),
              !key.hasPrefix("local.mac.localagentdesktop"),
              !["shadowrocket","shadworket","shadworet","password","securityagent","loginwindow","coreautha"].contains(where:key.contains)
        else { throw MacUIError("请在支持划词的应用里选取普通文本。") }
        let root = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(root,0.7)
        guard let window = element(root,kAXFocusedWindowAttribute), let node = element(root,kAXFocusedUIElementAttribute),
              !secure(node), let range = selectedRange(node) else { throw MacUIError("未找到可用的文字选区。也可用应用的“服务”菜单传入。") }
        let text = string(node,kAXSelectedTextAttribute)
        guard !text.isEmpty, text.utf16.count == range.length else { throw MacUIError("无法核实选区，请改用“服务”菜单。") }
        return SelectedRange(pid:pid, app:app.localizedName ?? key,window:window,node:node,range:range,original:text,
                             canReplace:settable(node,kAXSelectedTextAttribute) && inputRoles.contains(string(node,kAXRoleAttribute)))
    }

    static func replaceSelection(_ source:SelectedRange, with value:String) throws {
        let current = try captureSelection(pid:source.pid)
        guard source.canReplace,current.canReplace, CFEqual(source.window,current.window),CFEqual(source.node,current.node),
              current.range == source.range,current.original == source.original,value.utf8.count <= 65536 else {
            throw MacUIError("窗口或选区已变化，未写入。请重新划词，或直接复制结果。")
        }
        let old = string(source.node,kAXValueAttribute) as NSString
        guard old.length >= NSMaxRange(source.range), old.substring(with:source.range) == source.original else {
            throw MacUIError("无法核实这段原文，未写入。")
        }
        let expected = old.replacingCharacters(in:source.range,with:value)
        guard AXUIElementSetAttributeValue(source.node,kAXSelectedTextAttribute as CFString,value as CFString) == .success,
              string(source.node,kAXValueAttribute) == expected else {
            throw MacUIError("没有收到完整回执。请回原应用检查后再继续。",code:"outcome_unknown")
        }
    }
}
