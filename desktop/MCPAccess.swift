import SwiftUI

extension ExtensionEntry {
    var mode: String { audience ?? (protected == true ? "bound" : "all") }
    var accessCaption: String {
        switch mode {
        case "bound": return "仅原执行人"
        case "selected": return (agentKeys ?? []).isEmpty ? "未授权任何 Agent" : "已指定 \(agentKeys?.count ?? 0) 位 Agent"
        default: return "所有 Agent"
        }
    }
    func permits(_ id: String) -> Bool {
        mode == "all" || ((mode == "selected" || mode == "bound") && agentKeys?.contains(id) == true)
    }
    func availability(for peer: PrivateRecipient, settings: AgentSettings?, groupEnabled: Bool = true) -> String? {
        if issue != nil { return "连接异常，请重新拉取工具" }
        if !parentEnabled { return "所属插件已停用" }
        if !active { return checked == nil ? "尚未拉取工具" : "连接未启用" }
        if tools.isEmpty { return "服务没有提供工具" }
        if !permits(peer.remoteID) { return "不在此服务的使用范围内" }
        if settings?.tools == .off { return "此成员已关闭工作区工具" }
        if settings?.tools == .readOnly { return "此成员只能读取文件" }
        if settings?.capabilities?.disabledMCP.contains(id) == true { return "此成员已单独停用" }
        if !groupEnabled && protected != true { return "来源群已关闭工具，私聊仍可用" }
        return nil
    }
}

struct MCPDetail: View {
    @ObservedObject var app: Workspace
    @ObservedObject var manager: ExtensionStore
    let entry: ExtensionEntry
    let edit: (() -> Void)?
    @State private var editing = false
    @State private var search = ""
    @State private var report = ""
    @State private var expanded = false

    private var assigned: [PrivateRecipient] {
        app.agentDirectory.filter { entry.permits($0.remoteID) }
    }

    private var eligible: [PrivateRecipient] {
        assigned.filter { entry.availability(for:$0,settings:app.settings(for:$0.id)) == nil &&
                          app.mcpWorkspace(entry.id,for:$0) != nil }
    }

    private var filtered: [String] {
        entry.tools.filter { search.isEmpty || $0.localizedCaseInsensitiveContains(search) ||
            entry.toolSummaries?[$0]?.localizedCaseInsensitiveContains(search) == true }
    }

    var body: some View {
        VStack(alignment:.leading,spacing:13) {
            HStack(spacing:10) {
                Button { pull() } label: {
                    Label(manager.busy && manager.operation == "refresh" ? "正在拉取…" : "拉取工具",
                          systemImage:"arrow.triangle.2.circlepath")
                }.disabled(manager.busy || !entry.parentEnabled || entry.problem != nil)
                    .accessibilityLabel("拉取工具").help("测试连接并同步工具目录，不调用业务工具")
                if let edit { Button("编辑连接…",action:edit).disabled(manager.busy) }
                if manager.busy { ProgressView().controlSize(.small) }
            }
            if !report.isEmpty {
                Text(report).font(.callout).textSelection(.enabled)
            }
            if let stamp = entry.lastSuccess ?? (entry.error == nil ? entry.checked : nil) {
                Text("上次成功拉取 " + Date(timeIntervalSince1970:stamp).formatted(date:.abbreviated,time:.standard))
                    .font(.caption).foregroundStyle(Ink.secondary)
            } else {
                Text("拉取时只读取服务的工具目录。启用后，获准的成员才可申请调用。")
                    .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
            }
            Divider()
            HStack {
                VStack(alignment:.leading,spacing:5) {
                    Text("使用范围").font(.headline)
                    Text(entry.accessCaption).font(.callout).foregroundStyle(Ink.secondary)
                }
                Spacer()
                Button("设置使用范围…") { editing = true }
                    .disabled(manager.busy).accessibilityLabel("设置使用范围")
            }
            if entry.mode != "all", !assigned.isEmpty {
                Text(verbatim:assigned.map(\.name).joined(separator:"、")).font(.callout).lineLimit(3)
            }
            if entry.protected == true {
                Label("仅在受保护会话使用。新增成员只能逐次确认只读查询，内容不会写进普通聊天。",systemImage:"lock")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
                if !eligible.isEmpty {
                    Menu {
                        ForEach(eligible) { peer in
                            Button(peer.name + " · " + app.agentCaption(peer)) {
                                app.openProtectedMCP(entry.id,agent:peer)
                            }
                        }
                    } label: { Label("打开受保护私聊",systemImage:"lock.bubble") }.fixedSize()
                } else if entry.active {
                    Text("当前没有可用入口。请检查成员授权、工作区绑定与个人工具开关。")
                        .font(.caption).foregroundStyle(Ink.caution).fixedSize(horizontal:false,vertical:true)
                }
            } else {
                Text("已关闭的个人工具开关、群聊限制和操作审批仍然生效。")
                    .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
            }
            if !entry.tools.isEmpty {
                Divider()
                DisclosureGroup(isExpanded:$expanded) {
                    catalog
                } label: {
                    Text(entry.error == nil ? "工具目录 · \(entry.tools.count) 项" : "上次目录 · \(entry.tools.count) 项，暂不可用")
                        .font(.callout.weight(.medium))
                }
            }
        }
        .sheet(isPresented:$editing) {
            MCPAccessSheet(app:app,manager:manager,entry:entry) {
                editing = false
            }
        }
    }

    private var catalog: some View {
        VStack(alignment:.leading,spacing:8) {
            if entry.tools.count > 4 {
                TextField("搜索工具名称或说明",text:$search)
                    .textFieldStyle(.roundedBorder).accessibilityLabel("搜索工具名称或说明")
            }
            if filtered.isEmpty { Text("没有匹配的工具").foregroundStyle(Ink.secondary) }
            ForEach(filtered,id:\.self) { name in
                VStack(alignment:.leading,spacing:3) {
                    Text(verbatim:name).font(.system(size:12,weight:.medium,design:.monospaced))
                        .textSelection(.enabled).fixedSize(horizontal:false,vertical:true)
                    if let detail = entry.toolSummaries?[name], !detail.isEmpty {
                        Text(verbatim:detail).font(.caption).foregroundStyle(Ink.secondary)
                            .lineLimit(3).help(detail).textSelection(.enabled)
                    }
                }.padding(.vertical,3).frame(maxWidth:.infinity,alignment:.leading)
            }
        }.padding(.top,8)
    }

    private func pull() {
        let old = Set(entry.tools)
        report = ""
        manager.run(["action":"refresh","id":entry.id]) { ok in
            guard ok, let updated = manager.entries.first(where: { $0.id == entry.id }),
                  updated.issue == nil else {
                report = "未能拉取。请检查服务地址或启动命令。"
                return
            }
            let names = Set(updated.tools)
            let added = names.subtracting(old).count, removed = old.subtracting(names).count
            report = "已拉取 \(names.count) 项工具" +
                (added == 0 && removed == 0 ? "，名称未变" : "，新增 \(added) 项，移除 \(removed) 项") +
                (updated.enabled ? "" : "。服务当前未启用")
            expanded = true
        }
    }
}

struct MCPAccessSheet: View {
    @ObservedObject var app:Workspace
    @ObservedObject var manager:ExtensionStore
    let entry:ExtensionEntry
    let close:()->Void
    @State private var mode:String
    @State private var selected:Set<String>
    @State private var query = ""
    @State private var problem = ""

    init(app:Workspace,manager:ExtensionStore,entry:ExtensionEntry,close:@escaping () -> Void) {
        self.app = app
        self.manager = manager
        self.entry = entry
        self.close = close
        _mode = State(initialValue:entry.mode)
        _selected = State(initialValue:Set(entry.agentKeys ?? []))
    }

    private var list: [PrivateRecipient] { app.agentDirectory }
    private var available: Set<String> { Set(list.map(\.remoteID)) }
    private var chosen: Set<String> { selected.intersection(available) }
    private var visible: [PrivateRecipient] {
        list.filter { peer in
            query.isEmpty || (peer.name + " " + app.agentCaption(peer) + " " + peer.role).localizedCaseInsensitiveContains(query)
        }
    }
    private func check(_ peer: PrivateRecipient) -> Binding<Bool> {
        Binding(get:{ selected.contains(peer.remoteID) },set:{ on in
            if on { selected.insert(peer.remoteID) } else { selected.remove(peer.remoteID) }
        })
    }
    private func apply() {
        let keys = mode == "selected" ? chosen.sorted() : [String]()
        manager.run(["action":"setAccess","id":entry.id,"audience":mode,"agents":keys]) { success in
            guard success, let updated = manager.entries.first(where:{$0.id == entry.id}),
                  updated.mode == mode, mode != "selected" || Set(updated.agentKeys ?? []) == Set(keys) else {
                problem = manager.error ?? "使用范围未保存，请刷新后重试。"
                return
            }
            close()
        }
    }

    var body: some View {
        VStack(alignment:.leading,spacing:14) {
            VStack(alignment:.leading,spacing:5) {
                Text("MCP 使用范围").font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
                Text(verbatim:entry.name).foregroundStyle(Ink.secondary).lineLimit(2)
            }
            Picker("使用范围",selection:$mode) {
                if entry.protected == true { Text("仅原执行人").tag("bound") }
                Text("所有 Agent").tag("all")
                Text("指定 Agent").tag("selected")
            }.pickerStyle(.segmented).labelsHidden().accessibilityLabel("使用范围")
            if mode == "selected" {
                HStack(spacing:12) {
                    TextField("搜索成员、部门或群聊",text:$query).textFieldStyle(.roundedBorder)
                    Text("已选 \(chosen.count) / \(list.count)").font(.caption).monospacedDigit()
                    Button("清空") { selected = [] }.disabled(selected.isEmpty)
                }
                ScrollView {
                    LazyVStack(alignment:.leading,spacing:3) {
                        if visible.isEmpty {
                            Text(query.isEmpty ? "请先添加 Agent" : "没有找到匹配的成员")
                                .foregroundStyle(Ink.secondary).padding(.vertical,22)
                        }
                        ForEach(app.departments + [""],id:\.self) { department in
                            let peers = visible.filter { app.department(of:$0).caseInsensitiveCompare(department) == .orderedSame }
                            if !peers.isEmpty { section(department,peers) }
                        }
                    }.padding(.horizontal,2)
                }.frame(minHeight:124,maxHeight:.infinity)
                Text("按部门勾选只包含当前名单。以后加入的成员需要单独授权。")
                    .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
                if chosen.isEmpty { Text("保存后，没有 Agent 可以使用这项服务。").font(.caption).foregroundStyle(Ink.caution) }
            } else {
                Text(mode == "all" ? "包括现有和以后新建的 Agent。成员单独关闭的工具和原有的审批要求仍然生效。" :
                     "仅使用原先绑定的执行人。其他成员之前获得的额外权限会收回。")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
            }
            if entry.protected == true {
                Label("该连接需要受保护会话。新增成员仅能逐次确认读取，不能代替原执行人写入。",systemImage:"lock")
                    .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
            }
            if !problem.isEmpty { Text(problem).font(.caption).foregroundStyle(Ink.caution).lineLimit(2) }
            HStack {
                Spacer()
                Button("取消",action:close).keyboardShortcut(.cancelAction)
                Button("保存范围",action:apply).keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
            }
        }
        .disabled(manager.busy).interactiveDismissDisabled(manager.busy)
        .padding(22).frame(width:456)
        .frame(height:mode == "selected" ? min(548,max(412,(NSApp.mainWindow?.frame.height ?? 650)-72)) : nil)
        .background(Ink.page).foregroundStyle(Ink.text).tint(Ink.accent)
    }

    private func section(_ department:String, _ peers:[PrivateRecipient]) -> some View {
        let ids = Set(peers.map(\.remoteID))
        let all = ids.isSubset(of:selected)
        let title = department.isEmpty ? "未分配部门" : department
        return VStack(alignment:.leading,spacing:3) {
            HStack {
                Text(verbatim:title).font(.callout.weight(.medium))
                Spacer()
                Button(all ? "取消全选" : "全选") {
                    if all { selected.subtract(ids) } else { selected.formUnion(ids) }
                }.font(.caption).buttonStyle(.link)
                 .accessibilityLabel((all ? "取消全选" : "全选") + title)
            }.padding(.vertical,4)
            ForEach(peers) { peer in
                Toggle(isOn:check(peer)) {
                    HStack(spacing:9) {
                        if let contact = peer.contact { MemberAvatar(member:contact.member,size:27) }
                        else { Image(systemName:"bubble.left.and.bubble.right.fill").frame(width:27,height:27) }
                        VStack(alignment:.leading,spacing:2) {
                            Text(verbatim:peer.name).lineLimit(1)
                            Text(verbatim:peer.source.isEmpty ? "默认助手" : peer.source)
                                .font(.caption).foregroundStyle(Ink.secondary).lineLimit(1)
                        }
                        Spacer()
                        if let settings = app.settings(for:peer.id),
                           settings.capabilities?.disabledMCP.contains(entry.id) == true || settings.tools != .inherit {
                            Text("个人设置已限制").font(.caption).foregroundStyle(Ink.caution)
                        }
                    }.contentShape(Rectangle()).padding(.vertical,3)
                }.toggleStyle(.checkbox).accessibilityLabel("授权 " + peer.name + " · " + app.agentCaption(peer))
            }
            Divider()
        }
    }
}
