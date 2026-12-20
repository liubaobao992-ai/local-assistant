import SwiftUI

struct OrchestrationInspector: View {
    @ObservedObject var store: Workspace
    let chat: Chat
    @Binding var tab: DeskTab

    var body: some View {
        VStack(spacing: 0) {
            Picker("会话详情", selection: $tab) {
                ForEach(DeskTab.allCases, id: \.self) { item in
                    Text(label(item)).tag(item)
                }
            }.labelsHidden().pickerStyle(.segmented).padding(.horizontal, 12).frame(height: 55)
                .accessibilityLabel("切换分工、变更或队列")
            Divider()
            HStack(spacing: 6) {
                Image(systemName: chat.memoryOnly ? "lock.fill" : "scope").font(.caption)
                Text(verbatim: store.displayTitle(for: chat)).lineLimit(1).truncationMode(.middle)
                Spacer(minLength: 0)
            }.font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.secondary)
                .padding(.horizontal, 15).padding(.top, 12)
            Group {
                switch tab {
                case .work: DeskWork(store: store, chat: chat)
                case .changes: DeskChanges(store: store, chat: chat)
                case .queue: DeskQueueView(store: store, chat: chat)
                }
            }.id(chat.id)
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func label(_ item: DeskTab) -> String {
        let count = store.deskQueues[chat.id]?.items.count ?? 0
        if item == .queue && count > 0 { return "队列 \(count)" }
        return item.rawValue
    }
}

private struct DeskWork: View {
    @ObservedObject var store: Workspace
    let chat: Chat
    @State private var expanded = Set<String>()
    private var turn: Turn? { chat.turns.last }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                if let turn {
                    let steps = progress(turn)
                    let done = steps.filter { $0.status == .completed }.count
                    if !turn.question.isEmpty {
                        Text(verbatim: turn.question).font(.system(size: 14, weight: .semibold))
                            .lineLimit(4).fixedSize(horizontal: false, vertical: true)
                            .textSelection(.enabled).help(turn.question)
                    }
                    if !steps.isEmpty {
                        HStack {
                            Text(turn.teamBoard?.isEmpty == false ? "团队任务" : "任务进度")
                                .font(.system(size: 12, weight: .medium))
                            Spacer()
                            Text("\(done) / \(steps.count)").monospacedDigit().font(.caption)
                        }.foregroundStyle(Ink.secondary)
                        ProgressView(value: Double(done), total: Double(steps.count)).controlSize(.small)
                            .tint(Ink.success).accessibilityLabel("已完成 \(done) 个，共 \(steps.count) 个步骤")
                        VStack(alignment: .leading, spacing: 0) {
                            ForEach(steps) { step in
                                item(step, last: step.id == steps.last?.id)
                            }
                        }
                    } else if let plan = turn.plan, !plan.isEmpty {
                        ForEach(plan) { step in
                            Label(step.title, systemImage: icon(step.status)).font(.callout)
                        }
                    } else {
                        let status = store.deskStatus(chat)
                        Label(store.isRunning(chat.id) ? store.activityStatus(for: chat.id) : status.rawValue,
                              systemImage: status.symbol)
                            .font(.callout).foregroundStyle(status.color)
                        if let report = turn.deliveryReport {
                            Text(report.activitySummary).font(.callout)
                        }
                    }
                    if let outstanding = turn.blackboard?.items.filter({ !$0.isClosed }), !outstanding.isEmpty {
                        Divider()
                        Text("待回应").font(.headline)
                        ForEach(outstanding) { item in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(verbatim: item.title).font(.callout)
                                Text(item.from + " → " + item.to).font(.caption).foregroundStyle(Ink.secondary)
                            }
                        }
                    }
                    if !turn.steps.isEmpty {
                        Divider()
                        Text("最近操作").font(.system(size: 13, weight: .semibold))
                        ForEach(turn.steps.suffix(4)) { step in
                            HStack(alignment: .firstTextBaseline, spacing: 6) {
                                Image(systemName: step.ok ? "checkmark" : "exclamationmark.triangle")
                                    .font(.caption).foregroundStyle(step.ok ? Ink.success : Ink.caution)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(verbatim: toolTitles[step.name] ?? step.name).font(.callout)
                                    if !step.label.isEmpty {
                                        Text(verbatim: step.label).font(.caption).foregroundStyle(Ink.secondary)
                                            .lineLimit(2).truncationMode(.middle)
                                    }
                                }
                            }
                        }
                    }
                    if let receipt = store.missions.first(where: { $0.linkedTurnID == turn.id && $0.linkedChatID == chat.id }) {
                        Button { store.showMissionControl() } label: {
                            Label(receipt.stage.title, systemImage: "square.grid.2x2")
                        }.buttonStyle(.link)
                    }
                } else {
                    Text("还没有任务").font(.headline)
                    Text("在会话里发送第一项需求，成员的分工和执行进度会显示在这里。")
                        .font(.callout).foregroundStyle(Ink.secondary)
                }
                if let group = chat.group {
                    Divider()
                    Text("成员 · \(group.members.count)").font(.system(size: 13, weight: .semibold))
                    ForEach(group.members) { member in
                        HStack(spacing: 7) {
                            MemberAvatar(member: member, size: 24)
                            Text(verbatim: member.name).font(.callout).lineLimit(1)
                            Spacer(minLength: 0)
                            if let progress = role(member) {
                                Text(progress).font(.caption).foregroundStyle(Ink.secondary)
                            }
                        }.help(member.role)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading).padding(16)
        }
        if let turn, chat.group != nil || turn.workflow != nil || turn.plan?.isEmpty == false {
            Divider()
            Button {
                store.focusDesk(chat.id)
                store.showWorkflow(turn.id)
                store.studioSection = .chat
            } label: {
                Label("打开流程画布", systemImage: "point.3.connected.trianglepath.dotted")
                    .frame(maxWidth: .infinity).frame(height: 25)
            }.buttonStyle(.bordered).padding(12)
        }
    }

    private func role(_ member: GroupMember) -> String? {
        let live = store.liveState(for: chat.id)
        if live.concurrent.contains(member.id) || store.speakingMember(for: chat.id) == member.id {
            return live.isPaused ? "已暂停" : store.approval(for: chat.id) != nil ? "待确认" : "执行中"
        }
        if live.queue.contains(member.id), turn?.workflow?.nodes.contains(where: {
            $0.memberID == member.id && $0.status == .pending
        }) != false { return "等待接手" }
        let n = turn?.replies?.filter { $0.member.id == member.id }.count ?? 0
        return n == 0 ? nil : "\(n) 次发言"
    }

    private func icon(_ state: WorkPlanStatus) -> String {
        switch state {
        case .completed: return "checkmark.circle.fill"
        case .inProgress: return "play.circle.fill"
        case .blocked: return "exclamationmark.circle.fill"
        case .pending: return "circle"
        }
    }

    private struct Step: Identifiable {
        let id, memberName, title, text, label: String
        let status: WorkPlanStatus
        var dependency = ""
    }

    private func progress(_ turn: Turn) -> [Step] {
        // The team board tracks assignments. Counting speaking turns instead
        // would make a repeated review look like another completed task.
        if let tasks = turn.teamBoard, !tasks.isEmpty {
            return tasks.map { task in
                let person = task.assigneeName ?? chat.group?.members.first { $0.id == task.assignee }?.name
                let body = [task.detail, task.result].filter { !$0.isEmpty }.joined(separator: "\n")
                return Step(id: turn.id.uuidString + "-" + task.id, memberName: person ?? "待认领",
                            title: task.id + " · " + task.title, text: body, label: task.deskLabel, status: task.deskState,
                            dependency: task.deskDependencyHint(in: tasks))
            }
        }
        let graph = turn.inferredWorkflow(group: chat.group, direct: chat.contact?.member)
        return (graph?.nodes ?? []).filter { $0.phase != "plan" }.map { node in
            Step(id: turn.id.uuidString + "-" + node.id, memberName: node.memberName,
                 title: node.incoming?.task ?? node.title, text: turn.workflowOutput(for: node),
                 label: node.status.label, status: node.status)
        }
    }

    private func item(_ node: Step, last: Bool) -> some View {
        let text = node.text
        let shown = expanded.contains(node.id)
        let color = node.status == .completed ? Ink.success : node.status == .inProgress ? DeskStatus.running.color :
            node.status == .blocked ? Ink.caution : Ink.secondary
        return HStack(alignment: .top, spacing: 9) {
            VStack(spacing: 3) {
                Image(systemName: icon(node.status)).font(.system(size: 14)).foregroundStyle(color)
                    .frame(width: 17, height: 18).accessibilityLabel(node.label)
                if !last { Rectangle().fill(Ink.line).frame(width: 1).frame(maxHeight: .infinity) }
            }
            VStack(alignment: .leading, spacing: 5) {
                Button {
                    if shown { expanded.remove(node.id) } else { expanded.insert(node.id) }
                } label: {
                    HStack(spacing: 5) {
                        Text(verbatim: node.memberName).font(.system(size: 13, weight: .medium)).lineLimit(1)
                        Spacer(minLength: 0)
                        Text(node.label).font(.caption).foregroundStyle(color).fixedSize()
                        if !text.isEmpty {
                            Image(systemName: shown ? "chevron.up" : "chevron.down")
                                .font(.system(size: 9)).foregroundStyle(Ink.secondary)
                        }
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain).disabled(text.isEmpty)
                Text(verbatim: node.title).font(.system(size: 12)).lineSpacing(2)
                    .foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true).lineLimit(shown ? nil : 3)
                if !node.dependency.isEmpty {
                    Label(node.dependency, systemImage: "arrow.triangle.branch")
                        .font(.caption).foregroundStyle(node.status == .blocked ? Ink.caution : Ink.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if shown && !text.isEmpty {
                    Text(verbatim: text).font(.callout).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                }
            }.padding(.bottom, last ? 0 : 17)
        }
    }
}

private struct DeskQueueView: View {
    @ObservedObject var store: Workspace
    let chat: Chat
    @State private var issue = ""
    private var queue: DeskQueue { store.deskQueues[chat.id] ?? DeskQueue() }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 13) {
                if store.isRunning(chat.id), let turn = chat.turns.last {
                    Text(store.activityStatus(for: chat.id)).font(.callout).foregroundStyle(DeskStatus.running.color)
                    Text(verbatim: turn.question).font(.callout).lineLimit(4).textSelection(.enabled)
                    Divider()
                }
                HStack {
                    Text("待办 · \(queue.items.count)").font(.headline)
                    Spacer()
                    if queue.armed {
                        let others = queue.waitingOnPrerequisites || queue.waitingFor.keys.contains { $0 != chat.id }
                        Label(others ? "等待中" : "顺序执行中", systemImage: others ? "clock" : "play.fill")
                            .font(.caption).foregroundStyle(others ? Ink.caution : Ink.success)
                    }
                }
                if !queue.items.isEmpty {
                    DeskQueueConditions(store: store, target: chat.id, queue: queue, issue: $issue)
                }
                let blockers = queue.waitingFor.keys.filter { key in
                    key != chat.id && !queue.prerequisites.contains { $0.id == key }
                }.count
                if blockers > 0 {
                    Text(queue.waitUntilIdle ? "等待其他 \(blockers) 个会话完成，再启动本栏任务。" :
                         "同一工作目录还有 \(blockers) 个会话在执行。本栏将等待它们完成，避免同时改写文件。")
                        .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
                }
                if !issue.isEmpty || !queue.notice.isEmpty {
                    Text(issue.isEmpty ? queue.notice : issue).font(.callout).foregroundStyle(Ink.caution)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if queue.items.isEmpty {
                    Text("在本栏输入需求后点「入队」。可以先排好几项，再一起启动。")
                        .font(.callout).foregroundStyle(Ink.secondary)
                }
                ForEach(Array(queue.items.enumerated()), id: \.element.id) { n, task in
                    HStack(alignment: .top, spacing: 10) {
                        Text("\(n + 1)").monospacedDigit().font(.callout).foregroundStyle(Ink.secondary)
                        VStack(alignment: .leading, spacing: 6) {
                            Text(verbatim: task.prompt).font(.system(size: 13)).lineSpacing(2)
                                .textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                            HStack(spacing: 3) {
                                DeskIcon("arrow.up", "将第 \(n + 1) 项前移") { change(task, .moveUp) }.disabled(n == 0)
                                DeskIcon("square.and.pencil", "放回输入框") { change(task, .restore) }
                                Spacer()
                                DeskIcon("xmark", "移除第 \(n + 1) 项") { change(task, .remove) }
                            }
                        }
                    }
                    Divider()
                }
                Label("队列仅在本次运行中保留。退出应用会清空未执行的任务。", systemImage: "lock")
                    .font(.caption).foregroundStyle(Ink.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                Text("每项完成后再执行下一项。遇到审批会等待，失败或停止后须手动继续。")
                    .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            }.frame(maxWidth: .infinity, alignment: .leading).padding(16)
        }
        if !queue.items.isEmpty {
            Divider()
            if !queue.armed && queue.prerequisites.isEmpty {
                Toggle("等所有会话空闲后开始", isOn: Binding(get: { queue.waitUntilIdle }, set: {
                    store.configureDeskWait($0, in: chat.id)
                }))
                    .toggleStyle(.checkbox).font(.callout)
                    .help("等其他正在执行的任务全部成功再开始。任一任务中断或审批被拒，队列会暂停。")
                    .padding(.horizontal, 12).padding(.top, 12)
            }
            Button {
                issue = ""
                if queue.armed { store.pauseDeskQueue(chat.id) }
                else { store.startDeskQueue(chat.id) }
            } label: {
                Label(actionTitle,
                      systemImage: queue.armed ? "pause.fill" : "play.fill")
                    .frame(maxWidth: .infinity).frame(height: 25)
            }.buttonStyle(.borderedProminent).padding(12)
                .disabled(store.isStopping(chat.id) || queue.hasFailedPrerequisite)
        }
    }

    private var actionTitle: String {
        if queue.armed { return "暂停后续任务" }
        if queue.hasFailedPrerequisite { return "请先处理前置任务" }
        if queue.prerequisites.contains(where: { !$0.satisfied }) { return "前置完成后执行 \(queue.items.count) 项" }
        if queue.waitUntilIdle && !store.runs.isEmpty { return "空闲后执行 \(queue.items.count) 项" }
        return store.isRunning(chat.id) ? "本轮结束后接着执行" : "顺序执行 \(queue.items.count) 项"
    }

    private func change(_ item: DeskItem, _ action: DeskItemAction) {
        do {
            try store.changeDeskItem(item.id, in: chat.id, action: action)
            issue = ""
        } catch { issue = error.localizedDescription }
    }
}

private struct DeskQueueConditions: View {
    @ObservedObject var store: Workspace
    let target: UUID
    let queue: DeskQueue
    @Binding var issue: String

    var body: some View {
        let choices = queue.armed ? [] : store.deskChoices(for: target)
        let titles = store.deskSourceTitles(Set((choices + queue.prerequisites).map(\.id)))
        if !queue.prerequisites.isEmpty || !queue.armed {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 4) {
                    Label("前置任务", systemImage: "arrow.triangle.branch")
                        .font(.system(size: 12, weight: .medium))
                    Spacer(minLength: 0)
                    if !queue.armed {
                        Menu {
                            if choices.isEmpty {
                                Text("其他会话还没有可选任务")
                            }
                            ForEach(choices) { source in
                                Button((titles[source.id] ?? "会话") + " · \(source.remaining) 项") {
                                    do {
                                        try store.addDeskPrerequisite(source.id, to: target)
                                        issue = ""
                                    } catch { issue = error.localizedDescription }
                                }
                            }
                        } label: { Label("添加", systemImage: "plus") }
                        .fixedSize().controlSize(.small)
                        .accessibilityLabel("添加前置会话")
                    }
                }
                ForEach(queue.prerequisites) { source in
                    sourceRow(source, title: titles[source.id] ?? "已移除的会话")
                }
                if queue.prerequisites.isEmpty {
                    Text(choices.isEmpty ? "其他会话有任务在执行或排队时，可以选作前置。" :
                         "可指定要等待的会话，只等待所选任务完成。")
                } else {
                    Text("只等选中时的任务。前置队列需单独启动，跨会话仅同步完成状态。")
                }
            }.font(.caption).foregroundStyle(Ink.secondary)
                .fixedSize(horizontal: false, vertical: true)
            Divider()
        }
    }

    private func sourceRow(_ source: DeskPrerequisite, title: String) -> some View {
        let requiresStart = !source.items.isEmpty && store.deskQueues[source.id]?.armed != true
        let color = source.failure != nil ? DeskStatus.issue.color : source.satisfied ? Ink.success :
            requiresStart ? Ink.caution : DeskStatus.running.color
        let icon = source.failure != nil ? "exclamationmark.triangle" : source.satisfied ? "checkmark.circle" :
            requiresStart ? "pause.circle" : "clock"
        let status = source.failure ?? (source.satisfied ? "已完成" :
            (requiresStart ? "待启动队列" : "等待完成") + " · 余 \(source.remaining) 项")
        return HStack(spacing: 5) {
            Button {
                store.focusDesk(source.id)
            } label: {
                HStack(spacing: 7) {
                    Image(systemName: icon).foregroundStyle(color)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(verbatim: title).font(.callout).foregroundStyle(Ink.text).lineLimit(1)
                        Text(verbatim: status).foregroundStyle(color)
                    }
                    Spacer(minLength: 0)
                }.contentShape(Rectangle())
            }.buttonStyle(.plain).help("查看 " + title)
            if !queue.armed {
                DeskIcon("xmark", "移除前置会话 " + title) {
                    store.removeDeskPrerequisite(source.id, from: target)
                    issue = ""
                }
            }
        }
    }
}

struct DeskGitSnapshot: Decodable {
    let link: GitWorkspace?
    let files: [GitChangedFile]
    let unborn: Bool

    static func read(_ chat: Chat, service: GitService) async throws -> Self? {
        guard !chat.memoryOnly, chat.arenaRetired != true, !chat.isArenaController else { return nil }
        return try await service.request(Self.self, GitRequest(op: "deskSnapshot", source: chat.workspace, link: chat.gitWorkspace))
    }
}

private struct DeskChanges: View {
    @ObservedObject var store: Workspace
    let chat: Chat
    @State private var snapshot: DeskGitSnapshot?
    @State private var error = ""
    @State private var loading = false
    @State private var refresh = 0
    @State private var selectedFile: String?
    @State private var loaded: SnapshotKey?
    @State private var generation = 0

    private struct SnapshotKey: Equatable {
        let path: String
        let link: GitWorkspace?
        let turn: UUID?
        let finished: Date?
        let restored: [String]?
        let tools: Int
        let refresh: Int
    }

    private var query: SnapshotKey {
        let last = chat.turns.last
        return SnapshotKey(path: chat.workspace, link: chat.gitWorkspace, turn: last?.id, finished: last?.finishedAt,
            restored: last?.checkpoint?.restoredPaths, tools: last?.steps.count ?? 0, refresh: refresh)
    }

    var body: some View {
        if chat.memoryOnly {
            VStack(alignment: .leading, spacing: 9) {
                Label("临时会话", systemImage: "lock.fill").font(.headline)
                Text("不扫描本地目录，不生成文件差异。可在「分工」查看当前执行进度。")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            }.frame(maxWidth: .infinity, alignment: .leading).padding(16)
            Spacer()
        } else {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    // The same path can legitimately be a receipt and a Git
                    // change. Keep these two ForEach namespaces independent.
                    VStack(alignment: .leading, spacing: 10) { receipts }
                    Divider()
                    HStack {
                        Text("工作目录").font(.system(size: 13, weight: .semibold))
                        Spacer()
                        if loading { ProgressView().controlSize(.small) }
                        DeskIcon("arrow.clockwise", "刷新工作目录变更") { refresh += 1 }
                    }
                    if !error.isEmpty {
                        Text(error).foregroundStyle(Ink.caution).font(.callout).textSelection(.enabled)
                    } else if let snapshot, let link = snapshot.link {
                        Label(link.branch + (snapshot.unborn ? " · 尚无提交" : chat.gitWorkspace != nil ? " · 工作树" : " · HEAD"),
                              systemImage: "arrow.triangle.branch")
                            .font(.callout).foregroundStyle(Ink.secondary).lineLimit(1).truncationMode(.middle)
                        if snapshot.files.isEmpty {
                            Text("未发现文件变更").font(.callout).foregroundStyle(Ink.secondary)
                        } else {
                            Text("\(snapshot.files.count) 个文件有变化，可能包含其他会话或手动修改。")
                                .font(.caption).foregroundStyle(Ink.secondary)
                            ForEach(snapshot.files) { file in
                                VStack(alignment: .leading, spacing: 5) {
                                    Button {
                                        selectedFile = selectedFile == file.id ? nil : file.id
                                    } label: {
                                        HStack(spacing: 5) {
                                            Image(systemName: selectedFile == file.id ? "chevron.down" : "chevron.right")
                                                .font(.system(size: 9)).foregroundStyle(Ink.secondary)
                                            path(file.path, action: file.label)
                                        }.contentShape(Rectangle())
                                    }.buttonStyle(.plain).help(file.path + " · 查看逐行变更")
                                    if selectedFile == file.id {
                                        DeskDiff(service: store.gitService, link: link, file: file.path)
                                            .id(generation)
                                    }
                                }
                            }
                        }
                    } else if !loading {
                        Text(chat.isArenaController ? "请选择一位选手查看其工作树。" :
                                chat.arenaRetired == true ? "工作树已清理。" : "当前目录没有 Git 仓库，仍可查看本轮文件记录。")
                            .font(.callout).foregroundStyle(Ink.secondary)
                    }
                }.padding(15)
            }
            .task(id: query) {
                let request = query
                loading = true
                error = ""
                if loaded?.path != request.path || loaded?.link != request.link {
                    selectedFile = nil
                    snapshot = nil
                }
                do {
                    if store.isRunning(chat.id) {
                        try await Task.sleep(for: .milliseconds(420))
                    }
                    try Task.checkCancellation()
                    let result = try await DeskGitSnapshot.read(chat, service: store.gitService)
                    guard !Task.isCancelled, query == request else { return }
                    if let selectedFile, result?.files.contains(where: { $0.id == selectedFile }) != true {
                        self.selectedFile = nil
                    }
                    snapshot = result
                    loaded = request
                    generation += 1
                } catch {
                    guard !Task.isCancelled else { return }
                    self.error = error.localizedDescription
                }
                loading = false
            }
        }
    }

    @ViewBuilder private var receipts: some View {
        let turn = chat.turns.last
        let files = turn?.deskFiles ?? []
        HStack {
            Text("本轮改动").font(.system(size: 13, weight: .semibold))
            Spacer()
            Text("\(files.count) 个文件").monospacedDigit().font(.caption).foregroundStyle(Ink.secondary)
        }
        if let report = turn?.deliveryReport {
            Text(report.activitySummary).font(.callout).foregroundStyle(report.status == "failed" ? Ink.caution : Ink.secondary)
            if let diff = report.diffSummary, !diff.isEmpty {
                Text(verbatim: diff).font(.caption).monospacedDigit()
            }
        }
        if files.isEmpty {
            Text("本轮还没有文件改动记录。").font(.callout).foregroundStyle(Ink.secondary)
        }
        ForEach(files) { file in
            let undone = turn?.checkpoint?.restoredAt != nil || turn?.checkpoint?.restoredPaths?.contains(file.path) == true
            path(file.path, action: undone ? "已撤回" :
                file.action == "created" ? "新增" : file.action == "deleted" ? "删除" : "修改")
                .textSelection(.enabled)
        }
    }

    private func path(_ name: String, action: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(verbatim: name).font(.system(size: 12)).lineLimit(2)
                .truncationMode(.middle).help(name)
            Spacer(minLength: 0)
            Text(action).font(.caption).fixedSize()
                .foregroundStyle(action == "新增" ? Ink.success : action == "删除" ? DeskStatus.issue.color : Ink.secondary)
        }
    }
}

private struct DeskDiff: View {
    let service: GitService
    let link: GitWorkspace
    let file: String
    @State private var lines: [GitDiffLine] = []
    @State private var next: Int?
    @State private var offset = 0
    @State private var loading = true
    @State private var error = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                let add = line.kind == "add"
                let remove = line.kind == "remove"
                let color = add ? Ink.success : remove ? DeskStatus.issue.color : Ink.secondary
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(add ? "+" : remove ? "−" : " ").foregroundStyle(color)
                    Text(verbatim: line.text).textSelection(.enabled).foregroundStyle(color)
                        .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                }.font(.system(size: 11.5, design: .monospaced)).help(line.location)
            }
            if loading { ProgressView().controlSize(.small) }
            else if !error.isEmpty { Text(error).font(.caption).foregroundStyle(Ink.caution) }
            else if lines.isEmpty { Text("没有可显示的文本差异").font(.caption).foregroundStyle(Ink.secondary) }
            else if let next {
                Button("加载下一页") { offset = next }.buttonStyle(.link).font(.caption)
            }
        }.padding(8).background(Ink.page, in: RoundedRectangle(cornerRadius: 6))
            .task(id: offset) {
                loading = true
                do {
                    let page = try await service.request(GitDiffPage.self, GitRequest(op: "lines", link: link, file: file, offset: offset))
                    guard !Task.isCancelled else { return }
                    if offset == 0 { lines = page.lines } else { lines += page.lines }
                    next = page.nextOffset
                } catch {
                    guard !Task.isCancelled else { return }
                    self.error = error.localizedDescription
                }
                loading = false
            }
    }
}
