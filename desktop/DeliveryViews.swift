import SwiftUI

// One native menu owns the '+' anchor. Editors open from that anchor after
// menu dismissal so the file chooser, letter draft and delivery form have a
// stable parent even when the transcript scrolls or a run starts.
struct ComposerAddMenu: View {
    @ObservedObject var store: Workspace
    let chatID: UUID
    let triggers: [(handle: String, scope: String, detail: String, isRule: Bool)]
    let insertSkill: (String) -> Void
    let sentLetter: () -> Void
    let restoreFocus: () -> Void

    private enum Panel: String, Identifiable {
        case letter, delivery, skills
        var id: String { rawValue }
    }
    @State private var panel: Panel?
    @State private var recipientID: UUID?
    @State private var letterDraft = ""
    @State private var letterHistory = false

    var body: some View {
        Menu {
            Button("添加文件或文件夹…", systemImage: "paperclip") {
                if store.selected == chatID { store.chooseAttachments() }
            }
            .disabled(store.busyHere && !store.liveHere)
            .help("支持 PDF、Office、图片、代码目录，也可直接拖入输入框")
            if !triggers.isEmpty {
                Button("调用技能…", systemImage: "dollarsign") { panel = .skills }
                    .help("插入技能或按需规则，也可直接输入 $")
            }
            Divider()
            if !store.showingWorkflow && !store.busyHere {
                Menu("挂载 SOP", systemImage: "square.stack.3d.up") { SOPMenuContents(store: store) }
                    .disabled(store.chat.sendingUnavailableReason != nil)
            }
            Button(store.chat.draftGoal == nil ? "设置交付要求…" : "修改交付要求…",
                   systemImage: "doc.badge.gearshape") { panel = .delivery }
                .disabled(store.liveHere)
            if store.chat.contact?.member.agentID != nil && !store.chat.memoryOnly {
                Divider()
                Button("给 Agent 传信…", systemImage: "envelope") { panel = .letter }
                    .help("让\(store.chat.recipient)给另一位 Agent 写信，或查看往来信件")
            }
        } label: {
            Image(systemName: "plus").font(.system(size: 16, weight: .medium))
                .foregroundStyle(Ink.text).frame(width: 30, height: 32).contentShape(Rectangle())
        }
        .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
        .accessibilityLabel("添加内容").help("添加附件、技能、SOP 或交付要求")
        .popover(item: $panel, arrowEdge: .top) { item in
            Group {
                switch item {
                case .letter:
                    AgentLetterPanel(store: store, source: chatID, recipientID: $recipientID,
                                     draft: $letterDraft, history: $letterHistory) {
                        panel = nil
                        sentLetter()
                    }
                case .delivery:
                    DeliveryGoalEditor(store: store, chatID: chatID)
                case .skills:
                    skills
                }
            }
            .foregroundStyle(Ink.text).preferredColorScheme(.dark)
            .onDisappear { if store.selected == chatID { restoreFocus() } }
        }
    }

    private var skills: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 4) {
                Text("可用技能与按需规则").font(.system(size: 13, weight: .semibold))
                    .padding(.horizontal, 8).padding(.vertical, 5)
                ForEach(triggers, id: \.handle) { item in
                    Button {
                        panel = nil
                        if store.selected == chatID { insertSkill(item.handle) }
                    } label: {
                        HStack(spacing: 8) {
                            Image(systemName: item.isRule ? "doc.badge.gearshape" : "book.pages")
                                .foregroundStyle(Ink.accent).frame(width: 16)
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text("$" + item.handle).font(.system(size: 12.5, weight: .semibold, design: .monospaced))
                                        .lineLimit(1).truncationMode(.middle)
                                    Text(item.scope).font(.system(size: 11)).foregroundStyle(Ink.secondary)
                                }
                                if !item.detail.isEmpty {
                                    Text(item.detail).font(.system(size: 11)).foregroundStyle(Ink.secondary).lineLimit(1)
                                }
                            }
                            Spacer()
                        }
                        .padding(.horizontal, 8).padding(.vertical, 5).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).help(item.detail)
                }
            }
        }.frame(width: 300, height: min(310, 36 + CGFloat(triggers.count) * 44)).padding(8)
    }
}

struct ComposerExecutionMenu: View {
    @ObservedObject var store: Workspace
    let chatID: UUID
    let availableWidth: CGFloat

    private enum Panel: String, Identifiable {
        case verification, policy
        var id: String { rawValue }
    }
    @State private var panel: Panel?
    private var verifying: Bool { store.chat.verificationGate?.enabled == true }
    private var tools: Bool { store.chat.group?.workspaceTools == true }

    var body: some View {
        Menu {
            if store.chat.group != nil {
                Toggle("工作区工具", isOn: Binding(get: { tools }, set: { value in
                    if store.selected == chatID && value != tools { store.toggleGroupTools() }
                }))
                .help(store.chat.memoryOnly ? "仅使用本工作区已绑定的工具，刷新、登记和发送需另行确认。" :
                          "允许执行成员使用文件、Mac 和 MCP 工具。终端命令遵循审批策略，MCP 调用逐次确认。")
                .disabled(store.busyHere)
            }
            if store.supportsDirectRead(store.chat) {
                Toggle("自动只读", isOn: Binding(get: { store.directReadEnabled(store.chat) }, set: { value in
                    if store.selected == chatID && value != store.directReadEnabled(store.chat) {
                        store.toggleDirectRead(store.chat)
                    }
                }))
                .help("仅免确认本人直接提出且范围明确的只读查询。刷新、登记和发送仍需确认。")
                .disabled(store.busyHere)
            }
            Button(verifying ? "验收门禁 · 已开启…" : "验收门禁 · 关闭…",
                   systemImage: verifying ? "checkmark.seal.fill" : "checkmark.seal") { panel = .verification }
            Divider()
            Button("命令审批 · " + store.commandPolicy.label + "…", systemImage: store.commandPolicy.icon) { panel = .policy }
            Text("审批策略适用于所有会话。")
        } label: {
            HStack(spacing: 6) {
                Image(systemName: store.commandPolicy.icon)
                if availableWidth >= 300 { Text(store.commandPolicy.label) }
                Image(systemName: "slider.horizontal.3").padding(.leading, availableWidth >= 300 ? 9 : 2)
                if availableWidth >= 445 { Text("执行设置") }
            }
            .font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.secondary)
            .frame(height: 32).contentShape(Rectangle())
        }
        .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize()
        .accessibilityLabel("执行设置").accessibilityValue("命令审批，" + store.commandPolicy.label)
        .help("执行设置 · 命令审批使用" + store.commandPolicy.label + (verifying ? " · 已开启验收" : ""))
        .popover(item: $panel, arrowEdge: .top) { item in
            switch item {
            case .verification:
                VerificationGateEditor(store: store, chatID: chatID)
            case .policy:
                VStack(alignment: .leading, spacing: 8) {
                    Text("审批策略适用于所有会话，信任的命令仅在当前工作目录生效。")
                        .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
                    CommandPolicyControls(store: store)
                }.padding(16).frame(width: 354).foregroundStyle(Ink.text).preferredColorScheme(.dark)
            }
        }
    }
}

private struct VerificationGateEditor: View {
    @ObservedObject var store: Workspace
    let chatID: UUID
    @Environment(\.dismiss) private var dismiss
    @State private var command: String

    init(store: Workspace, chatID: UUID) {
        self.store = store
        self.chatID = chatID
        _command = State(initialValue: store.chat.verificationGate?.command ?? "")
    }

    private var config: VerificationGateConfig { store.chat.verificationGate ?? VerificationGateConfig() }
    private var trimmedCommand: String { command.trimmingCharacters(in: .whitespacesAndNewlines) }

    // Switches take effect for the next turn. A partially typed command must
    // never become executable just because the popover lost focus.
    private func setting(_ key: WritableKeyPath<VerificationGateConfig, Bool>) -> Binding<Bool> {
        Binding(get: { config[keyPath: key] }, set: { newValue in
            guard store.selected == chatID else { return }
            var updated = config
            updated[keyPath: key] = newValue
            store.setVerificationGate(updated, for: chatID)
        })
    }

    private func saveCommand() {
        guard store.selected == chatID else { return }
        if trimmedCommand != config.command {
            var updated = config
            updated.command = trimmedCommand
            store.setVerificationGate(updated, for: chatID)
        }
        dismiss()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Toggle("验收门禁", isOn: setting(\.enabled))
                .font(.headline).toggleStyle(.switch).controlSize(.small)
            Text("设置从本会话下一轮生效。开启后，助手改动文件时会自动执行验收命令，运行项目代码。请仅对可信项目开启，高风险命令仍需审批。")
                .font(.callout).foregroundStyle(Ink.secondary)
                .fixedSize(horizontal: false, vertical: true)
            Divider()
            VStack(alignment: .leading, spacing: 6) {
                Text("验收命令").font(.body.weight(.medium))
                TextField("自动识别项目测试", text: $command)
                    .font(.system(.body, design: .monospaced))
                    .textFieldStyle(.roundedBorder).autocorrectionDisabled()
                    .accessibilityLabel("验收命令，留空自动识别项目测试")
                    .onSubmit(saveCommand)
                Text("填入一条命令，例如 swift test。留空自动识别，未识别到测试命令时仅核验改动文件。")
                    .font(.callout).foregroundStyle(Ink.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            VStack(alignment: .leading, spacing: 6) {
                Toggle("失败自愈", isOn: setting(\.autoRepair))
                    .toggleStyle(.switch).controlSize(.small).disabled(!config.enabled)
                Text("验收失败时将报错发送给当前模型，自动修复并复验一次。")
                    .font(.callout).foregroundStyle(Ink.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            HStack {
                Spacer()
                Button(action: saveCommand) {
                    Text(trimmedCommand == config.command ? "完成" : "保存命令")
                        .font(.system(size: 12.5, weight: .semibold)).foregroundStyle(Ink.onAccent)
                        .padding(.horizontal, 16).frame(height: 30)
                        .background(Ink.accent, in: Capsule())
                }
                .buttonStyle(InteractivePressStyle()).keyboardShortcut(.defaultAction)
            }
        }
        .padding(16).frame(width: 354, alignment: .leading)
        .tint(Ink.success).foregroundStyle(Ink.text).preferredColorScheme(.dark)
    }
}

struct DeliveryReportCard: View {
    @ObservedObject var store: Workspace
    let chatID: UUID
    let turn: Turn
    let openReview: (() -> Void)?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var expanded = false
    @State private var confirming = false
    @State private var restoring = false
    @State private var failure = ""

    private var checkpoint: TurnCheckpoint? {
        guard let checkpoint = turn.checkpoint, !checkpoint.files.isEmpty else { return nil }
        return checkpoint
    }
    private var files: [CheckpointFile] {
        let entries = checkpoint?.files ?? turn.deliveryReport?.changedFiles ?? []
        return restored ? entries : entries.filter { !turn.restored($0.path) }
    }
    private var restored: Bool { checkpoint?.restoredAt != nil }
    private var canRestore: Bool {
        !restoring && !restored && store.selected == chatID && !store.isRunning(chatID)
            && store.canRestoreCheckpoint(chatID: chatID, turnID: turn.id)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let report = turn.deliveryReport {
                summary(report)
            }
            if confirming {
                confirmation
            } else if let report = turn.deliveryReport {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 12) {
                        disclosure
                        Text(report.fileBreakdown).foregroundStyle(Ink.secondary).monospacedDigit()
                    }.fixedSize()
                    disclosure
                }
                if expanded {
                    fileList
                    details(report)
                }
                actionRow
            } else {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 17) { disclosure; rollbackButton; reviewButton }.fixedSize()
                    VStack(alignment: .leading, spacing: 6) {
                        disclosure
                        actionRow
                    }
                }
                if expanded { fileList }
            }
            if restored && failure.isEmpty {
                Label("已回滚至提问前状态", systemImage: "checkmark.circle.fill")
                    .foregroundStyle(Ink.success)
            } else if restored {
                Text(verbatim: failure).foregroundStyle(Ink.caution).textSelection(.enabled)
            }
        }
        .font(.system(size: 12)).foregroundStyle(Ink.text)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(turn.deliveryReport == nil ? 0 : 13)
        .background {
            if turn.deliveryReport != nil {
                let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
                VisualEffectGlass(material: .hudWindow, blendingMode: .withinWindow)
                    .clipShape(shape)
                shape.fill(Ink.received.opacity(0.86))
                shape.strokeBorder(Ink.line, lineWidth: 0.85)
            }
        }
        .accessibilityElement(children: .contain)
    }

    private func summary(_ report: DeliveryReport) -> some View {
        let title = Text("交付验收报告").font(.system(size: 13, weight: .semibold)).accessibilityAddTraits(.isHeader)
        let badge = statusBadge(report)
        return VStack(alignment: .leading, spacing: 7) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) { title; badge }.fixedSize()
                VStack(alignment: .leading, spacing: 5) { title; badge }
            }
            if !report.command.isEmpty {
                Label {
                    Text(verbatim: report.command)
                        .font(.system(size: 12, design: .monospaced))
                        .lineLimit(expanded ? nil : 1).truncationMode(.middle)
                        .textSelection(.enabled).help(report.command)
                } icon: { Image(systemName: "terminal").foregroundStyle(Ink.secondary) }
            }
            let timing = Text("耗时 \(report.durationMs) ms")
            let result = report.status == "verified_files" ? "未运行测试"
                : report.exitCode.map { "退出码 \($0)" } ?? "无退出码"
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) {
                    timing
                    Text(result)
                    if let diff = report.diffSummary { Text("Git 行数 \(diff)") }
                }.fixedSize()
                VStack(alignment: .leading, spacing: 4) {
                    timing
                    Text(result)
                    if let diff = report.diffSummary { Text("Git 行数 \(diff)") }
                }
            }.monospacedDigit().foregroundStyle(Ink.secondary)
        }
    }

    private func statusBadge(_ report: DeliveryReport) -> some View {
        let label: String, symbol: String, color: Color
        let retries = report.repairAttempts > 0 ? " · 返工 \(report.repairAttempts) 次" : ""
        switch report.status {
        case "passed", "repaired":
            label = retries.isEmpty ? "验收通过" : "自愈修复后通过" + retries
            symbol = "checkmark.seal.fill"
            color = Ink.success
        case "verified_files":
            label = "文件核验通过"
            symbol = "doc.text.magnifyingglass"
            color = Ink.accent
        default:
            label = "验收未通过" + retries
            symbol = "exclamationmark.triangle.fill"
            color = Ink.caution
        }
        return Label(label, systemImage: symbol)
            .font(.system(size: 12, weight: .medium)).foregroundStyle(color)
            .padding(.horizontal, 9).padding(.vertical, 4)
            .fixedSize(horizontal: false, vertical: true)
            .background(color.opacity(0.11), in: RoundedRectangle(cornerRadius: 11))
    }

    private var disclosure: some View {
        let title = (checkpoint == nil ? "" : "检查点 · ") + "本轮改动 \(files.count) 个文件"
        return Button {
            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.18)) { expanded.toggle() }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: checkpoint == nil ? "doc.on.doc" : "clock.arrow.circlepath")
                ViewThatFits(in: .horizontal) {
                    Text(title).fixedSize()
                    Text(checkpoint == nil ? "\(files.count) 个文件" : "检查点 · \(files.count)")
                }
                Image(systemName: expanded ? "chevron.up" : "chevron.down")
                    .font(.system(size: 10, weight: .semibold)).foregroundStyle(Ink.secondary)
            }
            .font(.system(size: 12, weight: .medium)).monospacedDigit()
            .padding(.horizontal, 11).frame(minHeight: 29)
            .background {
                VisualEffectGlass(material: .hudWindow, blendingMode: .withinWindow).clipShape(Capsule())
                Capsule().fill(Ink.tint.opacity(0.82))
                Capsule().strokeBorder(Ink.line, lineWidth: 0.85)
            }
        }
        .buttonStyle(InteractivePressStyle())
        .accessibilityLabel(title).accessibilityValue(expanded ? "已展开" : "已收起")
        .help((expanded ? "收起" : "展开") + (turn.deliveryReport == nil ? "改动文件" : "改动文件与验收详情"))
    }

    private var fileList: some View {
        VStack(alignment: .leading, spacing: 7) {
            ForEach(files) { file in
                HStack(alignment: .firstTextBaseline, spacing: 7) {
                    Text(file.action == "created" ? "新建" : "修改")
                        .foregroundStyle(Ink.secondary).fixedSize()
                    Text(verbatim: file.path)
                        .font(.system(size: 12, design: .monospaced))
                        .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                    Spacer(minLength: 0)
                    if let bytes = file.bytes {
                        Text(ByteCountFormatter.string(fromByteCount: Int64(bytes), countStyle: .file))
                            .foregroundStyle(Ink.secondary).monospacedDigit()
                    }
                }
            }
        }
    }

    @ViewBuilder private func details(_ report: DeliveryReport) -> some View {
        Divider()
        Text("验收输出节选").fontWeight(.semibold)
        if report.outputExcerpt.isEmpty {
            Text("没有输出记录").foregroundStyle(Ink.secondary)
        } else {
            ScrollView {
                Text(verbatim: report.outputExcerpt)
                    .textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
            }.frame(maxHeight: 168).scrollBounceBehavior(.basedOnSize)
        }
        if let verdict = report.reviewerVerdict, !verdict.isEmpty {
            Text("评审员复核").fontWeight(.semibold)
            Text(verbatim: verdict).textSelection(.enabled)
        }
    }

    @ViewBuilder private var actionRow: some View {
        if openReview != nil || (checkpoint != nil && !restored) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 17) { reviewButton; rollbackButton }.fixedSize()
                VStack(alignment: .leading, spacing: 3) { reviewButton; rollbackButton }
            }
        }
    }

    @ViewBuilder private var reviewButton: some View {
        if let openReview {
            Button(action: openReview) { Label("查看改动 Diff", systemImage: "plus.forwardslash.minus").frame(minHeight: 25) }
                .buttonStyle(InteractivePressStyle()).foregroundStyle(Ink.accent)
                .help("逐行审阅当前 Git 工作区，可能包含其他轮次的改动。")
        }
    }

    @ViewBuilder private var rollbackButton: some View {
        if checkpoint != nil && !restored {
            let available = canRestore
            Button {
                failure = ""
                confirming = true
            } label: {
                Label("回滚本轮改动", systemImage: "arrow.uturn.backward").frame(minHeight: 25)
            }
            .buttonStyle(InteractivePressStyle()).disabled(!available)
            .foregroundStyle(available ? Ink.accent : Ink.secondary.opacity(0.65))
            .help(available ? "先查看将被覆盖或删除的文件" : "工作区正在使用或此检查点不可恢复。")
        }
    }

    private var confirmation: some View {
        VStack(alignment: .leading, spacing: 9) {
            if !restored {
                HStack {
                    Text("回滚 \(files.count) 个文件").fontWeight(.semibold)
                    Spacer()
                    Button("取消") { confirming = false }.disabled(restoring)
                }
                Text("将恢复改动前的文件并删除本轮新建的文件。后续人工改动会阻止回滚，请在成果中单独核对。")
                    .foregroundStyle(Ink.caution).fixedSize(horizontal: false, vertical: true)
                fileList
                if !failure.isEmpty {
                    Text(verbatim: failure).foregroundStyle(Ink.caution).textSelection(.enabled)
                } else if !restoring && !canRestore {
                    Text("工作区正在使用或此检查点不可恢复。").foregroundStyle(Ink.caution)
                }
            }
            AsyncCompleteButton(title: "确认回滚本轮改动", prominent: false, disabled: !canRestore) { done in
                failure = ""
                restoring = true
                Task { @MainActor in
                    do {
                        try await store.restoreCheckpoint(chatID: chatID, turnID: turn.id)
                        done(true)
                        // Keep this button mounted after restoredAt is published so
                        // the real completion animation is visible.
                        try? await Task.sleep(for: .milliseconds(1150))
                        confirming = false
                    } catch {
                        failure = error.localizedDescription
                        done(false)
                        // A successful disk restore can still fail to save chat history.
                        if store.chat.turns.first(where: { $0.id == turn.id })?.checkpoint?.restoredAt != nil {
                            confirming = false
                        }
                    }
                    restoring = false
                }
            }
        }
    }
}
