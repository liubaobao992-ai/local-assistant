import SwiftUI

/// Archive only the identities that were on the envelope when it was sent.
struct LetterParty: Codable, Equatable {
    let id: UUID
    let name: String
    let style: Int
    let photo: MemberPhoto?

    init(_ agent: PersonalAgent) {
        id = agent.id
        name = agent.name
        style = agent.style
        photo = agent.photo
    }

    var avatar: GroupMember { GroupMember(id: id.uuidString, name: name, role: "", style: style, photo: photo) }
}

struct AgentLetter: Codable, Equatable {
    let sender: LetterParty
    let recipient: LetterParty
    let project: String
    let explicit: Bool
    let localOnly: Bool
    let sentAt: Date
    var repliedAt: Date?

    init?(event: EngineEvent, origin: Chat, agents: [PersonalAgent]) {
        guard event.kind == "squadStart", event.phase == "peer",
              origin.group == nil, !origin.isArchivedDirect, !origin.memoryOnly,
              let a = agents.first(where: { $0.id == origin.contact?.member.agentID }),
              let b = agents.first(where: { "agent/" + $0.id.uuidString == event.target }),
              a.id != b.id, b.name == event.name else { return nil }
        sender = LetterParty(a)
        recipient = LetterParty(b)
        project = origin.projectKey
        explicit = event.label == "letter"
        localOnly = origin.localOnly || event.localOnly != false
        sentAt = Date()
    }

    /// A branch can contain a copy of the same turn. Never deliver it twice or
    /// insert a new turn into the recipient's concurrent private conversation.
    static func mailbox(for origin: Chat, in chats: [Chat], contextOnly: Bool = false) -> [SquadConsultation] {
        guard let me = origin.contact?.member.agentID, origin.group == nil, !origin.memoryOnly else { return [] }
        let project = origin.projectKey
        var seen = Set<String>()
        var results = [SquadConsultation]()
        for chat in chats where chat.group == nil && chat.contact?.member.agentID != nil &&
            !chat.memoryOnly && chat.projectKey == project {
            for turn in contextOnly ? chat.completedContextTurns : chat.turns {
                for item in turn.consultations ?? [] {
                    guard let letter = item.letter, letter.project == project,
                          letter.sender.id == chat.contact?.member.agentID,
                          letter.sender.id == me || letter.recipient.id == me,
                          !contextOnly || (letter.explicit && item.state == .complete),
                          seen.insert(item.id).inserted else { continue }
                    results.append(item)
                }
            }
        }
        return results.sorted { ($0.letter?.sentAt ?? .distantPast) > ($1.letter?.sentAt ?? .distantPast) }
    }

    static func context(for origin: Chat, in chats: [Chat]) -> [UUID:[[String:Any]]] {
        guard let me = origin.contact?.member.agentID, origin.book.historyCount > 0 else { return [:] }
        var pairs = [UUID:[[String:Any]]]()
        for item in mailbox(for: origin, in: chats, contextOnly: true) {
            guard let letter = item.letter else { continue }
            let outgoing = letter.sender.id == me
            let other = outgoing ? letter.recipient.id : letter.sender.id
            guard pairs[other, default: []].count < min(3, origin.book.historyCount) else { continue }
            pairs[other, default: []].insert(["outgoing": outgoing, "text": item.goal,
                                            "reply": String(item.consensus.prefix(800)),
                                            "localOnly": letter.localOnly], at: 0)
        }
        return pairs
    }
}

struct AgentLetterButton: View {
    @ObservedObject var store: Workspace
    let didSend: () -> Void
    @State private var open = false
    @State private var recipientID: UUID?
    @State private var draft = ""
    @State private var history = false

    var body: some View {
        Button { open.toggle() } label: {
            HStack(spacing: 4) {
                Image(systemName: "envelope")
                Text("传信")
            }
            .font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.secondary)
            .frame(height: 26).contentShape(Rectangle())
        }
        .buttonStyle(InteractivePressStyle())
        .accessibilityLabel("Agent 传信")
        .help("让\(store.chat.recipient)给另一位 Agent 写信，或查看双方的往来信件")
        .popover(isPresented: $open, arrowEdge: .top) {
            AgentLetterPanel(store: store, source: store.selected, recipientID: $recipientID,
                             draft: $draft, history: $history) {
                open = false
                didSend()
            }
        }
    }
}

struct AgentLetterPanel: View {
    @ObservedObject var store: Workspace
    let source: UUID
    @Binding var recipientID: UUID?
    @Binding var draft: String
    @Binding var history: Bool
    let sent: () -> Void
    @FocusState private var editing: Bool
    @State private var issue = ""

    var body: some View {
        let peers = store.letterRecipients
        let peer = peers.first(where: { $0.id == recipientID })
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Agent 传信").font(.system(size: 15, weight: .semibold))
                Spacer()
                Picker("信件", selection: $history) {
                    Text("写信").tag(false)
                    Text("往来信件").tag(true)
                }.pickerStyle(.segmented).labelsHidden().frame(width: 164)
            }
            if history {
                mailbox(peers)
            } else {
                addresses(peers, peer: peer)
                compose(peer)
            }
        }
        .foregroundStyle(Ink.text)
        .padding(16).frame(width: 396)
        .onAppear {
            if recipientID == nil, peers.count == 1 { recipientID = peers.first?.id }
        }
        .onChange(of: recipientID) { _, _ in issue = "" }
    }

    private func addresses(_ peers: [PersonalAgent], peer: PersonalAgent?) -> some View {
        HStack(spacing: 9) {
            if let member = store.chat.contact?.member {
                MemberAvatar(member: member, size: 29).accessibilityHidden(true)
                Text(verbatim: member.name).fontWeight(.medium)
                    .accessibilityLabel("发件人，\(member.name)")
            }
            Image(systemName: "arrow.right").foregroundStyle(Ink.secondary).accessibilityHidden(true)
            Menu {
                ForEach(peers) { p in
                    Button {
                        recipientID = p.id
                        editing = true
                    } label: {
                        let dept = p.settings?.departmentName ?? ""
                        let caption = dept.isEmpty ? p.name : p.name + " · " + dept
                        if p.id == recipientID { Label(caption, systemImage: "checkmark") }
                        else { Text(verbatim: caption) }
                    }
                }
            } label: {
                HStack(spacing: 7) {
                    if let peer { MemberAvatar(member: peer.member, size: 29) }
                    Text(verbatim: peer?.name ?? "选择收件人").fontWeight(.medium)
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.up.chevron.down").font(.caption).foregroundStyle(Ink.secondary)
                }.padding(.horizontal, 8).frame(height: 37)
                    .background(Ink.field, in: RoundedRectangle(cornerRadius: 9))
                    .contentShape(Rectangle())
            }
            .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
            .frame(minWidth: 168).disabled(peers.isEmpty)
            .accessibilityLabel("收件人").accessibilityValue(peer?.name ?? "未选择")
        }.lineLimit(1).truncationMode(.middle)
    }

    @ViewBuilder private func compose(_ peer: PersonalAgent?) -> some View {
        let count = draft.trimmingCharacters(in: .whitespacesAndNewlines).unicodeScalars.count
        let warning = unavailable(peer)
        TextField("写下要转交的消息…", text: $draft, axis: .vertical)
            .textFieldStyle(.plain).font(.system(size: 14)).lineLimit(4...7)
            .focused($editing).padding(10).background(Ink.field, in: RoundedRectangle(cornerRadius: 10))
            .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(editing ? Ink.focus : Ink.line) }
            .accessibilityLabel("信件正文").onAppear { editing = true }
        if let warning {
            Text(warning).font(.callout).foregroundStyle(Ink.caution).fixedSize(horizontal: false, vertical: true)
        } else if !issue.isEmpty {
            Text(issue).font(.callout).foregroundStyle(Ink.caution)
        } else {
            let remote = store.hasCloudMember(store.chat) && peer.map {
                ($0.settings ?? AgentSettings()).resolved(using: store.assistantSettings).source.cloud
            } == true
            Text((remote ? "对方使用云端模型。" : "在本机处理。") + "只发送正文和双方最近的往来信件。")
                .font(.system(size: 12)).foregroundStyle(Ink.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        HStack {
            Text("\(count) / 800").font(.callout).monospacedDigit()
                .foregroundStyle(count > 800 ? Ink.caution : Ink.secondary)
            Spacer()
            Button {
                guard let peer else { return }
                if store.sendLetter(from: source, to: peer.id, text: draft) {
                    draft = ""
                    issue = ""
                    sent()
                } else {
                    issue = store.storageError.isEmpty ? "未能发出，请检查当前会话和收件人。" : store.storageError
                }
            } label: {
                Label("发出信件", systemImage: "paperplane.fill")
            }.buttonStyle(.borderedProminent).keyboardShortcut(.return, modifiers: .command)
                .disabled(warning != nil || peer == nil || !(1...800).contains(count))
        }
    }

    private func unavailable(_ peer: PersonalAgent?) -> String? {
        if !store.letterPermission { return "请在「Agent」的工具设置中开启「私聊向同事求助」。" }
        if store.letterRecipients.isEmpty { return "请先在「Agent」中创建另一位独立 Agent。" }
        if peer == nil && recipientID != nil { return "原收件人已不可用，请重新选择。" }
        if store.busyHere { return "当前任务结束后即可发信。" }
        if !store.canRun(store.chat) { return "当前会话暂时无法发送，请检查模型连接和工作区。" }
        if let peer, store.hasCloudMember(store.chat), store.localRecipients(in: store.chat).contains(peer.id) {
            return "对方仅限本机协作。请在会话标题菜单开启「仅本机协作」。"
        }
        return nil
    }

    @ViewBuilder private func mailbox(_ peers: [PersonalAgent]) -> some View {
        let items = AgentLetter.mailbox(for: store.chat, in: store.chats)
        if items.isEmpty {
            ContentUnavailableView("还没有往来信件", systemImage: "tray",
                                   description: Text("在这里查看\(store.chat.recipient)在当前项目中寄出和收到的信件。"))
                .frame(height: 162)
        } else {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    ForEach(items) { item in
                        if let letter = item.letter {
                            let outgoing = letter.sender.id == store.chat.contact?.member.agentID
                            let other = outgoing ? letter.recipient.id : letter.sender.id
                            VStack(alignment: .leading, spacing: 5) {
                                HStack {
                                    Text(letter.sentAt, format: .dateTime.month().day().hour().minute())
                                    Spacer()
                                    if peers.contains(where: { $0.id == other }) {
                                        Button(outgoing ? "再写一封" : "写回信") {
                                            recipientID = other
                                            history = false
                                        }.buttonStyle(.link)
                                        .disabled(!draft.isEmpty && recipientID != other)
                                    }
                                }.font(.caption).foregroundStyle(Ink.secondary)
                                SquadConsultationCard(consultation: item, inMailbox: true)
                            }
                        }
                    }
                }.padding(.trailing, 6)
            }.frame(height: 300)
        }
    }
}
