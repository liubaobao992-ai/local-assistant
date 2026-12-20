import AppKit
import SwiftUI
import UniformTypeIdentifiers

enum ExtensionKind: String, CaseIterable, Codable, Identifiable {
    case rule, skill, plugin, mcp
    var id: Self { self }
    var title: String {
        switch self {
        case .rule: return "规则 Rules"
        case .skill: return "技能 Skills"
        case .plugin: return "插件 Plugins"
        case .mcp: return "MCP 服务"
        }
    }
    var shortTitle: String {
        switch self {
        case .rule: return "规则"
        case .skill: return "Skills"
        case .plugin: return "插件"
        case .mcp: return "MCP"
        }
    }
    var symbol: String {
        switch self {
        case .rule: return "doc.badge.gearshape"
        case .plugin: return "puzzlepiece.extension"
        case .skill: return "book.pages"
        case .mcp: return "point.3.connected.trianglepath.dotted"
        }
    }
    var caption: String {
        switch self {
        case .rule: return "自动发现 SOUL.md、AGENTS.md、GEMINI.md 和 .agents/rules 下的规则。同名规则优先使用工作区版本。"
        case .skill: return "自动发现工作区和全局技能。平时只加载摘要，输入 $技能名 或匹配任务时再读取正文。"
        case .plugin: return "将关联的 Skills 与 MCP 服务打包为统一单元，插件总开关控制包内全部组件。"
        case .mcp: return "连接服务、拉取工具，再选择哪些 Agent 可以使用。"
        }
    }
}

struct ConnectionFields: Decodable {
    var url: String?
    var command: String?
    var args: [String]?
    var cwd: String?
}

struct ExtensionEntry: Decodable, Identifiable {
    let id: String
    let kind: ExtensionKind
    let name, source: String
    let detail, parent, parentName, problem, error, transport, handle: String?
    let enabled, active, parentEnabled, editable, bundled: Bool
    let checked: Double?
    let tools, components: [String]
    let audience: String?
    let agentKeys, boundAgents: [String]?
    let protected: Bool?
    let toolSummaries: [String:String]?
    let lastSuccess: Double?
    let form: ConnectionFields?
    let hasToken: Bool?
    let scope: String?
    let priority: Int?
    let disclosure: String?
    let trigger: String?
    let autoDiscovered: Bool?
    let overriddenBy: String?
    let body: String?
    let globs: [String]?

    var issue: String? { problem ?? error }
    var effectiveScope: String { scope ?? (bundled ? "bundled" : "global") }
    var scopeLabel: String {
        switch effectiveScope {
        case "workspace": return "P1 工作区"
        case "bundled": return "P3 内置"
        default: return "P2 全局"
        }
    }
    var disclosureLabel: String {
        switch disclosure {
        case "always_on": return "常驻注入"
        case "frozen": return "会话快照"
        case "contextual": return "按需触发"
        case "glob": return "路径匹配"
        case "progressive": return "渐进披露"
        case "on_approval": return protected == true ? "受保护会话" : "逐次审批"
        case "bundle": return "组合包"
        default: return kind == .skill ? "渐进披露" : "标准加载"
        }
    }
    var statusSymbol: String {
        if issue != nil { return "exclamationmark.circle" }
        if !parentEnabled { return "pause.circle" }
        if active { return "checkmark.circle.fill" }
        return kind == .mcp && checked == nil ? "questionmark.circle" : "minus.circle"
    }
    var statusColor: Color {
        if issue != nil { return Ink.caution }
        if active { return Ink.success }
        return Ink.secondary
    }

    var status: String {
        if problem != nil { return "来源异常" }
        if !parentEnabled { return "所属插件已停用" }
        if error != nil { return "连接失败" }
        if let overriddenBy {
            return (active ? "已启用" : "已停用") + " · 同名已被\(overriddenBy == "workspace" ? "工作区" : "上级")覆盖"
        }
        if kind == .mcp {
            if checked != nil {
                if tools.isEmpty { return "已连接 · 服务未返回工具" }
                return active ? "已启用 · \(tools.count) 项工具" : "已拉取 \(tools.count) 项 · 未启用"
            }
            return enabled ? "需要重新验证" : "待验证"
        }
        return active ? "已启用" : "已停用"
    }
}

@MainActor final class ExtensionStore: ObservableObject {
    @Published var entries = [ExtensionEntry]()
    @Published var busy = false
    @Published var error: String?
    @Published var workingID: String?
    @Published var operation = ""
    var workspace: String?
    weak var app: Workspace?
    private var worker: Engine?
    private let connectionsOnly: Bool

    init(connectionsOnly: Bool = false) {
        self.connectionsOnly = connectionsOnly
    }

    func request(_ fields: [String:Any]) -> [String:Any] {
        var payload = fields.merging(["op": "extensions"]) { _, new in new }
        if connectionsOnly {
            payload.removeValue(forKey:"workspace")
            payload["connectionsOnly"] = true
        } else if let workspace, !workspace.isEmpty, payload["workspace"] == nil {
            payload["workspace"] = workspace
        }
        return payload
    }

    func run(_ fields: [String: Any], completion: ((Bool) -> Void)? = nil) {
        guard !busy else {
            completion?(false)
            return
        }
        let engine = app?.featureEngine() ?? Engine()
        worker = engine
        busy = true
        error = nil
        workingID = fields["id"] as? String
        operation = fields["action"] as? String ?? "list"
        let payload = request(fields)
        var received = false
        var success = false
        do {
            try engine.start(request: payload, event: { [weak self] e in
                guard let self else { return }
                if e.kind == "extensions", let records = e.entries {
                    self.entries = records
                    received = true
                    success = true
                } else if e.kind == "error" {
                    self.error = e.text ?? "定制操作失败"
                    received = true
                } else if e.kind == "stopped" { received = true }
            }, ended: { [weak self] _ in
                guard let self else { return }
                if !received { self.error = "定制管理进程已中断，请刷新后重试。" }
                self.finish()
                completion?(success)
            })
        } catch {
            self.error = error.localizedDescription
            finish()
            completion?(false)
        }
    }

    func cancel() { worker?.cancel() }
    private func finish() { worker = nil; busy = false; workingID = nil }
}

private struct ConnectionDraft: Identifiable {
    let id = UUID()
    var entryID: String?
    var name = ""
    var http = false
    var url = ""
    var command = ""
    var cwd = ""
    var args = ""
    var token = ""
    var hadToken = false
    var clearToken = false
    init(_ record: ExtensionEntry? = nil) {
        guard let record else { return }
        entryID = record.id
        name = record.name
        http = record.form?.url != nil
        url = record.form?.url ?? ""
        command = record.form?.command ?? ""
        cwd = record.form?.cwd ?? ""
        args = record.form?.args?.joined(separator: "\n") ?? ""
        hadToken = record.hasToken == true
    }

    var valid: Bool {
        let input = http ? url : command
        return !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
               !input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
    var request: [String: Any] {
        let arguments = args.components(separatedBy: .newlines)
        var fields: [String: Any] = ["action": entryID == nil ? "add" : "edit", "name": name,
                                     "form": http ? ["url": url.trimmingCharacters(in: .whitespacesAndNewlines)] as [String: Any] :
                                     ["command": command.trimmingCharacters(in: .whitespacesAndNewlines),
                                      "cwd":cwd.trimmingCharacters(in:.whitespacesAndNewlines),
                                      "args": args.isEmpty ? [] : arguments]]
        if let entryID { fields["id"] = entryID }
        if http && !token.isEmpty { fields["token"] = token }
        if clearToken { fields["clearToken"] = true }
        return fields
    }
}

private struct RuleCreateDraft: Identifiable {
    let id = UUID()
    var scope = "workspace"
    var file = "AGENTS.md"
    var customSlug = "coding-style.md"
    var useCustom = false
    var trigger = "always_on"
    var summary = ""
    var globs = ""
    var body = "# 项目工程规范\n\n- 修改已有代码前先阅读上下文与现有测试。\n- 保持函数职责单一，避免引入未请求的重构。"
}

private struct SourceDraft: Identifiable {
    let id = UUID()
    let kind: ExtensionKind
}

struct ExtensionManager: View {
    @ObservedObject var app: Workspace
    var workspace: String? = nil
    // A pending macOS project permission prompt must not block the MCP tab.
    // Each source owns its in-flight request and cannot overwrite the other.
    @StateObject private var projectStore = ExtensionStore()
    @StateObject private var serviceStore = ExtensionStore(connectionsOnly:true)
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var cardSpace

    @State private var kind = ExtensionKind.rule
    @State private var scopeFilter = "all"
    @State private var selectedID: String?
    @State private var ruleBodyDraft = ""
    @State private var query = ""
    @State private var draft: ConnectionDraft?
    @State private var ruleCreator: RuleCreateDraft?
    @State private var source: SourceDraft?
    @State private var removal: ExtensionEntry?
    @State private var copiedHandle = false
    @State private var mcpReport = ""
    @State private var syncID: UUID?

    private var store: ExtensionStore { kind == .mcp ? serviceStore : projectStore }
    private var sidebarEntries: [ExtensionEntry] {
        guard kind == .mcp else { return projectStore.entries }
        return projectStore.entries.filter { $0.kind != .mcp } + serviceStore.entries
    }

    private var category: [ExtensionEntry] {
        store.entries.filter { entry in
            entry.kind == kind && (scopeFilter == "all" || entry.effectiveScope == scopeFilter)
        }
    }
    private var filtered: [ExtensionEntry] {
        category.filter { item in
            query.isEmpty || (item.name + " " + (item.detail ?? "") + " " + (item.parentName ?? "")).localizedCaseInsensitiveContains(query)
                || item.tools.contains { $0.localizedCaseInsensitiveContains(query) }
        }
    }
    private var selectedEntry: ExtensionEntry? {
        guard let selectedID else { return nil }
        return store.entries.first { $0.id == selectedID }
    }

    var body: some View {
        HStack(spacing: 0) {
            categorySidebar
            Rectangle().fill(Ink.line).frame(width: 0.75)
            VStack(alignment: .leading, spacing: 0) {
                priorityChainHeader
                Rectangle().fill(Ink.line).frame(height: 0.75)
                ZStack {
                    if let detail = selectedEntry {
                        expandedDetailCard(detail)
                            .transition(.opacity)
                    } else {
                        cardListCanvas
                            .transition(.opacity)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .background(Ink.page)
        }
        .frame(minWidth: 640, minHeight: 440)
        .foregroundStyle(Ink.text)
        .tint(Ink.accent)
        .onAppear {
            projectStore.workspace = workspace
            projectStore.app = app
            serviceStore.app = app
            if let target = app.mcpSelection {
                kind = .mcp
                selectedID = target
                app.mcpSelection = nil
            }
            refresh()
        }
        .onChange(of: workspace) { _, next in
            projectStore.workspace = next
            selectedID = nil
            refresh()
        }
        .onExitCommand {
            if selectedID != nil { closeDetail() }
        }
        .onDisappear { syncID = nil; projectStore.cancel(); serviceStore.cancel() }
        .sheet(item: $draft) { d in
            ConnectionEditor(draft: d, store: store) { saved in
                draft = nil
                if let saved { openDetail(id: saved) }
            }
        }
        .sheet(item: $ruleCreator) { r in
            RuleCreatorSheet(draft: r, workspace: workspace, store: store) { createdID in
                ruleCreator = nil
                if let createdID { openDetail(id: createdID) }
            }
        }
        .sheet(item: $source) { s in
            ImportSource(kind: s.kind, store: store) { newID in
                source = nil
                if let newID { openDetail(id: newID) }
            }
        }
        .alert("移除“\(removal?.name ?? "")”？", isPresented: Binding(get: { removal != nil }, set: { if !$0 { removal = nil } }), presenting: removal) { r in
            Button("取消", role: .cancel) { removal = nil }
            Button("移除", role: .destructive) {
                if selectedID == r.id { selectedID = nil }
                store.run(["action": "remove", "id": r.id])
                removal = nil
            }
        } message: { r in
            Text(r.kind == .plugin ? "这会移除插件和它提供的组件。原始文件保留在 Mac 上。" : "这会从助手注册表中移除此项。原始文件保留在 Mac 上。")
        }
    }

    private var categorySidebar: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text("定制体系").font(.system(size: 12, weight: .semibold)).foregroundStyle(Ink.secondary)
                .padding(.leading, 10).padding(.bottom, 6)
            ForEach(ExtensionKind.allCases) { choice in
                let total = sidebarEntries.filter { $0.kind == choice }.count
                let activeCount = sidebarEntries.filter { $0.kind == choice && $0.active }.count
                Button { select(choice) } label: {
                    HStack(spacing: 9) {
                        Image(systemName: choice.symbol)
                            .font(.system(size: 13.5, weight: .medium))
                            .foregroundStyle(kind == choice ? Ink.accent : Ink.secondary)
                            .frame(width: 20, height: 24)
                        Text(choice.shortTitle).font(.system(size: 13, weight: kind == choice ? .semibold : .medium)).fixedSize()
                        Spacer(minLength: 2)
                        Text(activeCount > 0 ? "\(activeCount)/\(total)" : "\(total)")
                            .font(.system(size: 11, design: .monospaced))
                            .foregroundStyle(activeCount > 0 ? Ink.success : Ink.secondary)
                    }
                    .padding(.horizontal, 10).frame(height: 38)
                    .background(kind == choice ? Ink.tint : .clear, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                    .contentShape(Rectangle())
                }
                .buttonStyle(InteractivePressStyle())
                .accessibilityLabel(choice.title)
                .accessibilityAddTraits(kind == choice ? .isSelected : [])
            }

            Divider().padding(.vertical, 8)
            VStack(alignment: .leading, spacing: 6) {
                Text("作用域筛选").font(.system(size: 11.5, weight: .semibold)).foregroundStyle(Ink.secondary).padding(.leading, 8)
                ForEach([("all", "全部层级"), ("workspace", "P1 工作区"), ("global", "P2 全局"), ("bundled", "P3 内置")], id: \.0) { key, label in
                    let count = key == "all" ? sidebarEntries.count : sidebarEntries.filter { $0.effectiveScope == key }.count
                    Button {
                        withAnimation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.82)) {
                            scopeFilter = key
                            selectedID = nil
                        }
                    } label: {
                        HStack(spacing: 7) {
                            Circle()
                                .fill(key == "all" ? Ink.secondary : StudioRoleColor.scopeColor(key))
                                .frame(width: 6, height: 6)
                            Text(label).font(.system(size: 12, weight: scopeFilter == key ? .semibold : .regular))
                            Spacer()
                            Text("\(count)").font(.system(size: 11, design: .monospaced)).foregroundStyle(Ink.secondary)
                        }
                        .padding(.horizontal, 9).frame(height: 29)
                        .background(scopeFilter == key ? Ink.tint.opacity(0.75) : .clear, in: RoundedRectangle(cornerRadius: 7))
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }

            Spacer()
            if let workspace, !workspace.isEmpty {
                VStack(alignment: .leading, spacing: 3) {
                    Label((workspace as NSString).lastPathComponent, systemImage: "folder")
                        .font(.system(size: 11.5, weight: .medium)).lineLimit(1)
                    Text(kind == .mcp ? "独立加载已登记的 MCP 服务" : "自动扫描工作区与全局目录")
                        .font(.system(size: 10.5)).foregroundStyle(Ink.secondary)
                }
                .padding(9)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Ink.field.opacity(0.6), in: RoundedRectangle(cornerRadius: 9))
            }
            Button { refresh() } label: {
                Label("重新扫描", systemImage: "arrow.clockwise")
                    .font(.system(size: 12, weight: .medium))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 8).padding(.vertical, 6)
            }
            .buttonStyle(.plain).foregroundStyle(Ink.secondary)
            .keyboardShortcut("r").disabled(store.busy)
        }
        .padding(.horizontal, 12).padding(.top, 18).padding(.bottom, 12)
        .frame(width: 186).frame(maxHeight: .infinity)
        .background(VisualEffectGlass(material: .sidebar, blendingMode: .withinWindow))
        .background(Ink.rail.opacity(0.72))
    }

    private var priorityChainHeader: some View {
        HStack(spacing: 10) {
            HStack(spacing: 6) {
                priorityBadge("P1 工作区", scope: "workspace")
                Image(systemName: "chevron.right").font(.system(size: 9, weight: .bold)).foregroundStyle(Ink.secondary)
                priorityBadge("P2 全局", scope: "global")
                Image(systemName: "chevron.right").font(.system(size: 9, weight: .bold)).foregroundStyle(Ink.secondary)
                priorityBadge("P3 内置", scope: "bundled")
            }
            .fixedSize()
            Spacer()
            ViewThatFits(in: .horizontal) {
                Text("同名项优先使用更高层级").fixedSize()
                Color.clear.frame(width: 0, height: 0)
            }
            .font(.system(size: 11.5))
            .foregroundStyle(Ink.secondary)
        }
        .padding(.horizontal, 22).frame(height: 42)
        .background(Ink.rail.opacity(0.45))
    }

    private func priorityBadge(_ title: String, scope: String) -> some View {
        let count = sidebarEntries.filter { $0.effectiveScope == scope && $0.active }.count
        let tint = StudioRoleColor.scopeColor(scope)
        return HStack(spacing: 5) {
            Circle().fill(tint).frame(width: 6, height: 6)
            Text(title).font(.system(size: 11.5, weight: .medium))
            if count > 0 {
                Text("\(count)")
                    .font(.system(size: 10.5, weight: .semibold, design: .monospaced))
                    .padding(.horizontal, 5).padding(.vertical, 1)
                    .background(tint.opacity(0.18), in: Capsule())
            }
        }
        .padding(.horizontal, 9).padding(.vertical, 4)
        .background(Ink.field.opacity(0.7), in: Capsule())
        .overlay(Capsule().strokeBorder(tint.opacity(count > 0 ? 0.42 : 0.16), lineWidth: 0.8))
    }

    private var cardListCanvas: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(kind.title).font(.system(size: 22, weight: .semibold)).accessibilityAddTraits(.isHeader)
                    Text(kind.caption).font(.system(size: 12.5)).foregroundStyle(Ink.secondary).lineLimit(2)
                }
                Spacer(minLength: 12)
                actionButtons.fixedSize()
            }
            .padding(.horizontal, 24).padding(.top, 18).padding(.bottom, 14)

            if kind == .plugin && !store.busy && !store.entries.contains(where: { $0.kind == .plugin && $0.bundled }) {
                Button("恢复内置时钟插件") {
                    store.run(["action": "restoreClock"]) { ok in if ok { openDetail(id: "builtin-clock") } }
                }.buttonStyle(.link).padding(.horizontal, 24).padding(.bottom, 10)
            }

            HStack(spacing: 10) {
                HStack(spacing: 7) {
                    Image(systemName: "magnifyingglass").font(.system(size: 12)).foregroundStyle(Ink.secondary)
                    TextField(kind == .mcp ? "搜索服务或工具" : "搜索名称、用途或所属插件", text: $query).textFieldStyle(.plain).font(.system(size: 12.5))
                    if !query.isEmpty {
                        Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Ink.secondary) }
                            .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 10).frame(height: 31)
                .background(Ink.field, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(Ink.line, lineWidth: 0.8))
                if kind == .mcp {
                    Button {
                        if syncID != nil { syncID = nil; store.cancel(); mcpReport = "已停止拉取" }
                        else { syncEnabled() }
                    } label: {
                        Label(syncID == nil ? "拉取已启用" : "停止拉取",systemImage:syncID == nil ? "arrow.triangle.2.circlepath" : "stop")
                    }.fixedSize()
                     .disabled(syncID == nil && (store.busy || enabledMCP.isEmpty))
                     .help("只刷新已启用服务的工具目录，不执行工具。")
                }
            }
            .padding(.horizontal, 24).padding(.bottom, 12)
            if kind == .mcp && !mcpReport.isEmpty {
                Text(mcpReport).font(.caption).foregroundStyle(Ink.secondary).textSelection(.enabled)
                    .padding(.horizontal,24).padding(.bottom,10)
            }

            if let error = store.error, draft == nil, source == nil, ruleCreator == nil {
                HStack {
                    Label(error, systemImage: "exclamationmark.triangle").foregroundStyle(Ink.caution).textSelection(.enabled)
                    Spacer()
                    Button { store.error = nil } label: { Image(systemName: "xmark") }.buttonStyle(.plain)
                }
                .font(.system(size: 12.5)).padding(11)
                .background(Ink.rail, in: RoundedRectangle(cornerRadius: 9))
                .padding(.horizontal, 24).padding(.bottom, 10)
            }

            if filtered.isEmpty && store.busy && store.operation == "list" {
                VStack(spacing:10) {
                    ProgressView()
                    Text(kind == .mcp ? "正在读取已登记的连接…" : "正在读取项目规则与技能…")
                    if kind != .mcp {
                        Text("若系统正在等待文件夹授权，你仍可打开左侧的 MCP。")
                            .font(.callout).foregroundStyle(Ink.secondary)
                    }
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if filtered.isEmpty {
                emptyPlaceholder
            } else {
                ScrollView {
                    LazyVStack(spacing: 10) {
                        ForEach(filtered) { entry in
                            customizationCard(entry)
                        }
                    }
                    .padding(.horizontal, 24).padding(.bottom, 22)
                }
            }
        }
    }

    @ViewBuilder private var actionButtons: some View {
        switch kind {
        case .rule:
            HStack(spacing: 8) {
                Button {
                    store.error = nil
                    var d = RuleCreateDraft()
                    if workspace == nil || workspace?.isEmpty == true {
                        d.scope = "global"
                        d.useCustom = true
                    }
                    ruleCreator = d
                } label: {
                    Label("新建规则…", systemImage: "plus")
                }
                .buttonStyle(.borderedProminent)
                Button { pick(.rule) } label: {
                    Label("导入 .md…", systemImage: "folder.badge.plus")
                }
            }.disabled(store.busy)
        case .mcp:
            Menu {
                Button("新建连接…") { store.error = nil; draft = ConnectionDraft() }
                Button("导入 JSON 配置…") { pick(.mcp) }
            } label: { Label("添加服务", systemImage: "plus") }
            .fixedSize().menuStyle(.borderedButton).disabled(store.busy)
        case .skill, .plugin:
            Button { pick(kind) } label: {
                Label(kind == .skill ? "添加 Skill…" : "添加插件…", systemImage: "plus")
            }
            .buttonStyle(.borderedProminent).disabled(store.busy)
        }
    }

    private var emptyPlaceholder: some View {
        VStack(spacing: 11) {
            Image(systemName: query.isEmpty ? kind.symbol : "magnifyingglass")
                .font(.system(size: 28)).foregroundStyle(Ink.secondary)
            Text(query.isEmpty ? "当前筛选下暂无\(kind.shortTitle)" : "没有匹配的定制项").font(.headline)
            Text(kind.caption).font(.system(size: 12.5)).foregroundStyle(Ink.secondary)
                .multilineTextAlignment(.center).frame(maxWidth: 380)
            if !query.isEmpty {
                Button("清除搜索") { query = "" }.buttonStyle(.link)
            } else if scopeFilter != "all" {
                Button("查看全部层级") { scopeFilter = "all" }.buttonStyle(.link)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    // MARK: - shared: Shared Element Card -> Detail Expansion

    private func customizationCard(_ e: ExtensionEntry) -> some View {
        let waiting = store.busy && store.workingID == e.id
        let scopeTint = StudioRoleColor.scopeColor(e.effectiveScope)
        return HStack(spacing: 13) {
            Button { openDetail(entry: e) } label: {
                HStack(spacing: 12) {
                    ZStack {
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .fill(scopeTint.opacity(0.14))
                            .frame(width: 38, height: 38)
                        Image(systemName: e.bundled && e.kind == .plugin ? "clock" : e.kind.symbol)
                            .font(.system(size: 16, weight: .medium))
                            .foregroundStyle(scopeTint)
                    }
                    VStack(alignment: .leading, spacing: 5) {
                        HStack(spacing: 7) {
                            Text(verbatim: e.name)
                                .font(.system(size: 14.5, weight: .semibold))
                                .lineLimit(1)
                            Text(e.scopeLabel)
                                .font(.system(size: 11, weight: .semibold))
                                .fixedSize()
                                .foregroundStyle(scopeTint)
                                .padding(.horizontal, 6).padding(.vertical, 2)
                                .background(scopeTint.opacity(0.14), in: Capsule())
                            Text(e.disclosureLabel)
                                .font(.system(size: 10.5, weight: .medium))
                                .fixedSize()
                                .foregroundStyle(Ink.secondary)
                                .padding(.horizontal, 6).padding(.vertical, 2)
                                .background(Ink.rail, in: Capsule())
                        }
                        if let detail = e.detail, !detail.isEmpty {
                            Text(verbatim: detail)
                                .font(.system(size: 12.5))
                                .foregroundStyle(Ink.secondary)
                                .lineLimit(1)
                        }
                        Label(e.status, systemImage: e.statusSymbol)
                            .font(.system(size: 11.5, weight: .medium))
                            .foregroundStyle(e.statusColor)
                        if e.kind == .mcp {
                            Text(e.accessCaption).font(.caption).foregroundStyle(Ink.secondary).lineLimit(1)
                        }
                    }
                    Spacer(minLength: 4)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("打开" + e.name + "详情")

            if waiting { ProgressView().controlSize(.small) }
            Toggle("启用" + e.name, isOn: Binding(get: { e.enabled && e.parentEnabled }, set: { on in
                store.run(["action": "toggle", "id": e.id, "enabled": on])
            }))
            .toggleStyle(.switch).tint(Ink.success).controlSize(.small).labelsHidden()
            .accessibilityLabel("启用" + e.scopeLabel + " " + e.name)
            .disabled(store.busy || !e.parentEnabled || (e.problem != nil && !e.enabled))

            Button { openDetail(entry: e) } label: {
                Image(systemName: "arrow.up.left.and.arrow.down.right")
                    .font(.system(size: 11.5, weight: .semibold))
                    .foregroundStyle(Ink.secondary)
                    .frame(width: 26, height: 26)
            }
            .buttonStyle(InteractivePressStyle())
            .help("展开详情与编辑器")
            .accessibilityLabel("查看" + e.name + "详情")
        }
        .padding(.horizontal, 15).padding(.vertical, 13)
        .background(
            RoundedRectangle(cornerRadius: 13, style: .continuous)
                .fill(Ink.received)
                .matchedGeometryEffect(id: "card-bg-\(e.id)", in: cardSpace)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 13, style: .continuous)
                .strokeBorder(e.active ? scopeTint.opacity(0.35) : Ink.line, lineWidth: 0.85)
        )
    }

    private func expandedDetailCard(_ e: ExtensionEntry) -> some View {
        let scopeTint = StudioRoleColor.scopeColor(e.effectiveScope)
        return ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 12) {
                    Button { closeDetail() } label: {
                        Label("返回列表", systemImage: "chevron.left")
                            .font(.system(size: 12.5, weight: .semibold))
                            .padding(.horizontal, 10).padding(.vertical, 6)
                            .background(Ink.rail, in: Capsule())
                    }
                    .buttonStyle(InteractivePressStyle())
                    .keyboardShortcut(.cancelAction)

                    Spacer()

                    Text(e.scopeLabel)
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(scopeTint)
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(scopeTint.opacity(0.15), in: Capsule())

                    Text(e.disclosureLabel)
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(Ink.secondary)
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(Ink.rail, in: Capsule())

                    Toggle("启用", isOn: Binding(get: { e.enabled && e.parentEnabled }, set: { on in
                        store.run(["action": "toggle", "id": e.id, "enabled": on])
                    }))
                    .toggleStyle(.switch).controlSize(.small)
                    .accessibilityLabel("启用" + e.scopeLabel + " " + e.name)
                    .disabled(store.busy || !e.parentEnabled || (e.problem != nil && !e.enabled))
                }

                VStack(alignment: .leading, spacing: 14) {
                    HStack(alignment: .top, spacing: 13) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .fill(scopeTint.opacity(0.16))
                                .frame(width: 46, height: 46)
                            Image(systemName: e.bundled && e.kind == .plugin ? "clock" : e.kind.symbol)
                                .font(.system(size: 20, weight: .medium))
                                .foregroundStyle(scopeTint)
                        }
                        VStack(alignment: .leading, spacing: 5) {
                            Text(verbatim: e.name).font(.system(size: 20, weight: .semibold))
                            Label(e.status, systemImage: e.statusSymbol)
                                .font(.system(size: 12.5, weight: .medium))
                                .foregroundStyle(e.statusColor)
                            if !e.source.isEmpty && e.source != "手动配置" {
                                Text(verbatim: (e.source as NSString).abbreviatingWithTildeInPath)
                                    .font(.system(size: 11.5, design: .monospaced))
                                    .foregroundStyle(Ink.secondary)
                                    .textSelection(.enabled)
                            }
                        }
                        Spacer()
                    }

                    if let issue = store.error ?? e.issue {
                        Label(issue, systemImage: "exclamationmark.triangle")
                            .font(.system(size: 13)).foregroundStyle(Ink.caution)
                            .padding(11).frame(maxWidth: .infinity, alignment: .leading)
                            .background(Ink.caution.opacity(0.12), in: RoundedRectangle(cornerRadius: 9))
                            .textSelection(.enabled)
                    }

                    if e.disclosure != "frozen", let detail = e.detail, !detail.isEmpty {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(e.kind == .skill ? "适用场景" : "说明")
                                .font(.system(size: 11.5, weight: .semibold)).foregroundStyle(Ink.secondary)
                            Text(verbatim: detail)
                                .font(.system(size: 13.5)).lineSpacing(3).textSelection(.enabled)
                        }
                        .padding(12).frame(maxWidth: .infinity, alignment: .leading)
                        .background(Ink.rail.opacity(0.65), in: RoundedRectangle(cornerRadius: 10))
                    }

                    if e.kind == .skill {
                        if e.autoDiscovered == true && e.issue == nil {
                            Label("已通过静态安全检查", systemImage: "checkmark.shield")
                                .font(.system(size: 12)).foregroundStyle(Ink.secondary)
                        }
                        HStack(spacing: 10) {
                            let callHandle = "$" + (e.handle ?? e.name)
                            Text("点名调用标识：\(callHandle)")
                                .font(.system(size: 12.5, weight: .medium, design: .monospaced))
                            Button(copiedHandle ? "已复制" : "复制标识") {
                                NSPasteboard.general.clearContents()
                                NSPasteboard.general.setString(callHandle, forType: .string)
                                copiedHandle = true
                                DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) { copiedHandle = false }
                            }
                            .buttonStyle(.link)
                        }
                        if let body = e.body, !body.isEmpty {
                            VStack(alignment: .leading, spacing: 6) {
                                Text("技能正文 · 按需加载")
                                    .font(.system(size: 11.5, weight: .semibold)).foregroundStyle(Ink.secondary)
                                ScrollView {
                                    Text(verbatim: body)
                                        .font(.system(size: 13)).lineSpacing(3)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                        .textSelection(.enabled)
                                }
                                .frame(maxHeight: 230)
                                .padding(11)
                                .background(Ink.field, in: RoundedRectangle(cornerRadius: 9))
                                .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(Ink.line, lineWidth: 0.8))
                            }
                        }
                    }

                    if e.kind == .rule {
                        VStack(alignment: .leading, spacing: 8) {
                            if let globs = e.globs, !globs.isEmpty {
                                HStack(spacing: 6) {
                                    Label("激活路径 Glob：", systemImage: "filemenu.and.selection")
                                        .font(.system(size: 11.5, weight: .medium)).foregroundStyle(Ink.secondary)
                                    ForEach(globs.prefix(6), id: \.self) { g in
                                        Text(verbatim: g)
                                            .font(.system(size: 11, design: .monospaced))
                                            .padding(.horizontal, 7).padding(.vertical, 2)
                                            .background(Ink.field, in: Capsule())
                                            .overlay(Capsule().strokeBorder(Ink.line, lineWidth: 0.7))
                                    }
                                }
                            }
                            HStack {
                                Text(e.disclosure == "frozen" ? "人格与协作方式 · 每轮开始时读取" : "规则正文（Markdown · 支持 YAML 文件头）")
                                    .font(.system(size: 12, weight: .semibold)).foregroundStyle(Ink.secondary)
                                Spacer()
                                AsyncCompleteButton(title: "保存规则", icon: "checkmark.seal",
                                                    disabled: store.busy || ruleBodyDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) { done in
                                    store.run(["action": "saveRule", "id": e.id, "body": ruleBodyDraft]) { ok in
                                        done(ok && store.error == nil)
                                    }
                                }
                            }
                            TextEditor(text: $ruleBodyDraft)
                                .accessibilityLabel(e.name + " 正文")
                                .font(.system(size: 12.5, design: .monospaced))
                                .scrollContentBackground(.hidden)
                                .padding(10)
                                .frame(minHeight: 210)
                                .background(Ink.field, in: RoundedRectangle(cornerRadius: 10))
                                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Ink.line, lineWidth: 0.8))
                        }
                    }

                    if e.kind == .plugin && !e.components.isEmpty {
                        VStack(alignment: .leading, spacing: 7) {
                            Text("包内组件").font(.system(size: 12, weight: .semibold)).foregroundStyle(Ink.secondary)
                            let children = store.entries.filter { $0.parent == e.id }
                            ForEach(children) { child in
                                Button {
                                    kind = child.kind
                                    openDetail(entry: child)
                                } label: {
                                    HStack(spacing: 9) {
                                        Image(systemName: child.kind.symbol).foregroundStyle(Ink.secondary)
                                        Text(child.name).font(.system(size: 13, weight: .medium))
                                        Spacer()
                                        Text(child.status).font(.system(size: 11.5)).foregroundStyle(child.statusColor)
                                        Image(systemName: "chevron.right").font(.caption2).foregroundStyle(Ink.secondary)
                                    }
                                    .padding(.horizontal, 12).frame(height: 38)
                                    .background(Ink.rail.opacity(0.65), in: RoundedRectangle(cornerRadius: 8))
                                }
                                .buttonStyle(InteractivePressStyle())
                            }
                        }
                    }

                    if let parent = e.parent, let pName = e.parentName {
                        Button {
                            kind = .plugin
                            openDetail(id: parent)
                        } label: {
                            Label("所属插件 · " + pName, systemImage: "puzzlepiece.extension")
                        }
                        .buttonStyle(.link)
                    }

                    if e.kind == .mcp {
                        MCPDetail(app:app, manager:store, entry:e, edit:e.editable ? {
                            store.error = nil
                            draft = ConnectionDraft(e)
                        } : nil).id(e.id)
                    }

                    Divider()
                    HStack(spacing: 12) {
                        if FileManager.default.fileExists(atPath: e.source) {
                            Button {
                                NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: e.source)])
                            } label: {
                                Label("在 Finder 中显示", systemImage: "folder")
                            }
                            .buttonStyle(InteractivePressStyle())
                        }
                        Spacer()
                        if e.parent == nil && e.autoDiscovered != true {
                            Button("移除注册…", role: .destructive) { removal = e }
                                .buttonStyle(.plain).foregroundStyle(Ink.caution)
                                .disabled(store.busy)
                        }
                    }
                }
                .padding(18)
                .background(
                    RoundedRectangle(cornerRadius: 15, style: .continuous)
                        .fill(Ink.received)
                        .matchedGeometryEffect(id: "card-bg-\(e.id)", in: cardSpace)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 15, style: .continuous)
                        .strokeBorder(scopeTint.opacity(0.38), lineWidth: 1.0)
                )
            }
            .padding(24)
        }
    }

    private func openDetail(entry: ExtensionEntry) {
        ruleBodyDraft = entry.body ?? ""
        withAnimation(reduceMotion ? nil : .spring(response: 0.38, dampingFraction: 0.82)) {
            selectedID = entry.id
        }
    }

    private func openDetail(id: String) {
        if let found = store.entries.first(where: { $0.id == id }) {
            openDetail(entry: found)
        }
    }

    private func closeDetail() {
        withAnimation(reduceMotion ? nil : .spring(response: 0.34, dampingFraction: 0.84)) {
            selectedID = nil
        }
    }

    private func select(_ choice: ExtensionKind) {
        let switchedSource = (kind == .mcp) != (choice == .mcp)
        withAnimation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.84)) {
            kind = choice
            query = ""
            selectedID = nil
            store.error = nil
        }
        if switchedSource && !store.busy { refresh() }
    }

    private var enabledMCP: [ExtensionEntry] {
        store.entries.filter { $0.kind == .mcp && $0.enabled && $0.parentEnabled && $0.problem == nil }
    }
    private func syncEnabled() {
        let queue = enabledMCP
        let batch = UUID()
        syncID = batch
        func next(_ index:Int, _ failed:[String], _ count:Int) {
            guard syncID == batch else { return }
            guard index < queue.count else {
                syncID = nil
                mcpReport = "已拉取 \(queue.count - failed.count)/\(queue.count) 个服务，共 \(count) 项工具" +
                    (failed.isEmpty ? "" : "。失败的服务有 " + failed.joined(separator:"、"))
                return
            }
            let item = queue[index]
            mcpReport = "正在拉取 \(index+1)/\(queue.count) · " + item.name
            serviceStore.run(["action":"refresh","id":item.id,"enabledOnly":true]) { ok in
                let updated = serviceStore.entries.first { $0.id == item.id }
                let good = ok && updated?.active == true
                next(index+1,good ? failed : failed+[item.name],count+(good ? (updated?.tools.count ?? 0) : 0))
            }
        }
        next(0,[],0)
    }
    private func refresh() {
        store.run(["action": "list"]) { _ in
            if let current = selectedEntry {
                ruleBodyDraft = current.body ?? ruleBodyDraft
            }
        }
    }

    private func pick(_ choice: ExtensionKind) {
        store.error = nil
        source = SourceDraft(kind: choice)
    }
}

private struct RuleCreatorSheet: View {
    @State var draft: RuleCreateDraft
    let workspace: String?
    @ObservedObject var store: ExtensionStore
    var dismiss: (String?) -> Void

    private var hasWorkspace: Bool { workspace != nil && !(workspace?.isEmpty ?? true) }
    private var targetFile: String {
        if draft.scope == "global" || draft.useCustom {
            return draft.customSlug.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return draft.file
    }

    private func buildFrontmatter() -> String {
        var lines = [String]()
        let cleanSummary = draft.summary.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanGlobs = draft.globs.trimmingCharacters(in: .whitespacesAndNewlines)
        if draft.trigger != "always_on" {
            lines.append("trigger: \(draft.trigger)")
        }
        if !cleanSummary.isEmpty {
            lines.append("description: \(cleanSummary.replacingOccurrences(of: "\n", with: " "))")
        }
        if draft.trigger == "glob" && !cleanGlobs.isEmpty {
            lines.append("globs: \(cleanGlobs)")
        }
        guard !lines.isEmpty else { return "" }
        return "---\n" + lines.joined(separator: "\n") + "\n---\n\n"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            Text(draft.scope == "global" ? "新建 P2 全局规则" : "新建 P1 工作区规则").font(.title3.weight(.semibold))
            if hasWorkspace {
                Picker("生效作用域", selection: $draft.scope) {
                    Text("P1 当前工作区").tag("workspace")
                    Text("P2 全局（所有项目生效）").tag("global")
                }.pickerStyle(.segmented)
            }
            if draft.scope == "workspace", let workspace {
                Text("工作区目录：\((workspace as NSString).abbreviatingWithTildeInPath)")
                    .font(.caption).foregroundStyle(Ink.secondary)
                Picker("规则位置", selection: $draft.useCustom) {
                    Text("根目录 AGENTS.md").tag(false)
                    Text(".agents/rules/ 子规则").tag(true)
                }.pickerStyle(.segmented)
            } else {
                Text("保存于本机助手全局规则目录，优先级 P2（可被工作区同名规则覆盖）。")
                    .font(.caption).foregroundStyle(Ink.secondary)
            }

            if draft.scope == "global" || draft.useCustom {
                TextField("文件名，例如 swift-style.md", text: $draft.customSlug)
                    .textFieldStyle(.roundedBorder)
            }

            Picker("触发机制", selection: $draft.trigger) {
                Text("常驻注入（always_on）").tag("always_on")
                Text("模型按需读取（model_decision）").tag("model_decision")
                Text("路径匹配自动激活（glob）").tag("glob")
            }

            if draft.trigger != "always_on" {
                TextField("一句话适用场景描述（供模型判断是否调用 load_rule）", text: $draft.summary)
                    .textFieldStyle(.roundedBorder)
            }
            if draft.trigger == "glob" {
                TextField("路径 Glob，例如 desktop/*.swift, **/*.py", text: $draft.globs)
                    .textFieldStyle(.roundedBorder)
                    .font(.system(size: 12.5, design: .monospaced))
            }

            TextEditor(text: $draft.body)
                .font(.system(size: 12.5, design: .monospaced))
                .scrollContentBackground(.hidden)
                .padding(8).frame(height: 170)
                .background(Ink.field, in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Ink.line))

            if let error = store.error {
                Label(error, systemImage: "exclamationmark.triangle").foregroundStyle(Ink.caution).font(.callout)
            }
            HStack {
                Spacer()
                Button("取消") { store.error = nil; dismiss(nil) }.keyboardShortcut(.cancelAction)
                Button("创建并启用") {
                    let header = buildFrontmatter()
                    let prior = Set(store.entries.map(\.id))
                    store.run(["action": "saveRule", "scope": draft.scope, "file": targetFile, "body": header + draft.body]) { ok in
                        guard ok else { return }
                        let created = store.entries.first { $0.kind == .rule && !prior.contains($0.id) }?.id
                        dismiss(created)
                    }
                }
                .buttonStyle(.borderedProminent)
                .disabled(store.busy || targetFile.isEmpty
                          || (draft.trigger == "glob" && draft.globs.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                          || draft.body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(22).frame(width: 500).background(Ink.page).foregroundStyle(Ink.text)
    }
}

private struct ConnectionEditor: View {
    @State var draft: ConnectionDraft
    @ObservedObject var store: ExtensionStore
    var dismiss: (String?) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(draft.entryID == nil ? "新建 MCP 连接" : "编辑 MCP 连接").font(.title2.weight(.semibold))
            field("连接名称") { TextField("例如：本机工具", text: $draft.name).accessibilityLabel("连接名称") }
            field("传输方式") {
                Picker("传输方式", selection: $draft.http) {
                    Text("本机进程（stdio）").tag(false)
                    Text("Streamable HTTP").tag(true)
                }.pickerStyle(.segmented).labelsHidden()
            }
            if draft.http {
                field("服务地址") { TextField("https://example.com/mcp", text: $draft.url).accessibilityLabel("服务地址") }
                field("Bearer 令牌（可选）") {
                    SecureField(draft.hadToken ? "已保存在钥匙串，输入可替换" : "保存在这台 Mac 的钥匙串", text: $draft.token)
                        .accessibilityLabel("Bearer 令牌")
                    if draft.hadToken {
                        Toggle("移除已存令牌", isOn: $draft.clearToken).font(.caption)
                        Text("修改服务地址后，需要重新填写令牌。").font(.caption).foregroundStyle(Ink.secondary)
                    }
                }
            } else {
                field("可执行文件") {
                    HStack {
                        TextField("例如：/usr/bin/python3", text: $draft.command).accessibilityLabel("可执行文件")
                        Button("选择…") {
                            let p = NSOpenPanel()
                            p.canChooseDirectories = false
                            p.canChooseFiles = true
                            if p.runModal() == .OK, let url = p.url { draft.command = url.path }
                        }
                    }
                }
                field("启动参数 · 每行一个") {
                    TextEditor(text: $draft.args).font(.system(size: 12, design: .monospaced))
                        .scrollContentBackground(.hidden).padding(4).frame(height: 63)
                        .background(Ink.field, in: RoundedRectangle(cornerRadius: 5))
                        .overlay { RoundedRectangle(cornerRadius: 5).strokeBorder(Ink.line) }
                        .accessibilityLabel("启动参数")
                }
                field("启动目录（选填）") {
                    HStack {
                        TextField("留空使用个人目录",text:$draft.cwd).accessibilityLabel("启动目录")
                        Button("选择…") {
                            let panel = NSOpenPanel()
                            panel.canChooseFiles = false
                            panel.canChooseDirectories = true
                            if panel.runModal() == .OK, let url = panel.url { draft.cwd = url.path }
                        }.accessibilityLabel("选择启动目录")
                    }
                }
            }
            if let error = store.error { Label(error, systemImage: "exclamationmark.circle").font(.callout).textSelection(.enabled) }
            HStack {
                Spacer()
                Button("取消") { store.error = nil; dismiss(nil) }.keyboardShortcut(.cancelAction).disabled(store.busy)
                Button("保存连接") {
                    let prior = Set(store.entries.map(\.id))
                    store.run(draft.request) { ok in
                        if ok { dismiss(draft.entryID ?? store.entries.first { !prior.contains($0.id) }?.id) }
                    }
                }
                .keyboardShortcut(.defaultAction).disabled(!draft.valid || store.busy)
            }
        }.textFieldStyle(.roundedBorder).padding(23).frame(width: 430).background(Ink.page).foregroundStyle(Ink.text)
    }

    private func field<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) { Text(title).font(.callout.weight(.medium)); content() }
    }
}

private struct ImportSource: View {
    let kind: ExtensionKind
    @ObservedObject var store: ExtensionStore
    var dismiss: (String?) -> Void
    @State private var path = ""
    private var title: String {
        switch kind {
        case .rule: return "导入规则文件"
        case .skill: return "添加 Skill"
        case .plugin: return "添加本地插件"
        case .mcp: return "导入 MCP 服务"
        }
    }
    private var hint: String {
        switch kind {
        case .rule: return "选择 AGENTS.md、GEMINI.md 或任意 Markdown (.md) 规则文件。"
        case .skill: return "选择 SKILL.md 或包含它的文件夹。"
        case .plugin: return "选择含 .codex-plugin 或 .claude-plugin 清单的插件文件夹。"
        case .mcp: return "选择含 mcpServers 定义的 JSON 文件。"
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(title).font(.title2.weight(.semibold))
            Text(hint).font(.callout).foregroundStyle(Ink.secondary)
            HStack {
                TextField("文件或文件夹路径", text: $path).textFieldStyle(.roundedBorder).accessibilityLabel("来源路径")
                Button("浏览…") {
                    let panel = NSOpenPanel()
                    panel.title = title
                    panel.prompt = "选取"
                    panel.canChooseDirectories = kind == .skill || kind == .plugin
                    panel.canChooseFiles = kind != .plugin
                    panel.showsHiddenFiles = true
                    if kind == .mcp { panel.allowedContentTypes = [.json] }
                    if panel.runModal() == .OK, let url = panel.url { path = url.path }
                }
            }
            if let error = store.error { Label(error, systemImage: "exclamationmark.circle").font(.callout).textSelection(.enabled) }
            HStack {
                Spacer()
                Button("取消") { store.error = nil; dismiss(nil) }.keyboardShortcut(.cancelAction).disabled(store.busy)
                Button("添加") {
                    let prior = Set(store.entries.map(\.id))
                    store.run(["action": "import", "kind": kind.rawValue, "path": path.trimmingCharacters(in: .whitespacesAndNewlines)]) { ok in
                        if ok { dismiss(store.entries.first { $0.kind == kind && !prior.contains($0.id) }?.id) }
                    }
                }.keyboardShortcut(.defaultAction).disabled(store.busy || path.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }.padding(23).frame(width: 450).background(Ink.page).foregroundStyle(Ink.text)
    }
}
