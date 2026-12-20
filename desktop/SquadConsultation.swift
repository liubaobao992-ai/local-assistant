import SwiftUI

struct SquadOpinion: Codable, Identifiable, Equatable {
    var id = UUID()
    var memberName: String
    var role: String
    var portraitIndex: Int
    var phase: String
    var text: String
    var photo: MemberPhoto?

    var stage: String {
        switch phase {
        case "thesis": return "独立立论"
        case "critique": return "交叉质询"
        case "research": return "调研取证"
        case "consensus": return "主持裁决"
        case "peer": return "同事答复"
        default: return "专家意见"
        }
    }
    var member: GroupMember {
        GroupMember(id: memberName, name: memberName, role: role, style: portraitIndex, photo: photo)
    }
}

extension EngineEvent.SquadEvent {
    // Bind by stable identity only. Two groups can both have a member named
    // “工程师” with the same built-in id and the same default icon.
    func withPortrait(for event: EngineEvent, chats: [Chat], agents: [PersonalAgent]) -> Self {
        guard case .reply(let id, var opinion) = self, let target = event.target else { return self }
        let parts = target.split(separator: "/", maxSplits: 1, omittingEmptySubsequences: false)
        guard parts.count == 2 else { return self }
        let member: GroupMember?
        if parts[0] == "agent", let key = UUID(uuidString: String(parts[1])) {
            member = agents.first { $0.id == key }?.member
        } else if let group = UUID(uuidString: String(parts[0])) {
            member = chats.first { $0.id == group && !$0.memoryOnly }?.group?.members.first { $0.id == parts[1] }
        } else { return self }
        guard let member, member.name == opinion.memberName, let photo = member.photo else { return self }
        opinion.photo = photo
        return .reply(id: id, opinion: opinion)
    }
}

struct SquadConsultation: Codable, Identifiable, Equatable {
    var id: String
    var squadTitle: String
    var mode: String
    var goal: String
    var state: TurnState = .working
    var opinions = [SquadOpinion]()
    var consensus = ""
    var letter: AgentLetter?

    var isPeer: Bool { mode == "peer" }
    var modeLabel: String {
        switch mode {
        case "peer": return "单独请教"
        case "debate": return "红蓝辩论会诊"
        case "parallel_research": return "并行调研会诊"
        default: return "专家联席会诊"
        }
    }

    var speakers: [GroupMember] {
        var seen = Set<String>()
        return opinions.compactMap { seen.insert($0.memberName).inserted ? $0.member : nil }
    }
}

extension Turn {
    // Replies are complete messages, never stream deltas. Late messages may
    // not reopen a stopped card or replace the result from a different call.
    @discardableResult mutating func applySquadEvent(_ event: EngineEvent.SquadEvent) -> Bool {
        guard state == .working else { return false }
        switch event {
        case let .start(item):
            guard consultations?.contains(where: { $0.id == item.id }) != true else { return false }
            if consultations == nil { consultations = [] }
            consultations?.append(item)
        case let .reply(id, opinion):
            guard let i = consultations?.firstIndex(where: { $0.id == id && $0.state == .working }) else { return false }
            consultations?[i].opinions.append(opinion)
        case let .done(id, text, success):
            guard let i = consultations?.firstIndex(where: { $0.id == id && $0.state == .working }) else { return false }
            consultations?[i].state = success ? .complete : .failed
            consultations?[i].consensus = text
            if success { consultations?[i].letter?.repliedAt = Date() }
        }
        return true
    }

    @discardableResult mutating func stopConsultations() -> Bool {
        guard var records = consultations, records.contains(where: { $0.state == .working }) else { return false }
        for i in records.indices where records[i].state == .working { records[i].state = .stopped }
        consultations = records
        return true
    }
}

struct SquadConsultationCard: View {
    let consultation: SquadConsultation
    var requester: String? = nil
    var inMailbox = false
    @State private var replay: Date?
    @State private var collapsed = false
    @State private var showOpinions = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.appearsActive) private var active

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
        let speakers = consultation.speakers
        VStack(alignment: .leading, spacing: 12) {
            if let letter = consultation.letter {
                letterHeader(letter)
            } else {
                header(speakers)
            }
            if !collapsed {
                if !consultation.goal.isEmpty, inMailbox || consultation.letter?.explicit != true {
                    let label = consultation.letter?.explicit == true ? "去信  " : (consultation.isPeer ? "提问  " : "议题  ")
                    Text("\(Text(label).fontWeight(.medium))\(Text(verbatim: consultation.goal))")
                        .font(.system(size: 13)).foregroundStyle(Ink.secondary)
                        .lineSpacing(3).textSelection(.enabled)
                }
                if !consultation.consensus.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(consultation.state == .complete ? (consultation.letter != nil ? "回信" : (consultation.isPeer ? "答复" : "核心共识")) : "未完成原因")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(consultation.state == .complete ? Ink.secondary : Ink.caution)
                        AnswerText(text: consultation.consensus)
                    }
                }
                if !consultation.isPeer && !consultation.opinions.isEmpty {
                    Divider()
                    opinionList
                }
            }
        }
        .padding(.horizontal, 15).padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(Ink.text)
        .background {
            if !reduceTransparency {
                VisualEffectGlass(material: .hudWindow, blendingMode: .withinWindow)
                    .clipShape(shape).allowsHitTesting(false)
            }
            shape.fill(Ink.received.opacity(reduceTransparency ? 1 : 0.8))
        }
        .overlay { shape.strokeBorder(Ink.line, lineWidth: 0.85).allowsHitTesting(false) }
        .accessibilityElement(children: .contain)
    }

    private func letterHeader(_ letter: AgentLetter) -> some View {
        let title = letter.sender.name + (letter.explicit ? " 写给 " : " 请教 ") + letter.recipient.name
        let status: String = {
            switch consultation.state {
            case .working: return "正在等待回信"
            case .complete: return letter.recipient.name + " 已回信"
            case .failed: return "未收到回信"
            case .stopped: return "已停止等待"
            }
        }()
        let flight = LetterFlight(sender: letter.sender.avatar, recipient: letter.recipient.avatar,
                                  sentAt: replay ?? letter.sentAt, repliedAt: replay ?? letter.repliedAt)
        let details = VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: title).font(.system(size: 14, weight: .semibold))
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 5) {
                statusSymbol
                Text(verbatim: status).font(.system(size: 12)).foregroundStyle(Ink.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        return HStack(spacing: 8) {
            Button {
                withAnimation(reduceMotion ? nil : .easeOut(duration: 0.18)) { collapsed.toggle() }
            } label: {
                HStack(spacing: 8) {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 16) { flight; details }.fixedSize()
                        VStack(alignment: .leading, spacing: 4) { flight; details }
                    }
                    Spacer(minLength: 0)
                    Image(systemName: collapsed ? "chevron.right" : "chevron.down")
                        .font(.system(size: 11, weight: .semibold)).foregroundStyle(Ink.secondary)
                }.contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel(title + "，" + status)
                .accessibilityValue(collapsed ? "已折叠" : "已展开")
                .help(collapsed ? "展开信件" : "收起信件")
            if !reduceMotion && letter.repliedAt != nil {
                Button { replay = Date() } label: {
                    Image(systemName: "play.circle").font(.system(size: 15)).foregroundStyle(Ink.secondary)
                        .frame(width: 24, height: 26).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel("重播传信动画").help("重播动画，不会再次发送")
            }
        }
    }

    private func header(_ speakers: [GroupMember]) -> some View {
        Button {
            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.18)) { collapsed.toggle() }
        } label: {
            HStack(spacing: 10) {
                HStack(spacing: -8) {
                    if speakers.isEmpty {
                        Image(systemName: consultation.isPeer ? "person.fill.questionmark" : "person.3.fill")
                            .foregroundStyle(Ink.secondary).frame(width: 30, height: 30)
                    }
                    ForEach(speakers.prefix(3)) { member in
                        MemberAvatar(member: member, size: 29)
                            .background { Circle().fill(Ink.received).padding(-1.5) }
                    }
                }.accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 4) {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 8) { title; if !consultation.isPeer { mode } }.fixedSize()
                        VStack(alignment: .leading, spacing: 4) { title; if !consultation.isPeer { mode } }
                    }
                    HStack(spacing: 6) {
                        statusSymbol
                        Text(status(count: speakers.count))
                            .font(.system(size: 12)).monospacedDigit().foregroundStyle(Ink.secondary)
                    }
                }
                Spacer(minLength: 0)
                Image(systemName: collapsed ? "chevron.right" : "chevron.down")
                    .font(.system(size: 11, weight: .semibold)).foregroundStyle(Ink.secondary)
            }.contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(consultation.squadTitle)，\(consultation.modeLabel)，\(status(count: speakers.count))")
        .accessibilityValue(collapsed ? "已折叠" : "已展开")
        .help(collapsed ? "展开详情" : "收起详情")
    }

    private var title: some View {
        Text(verbatim: consultation.isPeer ? "\(requester ?? "本地助手") 请教 \(consultation.squadTitle)" : consultation.squadTitle)
            .font(.system(size: 14, weight: .semibold))
            .fixedSize(horizontal: false, vertical: true)
    }

    private var mode: some View {
        Text(consultation.modeLabel).font(.system(size: 11, weight: .medium))
            .foregroundStyle(Ink.accent).padding(.horizontal, 7).padding(.vertical, 2)
            .background(Ink.tint, in: Capsule())
    }

    private func status(count: Int) -> String {
        if consultation.isPeer {
            switch consultation.state {
            case .working: return "正在等对方答复"
            case .complete: return "已回复 · 未发到群聊"
            case .failed: return "未收到答复"
            case .stopped: return "已停止求助"
            }
        }
        switch consultation.state {
        case .working: return "会诊中 · \(count) 位专家已发言"
        case .complete: return "已向主 Agent 提交共识"
        case .failed: return "会诊未完成"
        case .stopped: return "会诊已停止"
        }
    }

    @ViewBuilder private var statusSymbol: some View {
        switch consultation.state {
        case .working:
            let dot = Circle().fill(Ink.accent).frame(width: 7, height: 7)
            if reduceMotion || !active {
                dot
            } else {
                TimelineView(.animation(minimumInterval: 1.0 / 20.0)) { time in
                    dot.opacity(0.66 + 0.34 * sin(time.date.timeIntervalSinceReferenceDate * 3.0))
                }
            }
        case .complete: Image(systemName: "checkmark.circle.fill").foregroundStyle(Ink.success)
        case .failed: Image(systemName: "exclamationmark.triangle").foregroundStyle(Ink.caution)
        case .stopped: Image(systemName: "stop.circle").foregroundStyle(Ink.secondary)
        }
    }

    @ViewBuilder private var opinionList: some View {
        Button {
            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.18)) { showOpinions.toggle() }
        } label: {
            Label((showOpinions ? "收起" : "展开") + " \(consultation.opinions.count) 条专家意见",
                  systemImage: showOpinions ? "chevron.down" : "chevron.right")
                .font(.system(size: 13, weight: .medium)).foregroundStyle(Ink.accent)
                .frame(maxWidth: .infinity, minHeight: 23, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityValue(showOpinions ? "已展开" : "已折叠")
        if showOpinions {
            ForEach(consultation.opinions) { opinion in
                HStack(alignment: .top, spacing: 10) {
                    MemberAvatar(member: opinion.member, size: 26)
                    VStack(alignment: .leading, spacing: 5) {
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Text(verbatim: opinion.memberName).font(.system(size: 13, weight: .semibold))
                            Text(opinion.stage).font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.secondary)
                        }
                        if !opinion.role.isEmpty {
                            Text(verbatim: opinion.role).font(.system(size: 12)).foregroundStyle(Ink.secondary)
                        }
                        Text(verbatim: opinion.text).font(.system(size: 14)).lineSpacing(3.5).textSelection(.enabled)
                    }
                    .padding(.leading, 10)
                    .overlay(alignment: .leading) {
                        Capsule().fill(StudioRoleColor.color(for: opinion.portraitIndex)).frame(width: 2)
                    }
                }
            }
        }
    }
}
