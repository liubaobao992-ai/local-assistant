import AppKit
import SwiftUI
import ApplicationServices
import UniformTypeIdentifiers

enum Ink {
    static func color(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(nsColor: NSColor(name: nil) { appearance in
            let hex = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? dark : light
            return NSColor(srgbRed: CGFloat((hex >> 16) & 255) / 255, green: CGFloat((hex >> 8) & 255) / 255,
                           blue: CGFloat(hex & 255) / 255, alpha: 1)
        })
    }
    static let page = color(0xF6F6F6, 0x141414)
    static let rail = color(0xECECEC, 0x1B1B1B)
    static let field = color(0xFFFFFF, 0x252525)
    static let text = color(0x1C1C1C, 0xF2F2F2)
    static let secondary = color(0x555555, 0xB1B1B1)
    static let line = color(0xCECECE, 0x3C3C3C)
    static let focus = color(0x525252, 0xB8B8B8)
    static let accent = color(0x343434, 0xD8D8D8)
    static let onAccent = color(0xFFFFFF, 0x191919)
    static let tint = color(0xDDDDDD, 0x353535)
    static let received = color(0xEBEBEB, 0x212121)
    static let sent = color(0x3B3B3B, 0x3A3A3A)
    static let onSent = color(0xFAFAFA, 0xF6F6F6)
    static let summaryFill = color(0xE6E6E6, 0x2A2A2A)
    static let summaryLine = color(0x999999, 0x606060)
    static let success = Color(red: 0.36, green: 0.84, blue: 0.68)
    static let caution = color(0x9C5718, 0xF2B263)
}

@MainActor final class Lifecycle: NSObject, NSApplicationDelegate {
    weak var workspace: Workspace?
    var hud: EdgeHUDController?
    var menuItem: AssistantStatusItem?
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        workspace?.remote.running != true && workspace?.running == nil && workspace?.keepForRoutines != true
    }
    func applicationWillTerminate(_ notification: Notification) {
        menuItem?.shutdown()
        workspace?.shutdown()
    }
}

func openMacAccessibilitySettings() {
    let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
    _ = AXIsProcessTrustedWithOptions(options)
    if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
        NSWorkspace.shared.open(url)
    }
}

@main struct LocalAssistantApp: App {
    @NSApplicationDelegateAdaptor(Lifecycle.self) var lifecycle
    @StateObject private var store = Workspace()
    @Environment(\.openWindow) private var openWindow
    var body: some Scene {
        Window("本地助手", id: "main") {
            Dashboard(store: store)
                .frame(minWidth: 720, minHeight: 500)
                .preferredColorScheme(.dark)
                .onAppear {
                    lifecycle.workspace = store
                    store.handoff.install(store)
                    store.routineRunner.start(store)
                    store.bringChatWindowForward = { [openWindow] in
                        NSApp.activate(ignoringOtherApps: true)
                        openWindow(id: "main")
                        for window in NSApp.windows where window.title == "本地助手" {
                            if window.isMiniaturized { window.deminiaturize(nil) }
                            window.makeKeyAndOrderFront(nil)
                        }
                    }
                    if lifecycle.menuItem == nil {
                        lifecycle.menuItem = AssistantStatusItem(store:store)
                    }
                    if lifecycle.hud == nil {
                        lifecycle.hud = EdgeHUDController(store: store) { [openWindow] in
                            store.studioSection = .monitor
                            NSApp.activate(ignoringOtherApps: true)
                            openWindow(id: "main")
                        }
                    }
                    store.connect()
                }
        }
        .defaultSize(width: 1160, height: 744)
        .windowStyle(.hiddenTitleBar)
        .windowResizability(.contentMinSize)
        .commands {
            CommandGroup(after: .toolbar) {
                Button("全局任务看板") {
                    store.showMissionControl()
                    if let reveal = store.bringChatWindowForward { reveal() }
                    else { showSection(.monitor) }
                }.keyboardShortcut("m", modifiers: [.command, .shift])
            }
            CommandGroup(after: .appSettings) {
                Button("电脑控制…", action: showMacControl)
                Button("对话工作台") { showSection(.chat) }.keyboardShortcut("1")
                Button("多任务") { showSection(.orchestration) }.keyboardShortcut("5")
                Button(store.showingWorkflow ? "切换到对话" : "切换到流程画布") {
                    showSection(.chat)
                    if store.showingWorkflow { store.workflowChatID = nil } else { store.showWorkflow() }
                }.keyboardShortcut("g", modifiers: [.command, .shift]).disabled(!store.workflowAvailable)
                Button("任务与自动化") { showSection(.chat); store.openInspector(tab:.tasks) }
                Button("定制中心…") { showSection(.customizations) }.keyboardShortcut(",")
                Button("定制中心") { showSection(.customizations) }.keyboardShortcut("2")
                Button("Agent 管理") {
                    store.agentSelection = store.currentAgentID
                    showSection(.agents)
                }.keyboardShortcut("3")
                Button("运行监控") { showSection(.monitor) }.keyboardShortcut("4")
                Button("Agent 管理…") {
                    store.agentSelection = store.currentAgentID
                    showSection(.agents)
                }.keyboardShortcut("a", modifiers: [.command, .shift])
                Button("运行监控与远程") { showSection(.monitor) }.keyboardShortcut("j", modifiers: [.command, .shift])
                Divider()
                Button(store.inspectorSnap == .collapsed ? "展开对话记录" : "收起对话记录") {
                    if store.studioSection != .chat { showSection(.chat) }
                    if store.inspectorSnap == .collapsed {
                        store.openInspector(tab: store.chat.unfinished > 0 ? .tasks : .memory)
                    } else {
                        store.inspectorSnap = .collapsed
                    }
                }.keyboardShortcut("i", modifiers: [.command, .shift])
            }
            CommandGroup(replacing: .newItem) {
                let selectingChat = store.teamPanel != nil || store.groupEditor != nil || store.choosingPrivateRecipient || store.deleteCandidate != nil || store.agentForm != nil || store.choosingGitWorkspace
                Button("新建 Agent…") {
                    showSection(store.studioSection)
                    store.agentForm = AgentFormRequest()
                }.keyboardShortcut("n", modifiers: [.command, .option]).disabled(selectingChat)
                Button("快速找 Agent…") {
                    showSection(.chat)
                    store.privatePickerBehavior = .resumeLatest
                }.keyboardShortcut("k").disabled(selectingChat)
                Button("新建私聊…") {
                    showSection(.chat)
                    store.privatePickerBehavior = .createNew
                }.keyboardShortcut("n").disabled(selectingChat)
                Button("新建群聊…") {
                    showSection(.chat)
                    store.openGroupEditor()
                }.keyboardShortcut("n", modifiers: [.command, .shift]).disabled(selectingChat)
                Button("选择工作目录…") { store.chooseFolder() }.keyboardShortcut("o")
                Button("新建独立 Git 工作区…") {
                    showSection(.chat)
                    store.showGitWorkspaceCreator()
                }.keyboardShortcut("g", modifiers: [.command, .option]).disabled(selectingChat)
                Button("新建赛马竞技场…") {
                    showSection(.chat)
                    store.showGitWorkspaceCreator(arena: true)
                }.keyboardShortcut("g", modifiers: [.control, .option, .command]).disabled(selectingChat)
            }
        }

    }

    private func showSection(_ target: StudioSection) {
        store.studioSection = target
        NSApp.activate(ignoringOtherApps: true)
        openWindow(id: "main")
    }

    private func showMacControl() {
        store.showMacControl()
        if let reveal = store.bringChatWindowForward { reveal() }
        else { showSection(.monitor) }
    }
}


struct BrandMark: View {
    let size: CGFloat
    @Environment(\.colorScheme) private var colorScheme
    var body: some View {
        Canvas { context, canvas in
            context.withCGContext { cg in
                ChatBadge.draw(in: cg, bounds: CGRect(origin: .zero, size: canvas),
                               lightPlate: colorScheme == .dark, small: size < 26)
            }
        }
        .frame(width: size, height: size)
    }
}

struct Dashboard: View {
    @ObservedObject var store: Workspace
    @Environment(\.openWindow) private var openWindow
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var sidebarHidden = false
    @State private var compactSidebar = false
    @State private var editing = false
    @State private var focusRequest = 0
    @State private var jumpToMessage: UUID?
    @State private var following = true
    @State private var hasUnread = false
    @State private var mentionPicker = false
    @State private var membersOpen = false
    @State private var groupModeError: String?
    @State private var chatSearch = ""
    @State private var collapsed = Set<ChatKind>()
    @State private var pickedRecipient: (PrivateRecipient, DirectOpenBehavior)?
    @State private var approvalCompact = false
    @State private var draftHeight: CGFloat = DraftEditor.minHeight
    @State private var dropTargeted = false
    @State private var renameDraft = ""
    @State private var ordinaryLink: GitWorkspace?
    @State private var ordinarySource = ""
    @State private var repositoryRefresh = 0
    @State private var removalError: String?
    private var reviewLink: GitWorkspace? {
        guard !store.chat.isArenaController, store.chat.arenaRetired != true else { return nil }
        return store.chat.gitWorkspace ?? (ordinarySource == store.chat.workspace ? ordinaryLink : nil)
    }
    @State private var reviewChatID: UUID?
    @State private var reviewParentID: UUID?
    @State private var quickTriggers = [(handle: String, scope: String, detail: String, isRule: Bool)]()

    var body: some View {
        GeometryReader { geo in
            let compact = geo.size.width < (store.inspectorSnap == .collapsed ? 850 : 1070)
            let showConvList = store.studioSection == .chat && !compact && !sidebarHidden
            HStack(spacing: 0) {
                studioNavigationRail
                Rectangle().fill(Ink.line).frame(width: 0.75)

                if showConvList {
                    sidebar.frame(width: 244)
                    Rectangle().fill(Ink.line).frame(width: 0.75)
                }

                Group {
                    switch store.studioSection {
                    case .chat:
                        if reviewChatID == store.selected, let link = reviewLink {
                            GitReviewPanel(store: store, chatID: store.selected, link: link) {
                                reviewChatID = nil
                                if let parent = reviewParentID {
                                    reviewParentID = nil
                                    store.select(parent)
                                }
                                repositoryRefresh += 1
                            }
                                .id(store.selected)
                        } else {
                            HStack(spacing: 0) {
                                chatCanvas(geo: geo, compact: compact)
                                DampedInspectorDrawer(snap: $store.inspectorSnap,
                                                      maxAvailableWidth: max(320, geo.size.width - (showConvList ? 308 : 64))) {
                                    TeamPanel(store: store,
                                              request: store.inspectorRequest,
                                              inline: true,
                                              onClose: {
                                                  withAnimation(reduceMotion ? nil : .spring(response: 0.34, dampingFraction: 0.84)) {
                                                      store.inspectorSnap = .collapsed
                                                  }
                                              }) { id in
                                        DispatchQueue.main.async { store.workflowChatID = nil; jumpToMessage = id }
                                    }
                                }
                            }
                        }
                    case .orchestration:
                        OrchestrationView(store: store)
                    case .customizations:
                        ExtensionManager(app:store,workspace: store.chat.workspace)
                    case .agents:
                        AgentManager(store: store)
                    case .monitor:
                        ActivityPanel(store: store, embedded: true) {
                            withAnimation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.85)) {
                                store.studioSection = .chat
                            }
                        }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Ink.page)
            }
            .frame(width: geo.size.width, height: geo.size.height)
            .foregroundStyle(Ink.text)
        }
        .tint(Ink.accent)
        .sheet(item: $store.routineEditor) { request in
            RoutineEditor(store: store, request: request)
        }
        .sheet(item: $store.intake,onDismiss:{ store.nextIntake() }) { IntakeSheet(store: store, request: $0) }
        .sheet(isPresented: $store.choosingGitWorkspace) { GitWorkspaceCreator(store: store) }
        .sheet(item: $store.teamPanel, onDismiss: { focusRequest += 1 }) { request in
            TeamPanel(store: store, request: request) { id in
                DispatchQueue.main.async { store.workflowChatID = nil; jumpToMessage = id }
            }
            .preferredColorScheme(.dark)
        }
        .sheet(item: $store.groupEditor) { request in
            GroupEditor(store: store, request: request).preferredColorScheme(.dark)
        }
        .sheet(item: $store.agentForm, onDismiss: finishPrivateSelection) { request in
            PersonalAgentForm(store: store, request: request, cancel: { store.agentForm = nil }) { profile, chat in
                store.agentSelection = .agent(profile.id)
                if chat {
                    pickedRecipient = (PrivateRecipient(contact: profile.contact, workspace: store.chat.projectDirectory,
                                                        source: profile.contact.groupTitle), .createNew)
                } else {
                    store.studioSection = .agents
                }
                store.agentForm = nil
            }.preferredColorScheme(.dark)
        }
        .sheet(item: $store.privatePickerBehavior, onDismiss: finishPrivateSelection) { intent in
            PrivateChatPicker(store: store, behavior: intent) { recipient, behavior in
                pickedRecipient = (recipient, behavior)
                store.privatePickerBehavior = nil
            }
            .preferredColorScheme(.dark)
        }
        .task(id: [store.selected.uuidString, store.chat.workspace, String(repositoryRefresh)]) {
            let path = store.chat.workspace
            guard !store.chat.memoryOnly, store.chat.gitWorkspace == nil, !store.chat.isArenaController, store.chat.arenaRetired != true else { return }
            let value = try? await store.gitService.request(GitWorkspace.self, GitRequest(op: "ordinary", source: path))
            guard !Task.isCancelled else { return }
            ordinarySource = path
            ordinaryLink = value
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
            if reviewChatID == nil { repositoryRefresh += 1 }
        }
        .onChange(of: store.busyHere) { wasBusy, busy in
            if wasBusy && !busy && reviewChatID == nil { repositoryRefresh += 1 }
        }
        .onAppear { reloadQuickTriggers() }
        .onChange(of: store.missionDestination) { _, request in
            guard let request else { return }
            store.missionDestination = nil
            compactSidebar = false
            reviewParentID = nil
            reviewChatID = request.review ? request.chatID : nil
            if !request.review && !store.showingWorkflow { jumpToMessage = request.turnID }
        }
        .onChange(of: store.chat.workspace) { _, _ in reloadQuickTriggers() }
        .onChange(of: store.studioSection) { old, next in
            if old == .customizations && next == .chat { reloadQuickTriggers() }
        }
        .onChange(of: store.selected) { _, next in
            if reviewChatID != next {
                reviewChatID = nil
                reviewParentID = nil
            }
            following = true
            hasUnread = false
            collapsed.remove(store.chat.kind)
            compactSidebar = false
            mentionPicker = false
            membersOpen = false
            chatSearch = ""
            draftHeight = DraftEditor.minHeight
            focusRequest += 1
        }
        .onChange(of: store.approval?.id) { _, _ in
            approvalCompact = false
        }
        .alert("重命名对话", isPresented: Binding(get: { store.renameCandidate != nil },
                                                 set: { if !$0 { store.renameCandidate = nil } }),
               presenting: store.renameCandidate) { id in
            TextField("对话标题（留空恢复自动标题）", text: $renameDraft)
            Button("取消", role: .cancel) { store.renameCandidate = nil }
            Button("保存") {
                store.renameChat(id, title: renameDraft)
                store.renameCandidate = nil
            }
        } message: { _ in Text("自定义标题保存在本机。") }
        .sheet(isPresented: Binding(get: { deletionTarget?.gitWorkspace != nil }, set: { if !$0 { store.deleteCandidate = nil } })) {
            if let chat = deletionTarget, let link = chat.gitWorkspace {
                GitRemovalSheet(chat: chat, link: link, cancel: { store.deleteCandidate = nil }, keep: {
                    store.deleteCandidate = nil
                    if !store.deleteChat(chat.id) { removalError = store.storageError }
                }, remove: { includeBranch in
                    store.deleteCandidate = nil
                    Task {
                        do {
                            let result = try await store.removeManagedChat(chat.id, deleteUnmergedBranch: includeBranch)
                            removalError = result.warning
                        }
                        catch { removalError = error.localizedDescription }
                    }
                })
            }
        }
        .alert("删除这段对话？", isPresented: Binding(get: { deletionTarget != nil && deletionTarget?.gitWorkspace == nil }, set: { if !$0 { store.deleteCandidate = nil } }), presenting: store.deleteCandidate) { id in
            Button("取消", role: .cancel) { store.deleteCandidate = nil }
            Button("删除", role: .destructive) {
                if !store.deleteChat(id) { removalError = store.storageError }
                store.deleteCandidate = nil
            }
        } message: { _ in
            Text("这会删除本机保存的这段对话和执行记录。")
        }
        .alert("删除对话与工作树", isPresented: Binding(get: { removalError != nil }, set: { if !$0 { removalError = nil } })) { Button("好") {} } message: { Text(removalError ?? "") }
    }

    private var deletionTarget: Chat? { store.chats.first { $0.id == store.deleteCandidate } }

    // MARK: - Far-Left Translucent Studio Navigation Rail

    private var studioNavigationRail: some View {
        VStack(spacing: 10) {
            Color.clear.frame(height: 18) // Space for macOS traffic lights

            BrandMark(size: 34)
                .studioGlow(active: store.running != nil, cornerRadius: 10)
                .padding(.bottom, 6)
                .help("本地助手 · " + store.activityStatus)

            ForEach(StudioSection.allCases) { item in
                let active = store.studioSection == item
                Button {
                    if item == .agents && store.agentSelection == nil {
                        store.agentSelection = store.currentAgentID
                    }
                    withAnimation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.84)) {
                        store.studioSection = item
                    }
                } label: {
                    VStack(spacing: 4) {
                        ZStack(alignment: .topTrailing) {
                            Image(systemName: item.symbol)
                                .font(.system(size: 16, weight: active ? .semibold : .regular))
                                .frame(width: 28, height: 22)
                            if item == .orchestration && !store.deskQueues.isEmpty {
                                Circle().fill(Ink.caution).frame(width: 7, height: 7).offset(x: 3, y: -2)
                            } else if item == .chat && store.approval != nil {
                                Circle().fill(Ink.caution).frame(width: 7, height: 7).offset(x: 3, y: -2)
                            } else if item == .monitor && store.running != nil {
                                Circle().fill(Ink.success).frame(width: 6, height: 6).offset(x: 3, y: -1)
                            }
                        }
                        Text(item.rawValue).font(.system(size: 11, weight: active ? .semibold : .medium))
                    }
                    .foregroundStyle(active ? Ink.accent : Ink.secondary)
                    .frame(width: 50, height: 48)
                    .background(active ? Ink.tint : .clear, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                    .overlay {
                        if active {
                            RoundedRectangle(cornerRadius: 11, style: .continuous)
                                .strokeBorder(Ink.accent.opacity(0.32), lineWidth: 0.8)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(InteractivePressStyle())
                .help(item.helpText)
                .accessibilityLabel(item.rawValue)
                .accessibilityAddTraits(active ? .isSelected : [])
            }

            Spacer()

            Button { store.showMacControl() } label: {
                VStack(spacing: 3) {
                    Image(systemName: "desktopcomputer").font(.system(size: 15))
                    Text("电脑控制").font(.system(size: 9.5, weight: .medium))
                }.foregroundStyle(Ink.secondary).frame(width: 49, height: 37).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel("电脑控制").help("查看电脑控制权限，实测点击与输入")

            Button { store.connect() } label: {
                VStack(spacing: 3) {
                    Circle()
                        .fill(store.connection == .ready ? Ink.success :
                              store.connection == .checking ? Ink.caution : Ink.secondary.opacity(0.5))
                        .frame(width: 8, height: 8)
                    Text(store.connection == .ready ? "在线" : store.connection == .checking ? "连接" : "离线")
                        .font(.system(size: 9.5, weight: .medium))
                        .foregroundStyle(Ink.secondary)
                }
                .frame(width: 46, height: 34)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("刷新本机模型连接")
            .accessibilityValue(store.connection == .ready ? "在线" : store.connection == .checking ? "连接中" : "离线")
            .help("本机服务 · \(store.modelName.isEmpty ? "点按重新探测" : store.modelName + "（点按刷新）")")
            .padding(.bottom, 12)
        }
        .frame(width: 64)
        .frame(maxHeight: .infinity)
        .background(Ink.rail.opacity(0.86))
        .background(VisualEffectGlass(material: .hudWindow, blendingMode: .behindWindow))
    }

    private func chatCanvas(geo: GeometryProxy, compact: Bool) -> some View {
        let concurrent = store.concurrentSameWorkspaceChats(for: store.chat)
        return VStack(spacing: 0) {
            GeometryReader { bar in
                let hasGroup = store.chat.group != nil
                let compactTools = bar.size.width < (hasGroup ? 645 : 540)
                header(compactTools: compactTools, narrow: bar.size.width < (hasGroup ? 800 : 710),
                       tight: bar.size.width < 455) {
                    if compact { compactSidebar.toggle() } else {
                        withAnimation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.84)) {
                            sidebarHidden.toggle()
                        }
                    }
                }
            }.frame(height: 60)
            .popover(isPresented: $compactSidebar, arrowEdge: .top) {
                sidebar.frame(width: 252, height: 440).preferredColorScheme(.dark)
            }
            Rectangle().fill(Ink.line).frame(height: 0.75)
            if !store.storageError.isEmpty { notice(store.storageError, icon: "exclamationmark.triangle") }
            if store.chat.sendingUnavailableReason == nil && store.hasOfflineLocalMember(store.chat) { offlineBanner }
            if let other = concurrent.first { concurrencyBanner(other) }
            if let pinned = store.chat.pinnedReply {
                pinnedBar(pinned)
            }
            if store.showingWorkflow {
                WorkflowCanvasView(store: store).id(store.selected)
                    .transition(reduceMotion ? .identity : .opacity)
            } else if store.chat.turns.isEmpty {
                if let group = currentGroup {
                    GroupWelcome(group: group, compact: geo.size.height < 590, modelLabel: { store.conversationModelLabel(store.chat, member: $0) }, mention: mention, message: { store.messageMember($0.id) })
                } else if store.chat.isArchivedDirect { Spacer(minLength: 0) }
                else { emptyState(short: geo.size.height < 590) }
            } else {
                transcript.id(store.selected)
            }
            if let approval = store.approval(for: store.selected) {
                approvalBar(approval)
            }
            if let bg = store.backgroundApprovals.first {
                HStack(spacing: 10) {
                    Image(systemName: "exclamationmark.bubble.fill").foregroundStyle(Ink.caution)
                    Text("后台对话「\(store.displayTitle(for: bg.chat))」待审批：\(bg.approval.speaker) \(bg.approval.action)")
                        .font(.system(size: 12.5, weight: .medium)).lineLimit(1)
                    Spacer()
                    if bg.approval.macRequest?.routineEdit == true {
                        Button("本轮允许编辑") { store.decide(true, for: bg.approval.id, allowEditingForTurn: true) }
                    }
                    RememberCommandButton(store: store, approval: bg.approval, compact: true)
                    Button("拒绝") { store.decide(false, for: bg.approval.id) }
                        .buttonStyle(InteractivePressStyle()).font(.caption)
                    Button(bg.approval.allowTitle) { store.decide(true, for: bg.approval.id) }
                        .buttonStyle(.borderedProminent).controlSize(.small)
                    Button("跳转查看") { store.select(bg.chat.id) }
                        .buttonStyle(.link).font(.caption)
                }
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(Ink.tint.opacity(0.9), in: Capsule())
                .overlay(Capsule().strokeBorder(Ink.caution.opacity(0.45), lineWidth: 0.9))
                .frame(maxWidth: 760)
                .padding(.horizontal, 25).padding(.bottom, 4)
            } else if !store.chat.isArenaController, concurrent.isEmpty,
                      let other = store.runningChats.first(where: { $0.id != store.selected && !$0.isArenaController }) {
                HStack(spacing: 6) {
                    ProgressView().controlSize(.mini)
                    Button("后台并行中：「\(store.displayTitle(for: other))」(\(store.activityStatus(for: other.id)))") {
                        store.select(other.id)
                    }
                    .buttonStyle(.link).font(.caption)
                }
                .padding(.bottom, 4)
            }
            if store.chat.isArenaController {
                if store.busyHere {
                    Button("停止赛马", systemImage: "stop.circle") { store.stop(chatID: store.selected) }
                        .disabled(store.isStopping(store.selected)).padding(.bottom, 12)
                }
            } else if let reason = store.chat.sendingUnavailableReason {
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(reason).font(.callout).foregroundStyle(Ink.secondary)
                        if currentGroup != nil { Button("添加成员…") { store.openGroupEditor(edit: true) }.buttonStyle(.link) }
                        else if store.chat.isArchivedDirect { Button("选择其他成员…") { store.privatePickerBehavior = .resumeLatest }.buttonStyle(.link) }
                    }
                    if !store.chat.draft.isEmpty {
                        Text("草稿 · " + store.chat.draft).font(.callout).lineLimit(3).textSelection(.enabled)
                            .help(store.chat.draft)
                    }
                }.padding(.horizontal, 20).padding(.vertical, 12)
            } else { composer }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func concurrencyBanner(_ other: Chat) -> some View {
        let message = "同目录另有会话「\(store.displayTitle(for: other))」正在运行；同时修改同一文件可能冲突。"
        return HStack(spacing: 9) {
            Image(systemName: "square.stack.3d.up").accessibilityHidden(true)
            Text(message).font(.callout).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 2)
            if reviewLink != nil && !store.chat.isArchivedDirect {
                Button("新建隔离 Git 会话…") { store.showGitWorkspaceCreator(forCurrentAgent: store.chat.kind == .direct) }
                    .controlSize(.small).fixedSize()
            }
        }
        .foregroundStyle(Ink.secondary).padding(.horizontal, 12).padding(.vertical, 8)
        .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Ink.line, lineWidth: 0.8))
        .frame(maxWidth: 780).padding(.horizontal, 18).padding(.top, 6)
    }

    private func finishPrivateSelection() {
        guard let (recipient, behavior) = pickedRecipient else { return }
        pickedRecipient = nil
        collapsed.remove(.direct)
        chatSearch = ""
        let previous = store.selected
        store.openAgent(recipient, behavior: behavior)
        if store.selected == previous { focusRequest += 1 }
    }

    private var sidebar: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                Image(systemName: "magnifyingglass").font(.system(size: 12)).foregroundStyle(Ink.secondary)
                TextField("搜索会话", text: $chatSearch).textFieldStyle(.plain).font(.system(size: 12.5))
                    .accessibilityLabel("搜索会话")
                if !chatSearch.isEmpty {
                    Button { chatSearch = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Ink.secondary) }
                        .buttonStyle(.plain).accessibilityLabel("清除搜索")
                }
            }
            .padding(.horizontal, 10).frame(height: 31)
            .background(Ink.field.opacity(0.85), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(Ink.line, lineWidth: 0.8))
            .padding(.horizontal, 14).padding(.top, 14).padding(.bottom, 10)

            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 2, pinnedViews: [.sectionHeaders]) {
                        ForEach(ChatKind.allCases, id: \.self) { kind in conversationSection(kind) }
                    }.padding(.horizontal, 9)
                }
                .onChange(of: store.selected) { _, id in
                    DispatchQueue.main.async { proxy.scrollTo(id) }
                }
            }
            Spacer(minLength: 6)
            Rectangle().fill(Ink.line).frame(height: 0.75).padding(.horizontal, 14)
            Button {
                compactSidebar = false
                store.agentForm = AgentFormRequest()
            } label: {
                HStack(spacing: 9) {
                    Image(systemName: "person.badge.plus").font(.system(size: 14)).frame(width: 22)
                    Text("新建 Agent").font(.system(size: 12.5, weight: .semibold))
                    Spacer()
                    Text("⌥⌘N").font(.system(size: 11)).foregroundStyle(Ink.secondary)
                }
                .foregroundStyle(Ink.text).padding(.horizontal, 10).frame(height: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(InteractivePressStyle()).accessibilityLabel("新建 Agent")
            .help("新建 Agent（⌥⌘N）").padding(.horizontal, 13).padding(.bottom, 11)
        }
        .frame(maxHeight: .infinity)
        .background(VisualEffectGlass(material: .sidebar, blendingMode: .withinWindow))
        .background(Ink.rail.opacity(0.72))
    }

    private var currentGroup: GroupDefinition? { store.chat.group?.distinctPortraits }

    private func conversationSection(_ kind: ChatKind) -> some View {
        let searching = !chatSearch.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        let rows = visibleChats.filter { $0.kind == kind }
        let expanded = searching || !collapsed.contains(kind)
        return Section {
            if expanded {
                ForEach(rows) { chat in chatRow(chat).id(chat.id) }
                if rows.isEmpty {
                    Text((searching ? "没有匹配的" : "暂无") + kind.rawValue).font(.system(size: 12))
                        .foregroundStyle(Ink.secondary).padding(.leading, 13).padding(.bottom, 9)
                }
            }
        } header: {
            HStack(spacing: 6) {
                Button {
                    if expanded { collapsed.insert(kind) } else { collapsed.remove(kind) }
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: expanded ? "chevron.down" : "chevron.right")
                            .font(.system(size: 9, weight: .semibold)).frame(width: 10)
                        Text(kind.rawValue).font(.system(size: 13.5, weight: .semibold))
                    }.frame(height: 28).contentShape(Rectangle())
                }.buttonStyle(.plain).disabled(searching).accessibilityLabel(kind.rawValue + "列表")
                    .accessibilityValue((expanded ? "已展开" : "已折叠") + "，\(rows.count) 段会话")
                Spacer(minLength: 2)
                Button {
                    compactSidebar = false
                    if kind == .direct { store.privatePickerBehavior = .createNew }
                    else { store.openGroupEditor() }
                } label: {
                    Image(systemName: "plus").font(.system(size: 12, weight: .medium))
                        .foregroundStyle(Ink.secondary).frame(width: 26, height: 26).contentShape(Rectangle())
                }.buttonStyle(InteractivePressStyle()).accessibilityLabel("新建" + kind.rawValue)
                    .help(kind == .direct ? "新建私聊（⌘N）" : "新建群聊（⇧⌘N）")
            }.padding(.horizontal, 9).padding(.top, kind == .group ? 8 : 3).padding(.bottom, 2)
                .background(Ink.rail.opacity(0.92))
        }
    }

    private var visibleChats: [Chat] {
        let query = chatSearch.trimmingCharacters(in: .whitespacesAndNewlines)
        let filtered: [Chat]
        if query.isEmpty {
            filtered = store.chats
        } else {
            filtered = store.chats.filter { chat in
                store.displayTitle(for: chat).localizedCaseInsensitiveContains(query) || chat.recipient.localizedCaseInsensitiveContains(query) ||
                (chat.contact?.groupTitle.localizedCaseInsensitiveContains(query) ?? false) ||
                (chat.group?.members.contains { $0.name.localizedCaseInsensitiveContains(query) } ?? false) ||
                preview(chat).localizedCaseInsensitiveContains(query)
            }
        }
        return filtered.enumerated().sorted { a, b in
            let ap = a.element.isPinned == true
            let bp = b.element.isPinned == true
            if ap != bp { return ap }
            let first = a.element.turns.last?.startedAt ?? a.element.createdAt ?? .distantPast
            let second = b.element.turns.last?.startedAt ?? b.element.createdAt ?? .distantPast
            return first == second ? a.offset < b.offset : first > second
        }.map(\.element)
    }

    private func plainSnippet(_ text: String) -> String {
        String(text.prefix(240)).replacingOccurrences(of: "**", with: "").split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }

    private func preview(_ chat: Chat) -> String {
        if !chat.draft.isEmpty { return "草稿 · " + chat.draft }
        if let last = chat.turns.last {
            if last.state == .working {
                return store.isRunning(chat.id) ? store.activityStatus(for: chat.id) : "正在回复…"
            }
            if let reply = last.replies?.last { return reply.member.name + " · " + plainSnippet(reply.text) }
            return last.answer.isEmpty ? last.question : last.answer
        }
        return chat.group?.members.map(\.name).joined(separator: "、") ?? chat.contact?.member.role ?? "与本地助手对话"
    }

    private func chatRow(_ chat: Chat) -> some View {
        let selected = store.selected == chat.id
        let isBusy = store.isRunning(chat.id)
        let hasPending = store.approval(for: chat.id) != nil
        let context = chat.contact.map { $0.groupTitle + " · " } ?? ""
        let snippet = context + String(preview(chat).prefix(140)).split(whereSeparator: { $0.isNewline }).joined(separator: " ")
        return Button { store.select(chat.id); compactSidebar = false } label: {
            HStack(spacing: 9) {
                if let group = chat.group { GroupPicture(members: group.distinctPortraits.members, size: 34, rim: selected ? Ink.tint : Ink.rail) }
                else if let contact = chat.contact { MemberAvatar(member: contact.member, size: 32).frame(width: 34) }
                else { BrandMark(size: 25).frame(width: 34).accessibilityHidden(true) }
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 5) {
                        if chat.isPinned == true {
                            Image(systemName: "pin.fill")
                                .font(.system(size: 9.5))
                                .foregroundStyle(Ink.accent)
                        }
                        Text(store.displayTitle(for: chat)).lineLimit(1).font(.system(size: 13, weight: selected ? .semibold : .medium))
                        Spacer(minLength: 0)
                        if hasPending {
                            Circle().fill(Ink.caution).frame(width: 7, height: 7).help("等待审批")
                        } else if isBusy {
                            Circle().fill(Color(red: 0.36, green: 0.84, blue: 0.68)).frame(width: 6, height: 6).help("运行中")
                        }
                    }
                    Text(verbatim: snippet).font(.system(size: 11)).foregroundStyle(hasPending ? Ink.caution : Ink.secondary).lineLimit(1)
                }
            }.padding(.horizontal, 9).frame(maxWidth: .infinity, alignment: .leading).frame(height: 54)
                .background(selected ? Ink.tint : .clear, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay {
                    if selected {
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .strokeBorder(Ink.accent.opacity(0.28), lineWidth: 0.8)
                    }
                }
                .contentShape(Rectangle())
        }.buttonStyle(.plain).help(store.displayTitle(for: chat)).accessibilityLabel(store.displayTitle(for: chat)).accessibilityValue(chat.kind.rawValue + "，" + snippet)
            .accessibilityAddTraits(selected ? .isSelected : [])
            .contextMenu {
                Button(chat.isPinned == true ? "取消置顶" : "置顶对话") {
                    store.toggleChatPin(chat.id)
                }
                Button("重命名对话…") {
                    renameDraft = chat.customTitle ?? chat.title
                    store.renameCandidate = chat.id
                }.disabled(chat.group != nil && isBusy)
                Button("导出为 Markdown…") {
                    store.exportChatMarkdown(chat.id)
                }.disabled(chat.turns.isEmpty)
                Button("在 Finder 中显示工作目录") {
                    NSWorkspace.shared.open(URL(fileURLWithPath: chat.workspace))
                }
                Divider()
                Button("删除对话…", role: .destructive) { store.deleteCandidate = chat.id }.disabled(isBusy)
            }
    }

    private func directHeaderLabel(count: Int) -> some View {
        let chat = store.chat
        return HStack(spacing: 8) {
            if let member = chat.contact?.member { MemberAvatar(member: member, size: 33) }
            else { BrandMark(size: 31).accessibilityHidden(true) }
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 5) {
                    Text(store.displayTitle(for: chat)).font(.system(size: 16, weight: .semibold)).lineLimit(1)
                    if chat.localOnly {
                        Image(systemName: "lock.fill").font(.caption).foregroundStyle(Ink.secondary)
                            .accessibilityLabel("仅本机协作")
                    }
                    if count > 1 {
                        Text("\(count)").font(.caption).monospacedDigit().fixedSize().padding(.horizontal, 5)
                            .background(Ink.tint, in: Capsule())
                    }
                    if !chat.isArchivedDirect {
                        Image(systemName: "chevron.down").font(.system(size: 9, weight: .semibold)).foregroundStyle(Ink.secondary)
                    }
                }
                Text(chat.isArenaController ? "多方案赛马竞技" : chat.arenaRetired == true ? "赛马 · 工作树已清理" :
                     chat.gitWorkspace.map { "Git · " + $0.branch } ??
                     chat.contact.map { "私聊 · " + ($0.archiveLabel ?? ($0.groupID == nil ? "独立 Agent" : "来自「" + $0.groupTitle + "」")) } ??
                     (chat.archivedAssistant == true ? "私聊 · Agent 已删除" : "私聊 · 本地助手"))
                    .font(.system(size: 11)).foregroundStyle(Ink.secondary).lineLimit(1)
            }
        }.contentShape(Rectangle())
    }

    private var directSessionMenu: some View {
        let siblings = store.siblingDirectChats(for: store.chat)
        return Menu {
            Button("新开对话", systemImage: "plus.bubble") { store.startNewSessionWithCurrentAgent() }
            Toggle(store.chat.contact?.sourceLocalOnly == true ? "仅本机协作（跟随来源群）" : "仅本机协作",
                   isOn: Binding(get: { store.chat.localOnly }, set: { store.setDirectLocalOnly($0) }))
                .disabled(store.busyHere || store.chat.contact?.sourceLocalOnly == true)
                .help("本段私聊和专家会诊只使用本机模型，保留 Agent 原有设置。")
            Button("配置此 Agent…", systemImage: "slider.horizontal.3") {
                store.agentSelection = store.currentAgentID
                store.studioSection = .agents
            }
            Divider()
            Picker("同 Agent 会话", selection: Binding(get: { store.selected }, set: { store.select($0) })) {
                ForEach(siblings) { thread in
                    let location = thread.gitWorkspace.map { "Git · " + $0.branch } ?? thread.projectName
                    let title = store.displayTitle(for: thread) + " · " + location
                    if store.isRunning(thread.id) {
                        let waiting = store.approval(for: thread.id) != nil
                        Label {
                            Text(title + (waiting ? " · 待审批" : " · 运行中"))
                        } icon: {
                            Image(systemName: "circle.fill").symbolRenderingMode(.palette)
                                .foregroundStyle(waiting ? Ink.caution : Ink.success)
                        }.tag(thread.id)
                    } else { Text(title).tag(thread.id) }
                }
            }.pickerStyle(.inline)
        } label: { directHeaderLabel(count: siblings.count) }
        .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
        .accessibilityLabel("切换同 Agent 会话").accessibilityValue("\(store.displayTitle(for: store.chat))，共 \(siblings.count) 段")
        .help("切换与\(store.chat.recipient)的会话")
    }

    private func workflowSwitch(narrow: Bool) -> some View {
        HStack(spacing: 2) {
            ForEach([false, true], id: \.self) { canvas in
                let title = canvas ? "流程画布" : "对话"
                let selected = store.showingWorkflow == canvas
                Button {
                    guard !selected else { return }
                    withAnimation(reduceMotion ? nil : .easeOut(duration: 0.16)) {
                        if canvas { store.showWorkflow() } else { store.workflowChatID = nil }
                    }
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: canvas ? "point.3.connected.trianglepath.dotted" : "bubble.left.and.bubble.right")
                        if !narrow { Text(title) }
                    }
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(selected ? Ink.text : Ink.secondary)
                    .padding(.horizontal, narrow ? 7 : 9).frame(height: 26)
                    .background(selected ? Ink.tint : .clear, in: Capsule()).contentShape(Capsule())
                }
                .buttonStyle(InteractivePressStyle())
                .accessibilityLabel(title).accessibilityAddTraits(selected ? .isSelected : [])
                .help(title + "（⇧⌘G）")
            }
        }.padding(2).background(Ink.rail, in: Capsule()).fixedSize()
    }

    private func groupModeSelector(_ mode: GroupMode) -> some View {
        let chatID = store.selected
        let busy = store.busyHere || store.groupEditor != nil
        return Menu {
            Picker("发言方式", selection: Binding(get: { mode }, set: {
                groupModeError = store.setGroupMode($0, in: chatID)
            })) {
                ForEach(GroupMode.allCases) { choice in
                    Text(choice.label).tag(choice).help(choice.explanation)
                }
            }.pickerStyle(.inline)
        } label: {
            HStack(spacing: 6) {
                Text(mode.label)
                Image(systemName: "chevron.down").font(.system(size: 9, weight: .semibold))
            }
            .font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.text)
            .padding(.horizontal, 10).frame(height: 28)
            .background(Ink.field, in: Capsule()).contentShape(Capsule())
        }
        .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
        .fixedSize().disabled(busy)
        .accessibilityLabel("切换群聊发言方式").accessibilityValue(mode.label)
        .help(busy ? "本轮结束后可切换发言方式" : mode.explanation + " 点击切换发言方式。")
        .alert("无法切换发言方式", isPresented: Binding(get: { groupModeError != nil },
                                                  set: { if !$0 { groupModeError = nil } })) {
            Button("好") { groupModeError = nil }
        } message: { Text(groupModeError ?? "") }
    }

    @ViewBuilder private var workspaceActions: some View {
        if store.chat.gitWorkspace == nil {
            Button("选择工作目录…") { store.chooseFolder() }
        }
        Button("在 Finder 中显示工作目录") { NSWorkspace.shared.open(URL(fileURLWithPath: store.chat.workspace)) }
        Button("工作区定制（Rules · Skills · MCP）…") { store.studioSection = .customizations }
        Divider()
        if reviewLink != nil, store.chat.kind == .direct, !store.chat.isArchivedDirect {
            Button("在此 Agent 新建独立 Git 工作树会话…") { store.showGitWorkspaceCreator(forCurrentAgent: true) }
        }
        Button("新建独立 Git 工作区…") { store.showGitWorkspaceCreator() }
        Button("新建多 Agent 赛马竞技…") { store.showGitWorkspaceCreator(arena: true) }
    }

    private var workspaceMenu: some View {
        Menu { workspaceActions } label: {
            HStack(spacing: 6) {
                Image(systemName: "folder")
                Text(URL(fileURLWithPath: store.chat.workspace).lastPathComponent)
                    .lineLimit(1).truncationMode(.middle)
                Image(systemName: "chevron.down").font(.system(size: 9, weight: .semibold))
            }
            .font(.system(size: 12)).foregroundStyle(Ink.secondary)
            .frame(height: 28).contentShape(Rectangle())
        }
        .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
        .frame(maxWidth: 136, alignment: .trailing)
        .accessibilityLabel("工作目录").accessibilityValue(store.chat.workspace)
        .help("工作目录 · \(store.chat.workspace)")
    }

    private func header(compactTools: Bool, narrow: Bool, tight: Bool, toggle: @escaping () -> Void) -> some View {
        HStack(spacing: tight ? 4 : compactTools ? 7 : 13) {
            Button(action: toggle) {
                Image(systemName: "sidebar.leading").frame(width: 27, height: 27)
            }.buttonStyle(InteractivePressStyle()).help("显示或收起会话栏").accessibilityLabel("显示或收起对话列表")
            if let group = currentGroup {
                Button { membersOpen.toggle() } label: {
                    HStack(spacing: 9) {
                        if !tight { GroupPicture(members: group.members, size: 36) }
                        VStack(alignment: .leading, spacing: 3) {
                            HStack(spacing: 5) {
                                Text(group.title).font(.system(size: 16, weight: .semibold)).lineLimit(1)
                                Image(systemName: "chevron.down").font(.system(size: 9, weight: .semibold)).foregroundStyle(Ink.secondary)
                            }
                            Text(store.busyHere ? store.groupProgress : "群聊 · \(group.members.count) 位成员")
                                .font(.system(size: 11)).foregroundStyle(Ink.secondary).lineLimit(1)
                        }
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain).layoutPriority(1).accessibilityLabel("查看群成员").accessibilityValue(store.busyHere ? store.groupProgress : "群聊，\(group.title)，\(group.members.count) 位成员，\(group.mode.label)")
                    .help("查看成员、在群里点名或与成员私聊")
                    .popover(isPresented: $membersOpen) {
                        memberList(group, includeSettings: true).preferredColorScheme(.dark)
                    }
                groupModeSelector(store.busyHere && store.live.roundtable ? .roundtable : group.mode)
            } else {
                if let parent = store.chat.arenaParentID, store.chats.contains(where: { $0.id == parent && $0.isArenaController }) {
                    Button { store.select(parent) } label: {
                        Label("返回赛马主擂台", systemImage: "flag.checkered").labelStyle(.iconOnly)
                            .frame(width: 27, height: 30).contentShape(Rectangle())
                    }.buttonStyle(InteractivePressStyle()).help("返回赛马主擂台").accessibilityLabel("返回赛马主擂台")
                } else if let source = store.chat.contact, let groupID = source.groupID, store.chats.contains(where: { $0.id == groupID }) {
                    Button { store.select(groupID) } label: {
                        Image(systemName: "chevron.left").frame(width: 23, height: 30).contentShape(Rectangle())
                    }.buttonStyle(InteractivePressStyle()).help("返回「" + source.groupTitle + "」").accessibilityLabel("返回来源群")
                }
                if store.chat.isArchivedDirect { directHeaderLabel(count: 0) }
                else { directSessionMenu.layoutPriority(1) }
            }
            Spacer(minLength: 4)
            if store.workflowAvailable && !tight {
                workflowSwitch(narrow: narrow)
            }
            if !compactTools {
                if reviewLink != nil {
                    Button { reviewChatID = store.selected } label: {
                        Label("改动", systemImage: "plus.forwardslash.minus").fixedSize()
                    }.accessibilityLabel("查看代码改动").help("逐行审阅这个 Agent 的工作区")
                }
                workspaceMenu
            }
            Button {
                withAnimation(reduceMotion ? nil : .spring(response: 0.34, dampingFraction: 0.82)) {
                    if store.inspectorSnap == .collapsed {
                        store.openInspector(tab: store.chat.unfinished > 0 ? .tasks : .memory)
                    } else {
                        store.inspectorSnap = .collapsed
                    }
                }
            } label: {
                HStack(spacing: 5) {
                    Image(systemName: "sidebar.trailing")
                    if !compactTools { Text("记录").font(.system(size: 12, weight: .medium)) }
                    if store.chat.unfinished > 0 {
                        Text("\(store.chat.unfinished)").font(.system(size: 10, weight: .semibold, design: .monospaced))
                            .padding(.horizontal, 5).frame(minHeight: 16).background(Ink.tint, in: Capsule())
                    }
                }.fixedSize().padding(.horizontal, 8).frame(height: 28)
                .background(store.inspectorSnap != .collapsed ? Ink.tint : .clear, in: Capsule())
                .contentShape(Rectangle())
            }.buttonStyle(InteractivePressStyle()).foregroundStyle(store.inspectorSnap != .collapsed ? Ink.accent : Ink.secondary)
                .accessibilityLabel(store.chat.group == nil ? "私聊记录抽屉" : "群聊记录抽屉")
                .help("展开或收起右侧记忆、任务与上下文抽屉（⇧⌘I）")

            Menu {
                if compactTools {
                    Menu("工作目录", systemImage: "folder") { workspaceActions }
                    if reviewLink != nil { Button("查看代码改动") { reviewChatID = store.selected } }
                    if tight && store.workflowAvailable {
                        Button(store.showingWorkflow ? "切换到对话" : "切换到流程画布") {
                            if store.showingWorkflow { store.workflowChatID = nil } else { store.showWorkflow() }
                        }
                    }
                    Divider()
                }
                Button(store.chat.isPinned == true ? "取消置顶对话" : "置顶当前对话") {
                    store.toggleChatPin(store.selected)
                }
                Button("重命名对话…") {
                    renameDraft = store.chat.customTitle ?? store.chat.title
                    store.renameCandidate = store.selected
                }.disabled(store.chat.group != nil && store.busyHere)
                Button("导出对话为 Markdown…") {
                    store.exportChatMarkdown(store.selected)
                }.disabled(store.chat.turns.isEmpty)
                Divider()
                Button("压缩上下文", systemImage: "arrow.down.right.and.arrow.up.left") {
                    store.compactContext()
                }.disabled(store.busyHere || store.chat.turns.isEmpty || store.chat.isArchivedDirect)
                    .help("在本机摘要较早的对话，保留全部原文。也可输入 /compress")
                if store.chat.group != nil {
                    Button("配置群成员…") {
                        store.agentSelection = store.currentAgentID
                        store.studioSection = .agents
                    }
                }
                Divider()
                Button("删除当前对话…", role: .destructive) { store.deleteCandidate = store.selected }.disabled(store.busyHere)
            } label: { Image(systemName: "ellipsis") }
                .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().accessibilityLabel("对话选项")
        }
        .padding(.horizontal, tight ? 8 : 19).frame(height: 60)
        .background(VisualEffectGlass(material: .headerView, blendingMode: .withinWindow))
        .background(Ink.page.opacity(0.84))
    }

    private func emptyState(short: Bool) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if let member = store.chat.contact?.member {
                    MemberAvatar(member: member, size: short ? 46 : 58).padding(.bottom, 15)
                    Text("和\(member.name)私聊")
                        .font(.system(size: short ? 24 : 30, weight: .bold))
                        .tracking(-0.4)
                        .accessibilityAddTraits(.isHeader)
                    Text(member.role).font(.system(size: 14)).foregroundStyle(Ink.secondary)
                        .fixedSize(horizontal: false, vertical: true).padding(.top, 8)
                } else {
                    Text("想先处理什么？")
                        .font(.system(size: short ? 24 : 30, weight: .bold))
                        .tracking(-0.4)
                        .accessibilityAddTraits(.isHeader)
                    Text("当前目录 · \((store.chat.workspace as NSString).abbreviatingWithTildeInPath)")
                        .font(.system(size: 12, design: .monospaced))
                        .foregroundStyle(Ink.secondary)
                        .padding(.top, 6)
                    VStack(spacing: 10) {
                        starter("doc.on.doc", "梳理文件", "概括当前目录的内容", "查看当前工作目录，概括主要文件和各自的用途。")
                        starter("chevron.left.forwardslash.chevron.right", "检查代码", "找出项目的测试入口", "阅读当前项目的说明和配置，找出运行测试的命令。")
                        starter("sparkles.rectangle.stack", "操作 Mac", "用文本编辑打开文档", "找出当前目录的一份可读文档，用 Mac 的「文本编辑」打开它。")
                    }.padding(.top, short ? 14 : 22)
                }
            }
            .frame(maxWidth: 490, alignment: .leading)
            .padding(.horizontal, 42).padding(.vertical, short ? 16 : 24)
            .frame(maxWidth: .infinity)
        }
        .defaultScrollAnchor(.center)
        .scrollBounceBehavior(.basedOnSize)
        .frame(maxHeight: .infinity)
    }

    private func starter(_ symbol: String, _ title: String, _ subtitle: String, _ prompt: String) -> some View {
        InteractiveTiltCard(cornerRadius: 12, maxDegrees: 5.0) {
            Button { store.updateDraft(prompt); focusRequest += 1 } label: {
                HStack(spacing: 13) {
                    Image(systemName: symbol).font(.system(size: 15)).foregroundStyle(Ink.accent)
                        .frame(width: 30, height: 30)
                        .background(Ink.accent.opacity(0.14), in: RoundedRectangle(cornerRadius: 8))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title).font(.system(size: 13.5, weight: .semibold))
                        Text(subtitle).font(.system(size: 12)).foregroundStyle(Ink.secondary)
                    }
                    Spacer(minLength: 2)
                    Image(systemName: "arrow.up.left").font(.system(size: 12)).foregroundStyle(Ink.secondary)
                }
                .padding(.horizontal, 14).frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Ink.received, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Ink.line, lineWidth: 0.85))
                .contentShape(Rectangle())
            }
            .buttonStyle(InteractivePressStyle())
            .help("填入任务，可编辑后发送").accessibilityLabel("\(title)，\(subtitle)")
        }
        .frame(height: 54)
    }

    private func destination(for turn: Turn) -> (() -> Void)? {
        guard let id = turn.postedTo, store.chats.contains(where: { $0.id == id }) else { return nil }
        return {
            jumpToMessage = turn.postedMessageID
            store.select(id)
        }
    }

    private func pinnedBar(_ reply: GroupReply) -> some View {
        HStack(spacing: 10) {
            Button {
                jumpToMessage = reply.id
            } label: {
                HStack(spacing: 7) {
                    Label("群结论", systemImage: "pin.fill").fontWeight(.semibold).fixedSize()
                    Text(verbatim: plainSnippet(reply.text)).lineLimit(1)
                    Spacer(minLength: 0)
                }.contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel("定位群结论").help("查看原消息")
            Button { store.togglePin(reply) } label: {
                Image(systemName: "xmark").frame(width: 26, height: 23).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel("取消固定").help("取消固定")
        }.font(.system(size: 12)).foregroundStyle(Ink.secondary)
            .padding(.horizontal, 24).padding(.vertical, 6).background(Ink.summaryFill)
    }

    private func messageTurn(_ turn: Turn) -> some View {
        let current = store.busyHere && turn.state == .working
        return ConversationTurn(store: store, focus: { focusRequest += 1 }, jump: { jumpToMessage = $0 },
                                partial: current ? store.live.partial : "",
                                parallel: current ? store.live.concurrent : [], fragments: current ? store.live.fragments : [:],
                                progress: current && currentGroup != nil ? store.groupProgress : "",
                                paused: current && store.live.isPaused, pinned: store.chat.pinnedReplyID,
                                turn: turn, waiting: current && store.approval != nil,
                                speaker: currentGroup?.members.first { $0.id == store.speaking },
                                members: currentGroup?.members ?? [], directMember: store.chat.contact?.member,
                                mention: mention, showGroup: destination(for: turn),
                                openReview: reviewLink == nil ? nil : { reviewChatID = store.selected },
                                arenaReview: { child in
                                    reviewParentID = store.selected
                                    reviewChatID = child
                                    store.select(child)
                                },
                                replyTo: { reply in store.quoteReply(reply); focusRequest += 1 })
    }

    private func newContent(_ proxy: ScrollViewProxy) {
        guard following else { hasUnread = true; return }
        let selected = store.selected
        DispatchQueue.main.async {
            if following && selected == store.selected { proxy.scrollTo("last", anchor: .bottom) }
        }
    }

    private func jump(_ id: UUID, proxy: ScrollViewProxy) {
        following = false
        if let parent = store.chat.turns.first(where: { $0.replies?.contains(where: { $0.id == id }) == true }) {
            proxy.scrollTo(parent.id, anchor: .top)
        }
        DispatchQueue.main.async {
            proxy.scrollTo(id, anchor: .center)
            jumpToMessage = nil
        }
    }

    private var transcript: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 24) {
                    ForEach(store.chat.turns) { turn in messageTurn(turn) }
                    Color.clear.frame(height: 1).id("last")
                }.padding(.horizontal, 32).padding(.vertical, 22).frame(maxWidth: store.chat.isArenaController ? 1160 : 820).frame(maxWidth: .infinity)
                    .background(TranscriptScrollObserver { bottom in
                        following = bottom
                        if bottom { hasUnread = false }
                    })
            }
            .overlay(alignment: .bottom) {
                if !following {
                    Button {
                        following = true
                        hasUnread = false
                        proxy.scrollTo("last", anchor: .bottom)
                    } label: {
                        Label(hasUnread ? "有新消息" : "回到底部", systemImage: "arrow.down")
                            .font(.system(size: 12, weight: .medium)).padding(.horizontal, 13).padding(.vertical, 7)
                            .background(Ink.field, in: Capsule()).overlay(Capsule().stroke(Ink.line))
                            .shadow(color: .black.opacity(0.24), radius: 6, y: 3)
                    }.buttonStyle(InteractivePressStyle()).padding(.bottom, 6)
                }
            }
            .onAppear {
                if let id = jumpToMessage { jump(id, proxy: proxy) }
                else { proxy.scrollTo("last", anchor: .bottom) }
            }
            .onChange(of: jumpToMessage) { _, id in if let id { jump(id, proxy: proxy) } }
            .onChange(of: store.chat.turns.count) { _, _ in newContent(proxy) }
            .onChange(of: store.chat.turns.last?.state) { _, _ in newContent(proxy) }
            .onChange(of: store.chat.turns.last?.replies?.count) { _, _ in newContent(proxy) }
            .onChange(of: store.chat.turns.last?.consultations) { _, _ in newContent(proxy) }
            .onChange(of: store.chat.turns.last?.blackboard) { _, _ in newContent(proxy) }
            .onChange(of: store.chat.turns.last?.notes?.count) { _, _ in newContent(proxy) }
            .onChange(of: store.live.fragments) { _, value in
                if store.busyHere && !value.isEmpty { newContent(proxy) }
            }
            .onChange(of: store.live.partial) { _, value in
                if store.busyHere && !value.isEmpty { newContent(proxy) }
            }
        }
    }

    private func mention(_ member: GroupMember) {
        insertMention(member.name)
    }
    private func insertMention(_ name: String) {
        var text = store.chat.draft
        if text.last == "@" || text.last == "＠" { text.removeLast() }
        if !text.isEmpty && !text.hasSuffix(" ") { text += " " }
        store.updateDraft(text + "@" + name + " ")
        mentionPicker = false
        membersOpen = false
        focusRequest += 1
    }

    private func memberList(_ group: GroupDefinition, includeSettings: Bool) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text("群成员").font(.system(size: 13, weight: .semibold)).padding(.leading, 7).padding(.bottom, 4)
            if !includeSettings {
                Button { insertMention("全体") } label: {
                    Label("全体成员", systemImage: "person.2").padding(.vertical, 6)
                        .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel("点名全体成员")
                Divider()
            }
            ForEach(group.members) { m in
                HStack(spacing: 7) {
                    Button {
                        if includeSettings { membersOpen = false; store.messageMember(m.id) }
                        else { mention(m) }
                    } label: {
                        HStack(spacing: 9) {
                            MemberAvatar(member: m, size: 31)
                            VStack(alignment: .leading, spacing: 2) {
                                let model = store.conversationModelLabel(store.chat, member: m)
                                Text(verbatim: model).font(.system(size: 11)).foregroundStyle(Ink.secondary)
                                    .lineLimit(1).truncationMode(.middle).help(model)
                                Text(m.name).font(.system(size: 13, weight: .medium))
                                Text(store.memberStatus(m)).font(.system(size: 11)).foregroundStyle(Ink.secondary).lineLimit(2)
                            }
                            Spacer(minLength: 2)
                            if includeSettings {
                                Label("私聊", systemImage: "bubble.left").font(.system(size: 11)).foregroundStyle(Ink.secondary)
                                    .fixedSize()
                            } else {
                                Image(systemName: "at").font(.system(size: 13)).foregroundStyle(Ink.secondary)
                            }
                        }.padding(.vertical, 5).contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityLabel((includeSettings ? "与" + m.name + "私聊" : "点名" + m.name)).accessibilityValue(store.conversationModelLabel(store.chat, member: m)).help((includeSettings ? "私聊 " : "点名 ") + m.name)
                    if includeSettings {
                        Button {
                            membersOpen = false
                            store.agentSelection = m.agentID.map(PrivateRecipient.ID.agent) ?? .member(store.chat.id, m.id, store.chat.workspace)
                            store.studioSection = .agents
                        } label: {
                            Image(systemName: "slider.horizontal.3").frame(width: 23, height: 26).contentShape(Rectangle())
                        }.buttonStyle(.plain).foregroundStyle(Ink.secondary)
                            .accessibilityLabel("配置" + m.name).help("配置" + m.name + "的模型和提示词")
                        Button { membersOpen = false; mention(m) } label: {
                            Image(systemName: "at").frame(width: 24, height: 26)
                        }.buttonStyle(.plain).accessibilityLabel("点名" + m.name).help("在群里点名" + m.name)
                    }
                }.padding(.horizontal, 6)
            }
            if includeSettings {
                Divider().padding(.vertical, 3)
                Button {
                    membersOpen = false
                    DispatchQueue.main.async { store.openGroupEditor(edit: true) }
                } label: { Label("群聊设置…", systemImage: "slider.horizontal.3") }
                    .disabled(store.busyHere).accessibilityLabel("群聊设置")
            }
        }.padding(11).frame(width: includeSettings ? 353 : 235).foregroundStyle(Ink.text)
    }

    private func insertSkillTrigger(_ handle: String) {
        var text = store.chat.draft
        if let range = text.range(of: #"\$[A-Za-z0-9._-]*$"#, options: .regularExpression) {
            text.removeSubrange(range)
        }
        if !text.isEmpty && !text.hasSuffix(" ") && !text.hasSuffix("\n") { text += " " }
        store.updateDraft(text + "$" + handle + " ")
        focusRequest += 1
    }

    private var activeDollarQuery: String? {
        let text = store.chat.draft
        guard let range = text.range(of: #"(?:^|\s)\$([A-Za-z0-9._-]*)$"#, options: .regularExpression) else { return nil }
        let token = text[range].trimmingCharacters(in: .whitespacesAndNewlines)
        guard token.hasPrefix("$") else { return nil }
        return String(token.dropFirst())
    }

    private func reloadQuickTriggers() {
        let ws = store.chat.workspace
        let engine = Engine()
        try? engine.start(request: ["op": "extensions", "action": "list", "workspace": ws], event: { e in
            guard e.kind == "extensions", let entries = e.entries else { return }
            let items: [(handle: String, scope: String, detail: String, isRule: Bool)] = entries.compactMap { item in
                guard item.active, item.overriddenBy == nil else { return nil }
                if item.kind == .skill {
                    return (item.handle ?? item.name, item.scopeLabel, item.detail ?? "", false)
                }
                if item.kind == .rule && item.disclosure != "always_on" {
                    return (item.handle ?? item.name, item.scopeLabel, item.detail ?? "", true)
                }
                return nil
            }
            DispatchQueue.main.async {
                self.quickTriggers = items
            }
        }, ended: { _ in })
    }

    private var composer: some View {
        let chatID = store.selected
        let destination = currentGroup == nil ? "私信给\(store.chat.recipient)" : "发到「\(store.chat.recipient)」"
        let attachments = store.chat.draftAttachments ?? []
        let hasInput = !store.chat.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !attachments.isEmpty || store.chat.draftGoal?.requirement.isEmpty == false
        let compress = store.chat.isCompressCommand
        let canSend = compress ? !store.busyHere : hasInput && !store.needsMention && store.materialsCanSend && !(store.liveHere && store.chat.draftGoal != nil)
            && (store.liveHere || (store.canRun(store.chat) && !store.busyHere))
        let dollarFilter = activeDollarQuery
        let matchingTriggers = dollarFilter.map { q in
            quickTriggers.filter { q.isEmpty || $0.handle.localizedCaseInsensitiveContains(q) || $0.detail.localizedCaseInsensitiveContains(q) }
        } ?? []
        return VStack(alignment: .leading, spacing: 4) {
            if let blueprint = store.selectedBlueprint {
                HStack(spacing: 6) {
                    Image(systemName: "square.stack.3d.up")
                    Text("SOP · \(blueprint.shortName)（\(currentGroup == nil ? blueprint.steps.count : blueprint.stages) 阶段）")
                        .lineLimit(1).truncationMode(.middle)
                    Button { store.attachBlueprint(nil) } label: {
                        Image(systemName: "xmark").frame(width: 22, height: 22)
                    }.buttonStyle(.plain).accessibilityLabel("取消挂载 SOP 蓝图")
                }.font(.system(size: 12, weight: .medium)).padding(.leading, 10).padding(.trailing, 4)
                    .padding(.vertical, 2).background(Ink.tint, in: Capsule())
                    .help(blueprint.steps.map(\.title).joined(separator: " → "))
                if blueprint.steps.contains(where: { $0.gate }), store.chat.verificationGate?.enabled != true {
                    Text("验收门禁未开启，测试步骤将标为受阻。").font(.caption).foregroundStyle(Ink.caution)
                }
            }
            if store.chat.parkedDraft != nil {
                Button("恢复之前的草稿") { store.restoreDraft(); focusRequest += 1 }
                    .buttonStyle(.link).font(.caption).padding(.bottom, 2)
            }
            if let quote = store.chat.draftQuote {
                HStack(spacing: 7) {
                    Image(systemName: "arrowshape.turn.up.left")
                    Text("回复 " + quote.name).fontWeight(.semibold).lineLimit(1).layoutPriority(1)
                    Text(verbatim: quote.preview).lineLimit(1)
                    Spacer(minLength: 0)
                    Button { store.quoteReply(nil); focusRequest += 1 } label: {
                        Image(systemName: "xmark").frame(width: 22, height: 22).contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityLabel("取消引用").help("取消引用")
                }.font(.system(size: 12)).foregroundStyle(Ink.secondary)
                    .padding(.leading, 8).padding(.trailing, 3).padding(.vertical, 3)
                    .background(Ink.tint, in: RoundedRectangle(cornerRadius: 7)).padding(.bottom, 4)
            }
            if let reason = store.runs[chatID]?.pauseReason {
                Label(reason,systemImage:"pause.circle").font(.callout).foregroundStyle(Ink.caution)
            }
            if let notice = store.materialNotices[chatID] {
                HStack {
                    Text(notice).font(.caption).foregroundStyle(Ink.caution)
                    Spacer()
                    Button { store.materialNotices[chatID] = nil } label: { Image(systemName: "xmark") }.buttonStyle(.plain).accessibilityLabel("关闭提示")
                }
            }
            if let goal = store.chat.draftGoal {
                HStack(spacing: 6) {
                    Label(goal.summary, systemImage: "scope").font(.caption).lineLimit(1)
                    Spacer()
                    Button { store.setGoal(nil) } label: { Image(systemName: "xmark.circle.fill") }
                        .buttonStyle(.plain).accessibilityLabel("清除交付要求")
                }.foregroundStyle(Ink.secondary).padding(.horizontal, 4).help(goal.summary)
                if goal.format.localTable && attachments.isEmpty { Text("请添加要整理的文件。").font(.caption).foregroundStyle(Ink.caution) }
            }
            if !attachments.isEmpty {
                MaterialBar(store: store)
                ScrollView(.horizontal) {
                    HStack(spacing: 6) {
                        ForEach(Array(attachments.enumerated()),id:\.element.id) { index,item in
                            AttachmentChip(store: store, chatID: chatID, item: item, index: index)
                        }
                    }
                }
                .scrollIndicators(.hidden)
                .padding(.bottom, 3)
            }
            if let group = currentGroup, store.chat.draft.last == "@" || store.chat.draft.last == "＠" {
                ScrollView(.horizontal) {
                    HStack(spacing: 6) {
                        Button("@全体") { insertMention("全体") }
                        ForEach(group.members) { m in Button("@\(m.name)") { mention(m) } }
                    }
                }.scrollIndicators(.hidden).padding(.bottom, 4)
            }
            if !matchingTriggers.isEmpty {
                ScrollView(.horizontal) {
                    HStack(spacing: 6) {
                        ForEach(matchingTriggers.prefix(10), id: \.handle) { item in
                            Button {
                                insertSkillTrigger(item.handle)
                            } label: {
                                HStack(spacing: 5) {
                                    Image(systemName: item.isRule ? "doc.badge.gearshape" : "book.pages")
                                        .font(.system(size: 10.5))
                                    Text("$" + item.handle)
                                        .font(.system(size: 11.5, weight: .semibold, design: .monospaced))
                                    Text(item.scope)
                                        .font(.system(size: 10))
                                        .foregroundStyle(Ink.secondary)
                                }
                                .padding(.horizontal, 9).padding(.vertical, 4)
                                .background(Ink.tint, in: Capsule())
                            }
                            .buttonStyle(InteractivePressStyle())
                            .help(item.detail)
                        }
                    }
                }.scrollIndicators(.hidden).padding(.bottom, 4)
            }
            if store.needsMention {
                Text("请先 @ 一位成员").font(.caption).foregroundStyle(Ink.caution)
            }
            if store.busyHere { runControls(chatID: chatID) }
            HStack(alignment: .bottom, spacing: 6) {
                ComposerAddMenu(store: store, chatID: chatID, triggers: quickTriggers,
                                insertSkill: insertSkillTrigger,
                                sentLetter: { following = true; hasUnread = false },
                                restoreFocus: { focusRequest += 1 })
                    .id(chatID)
                if let group = currentGroup {
                    Button { mentionPicker.toggle() } label: {
                        Image(systemName: "at").font(.system(size: 16, weight: .medium))
                            .foregroundStyle(Ink.secondary).frame(width: 28, height: 32).contentShape(Rectangle())
                    }
                    .buttonStyle(InteractivePressStyle()).accessibilityLabel("点名群成员").help("点名群成员（@）")
                    .popover(isPresented: $mentionPicker, arrowEdge: .top) {
                        memberList(group, includeSettings: false).preferredColorScheme(.dark)
                    }
                }
                draftEditor(chatID: chatID, destination: destination)
                if !store.busyHere || store.liveHere {
                    Button { store.send() } label: {
                        Image(systemName: "arrow.up").font(.system(size: 15, weight: .bold))
                            .frame(width: 32, height: 32)
                    }
                    .buttonStyle(InteractivePressStyle()).foregroundStyle(canSend ? Ink.onAccent : Ink.secondary)
                    .background(canSend ? Ink.accent : Ink.tint, in: Circle())
                    .disabled(!canSend).keyboardShortcut(.return, modifiers: [.command])
                    .accessibilityLabel(compress ? "压缩上下文" : store.liveHere ? "发送补充" : "发送")
                    .help(compress ? "在本机压缩上下文（⌘ Return）" : store.liveHere ? "插话或更改分工（⌘ Return）" : "发送任务（⌘ Return）")
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 13)
            .background {
                VisualEffectGlass(material: .hudWindow, blendingMode: .withinWindow)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Ink.field.opacity(0.88))
            }
            .studioGlow(active: store.busyHere && !store.live.isPaused, cornerRadius: 16)
            .overlay {
                if !(store.busyHere && !store.live.isPaused) {
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .strokeBorder(dropTargeted || editing ? Ink.focus : Ink.line, lineWidth: dropTargeted || editing ? 1.3 : 0.85)
                }
            }
            GeometryReader { footer in
                HStack(spacing: 8) {
                    ConversationModelPicker(store: store)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    ComposerExecutionMenu(store: store, chatID: chatID, availableWidth: footer.size.width)
                }
                .id(chatID)
            }
            .frame(height: 32).padding(.horizontal, 6)
        }
        .onDrop(of: [.fileURL], isTargeted: $dropTargeted) { providers in
            guard !providers.isEmpty else { return false }
            store.loadDrop(providers, into: chatID)
            return true
        }
        .frame(maxWidth: 780).padding(.horizontal, 25).padding(.bottom, 12).padding(.top, 6)
        .frame(maxWidth: .infinity)
    }

    private func draftEditor(chatID: UUID, destination: String) -> some View {
        let hint = store.liveHere ? (store.live.isPaused ? "补充要求，继续后处理…" : "补充要求或 @ 成员，按回车插话…")
            : (currentGroup == nil ? "发消息给" + store.chat.recipient + "…" : destination + "…")
        return ZStack(alignment: .topLeading) {
            if store.chat.draft.isEmpty {
                Text(hint).lineLimit(1).truncationMode(.tail)
                    .foregroundStyle(Ink.secondary).allowsHitTesting(false).accessibilityHidden(true)
                    .padding(.leading, 5).padding(.top, 4)
            }
            DraftEditor(text: Binding(get: { store.chats.first { $0.id == chatID }?.draft ?? "" },
                                      set: { store.updateDraft($0, in: chatID) }),
                        measuredHeight: $draftHeight,
                        destination: destination, focusRequest: focusRequest,
                        focusChanged: { if store.selected == chatID { editing = $0 } },
                        onDropFiles: { store.handleDroppedURLs($0) },
                        submit: { if store.selected == chatID { store.send() } }).id(chatID)
        }
        // DraftEditor measures an extra 12pt of breathing room. The row already
        // provides vertical padding, so keep the first line centered on send.
        .font(.system(size: 15)).frame(maxWidth: .infinity, alignment: .leading)
        .frame(height: max(28, draftHeight - 10)).padding(.vertical, 2)
        .help("回车发送，⇧ Return 换行。可拖入文件，输入 $ 调用技能。")
    }

    private func runControls(chatID: UUID) -> some View {
        HStack(spacing: 8) {
            Text(store.activityStatus(for: chatID)).font(.system(size: 12))
                .lineLimit(1).truncationMode(.middle).foregroundStyle(Ink.secondary)
                .help(store.activityStatus(for: chatID))
            Spacer(minLength: 0)
            if store.liveHere {
                if store.live.phase != "summary" {
                    Button { store.summarizeNow() } label: {
                        Text("现在总结").font(.system(size: 12, weight: .medium))
                            .frame(height: 28).contentShape(Rectangle())
                    }.buttonStyle(InteractivePressStyle()).foregroundStyle(Ink.secondary).fixedSize()
                        .help("结束后续分工，交给主持人总结已完成的内容").disabled(store.live.redirecting && !store.live.isPaused)
                }
                Button { store.pauseGroup(!store.live.isPaused) } label: {
                    Image(systemName: store.live.isPaused ? "play.fill" : "pause.fill")
                        .frame(width: 32, height: 32).background(Ink.tint, in: Circle())
                }.buttonStyle(InteractivePressStyle())
                    .help(store.live.isPaused ? "继续讨论" : "暂停讨论，已开始的操作会先完成")
                    .accessibilityLabel(store.live.isPaused ? "继续讨论" : "暂停讨论")
            } else if let run = store.runs[chatID], run.arenaSession == nil {
                Button { store.pauseWork(!run.live.isPaused, chatID: chatID) } label: {
                    Image(systemName: run.live.isPaused ? "play.fill" : "pause.fill")
                        .frame(width: 32, height: 32).background(Ink.tint, in: Circle())
                }.buttonStyle(InteractivePressStyle()).help(run.live.isPaused ? "继续任务" : "暂停后续步骤，并撤销本轮应用授权")
                    .accessibilityLabel(run.live.isPaused ? "继续任务" : "暂停任务")
            }
            Button { store.stop(chatID: chatID) } label: {
                Image(systemName: "stop.fill").frame(width: 32, height: 32)
            }
            .buttonStyle(InteractivePressStyle()).background(Ink.tint, in: Circle())
            .disabled(store.isStopping(chatID)).help("停止当前对话任务").accessibilityLabel("停止任务")
        }.padding(.horizontal, 8)
    }

    private func notice(_ message: String, icon: String) -> some View {
        Label(message, systemImage: icon).font(.callout).foregroundStyle(Ink.caution).padding(8).textSelection(.enabled)
    }

    private var offlineBanner: some View {
        let isMixed = store.chat.group != nil && store.hasCloudMember(store.chat)
        return HStack(spacing: 10) {
            Image(systemName: "bolt.slash").foregroundStyle(Ink.caution)
            Text(isMixed
                 ? "当前群聊有成员依赖本机模型服务，但本机端口未连接；可一键切换为云端/兼容接口或探测其他本机端口。"
                 : "未探测到运行中的本机模型服务（Sushi / Ollama / LM Studio），可重连或在「Agent」配置端口与云端模型。")
                .font(.callout)
            Spacer()
            Button("配置端口 / 模型") {
                store.agentSelection = store.currentAgentID
                store.studioSection = .agents
            }.buttonStyle(InteractivePressStyle())
            Button("重新探测") { store.connect() }.buttonStyle(.borderedProminent).controlSize(.small)
        }.padding(.horizontal, 18).padding(.vertical, 10).background(Ink.rail.opacity(0.85)).help(store.connectionError)
    }

    // MARK: - morph: Fluid Capsule <-> Decision Panel Approval Bar

    private func approvalBar(_ pending: Approval) -> some View {
        let radius: CGFloat = approvalCompact ? 22 : 14
        return VStack(alignment: .leading, spacing: approvalCompact ? 0 : 9) {
            HStack(spacing: 10) {
                Label(pending.speaker + " " + pending.action, systemImage: pending.icon)
                    .font(.system(size: 13.5, weight: .semibold))
                    .foregroundStyle(Ink.caution)
                    .lineLimit(1)
                Spacer()
                if approvalCompact {
                    if pending.macRequest?.routineEdit == true {
                        Button("本轮允许编辑") { store.decide(true, for: pending.id, allowEditingForTurn: true) }
                    }
                    RememberCommandButton(store: store, approval: pending, compact: true)
                    Button("拒绝") { store.decide(false, for: pending.id) }
                        .buttonStyle(InteractivePressStyle())
                    AsyncCompleteButton(title: pending.allowTitle, prominent: true) { done in
                        let ok = store.decide(true, for: pending.id)
                        done(ok)
                    }
                }
                Button {
                    withAnimation(reduceMotion ? nil : .spring(response: 0.36, dampingFraction: 0.8)) {
                        approvalCompact.toggle()
                    }
                } label: {
                    Image(systemName: approvalCompact ? "chevron.up" : "chevron.down")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(Ink.secondary)
                        .frame(width: 24, height: 24)
                }
                .buttonStyle(.plain)
                .help(approvalCompact ? "展开完整命令预览" : "收起为紧凑胶囊")
            }

            if !approvalCompact {
                Text("当前任务 · \(pending.question)")
                    .font(.caption).foregroundStyle(Ink.secondary)
                    .lineLimit(2).help(pending.question)
                ScrollView {
                    Text(verbatim: pending.command)
                        .font(.system(size: 12.5, design: .monospaced))
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .frame(maxHeight: 74)
                .padding(9)
                .background(Ink.page.opacity(0.65), in: RoundedRectangle(cornerRadius: 8))

                HStack {
                    if pending.macRequest?.routineEdit == true {
                        Button("本轮允许编辑") { store.decide(true, for: pending.id, allowEditingForTurn: true) }
                            .help("仅限这位成员在本次任务中输入、聚焦和滚动。点击与快捷键仍逐次确认。")
                    } else if pending.commandPrefix == nil {
                        Text(pending.macRequest?.observes == true ? "限当前成员及 App" : "仅对本次调用有效").font(.caption).foregroundStyle(Ink.secondary)
                    }
                    Spacer()
                    RememberCommandButton(store: store, approval: pending)
                    Button("拒绝") { store.decide(false, for: pending.id) }
                        .buttonStyle(InteractivePressStyle())
                    AsyncCompleteButton(title: pending.allowTitle, icon: "checkmark", prominent: true) { done in
                        let ok = store.decide(true, for: pending.id)
                        done(ok)
                    }
                }
            }
        }
        .padding(.horizontal, 15).padding(.vertical, approvalCompact ? 9 : 13)
        .background {
            VisualEffectGlass(material: .hudWindow, blendingMode: .withinWindow)
                .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            RoundedRectangle(cornerRadius: radius, style: .continuous).fill(Ink.tint.opacity(0.85))
        }
        .studioGlow(active: true, cornerRadius: radius, tint: Ink.caution)
        .frame(maxWidth: approvalCompact ? 540 : 800)
        .padding(.horizontal, 25).padding(.vertical, 4)
        .animation(reduceMotion ? nil : .spring(response: 0.36, dampingFraction: 0.82), value: approvalCompact)
    }
}
