import SwiftUI
import CoreImage.CIFilterBuiltins

private struct FloatingLevel: NSViewRepresentable {
    let pinned: Bool
    func makeNSView(context: Context) -> NSView { NSView() }
    func updateNSView(_ view: NSView, context: Context) {
        DispatchQueue.main.async { view.window?.level = pinned ? .floating : .normal }
    }
}

struct ActivityPanel: View {
    @ObservedObject var store: Workspace
    var embedded: Bool = false
    var onOpenChat: (() -> Void)? = nil
    @Environment(\.openWindow) private var openWindow
    @AppStorage("activityPanelPinned") private var pinned = true
    @State private var query = ""

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                if !embedded {
                    BrandMark(size: 31).accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 3) {
                    Text(embedded ? "运行监控" : (store.shortModel.isEmpty ? "本机 Qwen" : store.shortModel))
                        .font(.system(size: embedded ? 18 : 14, weight: .semibold)).lineLimit(1)
                    Text([store.activeSpeaker, store.activityStatus].compactMap { $0 }.joined(separator: " · "))
                        .font(.caption).lineLimit(1).foregroundStyle(store.approval == nil ? Ink.secondary : Ink.caution)
                }
                Spacer()
                Menu {
                    HUDSettings(store: store)
                } label: {
                    Label("边缘浮窗", systemImage: "macwindow.on.rectangle").font(.system(size: 12))
                }.menuStyle(.borderlessButton).fixedSize()
                    .accessibilityLabel("屏幕边缘浮窗").help("屏幕边缘浮窗")
                if !embedded {
                    Button { pinned.toggle() } label: {
                        Image(systemName: pinned ? "pin.fill" : "pin").frame(width: 28, height: 28).contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityLabel(pinned ? "取消置顶" : "置顶面板")
                        .help(pinned ? "取消置顶" : "置顶面板")
                }
            }.padding(.horizontal, embedded ? 24 : 18).padding(.vertical, embedded ? 16 : 12)
            Picker("任务面板", selection: Binding(get: {
                !embedded && store.monitorSection == "看板" ? "会话" : store.monitorSection
            }, set: { store.monitorSection = $0 })) {
                ForEach(embedded ? ["看板", "会话", "用量", "电脑控制", "远程"] : ["会话", "用量", "电脑控制", "远程"],
                        id: \.self) { Text($0).tag($0) }
            }.labelsHidden().pickerStyle(.segmented)
                .frame(maxWidth: embedded ? 424 : .infinity, alignment: .leading)
                .padding(.horizontal, embedded ? 24 : 17).padding(.bottom, 13)
            Divider()
            switch store.monitorSection {
            case "看板" where embedded: MissionControlBoard(store: store)
            case "电脑控制": ScrollView { MacControlPanel(store: store) }
            case "用量": UsagePane(store: store, providers: store.providers)
            case "远程": PairingPane(hub: store.remote)
            default: conversations
            }
        }
        .frame(maxHeight: .infinity, alignment: .top).background(Ink.page)
        .foregroundStyle(Ink.text).tint(Ink.accent)
        .background { if !embedded { FloatingLevel(pinned: pinned) } }
        .onChange(of: store.approval?.id) { _, id in
            if id != nil && store.monitorSection == "用量" { store.monitorSection = "会话" }
        }
    }

    private func show(_ chat: Chat) {
        store.select(chat.id)
        if let onOpenChat {
            onOpenChat()
        } else {
            NSApp.activate(ignoringOtherApps: true)
            openWindow(id: "main")
        }
    }

    private var conversations: some View {
        let visible = store.recentChats.filter { chat in
            query.isEmpty || store.displayTitle(for: chat).localizedStandardContains(query) || chat.projectName.localizedStandardContains(query)
        }
        let inactive = visible.filter { !store.isRunning($0.id) }
        let projects = Dictionary(grouping: inactive, by: \.workspace)
        var seen = Set<String>()
        let paths = inactive.map(\.workspace).filter { seen.insert($0).inserted }
        return ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(store.runningChats) { active in
                    if let turn = active.turns.last {
                        let chatApproval = store.approval(for: active.id)
                        VStack(alignment: .leading, spacing: 9) {
                            HStack {
                                Text(store.displayTitle(for: active)).font(.headline).lineLimit(1)
                                Text(store.activityStatus(for: active.id))
                                    .font(.caption).foregroundStyle(chatApproval != nil ? Ink.caution : Ink.secondary)
                                Spacer()
                                if let date = turn.startedAt {
                                    Text(date, style: .timer).monospacedDigit().font(.caption).foregroundStyle(Ink.secondary).fixedSize()
                                }
                            }
                            Text(verbatim: turn.question).lineLimit(3).font(.callout).textSelection(.enabled)
                            if let approval = chatApproval {
                                Label(approval.speaker + " " + approval.action,
                                      systemImage: approval.icon)
                                    .foregroundStyle(Ink.caution).font(.callout.weight(.semibold))
                                ScrollView {
                                    Text(verbatim: approval.command).font(.system(.callout, design: .monospaced))
                                        .textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
                                }.frame(maxHeight: 140)
                                HStack {
                                    Button("查看会话") { show(active) }.buttonStyle(.link)
                                    Spacer()
                                    if approval.macRequest?.routineEdit == true {
                                        Button("本轮允许编辑") { store.decide(true, for: approval.id, allowEditingForTurn: true) }
                                    }
                                    RememberCommandButton(store: store, approval: approval, compact: true)
                                    Button("拒绝") { store.decide(false, for: approval.id) }
                                    Button(approval.allowTitle) { store.decide(true, for: approval.id) }.buttonStyle(.borderedProminent)
                                }.id(approval.id)
                            } else {
                                if let plan = turn.plan, !plan.isEmpty {
                                    let done = plan.filter { $0.status == .completed }.count
                                    let active = plan.first { $0.status == .inProgress }?.title ?? "步骤已完成"
                                    Label("工作规划 \(done)/\(plan.count) · \(active)", systemImage: "checklist")
                                        .lineLimit(1).font(.caption).foregroundStyle(Ink.secondary)
                                }
                                if let step = turn.steps.last {
                                    Label((toolTitles[step.name] ?? step.name) + " · " + step.label,
                                          systemImage: step.ok ? "checkmark.circle" : "exclamationmark.circle")
                                        .lineLimit(2).font(.caption).foregroundStyle(Ink.secondary)
                                }
                                HStack {
                                    Button("查看会话") { show(active) }.buttonStyle(.link)
                                    Spacer()
                                    Button("停止任务") {
                                        store.stop(chatID: active.id)
                                    }.disabled(store.isStopping(active.id))
                                }
                            }
                        }.padding(16).background(Ink.rail)
                        Divider()
                    }
                }
                if store.chats.count > 5 {
                    TextField("搜索会话或项目", text: $query).textFieldStyle(.roundedBorder)
                        .padding(.horizontal, 15).padding(.top, 12)
                }
                ForEach(paths, id: \.self) { path in
                    Label((path as NSString).lastPathComponent, systemImage: "folder")
                        .font(.system(size: 12, weight: .medium)).lineLimit(1).foregroundStyle(Ink.secondary)
                        .padding(.horizontal, 17).padding(.top, 16).padding(.bottom, 6).help(path)
                    ForEach(projects[path] ?? []) { chat in
                        ActivityRow(chat: chat, title: store.displayTitle(for: chat)) { show(chat) }
                    }
                }
                if visible.isEmpty {
                    Text("没有匹配的会话").foregroundStyle(Ink.secondary).padding(20)
                }
            }.padding(.bottom, 12)
        }
    }
}

private struct ActivityRow: View {
    let chat: Chat
    let title: String
    let open: () -> Void
    @State private var hovered = false

    private var status: String {
        switch chat.turns.last?.state {
        case .complete: return "已完成"
        case .failed: return "失败"
        case .stopped: return "已停止"
        case .working: return "运行中"
        case nil: return chat.kind.rawValue
        }
    }

    var body: some View {
        Button(action: open) {
            HStack(spacing: 10) {
                if let group = chat.group { GroupPicture(members: group.distinctPortraits.members, size: 32) }
                else if let contact = chat.contact { MemberAvatar(member: contact.member, size: 32) }
                else { BrandMark(size: 27).frame(width: 32) }
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(title).lineLimit(1).font(.system(size: 13, weight: .semibold))
                        Spacer(minLength: 5)
                        Text(status).font(.caption).foregroundStyle(chat.turns.last?.state == .failed ? Ink.caution : Ink.secondary)
                    }
                    Text(chat.activitySummary).lineLimit(1).font(.caption).foregroundStyle(Ink.secondary)
                }
            }.padding(.horizontal, 9).frame(height: 54).contentShape(Rectangle())
                .background(hovered ? Ink.tint : .clear, in: RoundedRectangle(cornerRadius: 9))
        }.buttonStyle(.plain).padding(.horizontal, 8).onHover { hovered = $0 }
            .accessibilityLabel("打开" + title).accessibilityValue(status)
    }
}

private struct UsagePane: View {
    @ObservedObject var store: Workspace
    @ObservedObject var providers: ProviderUsageStore
    @State private var days = 1

    private func seriesPoints(since cutoff: Date) -> [UsageSeriesPoint] {
        let formatter = DateFormatter()
        formatter.dateFormat = days == 1 ? "HH:mm" : "M/d HH:mm"
        var raw: [(Date, String, Int, Int)] = []
        for chat in store.chats {
            for turn in chat.turns {
                guard let started = turn.startedAt, started >= cutoff,
                      let u = turn.usage, u.reported > 0 else { continue }
                raw.append((started, "\(formatter.string(from: started)) · \(store.displayTitle(for: chat).prefix(12))", u.input, u.output))
            }
        }
        return raw.sorted { $0.0 < $1.0 }.suffix(24).enumerated().map { idx, item in
            UsageSeriesPoint(id: "\(idx)-\(item.0.timeIntervalSince1970)", label: item.1,
                             inputTokens: item.2, outputTokens: item.3)
        }
    }

    var body: some View {
        let start = Calendar.current.startOfDay(for: Date())
        let cutoff = Calendar.current.date(byAdding: .day, value: 1 - days, to: start) ?? start
        let usage = store.usage(since: cutoff)
        let points = seriesPoints(since: cutoff)
        return ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("应用内模型用量").font(.headline)
                    Spacer()
                    Picker("时间范围", selection: $days) {
                        Text("今天").tag(1)
                        Text("近 7 天").tag(7)
                        Text("近 30 天").tag(30)
                    }.labelsHidden().fixedSize()
                }
                MagneticUsageChart(points: points)
                if usage.reported > 0 {
                    HStack {
                        Text("累计输入 " + usage.input.formatted())
                        Spacer()
                        Text("累计输出 " + usage.output.formatted())
                        Spacer()
                        Text("共 \(usage.calls) 次推理")
                    }.font(.callout).foregroundStyle(Ink.secondary).monospacedDigit()
                    if usage.reported < usage.calls { Text("部分推理未返回用量。").font(.caption).foregroundStyle(Ink.secondary) }
                } else {
                    Text("这段时间还没有模型回传的用量。").foregroundStyle(Ink.secondary)
                }
                ForEach(store.recentChats) { chat in
                    let total = chat.turns.reduce(0) { value, turn in
                        value + ((turn.startedAt ?? .distantPast) >= cutoff ? turn.usage?.total ?? 0 : 0)
                    }
                    if total > 0 {
                        HStack {
                            Text(store.displayTitle(for: chat)).lineLimit(1)
                            Spacer()
                            Text(total.formatted()).monospacedDigit()
                        }.font(.callout)
                    }
                }
                Divider().padding(.vertical, 3)
                Toggle("汇总本机 Codex 与 Claude Code 用量", isOn: Binding(
                    get: { providers.enabled }, set: { enabled in
                        if enabled { providers.start() } else { providers.stop() }
                    })).toggleStyle(.switch).controlSize(.small)
                if providers.enabled {
                    ForEach(providers.results) { provider in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(provider.name).font(.headline)
                            if provider.hasUsage {
                                Text("\((provider.inputTokens + provider.outputTokens).formatted()) Token · \(provider.sessions) 段会话")
                            }
                            if !provider.hasUsage || provider.partial { Text(provider.statusLabel).foregroundStyle(Ink.secondary) }
                            Text(provider.quotaLabel).font(.caption).foregroundStyle(Ink.secondary)
                        }
                    }
                    HStack {
                        if let date = providers.updatedAt { Text("今天更新于 \(date, style: .time)").font(.caption) }
                        Spacer()
                        Button(providers.isRefreshing ? "更新中…" : "刷新用量") { providers.refresh() }.disabled(providers.isRefreshing)
                    }
                } else {
                    Text("开启后，每分钟从本机日志汇总今天的用量和已报告的额度。配对设备可查看汇总。")
                        .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
                }
                if providers.agentHUDInstalled {
                    Button("打开 Agent HUD") { providers.openAgentHUD() }
                }
            }.padding(18).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

private struct PairingPane: View {
    @ObservedObject var hub: RemoteHub
    @State private var host = ""
    @State private var revoke = false
    @State private var copied = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 13) {
                Toggle("允许 iPhone 和 Apple Watch 连接", isOn: Binding(
                    get: { hub.running }, set: { value in
                        if value { hub.start() } else { hub.stop() }
                    })).toggleStyle(.switch).font(.headline).controlSize(.small)
                    .accessibilityLabel("允许远程连接")
                if !hub.status.isEmpty && !hub.hasPairingCode {
                    Text(hub.status).font(.callout).foregroundStyle(Ink.secondary).textSelection(.enabled)
                }
                if hub.running || hub.deviceCount > 0 {
                    Text("已配对 \(hub.deviceCount) 台设备").font(.callout)
                }
                if hub.running {
                    if hub.hasPairingCode {
                        if let link = hub.pairingURL(for: host.trimmingCharacters(in: .whitespacesAndNewlines)) {
                            PairCode(link: link).frame(maxWidth: .infinity)
                            Text("用装有「本地助手」的 iPhone 扫码。配对码 5 分钟内有效，使用一次后失效。")
                                .font(.callout).fixedSize(horizontal: false, vertical: true)
                            HStack {
                                Button(copied ? "已复制" : "复制配对链接") {
                                    let pasteboard = NSPasteboard.general
                                    pasteboard.clearContents()
                                    pasteboard.setString(link, forType: .string)
                                    let change = pasteboard.changeCount
                                    copied = true
                                    DispatchQueue.main.asyncAfter(deadline: .now() + 60) {
                                        if pasteboard.changeCount == change { pasteboard.clearContents() }
                                        copied = false
                                    }
                                }
                                Spacer()
                                Button("换一个码") { hub.newPairing() }
                            }.onChange(of: link) { _, _ in copied = false }
                        } else {
                            Text("请填写 iPhone 可以访问的 Mac 地址。").foregroundStyle(Ink.caution)
                        }
                        DisclosureGroup("连接地址") {
                            VStack(alignment: .leading, spacing: 7) {
                                HStack {
                                    TextField(hub.addresses.first ?? "Mac 主机名或 IP", text: $host).textFieldStyle(.roundedBorder)
                                        .accessibilityLabel("Mac 连接地址")
                                    if !hub.addresses.isEmpty {
                                        Menu("选取") {
                                            ForEach(hub.addresses, id: \.self) { address in Button(address) { host = address } }
                                        }.fixedSize()
                                    }
                                }
                                Text("在外使用时，请填写手机能访问的专用网络地址。").font(.caption).foregroundStyle(Ink.secondary)
                                Text("证书指纹").font(.caption).foregroundStyle(Ink.secondary)
                                Text(verbatim: hub.fingerprint).font(.system(.caption, design: .monospaced))
                                    .textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                            }.padding(.top, 6)
                        }
                    } else {
                        Button("配对新设备") { copied = false; hub.newPairing() }
                    }
                }
                if hub.canRevoke {
                    Button("撤销全部配对…", role: .destructive) { revoke = true }
                }
                Divider()
                Text("配对设备可查看会话、发起任务和审批单次工具调用。成员私聊沿用来源群的工作目录。请保持 Mac 唤醒，并让本地助手运行。")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            }.padding(18).frame(maxWidth: .infinity, alignment: .leading)
        }
        .alert("撤销全部配对？", isPresented: $revoke) {
            Button("取消", role: .cancel) {}
            Button("撤销配对", role: .destructive) { hub.revokeAll() }
        } message: { Text("所有已连接的设备都需要重新配对。") }
    }
}

private struct PairCode: View {
    let link: String
    var body: some View {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(link.utf8)
        filter.correctionLevel = "M"
        return Group {
            if let output = filter.outputImage,
               let image = CIContext().createCGImage(output, from: output.extent) {
                Image(decorative: image, scale: 1).interpolation(.none).resizable()
                    .frame(width: 180, height: 180).padding(14).background(.white)
                    .accessibilityElement(children: .ignore).accessibilityLabel("远程设备一次性配对二维码")
            }
        }
    }
}
