import SwiftUI

extension Turn {
    var pendingTeamRequests: [TeamMessage] {
        let messages = teamMessages ?? []
        return messages.filter { request in
            request.kind == "request" && !messages.contains(where: { $0.answers(request) })
        }
    }
}

extension TeamMessage {
    func answers(_ message: TeamMessage) -> Bool {
        kind == "answer" && replyTo == message.id && from == message.to && to == message.from
    }
}

struct TeamActivityCard: View {
    let turn: Turn
    let members: [GroupMember]
    var quote: ((TeamMessage) -> Void)?
    @State private var collapsed = false
    @State private var expandedTasks = Set<String>()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var tasks: [TeamTaskSnapshot] { turn.teamBoard ?? [] }
    private var done: Int { tasks.filter { $0.status == "done" }.count }
    private var messages: [TeamMessage] { turn.teamMessages ?? [] }
    private var isPrivate: Bool { turn.teamPhase == "peer" }
    private var title: String { isPrivate ? "私聊分工" : "群内分工" }
    private var questions: [TeamMessage] { messages.filter { $0.kind == "question" || $0.kind == "request" } }
    private var ordinaryMessages: [TeamMessage] { messages.filter { $0.kind == "message" } }
    private var orphanAnswers: [TeamMessage] {
        let questionIDs = Set(questions.map(\.id))
        return messages.filter { $0.kind == "answer" && ($0.replyTo == nil || !questionIDs.contains($0.replyTo!)) }
    }
    private var legacyConsults: [TeamConsult] {
        let questionIDs = Set(questions.map(\.id))
        return (turn.teamConsults ?? []).filter { item in
            guard let reply = item.replyTo else { return true }
            return !questionIDs.contains(reply)
        }
    }
    private var phase: (label: String, icon: String, color: Color) {
        if turn.state == .stopped { return ("已停止", "stop.circle", Ink.secondary) }
        if turn.state == .failed { return ("已中断", "exclamationmark.circle", Ink.caution) }
        if turn.state == .complete {
            if !turn.pendingTeamRequests.isEmpty { return ("缺少回信", "envelope.badge", Ink.caution) }
            if done < tasks.count { return ("未交齐", "exclamationmark.circle", Ink.caution) }
            return ("已交回", "checkmark.circle", Ink.success)
        }
        if isPrivate {
            if tasks.contains(where: { $0.status == "blocked" }) { return ("受阻", "exclamationmark.circle", Ink.caution) }
            if done == tasks.count { return ("汇总中", "text.alignleft", Ink.accent) }
            if tasks.filter({ $0.status == "in_progress" }).count > 1 { return ("并行中", "person.2", Ink.accent) }
            return ("处理中", "ellipsis.circle", Ink.accent)
        }
        switch turn.teamPhase {
        case "kickoff": return ("并行脑暴", "lightbulb.max.fill", .yellow)
        case "plan": return ("规划", "list.bullet.clipboard.fill", Ink.accent)
        case "execute": return ("执行", "person.2.fill", Ink.accent)
        case "review": return ("互评", "checkmark.bubble.fill", .orange)
        case "summary": return ("总结", "text.badge.checkmark", Ink.success)
        default: return ("协作", "person.3.sequence.fill", Ink.secondary)
        }
    }
    private func name(_ id: String?, fallback: String? = nil) -> String {
        guard let id, !id.isEmpty else { return fallback ?? "未分配" }
        return members.first { $0.id == id }?.name ?? fallback ?? id
    }
    private func status(_ task: TeamTaskSnapshot) -> (String, String, Color) {
        if task.unreachable && task.status == "pending" { return ("依赖受阻", "nosign", .orange) }
        if turn.state != .working && ["pending", "in_progress"].contains(task.status) {
            return ("未交回", "minus.circle", Ink.caution)
        }
        switch task.status {
        case "done": return ("已完成", "checkmark.circle.fill", Ink.success)
        case "in_progress": return ("进行中", "arrow.triangle.2.circlepath", Ink.accent)
        case "blocked": return ("受阻", "exclamationmark.triangle.fill", .orange)
        case "cancelled": return ("已取消", "xmark.circle.fill", Ink.secondary)
        default: return ("待处理", "circle", Ink.secondary)
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.18)) { collapsed.toggle() } } label: {
                HStack(spacing: 9) {
                    Image(systemName: isPrivate ? "arrow.triangle.branch" : "person.3.sequence.fill").foregroundStyle(Ink.secondary)
                    Text(title).font(.system(size: 13, weight: .semibold)).fixedSize()
                    if !tasks.isEmpty {
                        ViewThatFits(in: .horizontal) {
                            Text("\(done) / \(tasks.count) 项完成").fixedSize()
                            Text("\(done)/\(tasks.count)").fixedSize()
                        }.font(.system(size: 12)).monospacedDigit().foregroundStyle(Ink.secondary)
                    }
                    Spacer(minLength: 0)
                    Label(phase.label, systemImage: phase.icon)
                        .font(.system(size: 10.5, weight: .medium))
                        .foregroundStyle(phase.color)
                        .padding(.horizontal, 8).padding(.vertical, 4)
                        .background(phase.color.opacity(0.11), in: Capsule())
                    Image(systemName: collapsed ? "chevron.down" : "chevron.up").font(.system(size: 10.5, weight: .semibold))
                }.contentShape(Rectangle())
            }.buttonStyle(.plain)
                .accessibilityLabel("\(title)，\(done) 项完成，共 \(tasks.count) 项，\(phase.label)")
                .accessibilityValue(collapsed ? "已折叠" : "已展开")
                .help(collapsed ? "展开分工与回信" : "收起分工与回信")
            if !collapsed {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(tasks) { task in taskRow(task) }
                }
                if !ordinaryMessages.isEmpty {
                    Divider()
                    Text("成员留言").font(.system(size: 11.5, weight: .semibold)).foregroundStyle(Ink.secondary)
                    ForEach(ordinaryMessages) { message in
                        HStack(alignment: .firstTextBaseline) {
                            Text("\(message.fromName ?? name(message.from)) → \(message.toName ?? name(message.to))　\(message.text)")
                                .font(.system(size: 12)).textSelection(.enabled)
                            quoteButton(message)
                        }
                    }
                }
                if !questions.isEmpty || !orphanAnswers.isEmpty {
                    Divider()
                    Text(questions.contains(where: { $0.kind == "request" }) ? "协作往来" : "实时问答")
                        .font(.system(size: 12, weight: .semibold)).foregroundStyle(Ink.secondary)
                    ForEach(questions) { question in
                        questionThread(question)
                    }
                    ForEach(orphanAnswers) { answer in
                        HStack(alignment: .top, spacing: 7) {
                            Image(systemName: "arrow.turn.down.right").foregroundStyle(Ink.secondary)
                                .frame(width: 15).accessibilityHidden(true)
                            Text("\(answer.fromName ?? name(answer.from))：\(answer.text)")
                                .font(.system(size: 12)).foregroundStyle(Ink.secondary).textSelection(.enabled)
                        }.padding(.leading, 12)
                    }
                }
                if !legacyConsults.isEmpty {
                    Divider()
                    Text("咨询记录").font(.system(size: 11.5, weight: .semibold)).foregroundStyle(Ink.secondary)
                    ForEach(legacyConsults) { consult in
                        DisclosureGroup {
                            Text(verbatim: consult.error ?? consult.answer).font(.system(size: 12)).foregroundStyle(consult.mode == "failed" ? Color.red : Ink.secondary)
                                .textSelection(.enabled).padding(.top, 4)
                        } label: {
                            HStack(spacing: 6) {
                                Text("\(consult.fromName ?? name(consult.from)) 咨询 \(consult.toName ?? name(consult.to))：\(consult.question)")
                                    .font(.system(size: 12)).textSelection(.enabled)
                                Text(consultMode(consult.mode)).font(.system(size: 10.5, weight: .medium))
                                    .foregroundStyle(Ink.secondary)
                            }
                        }
                    }
                }
            }
        }
        .padding(.horizontal, 13).padding(.vertical, 11)
        .background(Ink.received, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
        .overlay { RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(Ink.line, lineWidth: 0.8).allowsHitTesting(false) }
        .accessibilityElement(children: .contain)
    }

    @ViewBuilder private func quoteButton(_ message: TeamMessage) -> some View {
        if let quote, let member = members.first(where: { $0.id == message.from }) {
            Button { quote(message) } label: {
                Image(systemName: "arrowshape.turn.up.left")
                    .font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.secondary)
                    .frame(width: 24, height: 23).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .help("引用这条消息，追问\(member.name)")
            .accessibilityLabel("引用并回复\(member.name)")
        }
    }

    private func questionThread(_ question: TeamMessage) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top, spacing: 7) {
                Image(systemName: question.kind == "request" ? "paperplane" : "questionmark.bubble.fill").foregroundStyle(Ink.accent)
                    .frame(width: 15).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(question.fromName ?? name(question.from)) → \(question.toName ?? name(question.to))")
                        .font(.system(size: 12, weight: .semibold)).foregroundStyle(Ink.secondary)
                    Text(verbatim: question.text).font(.system(size: 13)).textSelection(.enabled)
                }.frame(maxWidth: .infinity, alignment: .leading)
                quoteButton(question)
            }
            let replies = messages.filter { $0.answers(question) }
            if replies.isEmpty {
                Text(turn.state == .working ? "等待回信" : "本轮未收到回信")
                    .font(.system(size: 12)).foregroundStyle(turn.state == .working ? Ink.secondary : Ink.caution)
                    .padding(.leading, 22)
            } else {
                ForEach(replies) { answer in
                    HStack(alignment: .top, spacing: 7) {
                        Image(systemName: "arrow.turn.down.right").foregroundStyle(Ink.secondary)
                            .frame(width: 15).accessibilityHidden(true)
                        Text("\(Text(answer.fromName ?? name(answer.from)).fontWeight(.semibold))　\(Text(verbatim: answer.text))")
                            .font(.system(size: 13)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
                        quoteButton(answer)
                    }.padding(.leading, 16)
                }
            }
        }.accessibilityElement(children: .contain)
    }

    private func consultMode(_ mode: String) -> String {
        switch mode {
        case "live": return "实时"
        case "timeout": return "超时"
        case "failed": return "失败"
        default: return "咨询"
        }
    }

    private func taskRow(_ task: TeamTaskSnapshot) -> some View {
        let info = status(task)
        let owner = task.assigneeName ?? name(task.assignee)
        let upstream = tasks.filter { task.dependsOn.contains($0.id) }
            .map { $0.assigneeName ?? name($0.assignee) }
        let source = upstream.isEmpty ? (isPrivate ? task.creatorName : nil) : upstream.joined(separator: "、")
        let expanded = Binding(get: { expandedTasks.contains(task.id) }, set: { show in
            if show { expandedTasks.insert(task.id) } else { expandedTasks.remove(task.id) }
        })
        let fullBrief = !task.detail.isEmpty && task.detail.hasPrefix(task.title)
        return DisclosureGroup(isExpanded: expanded) {
            VStack(alignment: .leading, spacing: 6) {
                if !task.detail.isEmpty && !fullBrief {
                    Text(verbatim: task.detail)
                        .font(.system(size: 12)).foregroundStyle(Ink.secondary).textSelection(.enabled)
                }
                let hint = task.deskDependencyHint(in: tasks)
                if !hint.isEmpty { Text(verbatim: hint).font(.system(size: 12)).foregroundStyle(Ink.secondary) }
                if !task.result.isEmpty {
                    Text(verbatim: task.result).font(.system(size: 13)).lineSpacing(3).textSelection(.enabled)
                } else if turn.state == .working {
                    Text(task.status == "in_progress" ? "等待\(owner)交回结果" : "暂未交回结果")
                        .font(.system(size: 12)).foregroundStyle(Ink.secondary)
                }
            }.padding(.vertical, 5).frame(maxWidth: .infinity, alignment: .leading)
        } label: {
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(task.id).font(.system(size: 11, design: .monospaced)).foregroundStyle(Ink.secondary)
                    Group {
                        if let source, source != owner {
                            Text("\(Text(verbatim: source).foregroundStyle(Ink.secondary)) → \(Text(verbatim: owner).fontWeight(.semibold))")
                        } else { Text(verbatim: owner).fontWeight(.semibold) }
                    }.font(.system(size: 13)).fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    Label(info.0, systemImage: info.1).font(.system(size: 11.5, weight: .medium))
                        .foregroundStyle(info.2).fixedSize()
                }
                Text(verbatim: fullBrief ? task.detail : task.title).font(.system(size: 12.5)).foregroundStyle(Ink.secondary)
                    .lineLimit(expanded.wrappedValue ? nil : 2).fixedSize(horizontal: false, vertical: true)
            }.contentShape(Rectangle()).padding(.vertical, 2)
        }.foregroundStyle(Ink.text)
    }
}
