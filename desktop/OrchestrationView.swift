import SwiftUI

struct DirectReadControl: View {
    @ObservedObject var store: Workspace
    let chat: Chat
    var body: some View {
        let on = store.directReadEnabled(chat)
        let title = on ? "自动只读" : "逐次确认"
        Button { store.toggleDirectRead(chat) } label: {
            Label(title, systemImage: on ? "lock.shield" : "hand.raised")
                .font(.system(size: 12, weight: .medium)).lineLimit(1).fixedSize()
                .foregroundStyle(on ? Ink.accent : Ink.secondary).frame(height: 26)
        }
        .buttonStyle(.plain).disabled(store.isRunning(chat.id))
        .accessibilityLabel("临时会话查询权限").accessibilityValue(title)
        .help(on ? "本人直接提出且范围明确的只读查询会自动执行。点击可在本次会话中恢复逐次确认。" :
                    "每次查询前确认。点击恢复已授权的只读查询，刷新、登记和发送不受影响。")
    }
}

enum DeskTab: String, CaseIterable {
    case work = "分工", changes = "变更", queue = "队列"
}

extension DeskStatus {
    var color: Color {
        switch self {
        case .approval, .review, .paused, .waiting: return Ink.caution
        case .issue: return Ink.color(0xA43138, 0xFF9489)
        case .running: return Ink.color(0x2264A8, 0x83BEFC)
        case .finished: return Ink.success
        default: return Ink.secondary
        }
    }
    var symbol: String {
        switch self {
        case .approval: return "hand.raised.fill"
        case .review: return "doc.text.magnifyingglass"
        case .paused: return "pause.fill"
        case .running: return "play.fill"
        case .stopping, .stopped: return "stop.fill"
        case .issue: return "exclamationmark.triangle.fill"
        case .waiting: return "clock"
        case .finished: return "checkmark"
        case .archived: return "archivebox"
        case .idle: return "circle"
        }
    }
}

struct DeskIcon: View {
    let icon: String
    let title: String
    var active = false
    var action: () -> Void
    @State private var hover = false
    init(_ icon: String, _ title: String, active: Bool = false, action: @escaping () -> Void) {
        self.icon = icon
        self.title = title
        self.active = active
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 13, weight: .medium))
                .foregroundStyle(active || hover ? Ink.text : Ink.secondary)
                .frame(width: 27, height: 27).contentShape(Rectangle())
                .background(hover || active ? Ink.tint : .clear, in: RoundedRectangle(cornerRadius: 6))
        }
        .buttonStyle(.plain).accessibilityLabel(title).help(title).onHover { hover = $0 }
    }
}

private struct DeskFace: View {
    let chat: Chat
    let size: CGFloat
    var body: some View {
        Group {
            if let g = chat.group { GroupPicture(members: g.distinctPortraits.members, size: size) }
            else if let m = chat.contact?.member { MemberAvatar(member: m, size: size) }
            else { BrandMark(size: size * 0.86) }
        }.frame(width: size, height: size).accessibilityHidden(true)
    }
}

struct OrchestrationView: View {
    @ObservedObject var store: Workspace
    @State private var tab: DeskTab = .work
    @State private var picker = false
    @State private var adding = false
    @State private var inspector = false
    @State private var search = ""
    @State private var filter = DeskFilter.all
    @State private var addSearch = ""
    @State private var addFilter = DeskFilter.all
    @State private var pendingOpen: (id: UUID, beside: Bool)?

    private var queued: Int { store.deskQueues.values.reduce(0) { $0 + $1.items.count } }

    var body: some View {
        let columns = store.currentDeskColumns
        GeometryReader { proxy in
            let layout = DeskLayout(width: proxy.size.width, count: columns.ids.count,
                                    sessions: columns.showSessions, inspector: columns.showInspector)
            let ids = columns.visible(focused: store.selected, count: layout.capacity)
            VStack(spacing: 0) {
                toolbar(layout, columns: columns, width: proxy.size.width)
                Divider()
                HStack(spacing: 0) {
                    if layout.listWidth > 0 {
                        list(adding: false).frame(width: layout.listWidth)
                        Divider()
                    }
                    ForEach(ids, id: \.self) { id in
                        if let item = store.chats.first(where: { $0.id == id }) {
                            if id != ids.first { Divider() }
                            let live = store.currentSession(item)
                            DeskLane(store: store, chat: live, historyCount: item.turns.count - live.turns.count,
                                     closeable: columns.ids.count > 1) { requested in
                                tab = requested
                                if layout.inspectorWidth == 0 { inspector = true }
                            }
                            .id(id)
                            .frame(minWidth: 0, maxWidth: .infinity, maxHeight: .infinity)
                            .clipped()
                        }
                    }
                    if layout.inspectorWidth > 0 {
                        Divider()
                        details.frame(width: layout.inspectorWidth)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
            .onChange(of: layout.inspectorWidth) { _, width in if width > 0 { inspector = false } }
        }
        .onAppear {
            store.reconcileDesk()
            if store.chat.turns.last?.deskFiles.isEmpty == false && !store.chat.memoryOnly { tab = .changes }
        }
        .onChange(of: store.chats.map(\.id)) { _, _ in store.reconcileDesk() }
        .onChange(of: store.selected) { _, _ in store.reconcileDesk() }
    }

    private var details: some View {
        OrchestrationInspector(store: store, chat: store.currentSession(store.chat), tab: $tab)
            .background(Ink.rail)
    }

    private func list(adding: Bool, popover: Bool = false) -> some View {
        DeskSessions(store: store, filter: adding ? $addFilter : $filter, search: adding ? $addSearch : $search,
                     adding: adding) { id, beside in
            guard popover else {
                store.focusDesk(id, beside: beside)
                return
            }
            pendingOpen = (id, beside)
            picker = false
            self.adding = false
        }
    }

    private func sessionPicker(adding: Bool) -> some View {
        list(adding: adding, popover: true)
            .frame(width: 292, height: 416).preferredColorScheme(.dark)
            .onDisappear {
                // AppKit restores the previous responder as the popover
                // closes. Change lanes only once that restoration is over.
                guard let next = pendingOpen else { return }
                pendingOpen = nil
                DispatchQueue.main.async {
                    guard store.studioSection == .orchestration else { return }
                    store.focusDesk(next.id, beside: next.beside)
                }
            }
    }

    private func toolbar(_ layout: DeskLayout, columns: DeskColumns, width: CGFloat) -> some View {
        let sessions = columns.ids.compactMap { id in store.chats.first { $0.id == id } }
        return HStack(spacing: 8) {
            DeskIcon("sidebar.leading", layout.listWidth > 0 ? "收起会话列表" : "显示会话列表") {
                if layout.listWidth > 0 { store.deskColumns.showSessions = false }
                else {
                    store.deskColumns.showSessions = true
                    if DeskLayout(width: width, count: sessions.count, inspector: columns.showInspector).listWidth == 0 {
                        picker = true
                    }
                }
            }
            .popover(isPresented: $picker, arrowEdge: .bottom) {
                sessionPicker(adding: false)
            }
            if sessions.count < 2 {
                Text("多任务").font(.system(size: 15, weight: .semibold))
                    .accessibilityAddTraits(.isHeader)
            } else {
                ForEach(sessions) { item in
                    let active = item.id == store.selected
                    Button {
                        store.focusDesk(item.id)
                    } label: {
                        HStack(spacing: 5) {
                            Circle().fill(store.deskStatus(item).color).frame(width: 6, height: 6)
                            Text(verbatim: store.displayTitle(for: item)).font(.system(size: 12, weight: .medium))
                                .lineLimit(1).truncationMode(.middle)
                        }.foregroundStyle(active ? Ink.text : Ink.secondary)
                            .padding(.horizontal, 9).frame(maxWidth: 153).frame(height: 26)
                            .background(active ? Ink.tint : .clear, in: RoundedRectangle(cornerRadius: 6))
                            .contentShape(Rectangle())
                    }.buttonStyle(.plain).help("聚焦 · " + store.displayTitle(for: item))
                        .accessibilityAddTraits(active ? .isSelected : [])
                }
            }
            Button {
                addSearch = ""
                addFilter = .all
                adding = true
            } label: {
                HStack(spacing: 5) {
                    Image(systemName: "rectangle.badge.plus")
                    if sessions.count < 3 { Text("并排打开") }
                }.font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.secondary)
                    .padding(.horizontal, 7).frame(height: 28).contentShape(Rectangle())
            }.buttonStyle(.plain).fixedSize().accessibilityLabel("并排打开会话")
            .help(columns.ids.count < DeskColumns.limit ? "再打开一段会话" : "最多并排打开三段会话")
            .disabled(columns.ids.count >= DeskColumns.limit)
            .popover(isPresented: $adding, arrowEdge: .bottom) {
                // A separate presentation always adds a pane, including
                // the very first click, regardless of the sidebar filter.
                sessionPicker(adding: true)
            }
            Spacer(minLength: 0)
            if !store.pendingApprovals.isEmpty {
                Button {
                    if let entry = store.pendingApprovals.first {
                        store.focusDesk(entry.chat.id)
                    }
                } label: {
                    Label("\(store.pendingApprovals.count) 待确认", systemImage: "hand.raised.fill")
                        .foregroundStyle(Ink.caution)
                }.buttonStyle(.plain).font(.caption).fixedSize()
            } else if !store.runs.isEmpty {
                Label("\(store.runs.count) 执行中", systemImage: "play.fill")
                    .font(.caption).foregroundStyle(DeskStatus.running.color).fixedSize()
            }
            if queued > 0 {
                Button {
                    if store.deskQueues[store.selected] == nil,
                       let item = store.recentChats.first(where: { store.deskQueues[$0.id] != nil }) {
                        store.focusDesk(item.id)
                    }
                    tab = .queue
                    if layout.inspectorWidth == 0 { inspector = true }
                } label: {
                    Label("\(queued) 待办", systemImage: "list.number")
                }.buttonStyle(.plain).font(.caption).foregroundStyle(Ink.caution).fixedSize()
            }
            DeskIcon("square.grid.2x2", "打开全局任务看板") { store.showMissionControl() }
            DeskIcon("sidebar.trailing", layout.inspectorWidth > 0 ? "收起详情" : "分工、变更和队列",
                     active: layout.inspectorWidth > 0 || inspector) {
                if layout.inspectorWidth > 0 { store.deskColumns.showInspector = false }
                else {
                    store.deskColumns.showInspector = true
                    inspector = DeskLayout(width: width, count: sessions.count, sessions: columns.showSessions).inspectorWidth == 0
                }
            }
            .popover(isPresented: $inspector, arrowEdge: .bottom) {
                details.frame(width: 328, height: 436).preferredColorScheme(.dark)
            }
        }
        .padding(.horizontal, 12).frame(height: 45)
        .background(VisualEffectGlass(material: .headerView, blendingMode: .withinWindow))
    }
}

private enum DeskFilter: String, CaseIterable {
    case all = "全部会话", running = "执行中", attention = "需处理", queued = "有待办", groups = "群聊", direct = "私聊"
}

private struct DeskSessions: View {
    @ObservedObject var store: Workspace
    @Binding var filter: DeskFilter
    @Binding var search: String
    let adding: Bool
    let open: (UUID, Bool) -> Void
    @State private var hover: UUID?

    private var visible: [Chat] {
        store.recentChats.filter { item in
            if adding && store.deskColumns.ids.contains(item.id) { return false }
            if !search.isEmpty && ![store.displayTitle(for: item), item.recipient, item.projectName]
                .contains(where: { $0.localizedCaseInsensitiveContains(search) }) { return false }
            switch filter {
            case .all: return true
            case .attention: return store.deskStatus(item).attention
            case .queued: return store.deskQueues[item.id] != nil
            case .running: return store.isRunning(item.id)
            case .groups: return item.group != nil
            case .direct: return item.group == nil
            }
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 6) {
                Image(systemName: "magnifyingglass").foregroundStyle(Ink.secondary)
                TextField("搜索会话", text: $search).textFieldStyle(.plain).font(.system(size: 12))
                if !search.isEmpty {
                    DeskIcon("xmark.circle.fill", "清除搜索") { search = "" }
                }
            }
            .padding(.horizontal, 9).frame(height: 31)
            .background(Ink.field, in: RoundedRectangle(cornerRadius: 8))
            .padding(.horizontal, 10).padding(.top, 12)
            HStack(spacing: 4) {
                Menu {
                    Picker("会话筛选", selection: $filter) {
                        ForEach(DeskFilter.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }
                } label: {
                    HStack(spacing: 4) {
                        Text(filter == .all && adding ? "并排打开" : filter.rawValue).fontWeight(.semibold)
                        Image(systemName: "chevron.down").font(.system(size: 9))
                    }
                }.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
                    .accessibilityLabel("筛选会话").help("按类型或执行状态筛选")
                Spacer(minLength: 2)
                Menu {
                    Button("新建私聊…") { store.privatePickerBehavior = .createNew }
                    Button("新建群聊…") { store.openGroupEditor() }
                    Button("全局任务看板") { store.showMissionControl() }
                } label: {
                    Image(systemName: "square.and.pencil").frame(width: 25, height: 25)
                }.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
                    .accessibilityLabel("新建会话").help("新建私聊或群聊")
            }.padding(.horizontal, 14).frame(height: 42)
            let items = visible
            if items.isEmpty {
                Text(adding ? "没有其他可并排的会话" : "没有匹配的会话")
                    .font(.callout).foregroundStyle(Ink.secondary).padding()
                Spacer()
            } else {
                ScrollView {
                    LazyVStack(spacing: 3) {
                        ForEach(items) { item in row(item) }
                    }.padding(.horizontal, 7).padding(.bottom, 12)
                }
            }
        }
        .background(Ink.rail)
    }

    private func row(_ item: Chat) -> some View {
        let id = item.id
        let title = store.displayTitle(for: item)
        let status = store.deskStatus(item)
        let active = store.selected == id
        let openHere = store.deskColumns.ids.contains(id)
        let canSplit = !adding && !openHere && store.deskColumns.ids.count < DeskColumns.limit
        return HStack(spacing: 0) {
            Button { open(id, adding) } label: {
                HStack(spacing: 9) {
                    DeskFace(chat: item, size: 28)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(verbatim: title).lineLimit(1).font(.system(size: 13, weight: active ? .semibold : .medium))
                        HStack(spacing: 4) {
                            Image(systemName: status.symbol).font(.system(size: 9, weight: .semibold))
                            Text(status.rawValue).fixedSize().layoutPriority(1)
                            if item.memoryOnly {
                                Image(systemName: "lock.fill").accessibilityLabel("临时会话")
                            } else if let n = store.deskQueues[id]?.items.count {
                                Text("· \(n) 项").monospacedDigit()
                            } else if let time = item.turns.last?.startedAt {
                                ViewThatFits(in: .horizontal) {
                                    Text(time, style: .time).foregroundStyle(Ink.secondary).fixedSize()
                                    Color.clear.frame(width: 0, height: 1)
                                }
                            }
                        }.font(.system(size: 11)).foregroundStyle(status.color)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }.padding(.leading, 9).frame(height: 56).contentShape(Rectangle())
            }.buttonStyle(.plain).help(adding ? "并排打开「\(title)」" : title + " · " + status.rawValue)
                .accessibilityAddTraits(active ? .isSelected : [])
            if canSplit {
                DeskIcon("rectangle.split.2x1", "并排打开「\(title)」") { open(id, true) }
                    .opacity(hover == id ? 1 : 0.75)
            } else if openHere {
                Image(systemName: active ? "circle.inset.filled" : "rectangle.split.2x1")
                    .font(.system(size: 10)).foregroundStyle(Ink.secondary).frame(width: 26)
                    .accessibilityLabel(active ? "当前会话" : "已在分栏中")
            }
        }
        .background(active ? Ink.tint : hover == id ? Ink.field : .clear, in: RoundedRectangle(cornerRadius: 8))
        .onHover { inside in if inside { hover = id } else if hover == id { hover = nil } }
        .contextMenu {
            if canSplit { Button("并排打开") { open(id, true) } }
            Button("在对话中打开") { store.focusDesk(id); store.workflowChatID = nil; store.studioSection = .chat }
        }
    }
}

private struct DeskLane: View {
    @ObservedObject var store: Workspace
    let chat: Chat
    let historyCount: Int
    let closeable: Bool
    let reveal: (DeskTab) -> Void
    @State private var height = DraftEditor.minHeight
    @State private var focus = 0
    @State private var editing = false
    @State private var error = ""
    @State private var follow = true
    @State private var concurrentWarning = false

    private var selected: Bool { store.selected == chat.id }
    private var status: DeskStatus { store.deskStatus(chat) }
    private var busy: Bool { store.isRunning(chat.id) }
    private var queueCount: Int { store.deskQueues[chat.id]?.items.count ?? 0 }
    private var title: String { store.displayTitle(for: chat) }
    private var live: LiveGroup { store.liveState(for: chat.id) }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider()
            transcript
            if let approval = store.approval(for: chat.id) {
                approvalLink(approval)
            } else if busy {
                progress
            }
            if !store.storageError.isEmpty || !error.isEmpty {
                HStack(spacing: 5) {
                    Text(store.storageError.isEmpty ? error : store.storageError)
                        .font(.caption).foregroundStyle(Ink.caution).lineLimit(3)
                    Spacer(minLength: 0)
                    if store.storageError.isEmpty { DeskIcon("xmark", "关闭提示") { error = "" } }
                }.padding(.horizontal, 12)
            }
            if let reason = chat.sendingUnavailableReason {
                Text(reason).font(.callout).foregroundStyle(Ink.secondary).padding()
            } else if chat.deskNeedsFullEditor {
                Button { showChat() } label: {
                    Label("在对话中继续编辑", systemImage: "square.and.pencil")
                }.help("此草稿有引用、附件、特殊命令或交付设置").padding()
            } else {
                composer
                ConversationModelPicker(store: store, pane: chat)
                    .frame(maxWidth: 676, alignment: .leading)
                    .padding(.horizontal, 16).padding(.bottom, 5)
            }
        }
        .background(Ink.page)
        .overlay(alignment: .top) {
            if selected && closeable { Rectangle().fill(Ink.focus).frame(height: 2).allowsHitTesting(false) }
        }
        .alert("同一工作目录还有其他任务", isPresented: $concurrentWarning) {
            Button("取消", role: .cancel) {}
            Button("仍然发送") { submit(confirmed: true) }
        } message: {
            Text("多个任务同时写入同一文件可能互相覆盖。确认要发送给「\(title)」吗？")
        }
    }

    private var header: some View {
        HStack(spacing: 3) {
            Button { store.focusDesk(chat.id) } label: {
                HStack(spacing: 8) {
                    DeskFace(chat: chat, size: 30)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(verbatim: title).font(.system(size: 13.5, weight: .semibold))
                            .lineLimit(1).truncationMode(.middle)
                        HStack(spacing: 4) {
                            Image(systemName: status.symbol).font(.system(size: 9))
                            Text(status.rawValue).fixedSize()
                            Text(chat.memoryOnly ? "· 临时会话" : "· " + chat.projectName)
                                .foregroundStyle(Ink.secondary).lineLimit(1).truncationMode(.middle)
                        }.font(.system(size: 11)).foregroundStyle(status.color)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }.contentShape(Rectangle())
            }.buttonStyle(.plain).help("聚焦「\(title)」，查看分工和变更")
                .accessibilityAddTraits(selected ? .isSelected : [])
            DeskIcon("arrow.up.left.and.arrow.down.right", "在完整对话中打开「\(title)」") { showChat() }
            if closeable {
                DeskIcon("xmark", "收起「\(title)」，后台任务继续") { store.closeDesk(chat.id) }
            }
        }.padding(.horizontal, 12).frame(height: 57)
            .background(selected ? Ink.received.opacity(0.6) : .clear)
    }

    private func showChat() {
        store.focusDesk(chat.id)
        store.workflowChatID = nil
        store.studioSection = .chat
    }

    private var transcript: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    if chat.turns.isEmpty { welcome }
                    if historyCount > 0 {
                        Button { showChat() } label: {
                            Label("查看 \(historyCount) 轮历史对话", systemImage: "clock.arrow.circlepath")
                                .font(.callout)
                        }
                        .buttonStyle(.link)
                        .help("旧消息保留在完整对话中，不参与本次临时会话的分工。")
                    }
                    ForEach(chat.turns) { turn in
                        DeskMessages(chat: chat, turn: turn) { tab in
                            store.focusDesk(chat.id)
                            reveal(tab)
                        }
                    }
                    if busy && chat.turns.last?.state == .working {
                        if !live.partial.isEmpty {
                            let actor = store.speakingMember(for: chat.id)
                            DeskMessage(member: chat.group?.members.first(where: { $0.id == actor }) ?? chat.contact?.member,
                                        name: store.speakerName(for: chat.id) ?? chat.recipient, text: live.partial, streaming: true,
                                        modelCaption: actor.flatMap { store.runs[chat.id]?.replyModels[$0]?.caption })
                        }
                        ForEach(chat.group?.members ?? []) { m in
                            if let partial = live.fragments[m.id], !partial.isEmpty {
                                DeskMessage(member: m, name: m.name, text: partial, streaming: true,
                                            modelCaption: store.runs[chat.id]?.replyModels[m.id]?.caption)
                            }
                        }
                    }
                    Color.clear.frame(height: 6).id("end")
                }
                .padding(.horizontal, 16).padding(.top, 15).padding(.bottom, 3)
                .frame(maxWidth: 700, alignment: .leading).frame(maxWidth: .infinity)
                .background(TranscriptScrollObserver { follow = $0 })
                .background {
                    GeometryReader { content in
                        Color.clear.onChange(of: content.size, initial: true) { _, _ in followLatest(proxy) }
                    }
                }
            }
            .contentShape(Rectangle())
            .background {
                GeometryReader { viewport in
                    Color.clear.onChange(of: viewport.size) { _, _ in followLatest(proxy) }
                }
            }
            .simultaneousGesture(TapGesture().onEnded { if !selected { store.focusDesk(chat.id) } })
            .overlay(alignment: .bottom) {
                if !follow {
                    Button {
                        follow = true
                        proxy.scrollTo("end", anchor: .bottom)
                    } label: {
                        Label("回到底部", systemImage: "arrow.down").font(.caption)
                            .padding(.horizontal, 10).padding(.vertical, 6).background(Ink.field, in: Capsule())
                    }.buttonStyle(.plain).padding(.bottom, 7)
                }
            }
            .onAppear { proxy.scrollTo("end", anchor: .bottom) }
            .onChange(of: chat.turns.last?.id) { _, _ in followLatest(proxy) }
            .onChange(of: chat.turns.last?.state) { _, _ in followLatest(proxy) }
        }
    }

    private func followLatest(_ proxy: ScrollViewProxy) {
        guard follow else { return }
        // Wait for the pane's new width and Markdown line breaks to settle.
        // A manual scroll in this lane cancels following just this lane.
        DispatchQueue.main.async {
            if follow { proxy.scrollTo("end", anchor: .bottom) }
        }
    }

    private var welcome: some View {
        VStack(alignment: .leading, spacing: 13) {
            Text(chat.group == nil ? "给\(chat.recipient)安排任务" : (chat.group?.mode.acceptsGoals == true ? "想让大家完成什么？" : "选择成员，或让全组协作"))
                .font(.system(size: 16, weight: .semibold)).fixedSize(horizontal: false, vertical: true)
            if chat.group?.mode.acceptsGoals == true {
                Text("直接写下想要的结果。成员会自动分工，需要时也可以 @ 点名。")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            }
            ForEach(chat.group?.members ?? []) { m in
                Button { mention(m.name) } label: {
                    HStack(spacing: 8) {
                        MemberAvatar(member: m, size: 28)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: m.name).fontWeight(.medium)
                            if !m.role.isEmpty { Text(verbatim: m.role).font(.caption).foregroundStyle(Ink.secondary).lineLimit(2) }
                        }
                        Spacer()
                        Image(systemName: "at").foregroundStyle(Ink.secondary)
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain).help("点名" + m.name)
            }
            if chat.group == nil {
                Text("可以直接发送，也可以先把几项需求加入队列，按顺序执行。")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            }
        }.padding(.top, 12)
    }

    private func approvalLink(_ approval: Approval) -> some View {
        Button { showChat() } label: {
            HStack(spacing: 8) {
                Image(systemName: "hand.raised.fill")
                Text(approval.speaker + " · " + approval.action).lineLimit(2)
                Spacer(minLength: 2)
                Text("查看审批").fontWeight(.medium).fixedSize()
                Image(systemName: "chevron.right").font(.caption)
            }
            .font(.system(size: 12)).foregroundStyle(Ink.caution).padding(10)
            .background(Ink.caution.opacity(0.10), in: RoundedRectangle(cornerRadius: 8))
        }.buttonStyle(.plain).padding(.horizontal, 11).accessibilityLabel("查看「\(title)」的审批")
    }

    private var progress: some View {
        HStack(spacing: 5) {
            Button {
                store.focusDesk(chat.id)
                reveal(.work)
            } label: {
                HStack(spacing: 5) {
                    Circle().fill(status.color).frame(width: 6, height: 6)
                    Text([store.speakerName(for: chat.id), store.activityStatus(for: chat.id)]
                        .compactMap { $0 }.joined(separator: " · ")).font(.caption).lineLimit(1)
                }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            }.buttonStyle(.plain).foregroundStyle(Ink.secondary).help("查看当前分工")
            if !chat.isArenaController && !store.isStopping(chat.id) {
                DeskIcon(live.isPaused ? "play.fill" : "pause.fill", live.isPaused ? "继续当前任务" : "暂停当前任务") {
                    store.pauseWork(!live.isPaused, chatID: chat.id)
                }
            }
            DeskIcon("stop.fill", "停止「\(title)」当前任务") { store.stop(chatID: chat.id) }
                .disabled(store.isStopping(chat.id))
        }.padding(.horizontal, 13)
    }

    private var composer: some View {
        VStack(spacing: 4) {
            ZStack(alignment: .topLeading) {
                if chat.draft.isEmpty {
                    let hint = chat.group?.mode.acceptsGoals == true ? "说出目标，成员自动分工…" : "发给\(chat.recipient)…"
                    Text(busy ? "写下下一项任务…" : hint)
                        .font(.system(size: 14)).lineLimit(1).foregroundStyle(Ink.secondary)
                        .padding(.leading, 5).padding(.top, 4).allowsHitTesting(false)
                }
                DraftEditor(text: Binding(
                    get: { store.chats.first(where: { $0.id == chat.id })?.draft ?? "" },
                    set: { store.updateDraft($0, in: chat.id) }
                ), measuredHeight: $height, destination: "多任务 · " + title, focusRequest: focus,
                    focusChanged: { active in
                        editing = active
                        if active && store.selected != chat.id { store.focusDesk(chat.id) }
                    }, paneIsActive: selected, submit: {
                        guard store.selected == chat.id else { return }
                        if busy { enqueue() } else { submit() }
                    })
                    .frame(height: min(height, 92))
            }
            HStack(spacing: 6) {
                if let group = chat.group {
                    Menu {
                        Button("@全体") { mention("全体") }
                        Divider()
                        ForEach(group.members) { m in Button(m.name) { mention(m.name) } }
                    } label: {
                        Label("点名", systemImage: "at").font(.system(size: 12))
                    }.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().help("指定群成员")
                } else if selected && !store.letterRecipients.isEmpty {
                    AgentLetterButton(store: store) {}
                } else if chat.memoryOnly {
                    Label("临时", systemImage: "lock").font(.caption).foregroundStyle(Ink.secondary)
                }
                if store.supportsDirectRead(chat) {
                    DirectReadControl(store: store, chat: chat)
                }
                Spacer(minLength: 0)
                if queueCount > 0 {
                    Button {
                        store.focusDesk(chat.id)
                        reveal(.queue)
                    } label: {
                        Text("\(queueCount) 待办").font(.caption).monospacedDigit().foregroundStyle(Ink.caution)
                    }.buttonStyle(.plain).fixedSize().help("查看本栏队列")
                }
                Button { enqueue() } label: {
                    Label("入队", systemImage: "text.badge.plus")
                        .font(.system(size: 12)).frame(height: 28).contentShape(Rectangle())
                }.buttonStyle(.plain).foregroundStyle(Ink.secondary)
                    .disabled(chat.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    .help("加入此会话的内存队列").accessibilityLabel("加入「\(title)」队列")
                Button {
                    if busy { enqueue() } else { submit() }
                } label: {
                    Image(systemName: busy ? "arrow.down.to.line" : "arrow.up").font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(Ink.onAccent).frame(width: 27, height: 27).background(Ink.accent, in: Circle())
                }.buttonStyle(.plain)
                    .accessibilityLabel(busy ? "排到「\(title)」末尾" : "发送给「\(title)」")
                    .help(busy ? "本轮仍在运行，回车加入待办" : "立即发送 · ⇧↩ 换行")
                    .disabled(chat.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }.padding(.horizontal, 3)
        }
        .padding(8).background(Ink.field, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(editing ? Ink.focus : Ink.line))
        .padding(.horizontal, 11).padding(.top, 8).padding(.bottom, 2).frame(maxWidth: 704)
    }

    private func mention(_ name: String) {
        store.focusDesk(chat.id)
        if !chat.draft.contains("@" + name) { store.updateDraft("@" + name + " " + chat.draft, in: chat.id) }
        focus += 1
    }

    private func enqueue() {
        do {
            try store.enqueueDeskDraft(chat.id)
            store.focusDesk(chat.id)
            reveal(.queue)
            error = ""
        } catch { self.error = error.localizedDescription }
    }

    private func submit(confirmed: Bool = false) {
        if !confirmed && !chat.memoryOnly && !store.concurrentSameWorkspaceChats(for: chat).isEmpty {
            concurrentWarning = true
            return
        }
        do {
            try store.sendDeskDraft(chat.id)
            error = ""
            follow = true
        } catch { self.error = error.localizedDescription }
    }
}

private struct DeskMessages: View {
    let chat: Chat
    let turn: Turn
    let reveal: (DeskTab) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            if turn.isMemberPost != true && !turn.question.isEmpty {
                Text(verbatim: turn.questionWithQuote)
                    .font(.system(size: 13.5)).lineSpacing(3).textSelection(.enabled)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 11).padding(.vertical, 9)
                    .background(Ink.sent, in: RoundedRectangle(cornerRadius: 11))
                    .padding(.leading, 14).frame(maxWidth: .infinity, alignment: .trailing)
            }
            ForEach(turn.replies ?? []) { reply in
                let action = (reply.interaction ?? reply.phase).flatMap(RoundtableInteraction.init(rawValue:))
                let member = chat.group?.distinctPortraits.members.first { $0.id == reply.member.id } ?? reply.member
                DeskMessage(member: member, name: member.name, text: reply.text, summary: reply.summary,
                            interaction: action, peer: GroupMember.peerName(reply.peerTarget, in: chat.group?.members ?? []),
                            voluntary: reply.voluntary == true, modelCaption: reply.modelCaption)
                if let handoff = reply.handoff {
                    Label(handoff.title + " · " + handoff.task, systemImage: "arrow.turn.down.right")
                        .lineLimit(3).font(.callout).foregroundStyle(Ink.secondary)
                }
            }
            if !turn.answer.isEmpty {
                DeskMessage(member: chat.contact?.member, name: chat.recipient, text: turn.answer,
                            failed: turn.state == .failed || turn.state == .stopped)
            }
            ForEach(turn.consultations ?? []) { entry in
                DisclosureGroup {
                    ForEach(entry.opinions) { opinion in
                        DeskMessage(member: opinion.member, name: opinion.memberName, text: opinion.text)
                    }
                    if !entry.consensus.isEmpty { Text(verbatim: entry.consensus).textSelection(.enabled) }
                } label: {
                    Label(entry.modeLabel + " · " + entry.squadTitle, systemImage: "arrow.triangle.branch")
                }.font(.callout)
            }
            if !turn.steps.isEmpty || !turn.deskFiles.isEmpty {
                HStack(spacing: 12) {
                    if !turn.steps.isEmpty {
                        DisclosureGroup("执行记录 · \(turn.steps.count)") {
                            ForEach(turn.steps) { step in
                                Label((toolTitles[step.name] ?? step.name) + " · " + step.label,
                                      systemImage: step.ok ? "checkmark" : "exclamationmark.triangle")
                                    .foregroundStyle(step.ok ? Ink.secondary : Ink.caution)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                        }
                    }
                    if turn.id == chat.turns.last?.id && !turn.deskFiles.isEmpty {
                        Button { reveal(.changes) } label: {
                            Label("\(turn.deskFiles.count) 项变更", systemImage: "doc.badge.gearshape")
                        }.buttonStyle(.plain).fixedSize()
                    }
                }.font(.caption).foregroundStyle(Ink.secondary)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct DeskMessage: View {
    let member: GroupMember?
    let name: String
    let text: String
    var summary = false
    var failed = false
    var streaming = false
    var interaction: RoundtableInteraction?
    var peer: String?
    var voluntary = false
    var modelCaption: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 7) {
                if let member { MemberAvatar(member: member, size: modelCaption == nil ? 21 : 30) }
                else { BrandMark(size: 18) }
                VStack(alignment: .leading, spacing: 2) {
                    if let modelCaption { GroupModelCaption(caption: modelCaption) }
                    Text(verbatim: name).font(.system(size: 12.5, weight: .semibold)).lineLimit(1)
                }
                if summary { Text("总结").font(.caption).foregroundStyle(Ink.secondary) }
                if failed { Image(systemName: "exclamationmark.triangle").foregroundStyle(Ink.caution) }
            }
            if let interaction, let member {
                PeerBadge(action: interaction, peer: peer, member: member, live: false, voluntary: voluntary)
            }
            if streaming || failed {
                Text(verbatim: text).font(.system(size: 13.5)).lineSpacing(3.5)
                    .foregroundStyle(failed ? Ink.caution : Ink.text)
                    .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
            } else {
                AnswerText(text: text, compact: true).fixedSize(horizontal: false, vertical: true)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}
