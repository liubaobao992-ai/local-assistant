import AppKit
import SwiftUI

struct RoutineMenu: View {
    @ObservedObject var store: Workspace
    var reveal: () -> Void
    var body: some View {
        let pending = store.outstandingRoutines.sorted { lhs, rhs in
            if lhs.1.requiresDecision != rhs.1.requiresDecision { return lhs.1.requiresDecision }
            return (lhs.1.lastDate ?? .distantFuture) > (rhs.1.lastDate ?? .distantFuture)
        }
        Button {
            reveal()
            store.openInspector(tab:.tasks)
        } label: {
            HStack {
                Text("任务与自动化")
                Spacer()
                if !pending.isEmpty {
                    Text("\(pending.count) 条动态").font(.caption).foregroundStyle(Ink.secondary)
                }
            }.contentShape(Rectangle())
        }
        if !pending.isEmpty {
            ScrollView {
                VStack(alignment: .leading,spacing:8) {
                    ForEach(pending,id:\.1.id) { chatID, rule in
                        Button { reveal(); store.showRoutine(rule,chatID:chatID) } label: {
                            Label {
                                VStack(alignment:.leading,spacing:2) {
                                    Text(rule.title).lineLimit(1)
                                    Text(rule.note).lineLimit(2).font(.caption).foregroundStyle(Ink.secondary)
                                }.frame(maxWidth:.infinity,alignment:.leading)
                            } icon: {
                                Image(systemName:rule.requiresDecision ? "exclamationmark.circle" : "checkmark.circle")
                                    .foregroundStyle(rule.requiresDecision ? Ink.caution : Ink.secondary)
                            }.contentShape(Rectangle())
                        }
                    }
                }
            }.frame(height:min(148,CGFloat(pending.count)*51))
        }
    }
}

struct RoutinePanel: View {
    @ObservedObject var store: Workspace
    let query:String
    let jump:(UUID) -> Void
    var body: some View {
        let chat = store.chat
        let all = chat.routines ?? []
        let list = all.filter { query.isEmpty || $0.title.localizedCaseInsensitiveContains(query) || $0.prompt.localizedCaseInsensitiveContains(query) }
        VStack(alignment:.leading, spacing:12) {
            HStack(spacing:5) {
                Label("自动化",systemImage:"clock.arrow.circlepath").font(.system(size:14, weight:.semibold))
                Spacer()
                Button { store.editRoutine() } label: { Label("新建自动化",systemImage:"plus") }
                    .disabled(chat.isArchivedDirect).help("复用指令或配置本机执行条件")
            }
            if list.isEmpty {
                Text(all.isEmpty ? "把一次提问存成模板，或在指定时间、有新文件时自动处理。" : "没有匹配的自动化")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
            }
            ForEach(list) { rule in
                RoutineRow(store:store, chatID:chat.id, rule:rule, jump:jump)
            }
        }
    }
}

private struct RoutineRow: View {
    @ObservedObject var store:Workspace
    var chatID:UUID
    let rule:DesktopRoutine
    var jump:(UUID)->Void
    @State private var expanded = false
    @State private var removing = false
    @State private var retrying = false
    @State private var checking = false
    private var manual:Bool { rule.trigger == .manual }
    private var records:[Turn] { store.chat.turns.filter{ $0.routineID == rule.id }.reversed() }
    var body: some View {
        VStack(alignment:.leading,spacing:7) {
            HStack(spacing:6) {
                Button { expanded.toggle() } label: {
                    HStack(spacing:6) {
                        Image(systemName:expanded ? "chevron.down" : "chevron.right").font(.caption).frame(width:10)
                        Text(verbatim:rule.title).lineLimit(2).fontWeight(.medium).multilineTextAlignment(.leading)
                        if rule.unread { Circle().fill(Ink.text).frame(width:5,height:5) }
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain).help("查看指令和执行记录")
                Spacer(minLength:0)
                if !manual { Text(rule.state.rawValue).font(.caption).foregroundStyle(rule.requiresDecision ? Ink.caution : Ink.secondary) }
                Menu {
                    Button("编辑自动化…") { store.editRoutine(existing:rule) }.disabled(!rule.canEdit || store.chat.isArchivedDirect)
                    if !manual && !rule.requiresDecision {
                        Button(rule.state == .paused ? "恢复自动化" : "暂停自动化") {
                            var value = rule
                            if rule.state == .paused {
                                value.state = .ready
                                value.next = value.nextTime(after:Date())
                                value.note = "已恢复"
                            } else { value.state = .paused; value.note = "已暂停，恢复后按新时间执行" }
                            store.storeRoutine(value,for:chatID)
                        }.disabled(rule.state == .running || checking)
                    }
                    if rule.unread && !rule.requiresDecision {
                        Button("标记已读") { markRead() }
                    }
                    Button("删除自动化…",role:.destructive) { removing = true }.disabled(rule.state == .running || checking)
                } label: { Image(systemName:"ellipsis") }.menuStyle(.borderlessButton).fixedSize()
                    .accessibilityLabel("更多自动化操作")
            }
            Text(rule.schedule).font(.callout).foregroundStyle(Ink.secondary)
            if rule.state == .ready, let next = rule.next {
                Text("下次 \(next.formatted(date:.abbreviated,time:.shortened))").font(.caption).foregroundStyle(Ink.secondary)
            }
            if !manual, !rule.note.isEmpty {
                Text(rule.note).font(.callout).foregroundStyle(rule.requiresDecision ? Ink.caution : Ink.secondary)
                    .fixedSize(horizontal:false,vertical:true)
            }
            HStack(spacing:10) {
                if manual {
                    Button("放入输入框") {
                        _ = store.stageWork(rule.prompt,files:[],goal:rule.goal)
                    }.disabled(store.chat.isArchivedDirect)
                } else if rule.requiresDecision {
                    Button(rule.state == .missed ? "补跑一次" : "核实后重试…") {
                        if rule.state == .missed { acknowledge(true) } else { retrying = true }
                    }
                    Button("跳过本次") { acknowledge(false) }
                } else if rule.state == .running {
                    Button("停止本次") { store.stop(chatID:chatID) }
                } else if rule.state != .paused {
                    Button(checking ? "正在检查" : rule.trigger == .folder ? "检查新文件" : "立即执行") {
                        launch()
                    }.disabled(checking)
                }
                if let last = records.first {
                    Button("查看记录") { show(last) }.buttonStyle(.link)
                }
            }.controlSize(.small)
            if expanded {
                Text(verbatim:rule.prompt).textSelection(.enabled).fixedSize(horizontal:false,vertical:true)
                if let folder = rule.folder { Text(verbatim:folder).lineLimit(2).truncationMode(.middle).textSelection(.enabled) }
                ForEach(records.prefix(10)) { turn in
                    Button { show(turn) } label: {
                        HStack {
                            Image(systemName:turn.requiresAttention ? "exclamationmark.circle" : turn.state == .complete ? "checkmark.circle" : "clock")
                            Text(turn.startedAt?.formatted(date:.abbreviated,time:.shortened) ?? "执行记录")
                            Spacer()
                            Text(turn.state == .working ? "运行中" : "\(turn.resultFiles.count) 个文件")
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            }
        }.font(.system(size:13)).padding(11).background(Ink.field,in:RoundedRectangle(cornerRadius:10))
        .alert("删除自动化「\(rule.title)」？",isPresented:$removing) {
            Button("取消",role:.cancel){}
            Button("删除",role:.destructive) { store.storeRoutine(rule,for:chatID,remove:true) }
        } message: { Text("停止后续触发，已生成的文件和会话记录会保留。") }
        .alert("确认已核对上次的操作和文件？", isPresented:$retrying) {
            Button("取消",role:.cancel){}
            Button("重新执行一次") { acknowledge(true) }
        } message: { Text("会重新扫描指定目录，按当前内容另存新成果。已有输出不会被覆盖。") }
    }
    private func markRead() {
        if var current = store.routine(rule.id,in:chatID), current.unread {
            current.unread = false
            store.storeRoutine(current,for:chatID)
        }
    }
    private func show(_ turn:Turn) {
        markRead()
        if turn.hasResults { store.inspectResults(turn.id) }
        jump(turn.id)
    }
    private func acknowledge(_ retry:Bool) {
        guard rule == store.routine(rule.id,in:chatID) else { return }
        var updated = rule
        updated.acknowledge(retry:retry,now:Date())
        if store.storeRoutine(updated,for:chatID), retry { launch() }
    }
    private func launch() {
        checking = true
        Task { await store.routineRunner.run(rule.id,in:chatID,manual:true); checking = false }
    }
}

struct RoutineEditor: View {
    @ObservedObject var store:Workspace
    let request:RoutineEditorRequest
    @Environment(\.dismiss) private var dismiss
    @State private var rule:DesktopRoutine
    @State private var goal:DeliveryGoal
    @State private var time:Date
    @State private var notice = ""
    @State private var saving = false
    @State private var isGoalVisible:Bool
    init(store:Workspace,request:RoutineEditorRequest) {
        self.store = store
        self.request = request
        _rule = State(initialValue:request.value)
        _goal = State(initialValue:request.value.goal ?? DeliveryGoal())
        _isGoalVisible = State(initialValue:request.value.goal != nil)
        let components = DateComponents(hour:request.value.hour,minute:request.value.minute)
        _time = State(initialValue:Calendar.current.date(from:components) ?? Date())
    }
    private var chat:Chat? { store.chats.first { $0.id == request.chatID } }
    private var manual:Bool { rule.trigger == .manual }
    private var previous:DesktopRoutine? { store.routine(rule.id,in:request.chatID) }
    private var hint:String? {
        if rule.title.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || rule.prompt.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty {
            return "请填写任务名称和执行指令"
        }
        if rule.title.count>96 || rule.prompt.utf8.count>24000 {return "名称最多 96 字，指令最多 24 KB"}
        if goal.format == .quotes && !goal.days.isEmpty && !(0...36500).contains(Int(goal.days) ?? -1) { return "到货天数应为 0 到 36500 之间的整数" }
        if manual {return nil}
        if let chat,store.hasCloudMember(chat) {return "自动运行需要使用本机模型"}
        if (rule.trigger == .folder || goal.format.localTable) && rule.folder == nil {return "请先选择资料文件夹"}
        if goal.format != .auto && !rule.allowNewFiles {return "交付文件需要允许新建成果"}
        if rule.allowNewFiles,let chat,chat.group?.workspaceTools == false {return "请先打开群聊的工作区工具"}
        return nil
    }
    var body: some View {
        VStack(alignment:.leading,spacing:0) {
            HStack {
                Text(previous == nil ? "新建自动化" : "编辑自动化").font(.system(size:17,weight:.semibold))
                Spacer()
                if let chat { Text(store.displayTitle(for:chat)).lineLimit(1).foregroundStyle(Ink.secondary) }
            }.padding(.horizontal,22).padding(.vertical,16)
            Divider()
            ScrollView {
                VStack(alignment:.leading,spacing:16) {
                    VStack(alignment:.leading,spacing:6) {
                        Text("任务名称").fontWeight(.medium)
                        TextField("例如 每周报价汇总",text:$rule.title).font(.system(size:14,weight:.medium))
                            .accessibilityLabel("任务名称")
                    }
                    VStack(alignment:.leading,spacing:6) {
                        Text("执行指令").fontWeight(.medium)
                        TextEditor(text:$rule.prompt).font(.system(size:13.5))
                            .scrollContentBackground(.hidden).padding(7).background(Ink.field,in:RoundedRectangle(cornerRadius:8))
                            .frame(height:85)
                            .overlay(RoundedRectangle(cornerRadius:8).stroke(Ink.line)).accessibilityLabel("执行指令")
                        tip("只保存指令和交付要求。不会复制这次的附件、聊天历史或选区。")
                    }
                    trigger
                    if !manual { scope }
                    Divider()
                    DisclosureGroup("交付要求",isExpanded:$isGoalVisible) { goals.padding(.top,9) }
                }.padding(.horizontal,22).padding(.vertical,18)
            }.disabled(saving)
            Divider()
            HStack(spacing:12) {
                if let hint {
                    Text(hint).font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
                } else if !notice.isEmpty {
                    Text(notice).font(.callout).foregroundStyle(Ink.caution).fixedSize(horizontal:false,vertical:true)
                } else {
                    Text(manual ? "使用模板时可以先修改再发送" : "本地助手运行时生效，退出后停止").font(.callout).foregroundStyle(Ink.secondary)
                }
                Spacer()
                Button("取消") { dismiss() }.keyboardShortcut(.cancelAction).disabled(saving)
                Button(saving ? "保存中…" : manual ? "保存模板" : "保存并启用") { commit() }
                    .keyboardShortcut(.defaultAction).disabled(saving || hint != nil)
            }.padding(.horizontal,22).padding(.vertical,15)
        }.frame(width:530,height:min(isGoalVisible ? 684 : manual ? 497 : 608,(NSScreen.main?.visibleFrame.height ?? 800)-98))
            .onChange(of:rule) { _,_ in if !saving { notice = "" } }
            .onChange(of:goal) { _,_ in if !saving { notice = "" } }
            .background(Ink.page).preferredColorScheme(.dark).textFieldStyle(.roundedBorder).interactiveDismissDisabled(saving)
    }

    private var trigger:some View {
        VStack(alignment:.leading,spacing:10) {
            Text("触发方式").fontWeight(.medium)
            Picker("触发方式",selection:$rule.trigger) {
                ForEach(DesktopRoutine.Trigger.allCases) { Text($0.rawValue).tag($0) }
            }.pickerStyle(.segmented).labelsHidden()
            if manual { tip("从任务区放入输入框，准备好后再发送。") }
            if rule.trigger == .daily || rule.trigger == .weekly {
                HStack {
                    if rule.trigger == .weekly {
                        Picker("每周",selection:$rule.weekday) {
                            ForEach(1...7,id:\.self) { index in Text(["周日","周一","周二","周三","周四","周五","周六"][index-1]).tag(index) }
                        }.frame(width:155)
                    }
                    DatePicker("执行时间",selection:$time,displayedComponents:.hourAndMinute)
                }
            }
            if rule.trigger == .interval {
                Stepper("每 \(rule.interval) 分钟", value:$rule.interval,in:1...10080).fixedSize()
                TextField("间隔分钟数",value:$rule.interval,format:.number.grouping(.never)).frame(width:88)
            }
        }
    }

    private var scope:some View {
        VStack(alignment:.leading,spacing:10) {
            HStack {
                Text(rule.trigger == .folder ? "监听文件夹" : goal.format.localTable ? "新文件来源" : "新文件来源（可选）").fontWeight(.medium)
                Spacer()
                if rule.folder != nil && rule.trigger != .folder { Button("移除") { rule.folder = nil } }
                Button(rule.folder == nil ? "选择文件夹…" : "更换…") { chooseFolder() }
            }
            if let path = rule.folder {
                Text(verbatim:path).lineLimit(2).truncationMode(.middle).textSelection(.enabled)
                if previous?.folder != path || previous?.folderID != DesktopRoutine.folderIdentity(path) {
                    Toggle("首次运行也处理现有文件",isOn:$rule.includeExisting)
                }
                tip("只读取此目录第一层支持的文件。按内容去重，每次最多 16 份。")
            }
            Toggle("允许读取此会话的工作目录和已绑定资料库",isOn:$rule.allowWorkspace)
            Toggle("允许在“自动化成果”中新建文件",isOn:$rule.allowNewFiles)
            if rule.allowNewFiles || rule.allowWorkspace, let current = chat {
                Text(verbatim:current.projectKey).lineLimit(2).truncationMode(.middle).foregroundStyle(Ink.secondary).textSelection(.enabled)
            }
            tip("限本机模型。禁用网页、命令、Mac 操作、扩展和消息发送，已有文件不会被覆盖。")
        }
    }
    private var goals: some View {
        VStack(alignment:.leading,spacing:10) {
            TextField("目标",text:$goal.requirement)
            TextField("验收要求",text:$goal.criteria,axis:.vertical).lineLimit(1...3)
            if let group = chat?.group, [.smart, .roundtable].contains(group.mode) {
                Picker("负责人", selection:$goal.owner) {
                    Text("智能分工").tag("")
                    ForEach(group.members) { Text($0.name).tag($0.id) }
                }
            }
            Picker("交付方式",selection:$goal.format) {
                ForEach(DeliveryGoal.Format.allCases,id:\.self) { Text($0.rawValue).tag($0) }
            }
            if goal.format == .quotes {
                HStack {
                    Toggle("明确含税",isOn:$goal.taxIncluded)
                    Spacer()
                    Text("到货不超过")
                    TextField("不限",text:$goal.days).frame(width:65)
                    Text("天")
                }
            }
            if manual && goal.format != .auto { TextField("工作目录下的输出子目录",text:$goal.folder) }
        }
    }
    private func tip(_ text:String) -> some View {
        Text(text).font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
    }
    private func chooseFolder() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true; panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.prompt = "允许读取此文件夹"
        if panel.runModal() == .OK, let url = panel.url {
            rule.folder = url.standardizedFileURL.resolvingSymlinksInPath().path
            rule.includeExisting = false
        }
    }
    private func commit() {
        notice = ""
        saving = true
        rule.hour = Calendar.current.component(.hour,from:time)
        rule.minute = Calendar.current.component(.minute,from:time)
        if !manual { goal.folder = "" }
        rule.goal = goal == DeliveryGoal() ? nil : goal
        Task {
            defer { saving = false }
            do {
                try await store.routineRunner.configure(rule,for:request.chatID)
                dismiss()
            } catch { notice = error.localizedDescription }
        }
    }
}
