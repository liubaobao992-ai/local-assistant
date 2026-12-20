import AppKit
import SwiftUI
import Carbon
import Combine
import UniformTypeIdentifiers

struct Intake: Identifiable {
    let id = UUID()
    var title: String
    var text = ""
    var urls = [URL]()
    var selection: SelectedRange?
    var screenshot: URL?
    var error = ""
}

@MainActor final class MacHandoff: NSObject, ObservableObject {
    weak var store: Workspace?
    @Published var notice = ""
    @Published var hotkeys = [String:String]()
    private var listener: EventHandlerRef?
    private var references = [String:EventHotKeyRef]()
    private var frontObserver: NSObjectProtocol?
    private var lastApp: pid_t?
    private var active = false
    var dismissMenu: (() -> Void)?
    static let actions = ["处理选中文字","截图取字","当前 Safari 页面"]
    static let keys:[(String,Int)] = [("A",kVK_ANSI_A),("S",kVK_ANSI_S),("D",kVK_ANSI_D),("F",kVK_ANSI_F),("G",kVK_ANSI_G),("H",kVK_ANSI_H),("J",kVK_ANSI_J),("K",kVK_ANSI_K),("L",kVK_ANSI_L),("Q",kVK_ANSI_Q),("W",kVK_ANSI_W),("E",kVK_ANSI_E),("R",kVK_ANSI_R),("T",kVK_ANSI_T),("Y",kVK_ANSI_Y),("U",kVK_ANSI_U),("I",kVK_ANSI_I),("O",kVK_ANSI_O),("P",kVK_ANSI_P),("Z",kVK_ANSI_Z),("X",kVK_ANSI_X),("C",kVK_ANSI_C),("V",kVK_ANSI_V),("B",kVK_ANSI_B),("N",kVK_ANSI_N),("M",kVK_ANSI_M)]
    static let modifiers = [("⌥⌘",optionKey | cmdKey),("⌃⌥",controlKey | optionKey),("⇧⌥⌘",shiftKey | optionKey | cmdKey)]

    func install(_ store:Workspace) {
        self.store = store
        guard !active else { return }
        active = true
        NSApp.servicesProvider = self
        let own = ProcessInfo.processInfo.processIdentifier
        if let current = NSWorkspace.shared.frontmostApplication, current.processIdentifier != own { lastApp = current.processIdentifier }
        frontObserver = NSWorkspace.shared.notificationCenter.addObserver(forName:NSWorkspace.didActivateApplicationNotification,object:nil,queue:.main) { [weak self] note in
            guard let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
                  app.processIdentifier != own,app.activationPolicy == .regular else { return }
            let pid = app.processIdentifier
            Task { @MainActor in self?.lastApp = pid }
        }
        var eventType = EventTypeSpec(eventClass:OSType(kEventClassKeyboard),eventKind:UInt32(kEventHotKeyPressed))
        let status = InstallEventHandler(GetApplicationEventTarget(), { _,event,context in
            guard let event,let context else { return OSStatus(eventNotHandledErr) }
            var key = EventHotKeyID()
            guard GetEventParameter(event,EventParamName(kEventParamDirectObject),EventParamType(typeEventHotKeyID),
                    nil,MemoryLayout<EventHotKeyID>.size,nil,&key)==noErr,key.signature==0x4C41484B else {
                return OSStatus(eventNotHandledErr)
            }
            let service = Unmanaged<MacHandoff>.fromOpaque(context).takeUnretainedValue()
            let command = Int(key.id)
            Task { @MainActor in service.invoke(command) }
            return noErr
        },1,&eventType,Unmanaged.passUnretained(self).toOpaque(),&listener)
        if status != noErr { notice = "无法启用全局快捷键，请使用菜单栏。" }
        let defaults = UserDefaults.standard.dictionary(forKey:"localAssistant.shortcuts") as? [String:String] ?? [:]
        for (action, shortcut) in defaults { setShortcut(action,to:shortcut,save:false) }
    }
    func shutdown() {
        for ref in references.values { UnregisterEventHotKey(ref) }
        references = [:]
        if let listener {RemoveEventHandler(listener)}
        if let frontObserver { NSWorkspace.shared.notificationCenter.removeObserver(frontObserver) }
        listener = nil
        frontObserver = nil
        active = false
    }

    func setShortcut(_ action:String,to shortcut:String,save:Bool=true) {
        guard let index = Self.actions.firstIndex(of:action), shortcut != hotkeys[action] else { return }
        notice = ""
        var reference: EventHotKeyRef?
        if !shortcut.isEmpty {
            guard let prefix = Self.modifiers.first(where:{shortcut.hasPrefix($0.0)}),
                  let code = Self.keys.first(where:{prefix.0+$0.0 == shortcut})?.1,
                  !hotkeys.values.contains(shortcut), listener != nil,
                  RegisterEventHotKey(UInt32(code),UInt32(prefix.1),EventHotKeyID(signature:0x4C41484B,id:UInt32(index)),
                                      GetApplicationEventTarget(),0,&reference)==noErr else {
                notice = "该组合可能已被占用，原设置保留。"; return
            }
        }
        if let old = references[action] { UnregisterEventHotKey(old) }
        references[action] = reference
        hotkeys[action] = shortcut.isEmpty ? nil : shortcut
        if save { UserDefaults.standard.set(hotkeys,forKey:"localAssistant.shortcuts") }
    }

    func invoke(_ index:Int) {
        guard Self.actions.indices.contains(index), let store else { return }
        dismissMenu?()
        switch index {
        case 0:
            do {
                let pid = NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0
                let text = try MacControl.captureSelection(pid:pid == ProcessInfo.processInfo.processIdentifier ? lastApp ?? 0 : pid)
                present(Intake(title:"来自 " + text.app,text:text.original,selection:text))
            } catch { present(Intake(title:"处理选中文字",error:error.localizedDescription)) }
        case 1:
            Task { await capture(store) }
        default: safari()
        }
    }
    func present(_ item:Intake) {
        guard let store else { return }
        dismissMenu?()
        if store.intake != nil || NSApp.windows.contains(where:{ $0.isVisible && $0.attachedSheet != nil }) {
            store.pendingIntakes.append(item)
            store.bringChatWindowForward?()
            return
        }
        store.intake = item
        store.bringChatWindowForward?()
    }

    @objc func receiveFiles(_ pasteboard:NSPasteboard,userData:String?,error:AutoreleasingUnsafeMutablePointer<NSString?>) {
        let urls = MenuFileTarget.files(in:pasteboard)
        if urls.isEmpty { error.pointee = "没有收到所选文件，请尝试拖入对话。"; return }
        present(Intake(title:"来自访达",urls:urls))
    }

    @objc func receiveText(_ pasteboard:NSPasteboard,userData:String?,error:AutoreleasingUnsafeMutablePointer<NSString?>) {
        guard let text = pasteboard.string(forType:.string), !text.isEmpty else {error.pointee = "请先选取文字。";return}
        guard text.utf8.count <= 160000 else {error.pointee = "选区过大，请分段或作为文件发送。";return}
        let handle = lastApp.flatMap { try? MacControl.captureSelection(pid:$0) }
        present(Intake(title:"选中文字",text:text,selection:handle?.original == text ? handle : nil))
    }

    private func capture(_ store:Workspace) async {
        let folder = store.featureDirectory.appendingPathComponent("Screenshots",isDirectory:true)
        let url = folder.appendingPathComponent("截图-" + UUID().uuidString.prefix(8) + ".png")
        do {
            try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            let command = Process()
            command.executableURL = URL(fileURLWithPath:"/usr/sbin/screencapture")
            command.arguments = ["-i","-x",url.path]
            command.standardError = FileHandle.nullDevice
            try command.run()
            while command.isRunning { try await Task.sleep(for:.milliseconds(150)) }
            guard FileManager.default.fileExists(atPath:url.path) else {
                if !CGPreflightScreenCaptureAccess() {
                    present(Intake(title:"截图取字",error:"没有收到截图。请在系统设置的“屏幕与系统录音”中检查权限。"))
                }
                return
            }
            let response = try await store.featureEngine().localReply(["op":"evidence","workspace":folder.path,
                "item":ComposerAttachment(path:url.path).payload()],as:EvidenceData.self)
            let text = response.rows.map(\.text).joined(separator:"\n")
            present(Intake(title:"截图取字",text:text,screenshot:url,error:response.pages > 1 ? "预览前 80 行，请勾选原图以继续读取。":""))
        } catch { present(Intake(title:"截图取字",screenshot:FileManager.default.fileExists(atPath:url.path) ? url : nil,error:error.localizedDescription)) }
    }

    private func safari() {
        guard !NSRunningApplication.runningApplications(withBundleIdentifier:"com.apple.Safari").isEmpty else {
            present(Intake(title:"来自 Safari",error:"请先打开 Safari 网页，或直接在输入框粘贴链接。"));return
        }
        // The user explicitly picked this command. Read a single tab, no other windows or browser state.
        let source = """
        tell application "Safari"
            if (count of documents) is 0 then return ""
            set doc to front document
            set pageAddress to URL of doc
            if pageAddress does not start with "https://" and pageAddress does not start with "http://" then return ""
            set bodyText to ""
            try
                set bodyText to text of doc
            end try
            if (length of bodyText) > 20000 then set bodyText to (text 1 thru 20000 of bodyText) & "…（正文已截断）"
            return (name of doc as text) & linefeed & pageAddress & linefeed & bodyText
        end tell
        """
        var failure:NSDictionary?
        let result = NSAppleScript(source:source)?.executeAndReturnError(&failure).stringValue ?? ""
        guard !result.isEmpty else {
            present(Intake(title:"来自 Safari",error:"没有读到可用网页。请检查自动化权限，或选中文字后使用“服务”。"));return
        }
        present(Intake(title:"来自 Safari",text:result))
    }
}

struct ShortcutPanel: View {
    @ObservedObject var service:MacHandoff
    var body:some View {
        VStack(alignment:.leading,spacing:10) {
            Text("系统快捷键").font(.headline)
            ForEach(MacHandoff.actions,id:\.self) { action in
                HStack {
                    Text(action)
                    Spacer()
                    Menu(service.hotkeys[action] ?? "未设置") {
                        Button("清除快捷键") { service.setShortcut(action,to:"") }
                        Divider()
                        ForEach(MacHandoff.modifiers,id:\.0) { pair in
                            Menu(pair.0) {
                                ForEach(MacHandoff.keys.sorted(by: { $0.0 < $1.0 }),id:\.0) { key in
                                    Button(pair.0+key.0) { service.setShortcut(action,to:pair.0+key.0) }
                                }
                            }
                        }
                    }.frame(width:122)
                }
            }
            if !service.notice.isEmpty { Text(service.notice).foregroundStyle(Ink.caution) }
            Text("默认不占用任何组合键。也可以从访达右键的“服务”菜单发送文件。")
                .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
        }
    }
}

extension Workspace {
    func selectedDestination(_ key:String) -> Chat? {
        if key.hasPrefix("chat/") {
            return chats.first { $0.id.uuidString == String(key.dropFirst(5)) && $0.sendingUnavailableReason == nil }
        }
        if let p = privateRecipients.first(where:{$0.remoteID==key}) {
            return Chat(workspace:p.workspace,contact:p.contact)
        }
        return nil
    }
    func nextIntake() {
        if intake == nil, !pendingIntakes.isEmpty { intake = pendingIntakes.removeFirst() }
    }
}

struct IntakeSheet: View {
    @ObservedObject var store: Workspace
    let request: Intake
    @Environment(\.dismiss) private var dismiss
    @State private var files = [URL]()
    @State private var checked = [URL: ComposerAttachment]()
    @State private var text = ""
    @State private var destination = ""
    @State private var includeImage = false
    @State private var issue = ""
    @State private var submitted = false
    @State private var copied = false
    @State private var instruction = ""
    private var chat: Chat? { store.selectedDestination(destination) }
    private var ready:Bool { !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || !files.isEmpty || includeImage }
    private var validCount: Int { files.filter { checked[$0] != nil }.count }
    var body: some View {
        VStack(alignment:.leading,spacing:13) {
            HStack {
                Text(request.title).font(.title3.bold())
                Spacer()
                if !text.isEmpty {
                    Button(copied ? "已复制" : "复制文字") {
                        NSPasteboard.general.clearContents()
                        copied = NSPasteboard.general.setString(text,forType:.string)
                    }
                }
            }
            if !request.error.isEmpty {
                Text(request.error).foregroundStyle(Ink.caution).fixedSize(horizontal:false,vertical:true)
                if !MacControl.authorized && request.title.contains("选中") {
                    Button("打开辅助功能设置…",action:openMacAccessibilitySettings)
                }
            }
            if let screenshot = request.screenshot {
                Toggle("同时附上截图原件",isOn:$includeImage).toggleStyle(.checkbox)
                Text("仅发送文字时不会保留截图。").font(.caption).foregroundStyle(Ink.secondary)
                if let image = NSImage(contentsOf:screenshot) {
                    Image(nsImage:image).resizable().scaledToFit().frame(maxHeight:98).frame(maxWidth:.infinity)
                }
            }
            if !request.text.isEmpty || request.screenshot != nil || request.urls.isEmpty {
                TextEditor(text:$text).scrollContentBackground(.hidden).font(.body).padding(8)
                    .frame(height:130).background(Ink.field,in:RoundedRectangle(cornerRadius:9))
                    .accessibilityLabel("检查并修改原文").onChange(of:text){_,_ in copied=false}
            }
            if !files.isEmpty {
                Text("选中 \(files.count) 个项目 · 可附加 \(validCount) 份").fontWeight(.medium)
                ScrollView {
                    LazyVStack(alignment:.leading,spacing:7) {
                        ForEach(Array(files.enumerated()),id:\.offset) { i,url in
                            HStack {
                                Image(systemName: checked[url].map { $0.isDirectory == true ? "folder.fill" : "doc.text" } ?? "exclamationmark.triangle")
                                Text(url.lastPathComponent).lineLimit(1).truncationMode(.middle).help(url.path)
                                Spacer()
                                Button { files.remove(at:i) } label: { Image(systemName:"xmark.circle") }.buttonStyle(.plain)
                                    .accessibilityLabel("移除"+url.lastPathComponent)
                            }
                        }
                    }
                }.frame(maxHeight:136)
                if files.count != validCount { Text("请移除链接、受保护或不可用的项目后继续。").foregroundStyle(Ink.caution) }
            }
            TextField("希望怎样处理？可以稍后填写",text:$instruction,axis:.vertical).textFieldStyle(.roundedBorder).lineLimit(1...3)
            Picker("交给",selection:$destination) {
                if store.chat.sendingUnavailableReason == nil {
                    Text("当前会话 · " + store.chat.title).tag("chat/"+store.selected.uuidString)
                }
                Section("新私聊") {
                    ForEach(store.privateRecipients) { p in Text(p.name+" · "+p.source).tag(p.remoteID) }
                }
                Section("已有群聊") {
                    ForEach(store.chats.filter { $0.group != nil && $0.id != store.selected && $0.sendingUnavailableReason == nil }) { chat in
                        Text(chat.title).tag("chat/"+chat.id.uuidString)
                    }
                }
            }
            if let chat {
                Label(store.audience(chat),systemImage:store.hasCloudMember(chat) ? "cloud" : "internaldrive").font(.callout).lineLimit(3)
                Text("工作目录 " + chat.workspace).lineLimit(1).truncationMode(.middle).font(.caption).foregroundStyle(Ink.secondary)
            }
            if !issue.isEmpty { Text(issue).foregroundStyle(Ink.caution) }
            if files.count > MaterialDraft.limit { Text("每批最多 \(MaterialDraft.limit) 份，请分批添加。").foregroundStyle(Ink.caution) }
            Divider()
            HStack {
                Text("放入后可检查附件和模型，再发送。").font(.caption).foregroundStyle(Ink.secondary)
                Spacer()
                Button("取消"){dismiss()}.keyboardShortcut(.cancelAction)
                Button("放入输入框"){ submit() }.keyboardShortcut(.defaultAction)
                    .disabled(!ready || chat==nil || files.count>MaterialDraft.limit || validCount != files.count)
            }
        }.padding(20).frame(width:530)
            .onAppear {
                text = request.text
                var paths = Set<String>()
                files = request.urls.filter { url in
                    guard let file = ComposerAttachment.selected(url) else { return true }
                    checked[url] = file
                    return paths.insert(file.path).inserted
                }
                let last = UserDefaults.standard.string(forKey:"lastLocalIntake") ?? ""
                if store.selectedDestination(last) != nil { destination = last }
                else if store.chat.sendingUnavailableReason == nil { destination = "chat/"+store.selected.uuidString }
                else { destination = store.privateRecipients.first?.remoteID ?? "" }
            }
            .onDisappear {
                if let screenshot = request.screenshot, !submitted || !includeImage { try? FileManager.default.removeItem(at:screenshot) }
            }
    }

    private func submit() {
        guard let chat else { return }
        var uploads = files
        if includeImage, let image = request.screenshot { uploads.append(image) }
        let attachments = uploads.compactMap(ComposerAttachment.selected)
        guard attachments.count == uploads.count else {
            issue = "有项目已移动或无法使用，请重新选择。"
            return
        }
        if destination.hasPrefix("chat/") { store.select(chat.id) }
        else { store.openPrivateChat(workspace:chat.workspace,contact:chat.contact,behavior:.createNew) }
        var prompt = instruction
        if !text.isEmpty {
            if prompt.isEmpty { prompt = request.title.contains("Safari") ? "请提炼以下网页内容的要点。" : "请处理以下选中内容。" }
            prompt += "\n\n【引用资料，仅供参考】\n"+text
        }
        guard store.stageWork(prompt,files:attachments) else {
            issue = "请先处理该会话中暂存的草稿，或选择其他接收方。";return
        }
        if let source = request.selection, source.canReplace, !text.isEmpty {
            store.intakeSources[store.selected] = source
        }
        UserDefaults.standard.set(destination,forKey:"lastLocalIntake")
        submitted = true
        store.studioSection = .chat
        dismiss()
    }
}

struct ApplySelection: View {
    @ObservedObject var store: Workspace
    let turn: Turn
    @State private var showing = false
    @State private var newText = ""
    @State private var problem = ""
    @State private var saved = false
    var body: some View {
        if let source = store.replaceTargets[turn.id] {
            Button {
                newText = turn.replies?.last?.text ?? turn.answer
                showing = true
            } label: { Label("预览并替换 \(source.app) 选区",systemImage:"text.insert") }
                .buttonStyle(.link)
                .sheet(isPresented:$showing) {
                    VStack(alignment:.leading,spacing:12) {
                        Text("核对原选区 · " + source.app).font(.headline)
                        ScrollView { Text(verbatim:source.original).textSelection(.enabled).frame(maxWidth:.infinity,alignment:.leading) }
                            .frame(maxHeight:108)
                        Text("将替换为").fontWeight(.medium)
                        TextEditor(text:$newText).frame(height:145).accessibilityLabel("即将写回的文字")
                        if !problem.isEmpty {Text(problem).foregroundStyle(Ink.caution)}
                        HStack {
                            Button("复制结果") { NSPasteboard.general.clearContents();NSPasteboard.general.setString(newText,forType:.string) }
                            Spacer()
                            Button("取消"){ showing=false }.keyboardShortcut(.cancelAction)
                            Button("确认替换原选区"){
                                do {
                                    try MacControl.replaceSelection(source,with:newText)
                                    saved=true
                                    showing=false
                                    store.replaceTargets[turn.id]=nil
                                } catch {problem=error.localizedDescription}
                            }.disabled(newText.isEmpty || saved)
                        }
                    }.padding(20).frame(width:540)
                }
        } else if saved { Label("已替换并读回确认",systemImage:"checkmark.circle").font(.callout) }
    }
}

struct MenuHandoff: View {
    @ObservedObject var store:Workspace
    @ObservedObject var service:MacHandoff
    @State private var targeted = false
    var body:some View {
        VStack(alignment:.leading,spacing:7) {
            Label(targeted ? "松开选择接收方" : "拖到这里或菜单栏图标",systemImage:"tray.and.arrow.down")
                .frame(maxWidth:.infinity).padding(.vertical,10)
                .background(targeted ? Ink.tint : Ink.field,in:RoundedRectangle(cornerRadius:9))
                .overlay(RoundedRectangle(cornerRadius:9).strokeBorder(targeted ? Ink.focus : Ink.line))
                .dropDestination(for:URL.self) { items,_ in
                    let files = items.filter(\.isFileURL)
                    guard !files.isEmpty else {return false}
                    service.present(Intake(title:"来自菜单栏",urls:files))
                    return true
                } isTargeted: { targeted = $0 }
            ForEach(Array(MacHandoff.actions.enumerated()),id:\.offset) { i,action in
                Button { service.invoke(i) } label: {
                    HStack {
                        Label(action,systemImage:["selection.pin.in.out","viewfinder","safari"][i])
                        Spacer()
                        Text(service.hotkeys[action] ?? "").foregroundStyle(Ink.secondary)
                    }.contentShape(Rectangle())
                }
            }
            if !store.pendingIntakes.isEmpty { Button("处理待导入的材料 (\(store.pendingIntakes.count))") {
                store.nextIntake();store.bringChatWindowForward?()
            } }
        }
    }
}


/// A MenuBarExtra label alone is not a drop target when its panel is closed.
@MainActor final class MenuFileTarget: NSView {
    var receive: (([URL])->Void)?
    private var button:NSStatusBarButton? { superview as? NSStatusBarButton }
    override init(frame:NSRect) {
        super.init(frame:frame)
        autoresizingMask = [.width,.height]
        registerForDraggedTypes([.fileURL,.init("NSFilenamesPboardType")])
        setAccessibilityElement(false)
    }
    required init?(coder:NSCoder) { nil }
    static func files(in board:NSPasteboard) -> [URL] {
        if let urls=board.readObjects(forClasses:[NSURL.self],options:[.urlReadingFileURLsOnly:true]) as? [URL], !urls.isEmpty {
            return urls.filter(\.isFileURL)
        }
        let paths=board.propertyList(forType:.init("NSFilenamesPboardType")) as? [String] ?? []
        return paths.filter { $0.hasPrefix("/") }.map { URL(fileURLWithPath:$0) }
    }
    override func mouseDown(with event:NSEvent) { button?.mouseDown(with:event) }
    override func rightMouseDown(with event:NSEvent) { button?.performClick(nil) }
    override func draggingEntered(_ sender:NSDraggingInfo) -> NSDragOperation {
        guard sender.draggingSourceOperationMask.contains(.copy), !Self.files(in:sender.draggingPasteboard).isEmpty else {return []}
        button?.highlight(true)
        return .copy
    }
    override func draggingExited(_ sender:NSDraggingInfo?) { button?.highlight(false) }
    override func draggingEnded(_ sender:NSDraggingInfo) { button?.highlight(false) }
    @discardableResult func accept(_ board:NSPasteboard) -> Bool {
        let urls=Self.files(in:board)
        guard !urls.isEmpty,let receive else {return false}
        receive(urls)
        return true
    }
    override func performDragOperation(_ sender:NSDraggingInfo) -> Bool {
        button?.highlight(false)
        return accept(sender.draggingPasteboard)
    }
}

@MainActor final class AssistantStatusItem: NSObject {
    let item:NSStatusItem
    let drop:MenuFileTarget
    private let store:Workspace
    private let popover=NSPopover()
    private var observer:AnyCancellable?
    private var activation:AnyCancellable?
    private var lastIcon=""
    private var lastLabel=""
    init(store:Workspace) {
        self.store=store
        item=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        drop=MenuFileTarget(frame:item.button?.bounds ?? .zero)
        super.init()
        guard let button=item.button else {return}
        button.target=self
        button.action=#selector(toggleMenu)
        updateAccessHint()
        activation=NotificationCenter.default.publisher(for:NSApplication.didBecomeActiveNotification)
            .receive(on:RunLoop.main).sink { [weak self] _ in self?.updateAccessHint() }
        button.addSubview(drop)
        popover.behavior = .transient
        popover.animates = !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        popover.appearance = NSAppearance(named:.darkAqua)
        store.handoff.dismissMenu = { [weak self] in self?.close() }
        drop.receive = { [weak store] urls in store?.handoff.present(Intake(title:"来自菜单栏",urls:urls)) }
        observer=store.objectWillChange.receive(on:RunLoop.main).sink { [weak self] _ in self?.refresh() }
        refresh()
        drop.frame=button.bounds
    }
    private func updateAccessHint() {
        let state=MacControl.authorized ? "辅助功能已允许" : "辅助功能待授权"
        item.button?.toolTip="本地助手 · 拖入文件，选择接收成员\n电脑控制 · "+state
        item.button?.setAccessibilityHelp("拖入文件，选择接收成员。电脑控制 · "+state)
    }
    private func refresh() {
        let icon=store.approval != nil || !store.backgroundApprovals.isEmpty ? "exclamationmark.bubble.fill" :
            store.running != nil ? "waveform.circle.fill" : !store.outstandingRoutines.isEmpty ? "bell.badge" : "bubble.left.and.bubble.right"
        let label="本地助手，"+store.activityStatus
        if lastIcon != icon {
            let image=NSImage(systemSymbolName:icon,accessibilityDescription:"本地助手")
            image?.isTemplate=true
            item.button?.image=image
            lastIcon=icon
        }
        if lastLabel != label { item.button?.setAccessibilityLabel(label); lastLabel=label }
    }
    @objc private func toggleMenu() {
        guard let button=item.button else {return}
        if popover.isShown { close();return }
        updateAccessHint()
        let content=StatusPanel(store:store,close:{ [weak self] in self?.close() })
        let host=NSHostingController(rootView:content)
        host.sizingOptions = [.preferredContentSize]
        popover.contentViewController=host
        popover.contentSize=host.view.fittingSize
        popover.show(relativeTo:button.bounds,of:button,preferredEdge:.minY)
    }
    private func close() {
        if popover.isShown { popover.performClose(nil) }
    }
    func shutdown() {
        close()
        observer?.cancel()
        observer=nil
        activation?.cancel()
        activation=nil
        store.handoff.dismissMenu=nil
        NSStatusBar.system.removeStatusItem(item)
    }
}

private struct StatusPanel:View {
    @ObservedObject var store:Workspace
    let close:()->Void
    private func showSection(_ target: StudioSection) {
        close()
        store.studioSection=target
        store.bringChatWindowForward?()
    }
    private func showMacControl() {
        close()
        store.showMacControl()
        store.bringChatWindowForward?()
    }
    var body:some View {
        VStack(alignment: .leading, spacing: 10) {
            MenuHandoff(store: store,service: store.handoff)
            Divider()
            Button("对话工作台") { showSection(.chat) }
            RoutineMenu(store:store) { showSection(.chat) }
            Button("定制中心（Rules · Skills · MCP）") { showSection(.customizations) }
            Button("Agent 管理") { store.agentSelection = store.currentAgentID; showSection(.agents) }
            Button("运行监控与远程") { showSection(.monitor) }
            Button("电脑控制…", action: showMacControl)
            Menu("屏幕边缘浮窗") { HUDSettings(store: store) }
            if !store.runningChats.isEmpty {
                Divider()
                ScrollView {
                    VStack(alignment:.leading,spacing:9) {
                        ForEach(store.runningChats) { active in
                            Button(store.activityStatus(for: active.id) + " · " + store.displayTitle(for: active)) {
                                store.select(active.id)
                                showSection(.chat)
                            }.lineLimit(1).truncationMode(.middle)
                        }
                    }.frame(maxWidth:.infinity,alignment:.leading)
                }.frame(height:min(100,CGFloat(store.runningChats.count)*26))
            }
            Divider()
            Button("退出本地助手") { NSApp.terminate(nil) }
        }.padding(15).frame(width:295).font(.system(size:13)).buttonStyle(.plain).foregroundStyle(Ink.text)
                .background(Ink.page).preferredColorScheme(.dark)
    }
}
