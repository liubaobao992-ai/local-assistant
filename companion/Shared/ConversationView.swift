import SwiftUI

struct ConversationView: View {
    let id: String
    let review: (AgentState.Approval) -> Void
    @EnvironmentObject private var store: AgentStore
    @State private var stopRequest: AgentState.Chat?
    @State private var stopFailure: String?
    @State private var focusResult: String?


    private var chat: AgentState.Chat? { store.state?.chats.first { $0.id == id } }
    private var detail: Conversation? { store.conversation.flatMap { $0.id == id ? $0 : nil } }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 16) {
                    if let chat {
                        Text([chat.kind, chat.project, chat.status].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                    if let issue = store.issue ?? store.detailIssue {
                        RetryRow(message: issue) { await store.refresh(chat: id) }
                    }
                    if let detail {
                        if detail.messages.isEmpty { Text("还没有消息").foregroundStyle(.secondary) }
                        ForEach(Array(detail.messages.enumerated()), id: \.offset) { _, message in
                            MessageRow(message: message)
                        }
                    } else if store.detailIssue == nil && store.issue == nil {
                        ProgressView("读取会话…")
                    }
                    if let stopFailure { Text(stopFailure).foregroundStyle(.red).font(.footnote) }
                    Color.clear.frame(height: 1).id("last-message")
                    #if os(watchOS)
                    actions
                    #endif
                }
                #if os(iOS)
                .padding(.horizontal, 18)
                #else
                .padding(.horizontal, 5)
                #endif
                .padding(.vertical, 8)
            }
            .modifier(Paper())
            .onChange(of: detail?.messages.count, initial: true) {
                if detail != nil { proxy.scrollTo("last-message", anchor: .bottom) }
            }
            #if os(iOS)
            .scrollDismissesKeyboard(.interactively)
            .refreshable { await store.refresh(chat: id) }
            .safeAreaInset(edge: .bottom) {
                actions.padding(.horizontal, 16).padding(.vertical, 8).background(.bar)
            }
            .navigationBarTitleDisplayMode(.inline)
            #endif
        }
        .navigationTitle(chat?.title ?? detail?.title ?? "会话")
        #if os(iOS)
        .toolbar { ToolbarItem(placement: .topBarTrailing) { focusButton } }
        #endif
        .confirmationDialog("停止当前任务？", isPresented: Binding(
            get: { stopRequest != nil }, set: { if !$0 { stopRequest = nil } }
        ), presenting: stopRequest) { captured in
            Button("停止任务", role: .destructive) {
                Task {
                    do { try await store.stop(captured) }
                    catch { stopFailure = error.localizedDescription }
                }
            }
        }
    }

    @ViewBuilder private var focusButton: some View {
        if store.state?.canFocus == true {
            Button {
                Task {
                    do {
                        try await store.openOnMac(id)
                        focusResult = "已在 Mac 打开"
                        try? await Task.sleep(for: .seconds(3))
                        focusResult = nil
                    } catch { focusResult = error.localizedDescription }
                }
            } label: {
                Label("在 Mac 打开", systemImage: "macwindow.on.rectangle")
            }
            .disabled(!store.ready).accessibilityIdentifier("focus-mac")
        }
    }

    private var actions: some View {
        VStack(alignment: .leading, spacing: 8) {
            #if os(watchOS)
            focusButton
            #endif
            if let focusResult { Text(focusResult).font(.footnote).accessibilityIdentifier("focus-result") }
            if let approval = store.approvals.first(where: { $0.chat == id }) ?? store.approvals.first {
                if approval.chat != id, let source = store.state?.chats.first(where: { $0.id == approval.chat }) {
                    Text("待审批 · " + source.title).font(.footnote.weight(.semibold))
                }
                Button { review(approval) } label: { ReviewLabel(approval: approval) }
                    .accessibilityIdentifier("review")
            }
            if let chat, store.state?.isRunning(id) == true, chat.turn != nil {
                Button("停止任务", role: .destructive) { stopRequest = chat }
                    .buttonStyle(.bordered).disabled(!store.ready)
            } else if let reason = chat?.readOnlyReason {
                Text(reason).font(.footnote).foregroundStyle(.secondary)
            } else {
                Composer(chat: id) { _ in
                    Task { await store.refresh(chat: id) }
                }
            }
        }
    }
}

private struct MessageRow: View {
    let message: Conversation.Message

    private var outgoing: Bool { message.kind == "user" }

    var body: some View {
        VStack(alignment: outgoing ? .trailing : .leading, spacing: 6) {
            if !outgoing {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    if message.kind == "handoff" { Image(systemName: "arrow.turn.up.right") }
                    if message.kind == "summary" { Image(systemName: "text.alignleft") }
                    if message.kind == "tool" { Image(systemName: "terminal") }
                    if message.kind == "team_board" { Image(systemName: "person.3.sequence.fill") }
                    if message.kind == "team_message" { Image(systemName: "arrow.left.arrow.right") }
                    if message.kind == "team_consult" { Image(systemName: "questionmark.bubble") }
                    Text(message.speaker + (message.kind == "summary" ? " · 讨论总结" : ""))
                }
                .font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
            }
            Text(verbatim: message.text)
                .font(message.kind == "tool" ? .footnote.monospaced() : .body)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
                .foregroundStyle(outgoing ? Color.white : message.kind == "error" ? .red : .primary)
                .padding(.horizontal, 11).padding(.vertical, 9)
                .background(outgoing ? CompanionInk.sent : CompanionInk.received,
                            in: RoundedRectangle(cornerRadius: 13))
                #if os(iOS)
                .textSelection(.enabled)
                #endif
        }
        .frame(maxWidth: .infinity, alignment: outgoing ? .trailing : .leading)
    }
}

struct NewChatView: View {
    let sent: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AgentStore
    @State private var chosen: AgentState.Recipient?
    @State private var query = ""

    private var recipients: [AgentState.Recipient] { store.state?.privateRecipients ?? [] }
    private var matches: [AgentState.Recipient] {
        let terms = query.split(whereSeparator: \.isWhitespace).map(String.init)
        return recipients.filter { person in
            terms.allSatisfy { word in
                [person.name, person.source, person.role].contains { $0.localizedStandardContains(word) }
            }
        }
    }

    var body: some View {
        Group {
            if recipients.count == 1, let person = recipients.first, person.id == "assistant", person.chat == nil {
                composer(person)
            } else if recipients.isEmpty {
                Text("请先在 Mac 的「编队」中添加成员。").foregroundStyle(.secondary)
            } else {
                List {
                    ForEach(matches) { person in
                        VStack(alignment: .leading, spacing: 4) {
                            Button {
                                if person.canStartNewSession { chosen = person }
                                else if let chat = person.chat { sent(chat) }
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(person.name).font(.headline)
                                    if !person.source.isEmpty {
                                        Text(person.source).font(.subheadline).foregroundStyle(.secondary)
                                    }
                                    #if os(iOS)
                                    Text(person.role).font(.footnote).foregroundStyle(.secondary).lineLimit(2)
                                    #endif
                                    if person.chat != nil {
                                        Label(person.canStartNewSession ? "新开对话" : "继续最近会话",
                                              systemImage: person.canStartNewSession ? "plus.bubble" : "bubble.left")
                                            .font(.footnote)
                                    }
                                }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
                            }
                            .buttonStyle(.plain).accessibilityIdentifier("recipient-" + person.id)
                            if let chat = person.chat, person.canStartNewSession {
                                Divider()
                                Button { sent(chat) } label: {
                                    Label("继续最近会话", systemImage: "bubble.left").font(.subheadline)
                                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
                                }.buttonStyle(.plain).accessibilityLabel("继续与\(person.name)的最近会话")
                                    .accessibilityIdentifier("resume-" + person.id)
                            }
                        }
                    }
                    if matches.isEmpty { Text("没有匹配的成员").foregroundStyle(.secondary) }
                }
                #if os(iOS)
                .searchable(text: $query, prompt: "搜索成员、群名或职责")
                #endif
            }
        }
        .modifier(Paper())
        .navigationTitle("新建私聊")
        .navigationDestination(item: $chosen) { person in
            composer(person).navigationTitle(person.name)
        }
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        .interactiveDismissDisabled(store.busy)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("取消") { dismiss() }.disabled(store.busy)
            }
        }
        #endif
    }

    private func composer(_ person: AgentState.Recipient) -> some View {
        ScrollView {
            if !person.source.isEmpty {
                Text(person.source).font(.footnote).foregroundStyle(.secondary)
            }
            Composer(chat: nil, sent: sent, recipient: person)
                .padding(.horizontal)
                .padding(.vertical, 10)
        }.modifier(Paper())
    }
}

private struct Composer: View {
    let chat: String?
    let sent: (String) -> Void
    var recipient: AgentState.Recipient? = nil
    @EnvironmentObject private var store: AgentStore
    @State private var text = ""
    @State private var failure: String?
    @State private var attempt: MessageRequest?
    @FocusState private var focused: Bool

    private var prompt: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var currentChatIsRunning: Bool { store.state?.isRunning(chat) == true }
    private var modelAvailable: Bool {
        guard let state = store.state else { return false }
        if let chat { return state.chats.first { $0.id == chat }?.canSend ?? state.connected }
        if let availability = state.privateRecipients.first(where: { $0.id == recipient?.id })?.availability {
            return availability == "ready"
        }
        return state.connected
    }
    private var problem: String? {
        if prompt.utf8.count > 32_768 { return "请输入 32 KB 以内的消息。" }
        if let issue = store.issue { return issue }
        if currentChatIsRunning { return "此会话正在处理任务，结束后可发送。" }
        if store.state != nil && !modelAvailable { return "请在 Mac 上检查此会话的模型连接。" }
        return failure
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let problem { Text(problem).font(.footnote).foregroundStyle(.secondary) }
            #if os(watchOS)
            TextField(chat == nil ? "输入任务" : "回复", text: $text)
                .disabled(store.busy)
            sendButton
            #else
            HStack(alignment: .bottom, spacing: 8) {
                TextField(chat == nil ? "交给 Mac 的任务" : "回复会话", text: $text, axis: .vertical)
                    .lineLimit(chat == nil ? 4...12 : 1...5)
                    .focused($focused)
                    .disabled(store.busy)
                    .padding(12)
                    .background(Color.secondary.opacity(0.10), in: RoundedRectangle(cornerRadius: 15))
                    .accessibilityIdentifier("draft")
                sendButton
            }
            .onAppear { if chat == nil { focused = true } }
            #endif
        }
        .onChange(of: text) { failure = nil }
    }

    private var sendButton: some View {
        Button {
            let message = attempt.flatMap { $0.text == prompt ? $0 : nil } ??
                MessageRequest(chat: chat, text: prompt, requestID: UUID(), recipient: recipient?.id == "assistant" ? nil : recipient?.id,
                               newSession: chat == nil ? true : nil)
            attempt = message
            Task {
                do {
                    let id = try await store.send(message)
                    text = ""
                    attempt = nil
                    focused = false
                    sent(id)
                } catch { failure = error.localizedDescription }
            }
        } label: {
            #if os(iOS)
            Image(systemName: "arrow.up.circle.fill").font(.largeTitle)
                .frame(minWidth: 44, minHeight: 44)
            #else
            Label("发送", systemImage: "arrow.up.circle.fill")
            #endif
        }
        .accessibilityLabel("发送")
        .accessibilityIdentifier("send")
        .disabled(prompt.isEmpty || prompt.utf8.count > 32_768 || !store.ready ||
                  currentChatIsRunning || !modelAvailable)
    }
}

struct ReviewView: View {
    let reviewed: AgentState.Approval
    @EnvironmentObject private var store: AgentStore
    @Environment(\.dismiss) private var dismiss
    @State private var failure: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let chat = store.state?.chats.first(where: { $0.id == reviewed.chat }) {
                    if chat.title != reviewed.speaker && !reviewed.question.hasPrefix(chat.title) {
                        Text(chat.title).font(.headline)
                    }
                    if !chat.project.isEmpty { Text(chat.project).font(.footnote).foregroundStyle(.secondary) }
                }
                Text(reviewed.speaker).font(.subheadline.weight(.semibold))
                Text(verbatim: reviewed.question)
                Text(verbatim: reviewed.command)
                    .font(.callout.monospaced())
                    .fixedSize(horizontal: false, vertical: true)
                    .lineLimit(nil)
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
                    .accessibilityIdentifier("command")
                    #if os(iOS)
                    .textSelection(.enabled)
                    #endif
                if let failure = failure ?? store.issue { Text(failure).font(.footnote).foregroundStyle(.red) }
                if store.approvals.contains(reviewed) {
                    decision("拒绝", allow: false)
                    decision("允许一次", allow: true)
                    if let prefix = reviewed.prefix, !prefix.isEmpty {
                        decision("本目录始终允许 " + prefix, allow: true, rememberPrefix: true)
                    }
                } else {
                    Text("这项请求已处理或已失效。")
                }
            }
            .padding(.horizontal)
            .padding(.vertical, 10)
        }
        .modifier(Paper())
        .navigationTitle("审批操作")
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        .interactiveDismissDisabled(store.busy)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("关闭") { dismiss() }.disabled(store.busy)
            }
        }
        #endif
    }

    private func decision(_ title: String, allow: Bool, rememberPrefix: Bool = false) -> some View {
        Button {
            Task {
                do {
                    try await store.decide(reviewed, allow: allow, rememberPrefix: rememberPrefix)
                    dismiss()
                } catch { failure = error.localizedDescription }
            }
        } label: {
            Text(title).frame(maxWidth: .infinity, minHeight: 32)
        }
        .buttonStyle(.bordered)
        .disabled(!store.ready || (allow && reviewed.command.isEmpty))
        .accessibilityIdentifier(allow ? "allow-once" : "deny")
    }
}
