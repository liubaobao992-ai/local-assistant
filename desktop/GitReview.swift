import AppKit
import SwiftUI

struct GitWorkspaceCreator: View {
    @ObservedObject var store: Workspace
    @Environment(\.dismiss) private var dismiss
    @State private var folder: String
    @State private var info: GitRepository?
    @State private var chosen: Set<PrivateRecipient.ID>
    private enum JudgeChoice: Hashable {
        case automatic, manual, agent(PrivateRecipient.ID)
    }
    @State private var arena: Bool
    @State private var prompt = ""
    @State private var verification = true
    @State private var command = ""
    @State private var judgeChoice = JudgeChoice.automatic
    @State private var title = ""
    @State private var error = ""
    @State private var inspecting = true
    @State private var reload = 0

    init(store: Workspace) {
        self.store = store
        _arena = State(initialValue: store.creatingArena)
        _folder = State(initialValue: store.chat.projectDirectory)
        let people = store.privateRecipients
        var initial = people.filter { $0.contact != nil }.prefix(2).map(\.id)
        if let preselected = store.gitWorkspacePreselectedRecipient {
            initial = people.filter { $0.id == preselected }.map(\.id)
        } else if let contact = store.chat.contact, let person = people.first(where: { $0.contact?.remoteID == contact.remoteID }) {
            initial = [person.id] + initial.filter { $0 != person.id }.prefix(1)
        }
        if initial.isEmpty && store.gitWorkspacePreselectedRecipient == nil { initial = people.prefix(1).map(\.id) }
        if store.creatingArena {
            var seen = Set<String>()
            let candidates = people.filter { $0.contact?.member.id != "host" && $0.contact != nil }
            initial = (candidates + people).filter { seen.insert($0.remoteID).inserted }.prefix(2).map(\.id)
        }
        _chosen = State(initialValue: Set(initial))
    }

    private var people: [PrivateRecipient] {
        var seen = Set<String>()
        return store.privateRecipients.filter { !arena || seen.insert($0.remoteID).inserted }
    }
    private var automaticJudge: PrivateRecipient? {
        let free = people.filter { !chosen.contains($0.id) }
        return free.first { $0.contact?.member.id == "host" } ?? free.first ?? people.first { $0.contact == nil } ?? people.first
    }
    private var judge: PrivateRecipient? {
        switch judgeChoice {
        case .automatic: return automaticJudge
        case .manual: return nil
        case .agent(let id): return people.first { $0.id == id }
        }
    }
    private var ready: Bool {
        guard info != nil, !inspecting, !chosen.isEmpty else { return false }
        return !arena || ((2...4).contains(chosen.count) && !prompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                          && (judgeChoice == .manual || judge != nil))
    }

    private var selection: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(arena ? "参赛选手" : "参与的 Agent").font(.headline)
                Spacer()
                if arena { Text("选择 2 至 4 位 · 已选 \(chosen.count)").foregroundStyle(Ink.secondary).monospacedDigit() }
            }
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(people) { person in
                        Toggle(isOn: Binding(get: { chosen.contains(person.id) }, set: { selected in
                            if selected { chosen.insert(person.id) } else { chosen.remove(person.id) }
                        })) {
                            HStack(spacing: 8) {
                                if let member = person.contact?.member { MemberAvatar(member: member, size: 24) }
                                else { BrandMark(size: 24) }
                                Text(person.name).lineLimit(1).layoutPriority(1)
                                Text(person.source).font(.caption).foregroundStyle(Ink.secondary).lineLimit(1)
                                Spacer()
                                if arena {
                                    let model = store.arenaModelLabel(person)
                                    Text(verbatim: model).font(.caption).lineLimit(1).truncationMode(.middle).help(model)
                                }
                            }.contentShape(Rectangle())
                        }.toggleStyle(.checkbox)
                            .accessibilityLabel(arena ? person.name + "，" + store.arenaModelLabel(person) : person.name)
                            .disabled(arena && chosen.count >= 4 && !chosen.contains(person.id))
                            .padding(.vertical, 5).padding(.horizontal, 2)
                    }
                }.padding(.trailing, 5)
            }.frame(height: min(148, CGFloat(people.count) * 35))
        }
    }

    private var settings: some View {
        VStack(alignment: .leading, spacing: 9) {
            Picker("裁判 Agent", selection: $judgeChoice) {
                Text("自动 · " + (automaticJudge?.name ?? "无")).tag(JudgeChoice.automatic)
                Text("不评分，手动对比").tag(JudgeChoice.manual)
                Divider()
                ForEach(people) { person in
                    Text([person.name, person.source, store.arenaModelLabel(person)].filter { !$0.isEmpty }.joined(separator: " · "))
                        .tag(JudgeChoice.agent(person.id))
                }
            }
            if let judge {
                let destination = store.arenaModelLabel(judge)
                Text("只读评审 · " + destination + " 将收到需求、回答摘要、改动文件名、统计和验收状态。")
                    .foregroundStyle(store.arenaSettings(judge).source.cloud ? Ink.caution : Ink.secondary)
                    .font(.callout).fixedSize(horizontal: false, vertical: true)
            }
            Toggle("自动跑验收门禁测试", isOn: $verification).toggleStyle(.checkbox)
            if verification {
                TextField("自动识别项目测试，或填写统一验收命令", text: $command)
                    .textFieldStyle(.roundedBorder).accessibilityLabel("统一验收命令")
                Text("仅限可信项目。测试失败后，报错会交给执行模型修复一次。")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var fields: some View {
        VStack(alignment: .leading, spacing: 13) {
            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    Label("项目目录", systemImage: "folder").font(.headline)
                    Spacer()
                    Button("选择目录…") { chooseFolder() }
                }
                Text(verbatim: ((info?.repository ?? folder) as NSString).abbreviatingWithTildeInPath).font(.system(.callout, design: .monospaced))
                    .lineLimit(2).truncationMode(.middle).textSelection(.enabled)
                if let info {
                    Label("\(info.branch) · \(String(info.base.prefix(8)))", systemImage: "arrow.triangle.branch")
                        .foregroundStyle(Ink.secondary).font(.callout)
                } else if inspecting { ProgressView().controlSize(.small) }
            }
            if arena {
                TextField("填写共同需求，例如重构缓存层并补齐边界单测", text: $prompt, axis: .vertical)
                    .lineLimit(2...5).textFieldStyle(.roundedBorder).accessibilityLabel("赛马需求，必填")
            } else {
                TextField("任务名称（可选）", text: $title).textFieldStyle(.roundedBorder).accessibilityLabel("任务名称")
            }
            selection
            if arena { settings }
            if !arena {
                Text("每位 Agent 从同一提交开始，在自己的聊天和分支里工作。项目中尚未提交的改动留在原目录。")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            }
        }.padding(.horizontal, 2)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            Text(arena ? "新建赛马竞技场" : "新建独立 Git 工作区").font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
            Picker("工作区模式", selection: $arena) {
                Text("独立 Git 工作区").tag(false)
                Text("赛马竞技模式").tag(true)
            }.pickerStyle(.segmented).labelsHidden().accessibilityLabel("工作区模式")
            ScrollView { fields }.scrollBounceBehavior(.basedOnSize)
                .frame(height: arena ? 460 : 308)
            if !error.isEmpty {
                HStack(alignment: .top) {
                    Text(error).font(.callout).foregroundStyle(Ink.caution).lineLimit(4).help(error).textSelection(.enabled)
                    Spacer()
                    Button("刷新") { reload += 1 }
                }
            }
            if arena {
                Text("从同一提交并行工作。未提交的改动留在原目录，合入前需你确认。")
                    .font(.callout).foregroundStyle(Ink.secondary)
            }
            Divider()
            HStack {
                if store.creatingGitWorkspace { ProgressView().controlSize(.small) }
                Spacer()
                Button("取消") { dismiss() }.keyboardShortcut(.cancelAction)
                Button(arena ? "开始赛马" : "创建 \(chosen.count) 个工作区") {
                    guard let info else { return }
                    let recipients = people.filter { chosen.contains($0.id) }
                    let judge = judge
                    Task {
                        do {
                            if arena {
                                try await store.startArena(repository: info, recipients: recipients, prompt: prompt,
                                                           verification: verification, judge: judge, command: command)
                            } else {
                                try await store.createGitChats(repository: info, recipients: recipients, title: title)
                            }
                            dismiss()
                        } catch { self.error = error.localizedDescription }
                    }
                }.keyboardShortcut(.defaultAction).disabled(!ready)
            }
        }.padding(22).frame(width: 530).background(Ink.page).foregroundStyle(Ink.text)
            .onChange(of: arena) { _, _ in
                chosen.formIntersection(Set(people.map(\.id)))
                if info != nil { error = "" }
            }
            .disabled(store.creatingGitWorkspace).interactiveDismissDisabled(store.creatingGitWorkspace)
            .task(id: reload) {
                inspecting = true
                info = nil
                error = ""
                do {
                    let value = try await store.gitService.request(GitRepository.self, GitRequest(op: "info", source: folder))
                    guard !Task.isCancelled else { return }
                    info = value
                } catch {
                    guard !Task.isCancelled else { return }
                    self.error = error.localizedDescription
                }
                inspecting = false
            }
    }

    private func chooseFolder() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.directoryURL = URL(fileURLWithPath: folder)
        panel.prompt = "选择项目"
        let completion: (NSApplication.ModalResponse) -> Void = { response in
            guard response == .OK, let url = panel.url else { return }
            folder = url.path
            info = nil
            reload += 1
        }
        if let window = NSApp.keyWindow { panel.beginSheetModal(for: window, completionHandler: completion) }
        else { panel.begin(completionHandler: completion) }
    }
}

struct GitRemovalSheet: View {
    let chat: Chat
    let link: GitWorkspace
    let cancel: () -> Void
    let keep: () -> Void
    let remove: (Bool) -> Void
    @State private var deleteUnmergedBranch = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("删除「" + chat.title + "」？").font(.headline)
            Text(verbatim: link.branch).font(.system(.callout, design: .monospaced)).textSelection(.enabled)
            Text("清理工作树会移除这个目录，包括未提交和被 Git 忽略的文件。仅此分支保留的提交默认保留。")
                .font(.callout).foregroundStyle(Ink.secondary)
            Toggle("同时删除仅此分支保留的提交", isOn: $deleteUnmergedBranch).toggleStyle(.checkbox)
            Divider()
            Button("仅删除对话（保留分支与代码）", action: keep)
            Button("删除对话并清理此工作树", role: .destructive) { remove(deleteUnmergedBranch) }
            HStack { Spacer(); Button("取消", role: .cancel, action: cancel).keyboardShortcut(.cancelAction) }
        }.padding(22).frame(width: 460, alignment: .leading).background(Ink.page).foregroundStyle(Ink.text)
    }
}

struct GitReviewPanel: View {
    @ObservedObject var store: Workspace
    let chatID: UUID
    let link: GitWorkspace
    let close: () -> Void
    @State private var files = [GitChangedFile]()
    @State private var filesBase = ""
    @State private var file = ""
    @State private var lines = [GitDiffLine]()
    @State private var nextOffset: Int?
    @State private var refresh = 0
    @State private var revision = 0
    @State private var loadingFiles = true
    @State private var loadingLines = false
    @State private var sending = false
    @State private var error = ""
    @State private var moveTarget: GitReviewDraft?

    @State private var headOnly = false
    @State private var commitMessage = ""
    @State private var committing = false
    @State private var expanded = false
    @State private var summary: GitSummary?
    @State private var committedHash = ""
    @State private var jump: GitReviewDraft?
    @State private var scrollIndex: Int?
    private var comparison: GitWorkspace {
        var value = link
        if headOnly { value.base = "HEAD" }
        return value
    }
    private var queue: [GitReviewDraft] { target?.gitReviewQueue ?? [] }
    private struct Query: Hashable { let file: String; let base: String; let revision: Int }
    private var query: Query { Query(file: file, base: filesBase, revision: revision) }
    private var draft: GitReviewDraft? { target?.gitReviewDraft }
    private var target: Chat? { store.chats.first { $0.id == chatID } }
    private var ready: Bool { target.map { store.canRunReview($0) } ?? false }
    private var busy: Bool { store.isRunning(chatID) }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Button(action: close) { Label("聊天", systemImage: "chevron.left") }
                    .buttonStyle(.plain).accessibilityLabel("返回当前聊天")
                Divider().frame(height: 22)
                VStack(alignment: .leading, spacing: 2) {
                    Text("代码改动").font(.headline).accessibilityAddTraits(.isHeader)
                    Text(target?.recipient ?? "Agent").font(.caption).foregroundStyle(Ink.secondary)
                }
                Spacer()
                Button { refresh += 1 } label: { Image(systemName: "arrow.clockwise") }
                    .accessibilityLabel("刷新改动").help("重新读取这个工作区的改动")
            }.padding(.horizontal, 18).frame(height: 55)
            Divider()
            HStack(spacing: 8) {
                Image(systemName: "arrow.triangle.branch")
                Text(verbatim: link.branch).lineLimit(1).truncationMode(.middle).help(link.path)
                Spacer()
                Text(comparison.base == "HEAD" ? "基线 HEAD" : "起点 " + link.base.prefix(8)).fixedSize()
            }.font(.system(.caption, design: .monospaced)).foregroundStyle(Ink.secondary)
                .padding(.horizontal, 18).padding(.vertical, 9).background(Ink.rail)
            delivery
            if !error.isEmpty {
                Text(error).foregroundStyle(Ink.caution).font(.callout).textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 18).padding(.vertical, 7)
            }
            if loadingFiles {
                progress("正在读取工作区")
            } else if files.isEmpty {
                Spacer()
                if error.isEmpty {
                    Label("尚无代码改动", systemImage: "checkmark.circle").font(.headline)
                    Text(comparison.base == "HEAD" ? "工作目录与最新提交一致。" : "工作目录与任务起点一致。")
                        .font(.callout).foregroundStyle(Ink.secondary).padding(.top, 3)
                }
                Spacer()
            } else {
                HStack(spacing: 10) {
                    Picker("文件", selection: $file) {
                        ForEach(files) { item in Text("\(item.label)   \(item.path)").tag(item.path) }
                    }.labelsHidden().accessibilityLabel("选择改动文件").frame(maxWidth: .infinity, alignment: .leading)
                    Text("\(files.count) 个文件").font(.caption).foregroundStyle(Ink.secondary).fixedSize()
                }.padding(.horizontal, 14).padding(.vertical, 9)
                Divider()
                if loadingLines && lines.isEmpty {
                    progress("正在读取差异")
                } else if lines.isEmpty {
                    Spacer()
                    if error.isEmpty {
                        Text("此项没有可逐行显示的文本差异。").font(.callout).foregroundStyle(Ink.secondary)
                    }
                    Spacer()
                } else {
                    HStack(spacing: 5) {
                        Text("原行").frame(minWidth: 28, alignment: .trailing)
                        Text("现行").frame(minWidth: 28, alignment: .trailing)
                        Color.clear.frame(width: 13, height: 1)
                        Text("代码")
                        Spacer()
                    }.font(.caption).foregroundStyle(Ink.secondary).padding(.horizontal, 9).padding(.vertical, 5)
                    ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 0) {
                            ForEach(lines.indices, id: \.self) { index in row(lines[index]).id(index) }
                            if let offset = nextOffset {
                                Button("显示更多行") {
                                    let requested = query
                                    Task { await loadPage(requested, offset: offset) }
                                }.disabled(loadingLines).padding(10)
                            }
                        }.padding(.vertical, 5)
                    }.task(id: scrollIndex) {
                        if let index = scrollIndex {
                            await Task.yield()
                            guard !Task.isCancelled else { return }
                            proxy.scrollTo(index, anchor: .center)
                            scrollIndex = nil
                        }
                    }
                    }.id(file).frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            if !queue.isEmpty { queuedFeedback }
            if let draft {
                feedback(draft)
            } else if !files.isEmpty {
                Divider()
                Label("选择一行代码，给这位 Agent 写反馈。", systemImage: "text.bubble")
                    .font(.callout).foregroundStyle(Ink.secondary).frame(maxWidth: .infinity, alignment: .leading).padding(14)
            }
        }.background(Ink.page).foregroundStyle(Ink.text).frame(maxWidth: .infinity, maxHeight: .infinity)
            .onChange(of: headOnly) { _, _ in refresh += 1 }
            .task(id: refresh) { await loadFiles() }
            .task(id: query) {
                let requested = query
                lines = []
                nextOffset = nil
                loadingLines = false
                if !requested.file.isEmpty, requested.base == comparison.base {
                    await loadPage(requested, offset: 0)
                    if let item = jump, item.file == requested.file, (item.baseline ?? link.base) == requested.base {
                        while !Task.isCancelled, requested == query, !lines.contains(item.line), let offset = nextOffset {
                            await loadPage(requested, offset: offset)
                            if nextOffset == offset { break }
                        }
                        guard !Task.isCancelled, requested == query else { return }
                        scrollIndex = lines.firstIndex(of: item.line)
                        if scrollIndex == nil { error = "此反馈的代码行已变化，请重新选择。" }
                        jump = nil
                    }
                }
            }
            .onChange(of: busy) { wasBusy, isBusy in if wasBusy && !isBusy { refresh += 1 } }
            .confirmationDialog("把正在编辑的反馈移到这行代码？", isPresented: Binding(
                get: { moveTarget != nil }, set: { if !$0 { moveTarget = nil } }), presenting: moveTarget) { target in
                    Button("移到所选行") { store.setReviewDraft(target, chatID: chatID) }
                    Button("继续编辑原行", role: .cancel) {}
                }
    }

    private func progress(_ title: String) -> some View {
        ProgressView(title).controlSize(.small).frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    @ViewBuilder private func row(_ line: GitDiffLine) -> some View {
        if line.kind == "hunk" {
            Text(verbatim: line.text).font(.system(.caption, design: .monospaced)).foregroundStyle(Ink.secondary)
                .textSelection(.enabled).padding(.horizontal, 14).padding(.vertical, 7)
                .frame(maxWidth: .infinity, alignment: .leading).background(Ink.rail)
        } else {
            let added = line.kind == "add", removed = line.kind == "remove"
            let highlight = draft.map { matches($0, line) } ?? false
            let count = queue.filter { matches($0, line) }.count
            let tint = added ? Ink.success : removed ? Ink.caution : Ink.secondary
            Button {
                let next = GitReviewDraft(file: file, line: line, comment: draft?.comment ?? "", baseline: comparison.base,
                                          branch: link.branch, gitDir: link.gitDir)
                if let draft, !draft.comment.isEmpty, draft != next { moveTarget = next }
                else { store.setReviewDraft(next, chatID: chatID) }
            } label: {
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    Text(line.old.map(String.init) ?? "").frame(minWidth: 28, alignment: .trailing).foregroundStyle(Ink.secondary)
                    Text(line.new.map(String.init) ?? "").frame(minWidth: 28, alignment: .trailing).foregroundStyle(Ink.secondary)
                    Text(added ? "+" : removed ? "−" : " ").foregroundStyle(tint).frame(width: 13)
                    Text(verbatim: (line.text.isEmpty ? " " : line.text) + (line.clipped == true ? " …" : ""))
                        .frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
                    if count > 0 { Label(String(count), systemImage: "text.bubble") }
                    if highlight { Image(systemName: "text.bubble.fill").accessibilityHidden(true) }
                }.font(.system(size: 12, design: .monospaced)).padding(.horizontal, 9).padding(.vertical, 4)
                    .background(highlight ? Ink.tint : (added || removed ? tint.opacity(0.11) : .clear))
                    .contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel("\(added ? "新增" : removed ? "删除" : "上下文")，\(line.location)，\(line.text)" + (count > 0 ? "，\(count) 条待发反馈" : ""))
                .help("选择\(line.location)写反馈")
        }
    }

    private func matches(_ item: GitReviewDraft, _ line: GitDiffLine) -> Bool {
        item.belongs(to: link) && (item.baseline ?? link.base) == comparison.base && item.file == file && item.line == line
    }

    private func goTo(_ item: GitReviewDraft) {
        guard item.belongs(to: link) else { error = "这条反馈属于其他分支或工作目录，请重新选择位置。"; return }
        error = ""
        jump = item
        let newMode = link.base != "HEAD" && item.baseline == "HEAD"
        if newMode != headOnly { headOnly = newMode }
        else if files.contains(where: { $0.path == item.file }) {
            file = item.file
            revision += 1
        } else {
            refresh += 1
        }
    }

    private func feedback(_ current: GitReviewDraft) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack {
                Label("\(current.file) · \(current.line.location)", systemImage: "text.bubble").font(.callout.weight(.semibold))
                    .lineLimit(2).truncationMode(.middle)
                Spacer()
                Button { store.setReviewDraft(nil, chatID: chatID) } label: { Image(systemName: "xmark") }
                    .buttonStyle(.plain).accessibilityLabel("取消这条反馈")
            }
            Text(verbatim: current.line.text).font(.system(.caption, design: .monospaced)).foregroundStyle(Ink.secondary).lineLimit(2)
            TextField("写下这行的修改意见…", text: Binding(get: { draft?.comment ?? "" }, set: { value in
                guard var item = draft else { return }
                item.comment = value
                store.setReviewDraft(item, chatID: chatID)
            }), axis: .vertical).lineLimit(1...4).textFieldStyle(.roundedBorder).accessibilityLabel("代码行反馈")
            HStack {
                if busy { Text("Agent 正在工作，结束后可发送。").font(.caption).foregroundStyle(Ink.secondary) }
                else if !ready { Text("请先连接此 Agent 的模型。").font(.caption).foregroundStyle(Ink.secondary) }
                Spacer()
                Button("加入待发队列") { store.enqueueReview(in: chatID) }
                    .disabled(current.comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                Button("发送给" + (target?.recipient ?? "Agent")) {
                    sending = true
                    Task {
                        defer { sending = false }
                        do { try await store.sendReviewFeedback(in: chatID, expected: link); close() }
                        catch { self.error = error.localizedDescription }
                    }
                }.buttonStyle(.borderedProminent).keyboardShortcut(.return, modifiers: .command)
                    .disabled(sending || busy || !ready || current.comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }.padding(14).background(Ink.rail).disabled(sending)
    }

    private var queuedFeedback: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text("待发反馈 · \(queue.count)").font(.callout.weight(.semibold))
            ScrollView {
                VStack(alignment: .leading) {
                    ForEach(queue.indices, id: \.self) { index in
                        let item = queue[index]
                        HStack {
                            Button { goTo(item) } label: {
                                Text("\(index + 1). \(item.file) · \(item.line.location)  \(item.comment)").lineLimit(1).truncationMode(.middle)
                            }.buttonStyle(.plain).help(item.comment)
                            Spacer()
                            Button("重选位置") {
                                store.editQueuedReview(at: index, in: chatID)
                                goTo(item)
                            }.disabled(draft != nil).help("保留意见文字，重新选择代码行")
                            Button { store.removeReview(at: index, in: chatID) } label: { Image(systemName: "xmark") }
                                .accessibilityLabel("移除第 \(index + 1) 条反馈").help("移除这条意见")
                        }
                    }
                }
            }.frame(maxHeight: min(100, CGFloat(queue.count) * 30))
            Button("批量发送 \(queue.count) 条反馈给" + (target?.recipient ?? "Agent")) {
                sending = true
                Task {
                    defer { sending = false }
                    do { try await store.sendReviewFeedback(in: chatID, batch: true, expected: link); close() }
                    catch { self.error = error.localizedDescription }
                }
            }.buttonStyle(.borderedProminent).disabled(!ready || busy || committing)
        }.padding(10).background(Ink.rail).disabled(sending)
    }

    private var delivery: some View {
        VStack(alignment: .leading, spacing: 5) {
            if target?.gitWorkspace != nil {
                Picker("对比基线", selection: $headOnly) {
                    Text("相对初始起点").tag(false)
                    Text("仅未提交改动").tag(true)
                }.pickerStyle(.segmented)
            }
            if let summary {
                Text("最新提交 \(summary.latest)" + (target?.gitWorkspace == nil ? "" : " · 已生成 \(summary.count) 个提交"))
                    .font(.caption).foregroundStyle(Ink.secondary).lineLimit(1)
            }
            if !committedHash.isEmpty {
                Label("已提交 \(committedHash)", systemImage: "checkmark.circle").font(.caption).foregroundStyle(Ink.success)
            }
            DisclosureGroup("提交改动…", isExpanded: $expanded) {
                Text(verbatim: link.path).font(.system(.caption, design: .monospaced)).foregroundStyle(Ink.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading).lineLimit(1).truncationMode(.middle).help(link.path)
                HStack {
                    Text(summary.map { "\($0.changed) 个待提交文件" } ?? "正在读取…").fixedSize()
                    TextField("提交说明", text: $commitMessage)
                    Button("提交") {
                        committing = true
                        Task {
                            defer { committing = false }
                            do {
                                committedHash = try await store.commitReview(in: chatID, link: link, message: commitMessage)
                                commitMessage = ""
                                expanded = false
                                refresh += 1
                            } catch { self.error = error.localizedDescription }
                        }
                    }.disabled(loadingFiles || sending || !store.canWriteCheckout(link) || (summary?.changed ?? 0) == 0 || commitMessage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }.disabled(committing)
            }
        }.padding(.horizontal, 14).padding(.vertical, 5)
    }

    private func loadFiles() async {
        let requested = comparison
        loadingFiles = true
        error = ""
        do {
            let metadata = try await store.gitService.request(GitSummary.self, GitRequest(op: "summary", link: link))
            let result = try await store.gitService.request([GitChangedFile].self, GitRequest(op: "files", link: requested))
            guard !Task.isCancelled, requested == comparison else { return }
            error = ""
            summary = metadata
            files = result
            filesBase = requested.base
            let preferred = jump?.file ?? (file.isEmpty ? draft?.file ?? "" : file)
            file = result.contains(where: { $0.path == preferred }) ? preferred : result.first?.path ?? ""
            if let item = jump, item.file != file {
                error = "\(item.file) 已没有可匹配的改动，请重新选择反馈的位置。"
                jump = nil
            }
            revision += 1
        } catch {
            guard !Task.isCancelled, requested == comparison else { return }
            files = []; filesBase = ""; file = ""; summary = nil
            self.error = error.localizedDescription
        }
        loadingFiles = false
    }

    private func loadPage(_ requested: Query, offset: Int) async {
        guard requested == query, requested.base == comparison.base else { return }
        loadingLines = true
        do {
            let page = try await store.gitService.request(GitDiffPage.self, GitRequest(op: "lines", link: comparison,
                file: requested.file, offset: offset))
            guard !Task.isCancelled, requested == query, requested.base == comparison.base else { return }
            if offset == 0 { lines = page.lines } else if nextOffset == offset { lines.append(contentsOf: page.lines) }
            nextOffset = page.nextOffset
        } catch {
            guard !Task.isCancelled, requested == query, requested.base == comparison.base else { return }
            self.error = error.localizedDescription
        }
        loadingLines = false
    }
}
