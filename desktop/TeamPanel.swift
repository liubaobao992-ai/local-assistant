import AppKit
import SwiftUI

struct TeamPanel: View {
    @ObservedObject var store: Workspace
    let request: TeamPanelRequest
    var inline: Bool = false
    var onClose: (() -> Void)? = nil
    let jump: (UUID) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var tab: TeamTab
    @State private var draft: TeamEntry
    @State private var editing: Bool
    @State private var memoryScope: MemoryScope
    @State private var search = ""
    @State private var notice = ""
    @State private var sharing: TeamEntry?
    @State private var deleting: TeamEntry?
    @State private var templateName = ""
    @State private var removeTemplate: TeamTemplate?
    @FocusState private var focused: Bool

    init(store: Workspace, request: TeamPanelRequest, inline: Bool = false, onClose: (() -> Void)? = nil, jump: @escaping (UUID) -> Void) {
        self.store = store
        self.request = request
        self.inline = inline
        self.onClose = onClose
        self.jump = jump
        _tab = State(initialValue: request.tab)
        _draft = State(initialValue: request.entry ?? TeamEntry(text: ""))
        _editing = State(initialValue: request.entry != nil)
        _memoryScope = State(initialValue: request.memoryScope)
    }
    private var chat: Chat { store.chat }
    private var book: Notebook { chat.book }
    private var tabs: [TeamTab] { chat.group == nil ? [.memory, .tasks, .results, .context] : TeamTab.allCases }
    private var members: [GroupMember] { chat.group?.members ?? [] }
    private var rules: TeamRules { chat.group?.rules ?? TeamRules() }
    private var canShare: Bool {
        guard let c = chat.contact else { return false }
        return store.chats.first { $0.id == c.groupID }?.group?.members.contains { $0.id == c.member.id } == true
    }
    private func edit<T>(_ key: WritableKeyPath<Notebook,T>) -> Binding<T> {
        Binding(get: { book[keyPath: key] }, set: { new in store.editBook { $0[keyPath: key] = new } })
    }
    private func rule<T>(_ key: WritableKeyPath<TeamRules,T>) -> Binding<T> {
        Binding(get: { rules[keyPath: key] }, set: { new in
            var updated = rules
            updated[keyPath: key] = new
            store.changeRules(updated)
        })
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                if let group = chat.group { GroupPicture(members: group.members, size: 33) }
                else if let contact = chat.contact { MemberAvatar(member: contact.member, size: 33) }
                else { BrandMark(size: 30) }
                VStack(alignment: .leading, spacing: 3) {
                    Text(chat.group == nil ? "私聊记录" : "群聊记录").font(.system(size: 18, weight: .semibold))
                    Text(chat.recipient).font(.caption).foregroundStyle(Ink.secondary).lineLimit(1)
                }
                Spacer()
                if !editing {
                    if let onClose {
                        Button { onClose() } label: {
                            Image(systemName: "sidebar.trailing").frame(width: 26, height: 26)
                        }.buttonStyle(InteractivePressStyle()).help("收起右侧检查器")
                    } else if !inline {
                        Button("完成") { dismiss() }.keyboardShortcut(.cancelAction)
                    }
                } else {
                    Button("取消编辑") { editing = false }.keyboardShortcut(.cancelAction)
                }
            }.padding(.horizontal, inline ? 16 : 22).padding(.top, inline ? 14 : 18).padding(.bottom, 13)
            Group {
                if inline {
                    // NSSegmentedControl forces six equal segments to the widest intrinsic title, clipping the drawer.
                    HStack(spacing:1) {
                        ForEach(tabs) { choice in
                            Button { tab = choice } label: {
                                Text(choice.rawValue).font(.system(size:12,weight:choice == tab ? .semibold : .regular))
                                    .lineLimit(1).minimumScaleFactor(0.9).frame(maxWidth:.infinity,minHeight:26)
                                    .foregroundStyle(choice == tab ? Ink.text : Ink.secondary)
                                    .background(choice == tab ? Ink.tint : Color.clear,in:RoundedRectangle(cornerRadius:6))
                                    .contentShape(Rectangle())
                            }.buttonStyle(.plain).accessibilityAddTraits(tab == choice ? [.isSelected] : [])
                        }
                    }.padding(2).background(Ink.field,in:RoundedRectangle(cornerRadius:8))
                        .accessibilityElement(children:.contain).accessibilityLabel("记录分类")
                } else {
                    Picker("记录分类", selection: $tab) {
                        ForEach(tabs) { value in Text(value.rawValue).tag(value) }
                    }.pickerStyle(.segmented).labelsHidden()
                }
            }.padding(.horizontal,inline ? 12 : 22).padding(.bottom,12)
                .disabled(editing).onChange(of: tab) { _, next in
                    search = ""; notice = ""
                    if next != .memory { memoryScope = .conversation }
                }
                .onChange(of: store.selected) { _, _ in
                    editing = false
                    memoryScope = .conversation
                    sharing = nil; deleting = nil; search = ""; notice = ""
                    if !tabs.contains(tab) { tab = .memory }
                }
                .onChange(of: request.id) { _, _ in
                    if tabs.contains(request.tab) { tab = request.tab }
                    memoryScope = request.memoryScope
                    if let entry = request.entry {
                        draft = entry
                        editing = true
                    } else {
                        editing = false
                    }
                }
            Divider()
            ScrollView {
                VStack(alignment: .leading, spacing: 15) {
                    if !store.storageError.isEmpty { Text(store.storageError).foregroundStyle(Ink.caution) }
                    if !notice.isEmpty { Label(notice, systemImage: "checkmark.circle").foregroundStyle(Ink.secondary) }
                    if editing {
                        editor($draft)
                    } else {
                        switch tab {
                        case .memory, .tasks: entries
                        case .results: ResultsPane(store: store, jump: jump).id(store.selected)
                        case .decisions: decisions
                        case .context: context
                        case .settings: settings
                        }
                    }
                }.frame(maxWidth: .infinity, alignment: .leading).padding(inline ? 16 : 22)
            }.id(tab.rawValue + (editing ? "-edit" : "-list"))
            Divider()
            HStack(spacing: 6) {
                Image(systemName: store.hasCloudMember(chat) ? "cloud" : "internaldrive")
                Text(store.hasCloudMember(chat) ? "记录存于本机。启用的上下文可能发给所选云端模型。" : "记录存于本机，设置从下一轮生效。")
                    .fixedSize(horizontal: false, vertical: true)
                Spacer()
            }.font(.caption).foregroundStyle(Ink.secondary).padding(.horizontal, inline ? 16 : 22).padding(.vertical, 11)
        }
        .frame(width: inline ? nil : 522, height: inline ? nil : 516)
        .frame(maxHeight: inline ? .infinity : nil)
        .background {
            if inline {
                VisualEffectGlass(material: .sidebar, blendingMode: .withinWindow)
                Ink.rail.opacity(0.75)
            } else {
                Ink.page
            }
        }
        .foregroundStyle(Ink.text).tint(Ink.accent)
        .alert("分享至「\(chat.contact?.groupTitle ?? "")」？", isPresented: present($sharing), presenting: sharing) { item in
            Button("取消", role: .cancel) {}
            Button("确认分享") { store.sharePrivateEntry(item); notice = "已加入来源群的共享记忆" }
        } message: { item in Text("仅分享下面这条记忆，所有群成员都可以参考它。\n\n" + item.text) }
        .alert("删除这条记录？", isPresented: present($deleting), presenting: deleting) { item in
            Button("取消", role: .cancel) {}
            Button("删除", role: .destructive) {
                switch memoryScope {
                case .agent: store.deleteAgentMemory(item.id, for: chat)
                case .project: store.changeProjectEntries(store.projectEntries.filter { $0.id != item.id })
                case .conversation: store.editBook { $0.items.removeAll { $0.id == item.id } }
                }
            }
        } message: { _ in
            Text(memoryScope == .agent ? "这条长期记忆将从此 Agent 的所有会话中移除。" :
                 memoryScope == .project ? "同一目录下已授权的群将不再使用这条项目记忆。" : "原消息会保留。")
        }
        .alert("删除团队模板？", isPresented: present($removeTemplate), presenting: removeTemplate) { item in
            Button("取消", role: .cancel) {}
            Button("删除模板", role: .destructive) { store.deleteTemplate(item.id) }
        } message: { _ in Text("使用这个模板建立的群聊会保留。") }
    }

    private func present<T>(_ binding: Binding<T?>) -> Binding<Bool> {
        Binding(get: { binding.wrappedValue != nil }, set: { if !$0 { binding.wrappedValue = nil } })
    }
    private func hint(_ text: String) -> some View {
        Text(text).font(.system(size: 12)).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
    }
    private func heading(_ title: String) -> some View {
        Text(title).font(.system(size: 14, weight: .semibold))
    }
    private func match(_ text: String) -> Bool { search.isEmpty || text.localizedStandardContains(search) }
    private func empty(_ title: String, _ text: String, icon: String) -> some View {
        VStack(spacing: 9) {
            Image(systemName: icon).font(.system(size: 22)).foregroundStyle(Ink.secondary)
            heading(title)
            hint(text).multilineTextAlignment(.center).frame(maxWidth: 320)
        }.frame(maxWidth: .infinity).padding(.vertical, 30)
    }

    @ViewBuilder private var entries: some View {
        let tasks = tab == .tasks
        let allTasks = book.items.filter { $0.kind == .task }
        let completedTasks = allTasks.filter { $0.status == .done }.count
        let memories: [TeamEntry] = switch memoryScope {
        case .conversation: book.items
        case .agent: store.agentMemoryEntries(for: chat)
        case .project: store.projectEntries
        }
        let rows = (tasks ? allTasks : memories.filter { $0.kind == .memory }).filter { match($0.text) }
        if tasks {
            RoutinePanel(store:store, query:search, jump:jump)
            Divider()
            let allDone = !allTasks.isEmpty && completedTasks == allTasks.count
            HStack(spacing: 11) {
                CircularProgressRing(completed: completedTasks, total: allTasks.count, size: 30)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 4) {
                        Text("已完成").font(.system(size: 12.5, weight: .semibold))
                        RollingNumberText(value: completedTasks, suffix: " / \(allTasks.count)",
                                          font: .system(size: 13, weight: .bold, design: .monospaced))
                    }
                    let pct = allTasks.isEmpty ? 0 : Int((Double(completedTasks) / Double(allTasks.count) * 100).rounded())
                    Text(allTasks.isEmpty ? "勾选任务实时同步上下文" : (allDone ? "全部事项已完成" : "进度 \(pct)% · 未完成 \(chat.unfinished) 项"))
                        .font(.system(size: 11.5)).foregroundStyle(Ink.secondary)
                }
                Spacer()
                Button { notice = ""; draft = TeamEntry(text: "", kind: .task); editing = true } label: {
                    Label("添加任务", systemImage: "plus").fixedSize()
                }.buttonStyle(.borderedProminent)
            }
            .padding(11)
            .background(
                RoundedRectangle(cornerRadius: 11, style: .continuous)
                    .fill(allDone ? Color(red: 0.20, green: 0.56, blue: 0.44).opacity(0.18) : Ink.field.opacity(0.75))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 11, style: .continuous)
                    .strokeBorder(allDone ? Color(red: 0.36, green: 0.84, blue: 0.68).opacity(0.45) : Ink.line, lineWidth: 0.8)
            )
        } else {
            HStack {
                Picker("记忆范围", selection: $memoryScope) {
                    Text(chat.group == nil ? "本会话" : "本群").tag(MemoryScope.conversation)
                    if chat.group == nil { Text("此 Agent").tag(MemoryScope.agent) }
                    else { Text("项目目录").tag(MemoryScope.project) }
                }.pickerStyle(.segmented).labelsHidden().frame(maxWidth: 190)
                    .onChange(of: memoryScope) { _, _ in search = ""; notice = "" }
                Spacer()
                Button { notice = ""; draft = TeamEntry(text: "", kind: .memory); editing = true } label: {
                    Label("添加记忆", systemImage: "plus")
                }.buttonStyle(.borderedProminent)
            }
        }
        if memoryScope == .project {
            hint("目录 · \(chat.workspace)\n在「上下文」中逐个授权使用这份项目记忆的成员。")
        } else if !tasks && chat.group == nil {
            hint(memoryScope == .agent ? "与「\(chat.recipient)」的所有会话共享这份长期记忆。" :
                 "仅当前会话可见，同一 Agent 的其他会话互不干扰。")
            if !book.enabled { hint("此会话已暂停使用记忆。") }
        } else if !tasks {
            hint(book.enabled ? "共享给本群，或单独指定一位成员。可从消息的「···」菜单保存。" : "已暂停使用记忆，可在「上下文」中恢复。")
        }
        if rows.count > 3 || !search.isEmpty { TextField("搜索记录", text: $search).textFieldStyle(.roundedBorder) }
        if rows.isEmpty {
            empty(search.isEmpty ? (tasks ? "暂无任务" : "还没有记忆") : "没有匹配的记录",
                  tasks ? "把消息加入任务列表，指定负责人并跟进进度。" : "保存已经确认的目标、偏好或要求，供后续对话参考。",
                  icon: tasks ? "checklist" : "bookmark")
        }
        ForEach(rows) { entry in entryRow(entry); Divider() }
    }

    private func entryRow(_ entry: TeamEntry) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            let owner = members.first { $0.id == entry.memberID }?.name
            HStack(spacing: 10) {
                if entry.kind == .task {
                    Button {
                        var item = entry
                        item.status = entry.status == .done ? .todo : .done
                        store.saveEntry(item)
                    } label: {
                        Image(systemName: entry.status == .done ? "checkmark.circle.fill" : "circle")
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(entry.status == .done ? Color(red: 0.36, green: 0.84, blue: 0.68) : Ink.secondary)
                    }
                    .buttonStyle(InteractivePressStyle())
                    .accessibilityLabel(entry.status == .done ? "标记为未完成" : "标记为已完成")

                    Picker("任务状态", selection: Binding(get: { entry.status }, set: { status in
                        var item = entry; item.status = status; store.saveEntry(item)
                    })) {
                        ForEach(TeamEntry.Status.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }.labelsHidden().controlSize(.small).frame(width: 88)
                    hint(owner ?? (entry.memberID == nil ? (chat.group == nil ? chat.recipient : "未分配") : "成员已移除"))
                } else {
                    hint(memoryScope == .agent ? "Agent 长期记忆" : memoryScope == .project ? "项目记忆" :
                         entry.memberID != nil ? "仅" + (owner ?? "已移除的成员") : chat.group == nil ? "本会话记忆" : "群共享")
                }
                Spacer()
                if entry.kind == .memory && canShare && memoryScope == .conversation {
                    Button("分享到群…") { sharing = entry }.buttonStyle(.link)
                }
                if let source = entry.sourceID {
                    if memoryScope == .agent {
                        if let origin = store.siblingDirectChats(for: chat).first(where: { $0.turns.contains { $0.id == source } }) {
                            Button("原消息") { store.select(origin.id); locate(source) }.buttonStyle(.link)
                        }
                    } else { Button("原消息") { locate(source) }.buttonStyle(.link) }
                }
                Button("编辑") { notice = ""; draft = entry; editing = true }.buttonStyle(.link)
                Button { deleting = entry } label: { Image(systemName: "trash") }
                    .buttonStyle(.plain).accessibilityLabel("删除记录").help("删除这条记录")
            }.font(.caption)
            Text(verbatim: entry.text).font(.system(size: 14)).lineSpacing(3).textSelection(.enabled)
                .strikethrough(entry.kind == .task && entry.status == .done)
            if entry.kind == .task && entry.status != .done {
                Button("带入输入框") {
                    let prefix = owner.map { "@\($0) " } ?? ""
                    store.prepareTask(prefix + entry.text, source: entry.sourceID)
                    dismiss()
                }.buttonStyle(.link).font(.caption).disabled(chat.parkedDraft != nil)
            }
        }
    }

    private func editor(_ entry: Binding<TeamEntry>) -> some View {
        let task = entry.wrappedValue.kind == .task
        return VStack(alignment: .leading, spacing: 13) {
            heading(task ? "任务内容" : memoryScope == .project ? "项目记忆" : memoryScope == .agent ? "此 Agent 长期记忆" :
                    chat.group == nil ? "本会话记忆" : "本群记忆")
            TextEditor(text: entry.text).font(.system(size: 14)).scrollContentBackground(.hidden)
                .padding(8).frame(height: 128).background(Ink.field, in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(Ink.line))
                .focused($focused).accessibilityLabel("记录正文").onAppear { focused = true }
            if chat.group != nil && memoryScope == .conversation {
                Picker(task ? "负责人" : "可用范围", selection: entry.memberID) {
                    Text(task ? "未分配" : "群内共享").tag(String?.none)
                    ForEach(members) { member in Text(member.name).tag(Optional(member.id)) }
                }
            }
            if task {
                Picker("任务进度", selection: entry.status) {
                    ForEach(TeamEntry.Status.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }.pickerStyle(.segmented)
            } else if memoryScope == .conversation && entry.wrappedValue.memberID != nil {
                hint("只有指定成员的提示中会加入这条记忆。成员在群里发表的回答对全群可见。")
            }
            HStack {
                hint("\(entry.wrappedValue.text.count) / 1200")
                Spacer()
                Button(task ? "保存任务" : "保存记忆") {
                    var item = entry.wrappedValue
                    item.text = item.text.trimmingCharacters(in: .whitespacesAndNewlines)
                    if memoryScope == .agent && !task { store.saveAgentMemory(item, for: chat) }
                    else { store.saveEntry(item, project: memoryScope == .project && !task) }
                    editing = false; notice = ""; search = ""
                }.buttonStyle(.borderedProminent).keyboardShortcut("s", modifiers: .command)
                    .disabled(entry.wrappedValue.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || entry.wrappedValue.text.count > 1200)
            }
        }
    }

    private func locate(_ id: UUID) { dismiss(); jump(id) }

    @ViewBuilder private var decisions: some View {
        let rows = chat.decisions.filter { match($0.text) }
        TextField("搜索主持人总结和固定结论", text: $search).textFieldStyle(.roundedBorder)
        if rows.isEmpty { empty("暂无匹配的结论", "群内总结和固定的消息会按时间自动收录。", icon: "text.alignleft") }
        ForEach(rows) { reply in
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    heading(reply.id == chat.pinnedReplyID ? "已固定 · " + reply.member.name : reply.member.name + "的总结")
                    Spacer()
                    Button("定位原文") { locate(reply.id) }.buttonStyle(.link)
                    Button("存入记忆") {
                        tab = .memory
                        draft = TeamEntry(text: String(reply.text.prefix(1200)), sourceID: reply.id)
                        editing = true
                    }.buttonStyle(.link)
                }
                Text(verbatim: reply.text).font(.system(size: 13)).lineSpacing(3).textSelection(.enabled)
            }
            Divider()
        }
    }

    @ViewBuilder private var context: some View {
        heading("下一轮携带的内容")
        Picker("最近对话", selection: edit(\.historyCount)) {
            ForEach([0, 2, 4, 8, 16, 32], id: \.self) { count in Text(count == 0 ? "不带历史对话" : "最近 \(count) 轮").tag(count) }
        }
        HStack {
            hint("携带最近 \(chat.modelTurns.count) 轮原文，超长文本会截短。")
            Spacer()
            Button(book.cutAfter == nil ? "从下轮开始新话题" : "恢复之前的上下文") {
                store.editBook { $0.cutAfter = book.cutAfter == nil ? chat.turns.last?.id : nil }
            }.buttonStyle(.link).disabled(chat.turns.isEmpty || store.busyHere)
        }
        if let anchor = chat.activeCompaction {
            heading("已压缩 \(anchor.count) 轮上下文")
            hint("本机摘录的摘要将随最近对话一起发送。所有原始消息仍保留在会话中。")
            Text(verbatim: anchor.summary).font(.callout).lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
            Button("定位压缩位置") { jump(anchor.throughTurnID) }.buttonStyle(.link)
        }
        Divider()
        Toggle("使用已保存的记忆", isOn: edit(\.enabled)).toggleStyle(.switch)
        Toggle("带入未完成任务", isOn: edit(\.includeTasks)).disabled(!book.enabled)
        if let group = chat.group {
            Toggle("参考最近 3 条结论", isOn: edit(\.useDecisions)).disabled(!book.enabled)
            Divider()
            heading("允许使用项目记忆的成员")
            hint(chat.workspace)
            ForEach(group.members) { m in
                Toggle(m.name, isOn: Binding(get: { book.projectPath == chat.projectKey && book.grants.contains(m.id) }, set: { grant in
                    let path = chat.projectKey
                    store.editBook {
                        if $0.projectPath != path { $0.grants = []; $0.projectPath = path }
                        $0.grants.removeAll { $0 == m.id }
                        if grant { $0.grants.append(m.id) }
                    }
                })).disabled(!book.enabled)
            }
        }
        hint("关闭记忆不会删除记录。开始新话题会隔开之前的对话和结论，已启用的记忆与任务仍可使用。")
    }

    private func option(_ label: String, _ key: WritableKeyPath<TeamRules,Int>, _ values: [Int], unit: String) -> some View {
        Picker(label, selection: rule(key)) {
            ForEach(values, id: \.self) { n in
                Text(n == 0 ? (key == \.maxRepairs ? "不返工" : "不限") : "\(n) \(unit)").tag(n)
            }
        }
    }

    @ViewBuilder private var settings: some View {
        if store.busyHere { hint("本轮结束后可以调整协作方式。") }
        VStack(alignment: .leading, spacing: 12) {
            let memberBusy = store.runningGroupContact(chat.id)
            Toggle("仅本机协作", isOn: rule(\.localOnly)).toggleStyle(.switch).disabled(memberBusy)
            hint(memberBusy ? "群成员的私聊任务结束后，可以切换仅本机协作。" :
                 "开启后，群聊、编队会诊和群内专属成员的私聊只用本机模型。保留成员原有的云端选择。")
            Picker("并行分析", selection: rule(\.parallelism)) {
                Text("依次处理").tag(1)
                ForEach(2...4, id: \.self) { Text("最多 \($0) 位同时处理").tag($0) }
            }
            hint("独立作答、辩论或团队自治时生效。团队自治可让一项 actor 写任务与其他成员的只读任务同时执行。")
            option("最多返工", \.maxRepairs, [0, 1, 2], unit: "轮")
            if chat.group?.mode == .team {
                Divider()
                heading("团队自治上限")
                Toggle("开局并行脑暴", isOn: rule(\.kickoff)).toggleStyle(.switch)
                Toggle("收敛后互评一轮", isOn: rule(\.peerReview)).toggleStyle(.switch)
                option("最多任务", \.maxTasks, Array(1...12), unit: "项")
                option("最多协作轮数", \.maxTeamRounds, Array(1...10), unit: "轮")
                option("最多同步咨询", \.maxConsults, Array(0...10), unit: "次")
                option("实时提问等待", \.askTimeout, [15, 30, 60, 90, 120, 180, 300], unit: "秒")
                hint("脑暴、问答和互评只是协作数据；写入仍只允许当前消息授权的工作区执行人。")
            }
            Divider()
            heading("每次讨论的上限")
            option("模型调用", \.maxCalls, [0, 1, 3, 5, 8, 12, 20, 40], unit: "次")
            option("总 Token", \.maxTokens, [0, 2000, 4000, 8000, 16000, 32000, 64000, 128000], unit: "Token")
            option("讨论时间", \.seconds, [0, 30, 60, 120, 300, 600, 1800], unit: "秒")
            hint("时间包含等待确认和暂停。按模型返回的用量检查 Token 上限，已发出的请求可能超出。达到上限后不再启动下一步。")
        }.disabled(store.busyHere)
        if let turn = chat.turns.last, let usage = turn.usage {
            Divider()
            heading("最近一轮 · \(usage.calls) 次调用")
            ForEach(members) { m in
                if let u = turn.memberUsage?[m.id] {
                    HStack {
                        MemberAvatar(member: m, size: 23)
                        Text(m.name)
                        Spacer()
                        hint("\(u.calls) 次 · " + (u.reported > 0 ? "\(u.total) Token" : "未报告用量"))
                    }
                }
            }
            hint("已报告 \(usage.reported) / \(usage.calls) 次，共 \(usage.total) Token。")
        }
        Divider()
        templates
    }

    @ViewBuilder private var templates: some View {
        heading("团队模板")
        hint("保存当前成员、角色、模型、提示词和协作设置。新群不复制聊天与记忆，工作区工具默认关闭。")
        HStack {
            TextField("模板名称", text: $templateName).textFieldStyle(.roundedBorder).accessibilityLabel("模板名称")
            Button("保存为模板") {
                guard let group = chat.group else { return }
                let name = templateName.trimmingCharacters(in: .whitespacesAndNewlines)
                store.storeTemplate(TeamTemplate(name: name, group: group))
                templateName = ""; notice = "已保存，可在「新建群聊」中选择"
            }.disabled(templateName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || templateName.count > 40 ||
                       store.templates.contains { $0.name == templateName.trimmingCharacters(in: .whitespacesAndNewlines) })
        }
        ForEach(store.templates) { item in
            HStack {
                Text(item.name)
                Spacer()
                hint("\(item.group.members.count) 位成员")
                Button("用此模板建群") {
                    dismiss()
                    DispatchQueue.main.async { store.groupEditor = GroupEditorRequest(chatID: nil, group: item.instantiate()) }
                }.buttonStyle(.link)
                Button { removeTemplate = item } label: { Image(systemName: "trash") }
                    .buttonStyle(.plain).accessibilityLabel("删除模板")
            }
        }
    }
}
