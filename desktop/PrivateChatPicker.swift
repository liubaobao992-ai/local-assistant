import AppKit
import SwiftUI

enum DirectOpenBehavior: Identifiable {
    case resumeLatest, createNew
    var id: Self { self }
}

extension GroupMember {
    var personalAgentKey: String? { agentID.map { "agent/" + $0.uuidString } }
}

extension DirectContact {
    var remoteID: String {
        if let key = member.personalAgentKey { return key }
        return (groupID?.uuidString ?? "") + "/" + member.id
    }
    func recipientID(in workspace: String) -> PrivateRecipient.ID {
        if let id = member.agentID { return .agent(id) }
        if let groupID { return .member(groupID, member.id, workspace) }
        return .assistant
    }
}

/// Active direct threads across all projects. Equal dates retain their order in the archive.
struct DirectSessions {
    private let byAgent: [String: [Chat]]
    private let runningIDs: Set<UUID>

    init(chats: [Chat], runningIDs: Set<UUID> = []) {
        self.runningIDs = runningIDs
        let active = chats.filter { $0.kind == .direct && !$0.isArchivedDirect }
        let recent = active.sorted { lhs, rhs in
            let running = runningIDs.contains(lhs.id)
            if running != runningIDs.contains(rhs.id) { return running }
            return (lhs.turns.last?.startedAt ?? .distantPast) > (rhs.turns.last?.startedAt ?? .distantPast)
        }
        byAgent = Dictionary(grouping: recent, by: \.agentMemoryKey)
    }

    func siblings(of chat: Chat) -> [Chat] {
        guard chat.kind == .direct, !chat.isArchivedDirect else { return [] }
        return byAgent[chat.agentMemoryKey] ?? []
    }

    func ordinary(workspace: String, contact: DirectContact?) -> [Chat] {
        let path = Chat.canonicalDirectory(workspace)
        return (byAgent[contact?.remoteID ?? "assistant"] ?? []).filter {
            $0.gitWorkspace == nil && ($0.workspace == workspace || $0.projectKey == path)
        }
    }

    func existing(workspace: String, contact: DirectContact?, behavior: DirectOpenBehavior, preferIdle: Bool = false) -> Chat? {
        let matches = ordinary(workspace: workspace, contact: contact)
        switch behavior {
        case .resumeLatest:
            if preferIdle, let idle = matches.first(where: { !runningIDs.contains($0.id) }) { return idle }
            return matches.first
        case .createNew:
            return matches.first {
                !runningIDs.contains($0.id) && $0.turns.isEmpty &&
                $0.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && ($0.draftAttachments ?? []).isEmpty
            }
        }
    }
}

struct PrivateRecipient: Identifiable {
    enum ID: Hashable {
        case assistant
        case agent(UUID)
        case member(UUID, String, String)
    }

    let contact: DirectContact?
    let workspace: String
    private(set) var source: String
    var savedID: UUID?
    var sessionCount = 0

    var id: ID { contact?.recipientID(in: workspace) ?? .assistant }
    var name: String { contact?.member.name ?? "本地助手" }
    var remoteID: String { contact?.remoteID ?? "assistant" }
    var role: String { contact?.member.role ?? "通用助手，可处理文件、代码和 Mac 任务" }
    private var folder: String { (workspace as NSString).lastPathComponent }

    static func quickDirectory(chats: [Chat], current: Chat, agents: [PersonalAgent] = [], includeAssistant: Bool = true,
                               sessions: DirectSessions? = nil) -> [Self] {
        let origin = current.contact?.groupID ?? current.id
        let sessions = sessions ?? DirectSessions(chats: chats)
        var result = directory(chats: chats, current: current, agents: agents, includeAssistant: includeAssistant)
        for i in result.indices {
            let matches = sessions.ordinary(workspace: result[i].workspace, contact: result[i].contact)
            result[i].savedID = matches.first?.id
            result[i].sessionCount = matches.count
        }
        func rank(_ r: Self) -> Int {
            if case .agent = r.id { return -1 }
            if r.contact?.groupID == origin { return r.savedID == nil ? 1 : 0 }
            if r.contact == nil { return 3 }
            return r.savedID == nil ? 4 : 2
        }
        return result.sorted { rank($0) < rank($1) }
    }

    static func remoteDirectory(chats: [Chat], current: Chat, agents: [PersonalAgent] = [], includeAssistant: Bool = true,
                                sessions: DirectSessions? = nil, canRun: ((Chat) -> Bool)? = nil) -> [[String: String]] {
        let sessions = sessions ?? DirectSessions(chats: chats)
        var seen = Set<String>()
        return directory(chats: chats, current: current, agents: agents, includeAssistant: includeAssistant).compactMap { item in
            guard seen.insert(item.remoteID).inserted else { return nil }
            let matches = sessions.ordinary(workspace: item.workspace, contact: item.contact)
            var entry = ["id": item.remoteID, "name": item.name, "role": item.role,
                         "source": item.source, "sessionCount": String(matches.count)]
            entry["chat"] = matches.first?.id.uuidString
            if let canRun { entry["availability"] = canRun(Chat(workspace: item.workspace, contact: item.contact)) ? "ready" : "offline" }
            return entry
        }
    }

    static func directory(chats: [Chat], current: Chat, agents: [PersonalAgent] = [], includeAssistant: Bool = true) -> [Self] {
        var result = includeAssistant ? [Self(contact: nil, workspace: current.projectDirectory, source: "")] : []
        var seen = Set<ID>()
        func append(_ contact: DirectContact, workspace: String) {
            let item = Self(contact: contact, workspace: workspace, source: contact.groupTitle)
            if seen.insert(item.id).inserted { result.append(item) }
        }
        for agent in agents { append(agent.contact, workspace: current.projectDirectory) }
        let origin = current.contact?.groupID ?? current.id
        let groups = chats.filter { $0.group != nil }
        for chat in groups.filter({ $0.id == origin }) + groups.filter({ $0.id != origin }) {
            for contact in chat.memberContacts { append(contact, workspace: chat.workspace) }
        }
        // A saved DM is still reachable if its group or member has been removed.
        for chat in chats where chat.kind == .direct {
            if let contact = chat.contact, contact.archived != true { append(contact, workspace: chat.projectDirectory) }
        }

        let byNameAndSource = Dictionary(grouping: result.indices.filter { result[$0].contact != nil }) { [result[$0].name, result[$0].source] }
        for indices in byNameAndSource.values {
            for i in indices where indices.count > 1 || result[i].workspace != current.workspace {
                result[i].source += " · " + result[i].folder
            }
            let byCaption = Dictionary(grouping: indices) { result[$0].source }
            for duplicate in byCaption.values where duplicate.count > 1 {
                // Persistent ordering keeps identical display names distinguishable from every entry point.
                let ordered = duplicate.sorted {
                    let lhs = result[$0], rhs = result[$1]
                    return (lhs.workspace, lhs.contact?.remoteID ?? "") < (rhs.workspace, rhs.contact?.remoteID ?? "")
                }
                for (index, i) in ordered.enumerated() { result[i].source += " · \(index + 1)" }
            }
        }
        return result
    }

    static func matches(_ recipients: [Self], query: String,
                        department: (Self) -> String = { $0.contact?.member.settings?.departmentName ?? "" }) -> [Self] {
        let words = query.split(whereSeparator: \.isWhitespace).map(String.init)
        guard !words.isEmpty else { return recipients }
        let matches = recipients.filter { item in
            let fields = [item.name, item.role, item.source, department(item)]
            return words.allSatisfy { word in fields.contains { $0.localizedStandardContains(word) } }
        }
        func nameMatch(_ item: Self) -> Bool { words.allSatisfy { item.name.localizedStandardContains($0) } }
        return matches.filter(nameMatch) + matches.filter { !nameMatch($0) }
    }
}

struct PrivateChatPicker: View {
    @ObservedObject var store: Workspace
    let behavior: DirectOpenBehavior
    let choose: (PrivateRecipient, DirectOpenBehavior) -> Void
    private var recipients: [PrivateRecipient] {
        store.privateRecipients
    }
    @State private var creation: AgentFormRequest?
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var highlight: PrivateRecipient.ID?
    @State private var hovered: PrivateRecipient.ID?

    var body: some View {
        if let creation {
            PersonalAgentForm(store: store, request: creation, fromPicker: true, cancel: { self.creation = nil }) { profile, _ in
                if let row = recipients.first(where: { $0.id == .agent(profile.id) }) { choose(row, behavior) }
            }
        } else {
            list
        }
    }
    private var list: some View {
        let matches = PrivateRecipient.matches(recipients, query: query, department:store.department(of:))
        let active = matches.first(where: { $0.id == highlight }) ?? matches.first
        return ScrollViewReader { scroll in
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text(behavior == .createNew ? "新建私聊" : "快速找 Agent").font(.system(size: 20, weight: .semibold)).accessibilityAddTraits(.isHeader)
                    Spacer()
                    Button {
                        let input = query.trimmingCharacters(in: .whitespacesAndNewlines)
                        creation = AgentFormRequest(suggestedName: matches.isEmpty ? input : "")
                    } label: { Label("新建 Agent", systemImage: "plus") }
                        .accessibilityLabel("新建 Agent").fixedSize()
                    Button("取消") { dismiss() }.keyboardShortcut(.cancelAction)
                }.padding(.horizontal, 20).padding(.top, 18)
                RecipientSearch(text: $query, move: { offset in
                    guard let active, let index = matches.firstIndex(where: { $0.id == active.id }) else { return }
                    let next = matches[max(0, min(matches.count - 1, index + offset))]
                    highlight = next.id
                    scroll.scrollTo(next.id)
                }, submit: {
                    if let active { choose(active, behavior) }
                }, cancel: { dismiss() })
                .frame(height: 30).padding(.horizontal, 20).padding(.top, 13).padding(.bottom, 10)
                Divider()
                if matches.isEmpty {
                    VStack(spacing: 7) {
                        Text("没有匹配的成员").font(.system(size: 14, weight: .medium))
                        Button("清除搜索") { query = "" }.buttonStyle(.link)
                    }.frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    ScrollView {
                        LazyVStack(spacing: 2) {
                            ForEach(matches) { item in
                                recipientRow(item, active: active?.id == item.id).id(item.id)
                            }
                        }.padding(.horizontal, 10).padding(.vertical, 7)
                    }.scrollBounceBehavior(.basedOnSize)
                }
            }
            .onChange(of: query) { _, _ in
                highlight = nil
                if let first = matches.first { scroll.scrollTo(first.id, anchor: .top) }
            }
        }
        .frame(width: 456, height: 110 + min(280, CGFloat(max(2, recipients.count)) * 55))
        .foregroundStyle(Ink.text).background(Ink.page).tint(Ink.accent)
    }

    private func recipientRow(_ item: PrivateRecipient, active: Bool) -> some View {
        HStack(spacing: 8) {
            Button { choose(item, behavior) } label: {
                HStack(spacing: 10) {
                    if let member = item.contact?.member { MemberAvatar(member: member, size: 35) }
                    else { BrandMark(size: 32).frame(width: 35).accessibilityHidden(true) }
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Text(item.name).font(.system(size: 14, weight: .semibold)).lineLimit(1).layoutPriority(1)
                            if item.sessionCount > 0 {
                                Text((behavior == .resumeLatest ? "继续聊 · " : "") + "\(item.sessionCount) 段会话")
                                    .font(.caption).foregroundStyle(Ink.secondary).fixedSize()
                            }
                        }
                        Text([store.department(of:item),item.source,item.role].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(.system(size: 12)).foregroundStyle(Ink.secondary).lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(item.source.isEmpty ? "与本地助手私聊" : "\(item.name)，\(item.source)")
            .accessibilityValue((behavior == .createNew ? "新会话，" : "继续聊，") + "\(item.sessionCount) 段会话")
            .accessibilityAddTraits(active ? .isSelected : [])
            if behavior == .resumeLatest {
                Button { choose(item, .createNew) } label: { Label("新会话", systemImage: "plus") }
                    .help("与\(item.name)新开会话")
            } else if item.savedID != nil {
                Button("继续最近") { choose(item, .resumeLatest) }.help("继续与\(item.name)的最近会话")
            }
        }
        .controlSize(.small).padding(.horizontal, 10).frame(height: 53)
        .background(active ? Ink.tint : hovered == item.id ? Ink.rail : .clear, in: RoundedRectangle(cornerRadius: 8))
        .onHover { inside in
            if inside { hovered = item.id } else if hovered == item.id { hovered = nil }
        }
        .help([item.name, item.source, item.role, (item.workspace as NSString).abbreviatingWithTildeInPath]
            .filter { !$0.isEmpty }.joined(separator: "\n"))
    }
}

// Let the field editor resolve input-method candidates before handling list navigation.
private struct RecipientSearch: NSViewRepresentable {
    @Binding var text: String
    let move: (Int) -> Void
    let submit: () -> Void
    let cancel: () -> Void

    final class Field: NSSearchField {
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            guard let window else { return }
            DispatchQueue.main.async { [weak self, weak window] in
                guard let self, let window, self.window === window else { return }
                window.makeFirstResponder(self)
            }
        }
    }
    final class Coordinator: NSObject, NSSearchFieldDelegate {
        var parent: RecipientSearch
        init(_ parent: RecipientSearch) { self.parent = parent }
        func controlTextDidChange(_ obj: Notification) {
            if let field = obj.object as? NSSearchField { parent.text = field.stringValue }
        }
        func control(_ control: NSControl, textView: NSTextView, doCommandBy command: Selector) -> Bool {
            guard !textView.hasMarkedText() else { return false }
            switch command {
            case #selector(NSResponder.moveDown(_:)): parent.move(1)
            case #selector(NSResponder.moveUp(_:)): parent.move(-1)
            case #selector(NSResponder.insertNewline(_:)): parent.submit()
            case #selector(NSResponder.cancelOperation(_:)): parent.cancel()
            default: return false
            }
            return true
        }
    }
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeNSView(context: Context) -> Field {
        let field = Field()
        field.controlSize = .large
        field.font = .systemFont(ofSize: 14)
        field.placeholderString = "搜索成员、部门、群名或职责"
        field.setAccessibilityLabel("搜索私聊成员")
        field.setAccessibilityHelp("用上下方向键选择，按回车打开私聊")
        field.delegate = context.coordinator
        return field
    }
    func updateNSView(_ field: Field, context: Context) {
        context.coordinator.parent = self
        let editor = field.currentEditor() as? NSTextView
        if field.stringValue != text && editor?.hasMarkedText() != true { field.stringValue = text }
    }
}
