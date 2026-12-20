import AppKit
import SwiftUI

enum GroupCommand: String {
    case steer, summary, pause, resume, stop

    init(_ text: String) {
        switch text.trimmingCharacters(in: .whitespacesAndNewlines.union(.punctuationCharacters)) {
        case "暂停", "等一下", "先等等", "等一等", "暂停讨论", "先暂停": self = .pause
        case "继续", "恢复", "继续讨论", "恢复讨论": self = .resume
        case "停止", "全部停止", "停止讨论", "停止任务", "别做了": self = .stop
        case "给我结论", "直接给结论", "直接给我结论", "现在总结", "立即总结", "提前总结": self = .summary
        default: self = .steer
        }
    }
}

struct GroupNote: Codable, Identifiable {
    var id = UUID()
    var text: String
    var quote: GroupQuote?
    var afterReplies: Int
    var completedSteps: Int
    var accepted = false
    var body: String {
        guard let quote else { return text }
        return "回复 \(quote.name) · \(quote.preview.prefix(160))\n" + text
    }
}

struct GroupDraft: Codable {
    let text: String
    let replyID: UUID?
    var files: [ComposerAttachment]?
    var goal: DeliveryGoal?
    var blueprintID: UUID?
}

struct LiveGroup {
    var roundtable = false
    var queue = [String]()
    var concurrent = [String]()
    var fragments = [String:String]()
    var phase = ""
    var interaction: String?
    var peerTarget: String?
    var partial = ""
    var paused = false
    var pausing = false
    var redirecting = false
    var isPaused: Bool { paused || pausing }
}

enum RoundtableInteraction: String {
    case askHelp = "ask_help", assist, requirement, supervise, improve, verify, reopen
    case replyPeer = "reply_peer"

    var label: String {
        switch self {
        case .askHelp: return "向同事求助"
        case .assist: return "协助支援"
        case .requirement: return "提出需求"
        case .supervise: return "监督质询"
        case .improve: return "改进落实"
        case .verify: return "复核闭环"
        case .reopen: return "复核未通过"
        case .replyPeer: return "回复同事"
        }
    }

    func badge(peer: String?, live: Bool = false) -> String {
        let target = peer.map { " @" + $0 } ?? ""
        switch self {
        case .askHelp: return peer == nil ? "🤝 求助" : "🤝 向" + target + " 求助"
        case .assist: return "🤝 协助" + target
        case .requirement: return peer == nil ? "📋 提出需求" : "📋 向" + target + " 提需求"
        case .supervise: return "🔍 监督质询" + target
        case .improve: return "🛠 改进回应" + target
        case .verify: return live ? "🔍 正在复核" : "✅ 复核确认闭环"
        case .reopen: return live ? "🔍 正在复核" : "🔍 复核未通过"
        case .replyPeer: return "💬 回应" + target
        }
    }

    func progress(peer: String?) -> String {
        let target = peer.map { " " + $0 } ?? "同事"
        let toward = peer == nil ? "向同事" : "向" + target + " "
        switch self {
        case .askHelp: return "正在" + toward + "求助…"
        case .assist: return "正在协助" + target + "…"
        case .requirement: return "正在" + toward + "提出需求…"
        case .supervise: return "正在" + toward + "提出监督问题…"
        case .improve: return "正在落实需求并改进方案…"
        case .verify, .reopen: return "正在复核…"
        case .replyPeer: return "正在回应" + target + "…"
        }
    }
}

extension GroupMember {
    static func peerName(_ target: String?, in members: [GroupMember]) -> String? {
        guard let target else { return nil }
        let key = target.trimmingCharacters(in: .whitespacesAndNewlines.union(CharacterSet(charactersIn: "@＠")))
        guard !key.isEmpty else { return nil }
        if members.contains(where: { $0.name == key }) { return key }
        return members.first { $0.id == key }?.name ?? key
    }
}

extension Turn {
    func notes(at index: Int) -> [GroupNote] {
        notes?.filter { $0.afterReplies == index } ?? []
    }

    var groupHistory: [[String: Any]] {
        guard let replies, !replies.isEmpty else { return [] }
        var rows: [[String: Any]] = isMemberPost == true ? [] : [["speaker": "用户", "text": questionWithQuote]]
        for i in 0...replies.count {
            for note in notes(at: i) where note.accepted {
                rows.append(["speaker": "用户", "text": note.body])
            }
            guard i < replies.count else { continue }
            let reply = replies[i]
            let handoff = reply.handoff.map { "\n\($0.title)：\($0.task)" } ?? ""
            var row: [String: Any] = ["speaker": reply.member.name, "text": reply.text + handoff]
            if reply.summary {
                row["summary"] = true
                row["owner"] = ownerID ?? replies.first(where: { !$0.summary })?.member.id
            }
            rows.append(row)
        }
        if checkpoint?.restoredAt != nil, let last = rows.indices.last {
            rows[last]["text"] = (rows[last]["text"] as? String ?? "") + "\n[本轮文件改动已回滚]"
        }
        return rows
    }
}

extension Chat {
    var pinnedReply: GroupReply? {
        guard let pinnedReplyID else { return nil }
        for turn in turns.reversed() {
            if let item = turn.replies?.first(where: { $0.id == pinnedReplyID }) { return item }
        }
        return nil
    }

    func branch(through id: UUID) -> Chat? {
        guard var group, let i = turns.firstIndex(where: { $0.replies?.contains(where: { $0.id == id }) == true }),
              let replies = turns[i].replies, let j = replies.firstIndex(where: { $0.id == id }) else { return nil }
        group.title = String(("分支 · " + group.title).prefix(40))
        group.workspaceTools = false
        var history = Array(turns.prefix(i + 1))
        history[i].replies = Array(replies.prefix(j + 1))
        history[i].replies?[j].handoff = nil
        history[i].steps = Array(history[i].steps.prefix(max(0, replies[j].completedSteps ?? 0)))
        history[i].notes = history[i].notes?.filter { $0.afterReplies <= j && $0.accepted }
        history[i].plan = nil
        history[i].workflow = nil
        history[i].sopSteps = nil
        history[i].workflowSourceID = nil
        history[i].workflowInputs = nil
        history[i].workflowPeers = nil
        history[i].planNote = nil
        if j != replies.count - 1 { history[i].deliveryReport = nil }
        // A turn snapshot may include updates made after the selected reply.
        if j != replies.count - 1 || history[i].state != .complete {
            history[i].blackboard = nil
            history[i].memberUsage = nil
        }
        history[i].answer = ""
        history[i].state = .complete
        history[i].finishedAt = nil
        history[i].ownerID = replies[j].summary ? turns[i].ownerID : replies[j].member.id
        history[i].workflow = history[i].inferredWorkflow(group: group)
        // A branch is a transcript snapshot. It cannot own the source turn's remote request or usage.
        for k in history.indices {
            history[k].remoteRequestID = nil
            history[k].usage = nil
            history[k].checkpoint = nil
            history[k].checkpointGitWorkspace = nil
        }
        return Chat(workspace: workspace, turns: history, group: group, draftReplyID: id)
    }
}

@MainActor extension Workspace {
    func setGroupMode(_ mode: GroupMode, in chatID: UUID) -> String? {
        guard selected == chatID, var group = chat.group else { return "当前群聊已切换。" }
        guard !busyHere, groupEditor == nil else { return "请等本轮讨论或群聊编辑结束后再切换发言方式。" }
        guard group.mode != mode else { return nil }
        group.mode = mode
        return saveGroup(group, editing: chatID)
    }

    var groupProgress: String {
        guard let group = chat.group, busyHere else { return "" }
        let stage = activityStatus(for: selected)
        if !live.concurrent.isEmpty {
            let names = group.members.filter { live.concurrent.contains($0.id) }.map(\.name).joined(separator: "、")
            return names + " · " + stage
        }
        let current = group.members.first { $0.id == speaking }
        let text = current.map { $0.name + " · " + stage } ?? stage
        guard !live.isPaused, !live.redirecting, let id = live.queue.dropFirst().first, id != speaking,
              let next = group.members.first(where: { $0.id == id }),
              next.name != GroupMember.peerName(live.peerTarget, in: group.members) else { return text }
        return text + "  →  " + next.name
    }

    func memberStatus(_ member: GroupMember) -> String {
        guard busyHere else { return member.role }
        if speaking == member.id || live.concurrent.contains(member.id) { return activityStatus }
        if live.queue.dropFirst().first == member.id { return "下一位接手" }
        if live.queue.contains(member.id) { return "等待接手" }
        if chat.turns.last?.replies?.contains(where: { $0.member.id == member.id }) == true { return "已发言" }
        return "待命"
    }
}

struct GroupReplyActions: View {
    let store: Workspace
    let reply: GroupReply
    let question: String
    let members: [GroupMember]
    let focus: () -> Void
    let records: (() -> Void)?
    let pinned: Bool
    @Binding var copied: UUID?

    private var author: GroupMember? { members.first { $0.id == reply.member.id } }
    private var draftAvailable: Bool { store.chat.parkedDraft == nil }
    private func prepare(_ message: String) {
        store.prepare(message, quoting: reply.id)
        focus()
    }

    var body: some View {
        HStack(spacing: 4) {
            if copied == reply.id {
                Image(systemName: "checkmark").accessibilityLabel("已复制").foregroundStyle(Ink.secondary)
            }
            Menu {
                Button("复制消息", systemImage: "doc.on.doc") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(reply.text, forType: .string)
                    copied = reply.id
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                        if copied == reply.id { copied = nil }
                    }
                }
                Button("存入群记忆…", systemImage: "bookmark") {
                    store.openInspector(tab: .memory, entry: TeamEntry(text: String(reply.text.prefix(1200)), sourceID: reply.id))
                }
                Button("加入任务列表…", systemImage: "checkmark.circle") {
                    store.openInspector(tab: .tasks, entry: TeamEntry(text: String(reply.text.prefix(1200)),
                                                                      kind: .task, memberID: store.chat.group?.firstExecutor?.id, sourceID: reply.id))
                }
                if let author {
                    Menu("邀请成员评价", systemImage: "person.2") {
                        ForEach(members.filter { $0.id != author.id }) { peer in
                            Button(peer.name) { prepare("@\(peer.name) 请评价这条回复，指出遗漏并给出建议。") }
                        }
                    }.disabled(!draftAvailable)
                    Button("请\(author.name)重新回答", systemImage: "arrow.clockwise") {
                        prepare("@\(author.name) 请重新回答这个问题，修正引用中不准确的地方。" +
                                (question.isEmpty ? "" : "\n" + String(question.prefix(1200))))
                    }.disabled(!draftAvailable)
                    if let executor = store.chat.group?.firstExecutor {
                        Button("转成任务…", systemImage: "checklist") {
                            prepare("@\(executor.name) 请把这条建议整理成可执行的任务，写明步骤和验收标准。")
                        }.disabled(!draftAvailable)
                    }
                    Divider()
                    Button("和\(author.name)私聊", systemImage: "bubble.left") { store.messageMember(author.id) }
                }
                Button("从这里开始分支", systemImage: "arrow.triangle.branch") { store.branch(reply) }
                Button(pinned ? "取消固定" : "固定为群结论", systemImage: pinned ? "pin.slash" : "pin") {
                    store.togglePin(reply)
                }
                if let records {
                    Divider()
                    Button("查看本轮执行记录", systemImage: "list.bullet.rectangle", action: records)
                }
            } label: {
                Image(systemName: "ellipsis").font(.system(size: 13, weight: .medium))
                    .frame(width: 24, height: 20).contentShape(Rectangle())
            }
            .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().foregroundStyle(Ink.secondary)
            .accessibilityIdentifier("reply-actions-" + reply.id.uuidString)
            .accessibilityLabel(reply.member.name + "的消息操作").help("消息操作")
        }
    }
}

/// Observe the native scroll gesture, not content growth. Appending text must not detach following.
struct TranscriptScrollObserver: NSViewRepresentable {
    var changed: (Bool) -> Void
    func makeNSView(context: Context) -> TrackingView { TrackingView() }
    func updateNSView(_ view: TrackingView, context: Context) { view.changed = changed; view.attach() }

    final class TrackingView: NSView {
        weak var owner: NSScrollView?
        var changed: ((Bool) -> Void)?
        override func viewDidMoveToWindow() { super.viewDidMoveToWindow(); attach() }
        override func viewDidMoveToSuperview() { super.viewDidMoveToSuperview(); attach() }
        func attach() {
            guard let scroll = enclosingScrollView, owner !== scroll else { return }
            NotificationCenter.default.removeObserver(self)
            owner = scroll
            for name in [NSScrollView.didLiveScrollNotification, NSScrollView.didEndLiveScrollNotification] {
                NotificationCenter.default.addObserver(self, selector: #selector(scrolled), name: name, object: scroll)
            }
        }
        @objc func scrolled() {
            guard let document = owner?.documentView else { return }
            let visible = document.visibleRect
            let distance = document.isFlipped ? document.bounds.maxY - visible.maxY : visible.minY - document.bounds.minY
            changed?(distance < 36)
        }
    }
}
