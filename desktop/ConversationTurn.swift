import SwiftUI

let toolTitles = ["read_material": "读取附件", "search_library": "查询资料库", "web_page": "操作网页", "export_result": "生成成果", "export_materials": "整理表格", "verify_gate": "运行验收命令", "plan_group": "正在分工", "update_plan": "更新工作规划", "send_to_group": "发送群消息", "mac_ui": "操作界面", "list_chat_directory": "查看群目录", "create_group_chat": "创建群聊", "invite_group_members": "邀请成员", "send_group_message": "发送群消息", "list_files": "查看目录", "read_file": "读取文件", "write_file": "新建文件",
                          "consult_expert_squad": "专家编队会诊", "ask_agent": "向同事求助", "considering": "成员正在判断是否接话",
                          "delegate_tasks": "同事正在接力处理",
                          "plan_tasks": "安排分工", "create_task": "新建任务", "claim_task": "认领任务",
                          "complete_task": "提交结果", "block_task": "报告受阻", "list_tasks": "查看任务板",
                          "cancel_task": "取消任务", "reassign_task": "调整分工", "send_message": "团队留言",
                          "check_messages": "查看留言", "reply_message": "回复留言", "ask_member": "咨询成员",
                          "ask_peer_help": "向同事求助", "propose_requirement": "向同事提需求",
                          "raise_issue": "提出监督问题", "address_blackboard_item": "更新协作黑板",
                          "read_spill": "读取完整输出",
                          "session_search": "检索历史会话", "memory": "更新持久记忆",
                          "skill_manage": "管理自进化技能", "execute_code": "运行工具编排",
                          "edit_file": "修改文件", "run_command": "运行命令", "mac_app": "操作应用",
                          "search_text": "搜索工作区", "search_mcp_tools": "查找 MCP 工具",
                          "handoff_to_member": "交接任务", "load_skill": "读取 Skill", "load_rule": "读取规则", "mcp": "调用 MCP"]

private struct MessageBubble: ViewModifier {
    var outgoing = false
    var summary = false
    var roleAccent: Color? = nil

    func body(content: Content) -> some View {
        let shape = UnevenRoundedRectangle(topLeadingRadius: outgoing ? 15 : 6, bottomLeadingRadius: 15,
                                           bottomTrailingRadius: 15, topTrailingRadius: outgoing ? 6 : 15)
        let borderColor = outgoing ? Ink.accent.opacity(0.28) :
            summary ? Ink.summaryLine : (roleAccent?.opacity(0.26) ?? Ink.line)
        content
            .padding(.horizontal, 15).padding(.vertical, 11)
            .background(outgoing ? Ink.sent : summary ? Ink.summaryFill : Ink.received, in: shape)
            .overlay { shape.strokeBorder(borderColor, lineWidth: 0.85) }
    }
}

extension Turn {
    /// A just-finished summary must not hide the people who did the work.
    /// Keep older discussions compact, respecting deliberate expansion.
    func discussionExpanded(latest: UUID?, choice: Bool?) -> Bool {
        if let choice { return choice }
        return id == latest || blackboard != nil || replies?.contains { $0.interaction != nil } == true
    }
}

struct GroupModelCaption: View {
    let caption: String

    var body: some View {
        Text(verbatim: caption)
            .font(.system(size: 11.5, weight: .medium))
            .foregroundStyle(Ink.secondary)
            .lineLimit(1).truncationMode(.middle)
            .help(caption)
            .accessibilityLabel(Text(verbatim: "调用模型，" + caption))
    }
}

struct ConversationTurn: View {
    let store: Workspace
    let focus: () -> Void
    let jump: (UUID) -> Void
    let partial: String
    let parallel: [String]
    let fragments: [String:String]
    let progress: String
    let paused: Bool
    let pinned: UUID?
    @State private var copied: UUID?
    let turn: Turn
    let waiting: Bool
    let speaker: GroupMember?
    let members: [GroupMember]
    let directMember: GroupMember?
    let mention: (GroupMember) -> Void
    var showGroup: (() -> Void)?
    var openReview: (() -> Void)?
    var arenaReview: ((UUID) -> Void)?
    var replyTo: ((GroupReply) -> Void)?
    @State private var expanded = false
    @State private var showDiscussion: Bool?

    private var activeModels: [String: ReplyModel] {
        guard turn.state == .working, let run = store.runs[store.selected], run.turnID == turn.id else { return [:] }
        return run.replyModels
    }

    @ViewBuilder private func questionActions(chatID: UUID) -> some View {
        Button("复制提问", systemImage: "doc.on.doc") {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(turn.question, forType: .string)
        }
        Button("加入任务看板", systemImage: "rectangle.3.group") {
            store.addMission(from: turn, chatID: chatID)
        }.disabled(turn.question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        if turn.state != .working && !store.busyHere && !store.chat.isArchivedDirect {
            Button("存为自动化…", systemImage: "clock.arrow.circlepath") {
                store.editRoutine(from: turn)
            }.disabled(turn.question.isEmpty)
            Button("编辑并重新发送", systemImage: "pencil") {
                store.popTurnToDraft(turn.id)
                focus()
            }
            if store.canRun(store.chat) {
                Button("重新运行本轮", systemImage: "arrow.clockwise") {
                    store.regenerateTurn(turn.id)
                }
            }
        }
    }

    var body: some View {
        let chatID = store.selected
        VStack(alignment: .leading, spacing: 22) {
            if let id = turn.routineID {
                Button {
                    store.openInspector(tab:.tasks)
                } label: {
                    Label(store.routine(id,in:store.selected)?.title ?? "自动化任务",systemImage:"clock.arrow.circlepath")
                        .font(.callout).foregroundStyle(Ink.secondary).lineLimit(1)
                }.buttonStyle(.plain).help("查看自动化记录").frame(maxWidth:.infinity,alignment:.trailing)
            }
            if turn.isMemberPost != true {
                HStack(alignment: .top, spacing: 0) {
                    Spacer(minLength: 42)
                    VStack(alignment: .leading, spacing: 7) {
                        if let quote = turn.quote {
                            Text("回复 \(quote.name) · \(quote.preview)").font(.system(size: 12))
                                .lineLimit(2).opacity(0.82).padding(.leading, 8)
                                .overlay(alignment: .leading) { Capsule().fill(Ink.onSent.opacity(0.5)).frame(width: 2) }
                        }
                        if let files = turn.attachedFiles, !files.isEmpty {
                            HStack(spacing: 5) {
                                ForEach(Array(files.prefix(4).enumerated()), id: \.offset) { index, f in
                                    let folder = turn.sourceFiles?.indices.contains(index) == true && turn.sourceFiles?[index].isDirectory == true
                                    Label(f, systemImage: folder ? "folder.fill" : "doc.text")
                                        .font(.system(size: 11, design: .monospaced))
                                        .lineLimit(1)
                                        .padding(.horizontal, 7).padding(.vertical, 3)
                                        .background(Ink.onSent.opacity(0.14), in: Capsule())
                                }
                                if files.count > 4 {
                                    Text("+\(files.count - 4)").font(.system(size: 11, design: .monospaced)).opacity(0.8)
                                }
                            }
                        }
                        Text(verbatim: turn.question).font(.system(size: 15)).lineSpacing(4).textSelection(.enabled)
                    }.foregroundStyle(Ink.onSent).modifier(MessageBubble(outgoing: true))
                     .contextMenu { questionActions(chatID: chatID) }
                     .padding(.leading, 30)
                     .overlay(alignment: .topLeading) {
                         Menu {
                             questionActions(chatID: chatID)
                         } label: {
                             Image(systemName: "ellipsis")
                                 .font(.system(size: 11))
                                 .foregroundStyle(Ink.secondary)
                                 .frame(width: 22, height: 22)
                         }
                         .menuStyle(.borderlessButton)
                         .menuIndicator(.hidden)
                         .fixedSize()
                         .padding(.top, 6)
                         .accessibilityLabel("提问操作")
                     }
                     .frame(maxWidth: 610, alignment: .trailing)
                }
                .accessibilityElement(children: .contain).accessibilityLabel("我发送的消息")
            }
            notes(at: 0)
            if let planSteps = turn.plan, !planSteps.isEmpty {
                WorkPlanCard(steps: planSteps, note: turn.planNote, isWorking: turn.state == .working, members: members) {
                    store.showWorkflow(turn.id)
                }
                    .padding(.leading, 45)
                    .frame(maxWidth: 590, alignment: .leading)
            }
            if let board = turn.blackboard, !board.items.isEmpty {
                TeamBlackboardCard(board: board, members: members + (turn.replies ?? []).map(\.member))
                    .padding(.leading, 45)
                    .frame(maxWidth: 590, alignment: .leading)
            }
            ForEach(turn.consultations ?? []) { consultation in
                SquadConsultationCard(consultation: consultation, requester: directMember?.name)
                    .frame(maxWidth: 590, alignment: .leading)
                    .padding(.leading, 45)
            }
            if turn.teamBoard?.isEmpty == false || turn.teamMessages?.isEmpty == false || turn.teamConsults?.isEmpty == false {
                TeamActivityCard(turn: turn, members: members, quote: { message in
                    store.quoteMessage(message, in: turn.id)
                    focus()
                })
                    .padding(.leading, 45)
                    .frame(maxWidth: 590, alignment: .leading)
            }
            let messages = turn.replies ?? []
            let fold = turn.state == .complete && messages.count > 1 && messages.last?.summary == true
                && turn.notes?.isEmpty != false && !turn.requiresAttention
                && !messages.dropLast().contains { $0.id == pinned }
            let expandedDiscussion = turn.discussionExpanded(latest: store.chat.turns.last?.id, choice: showDiscussion)
            if fold {
                Button { showDiscussion = !expandedDiscussion } label: {
                    Label((expandedDiscussion ? "收起" : "展开") + " \(messages.count - 1) 条协作记录", systemImage: expandedDiscussion ? "chevron.down" : "chevron.right")
                }.buttonStyle(.plain).font(.callout).foregroundStyle(Ink.secondary).padding(.leading, 45)
            }
            ForEach(Array(messages.enumerated()).filter { !fold || expandedDiscussion || $0.offset == messages.count - 1 }, id: \.element.id) { index, reply in
                incoming(name: reply.member.name, member: reply.member, summary: reply.summary, reply: reply) {
                    AnswerText(text: reply.text)
                }
                .modifier(SpringStaggerModifier(index: index, isNew: turn.state == .working))
                .id(reply.id)
                if let handoff = reply.handoff {
                    let returning = handoff.phase == "revision" || handoff.phase == "supervise"
                    HStack(alignment: .firstTextBaseline, spacing: 7) {
                        Image(systemName: returning ? "arrow.uturn.backward" : "arrow.turn.down.right")
                            .foregroundStyle(returning ? Ink.caution : Ink.secondary).accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(handoff.title).fontWeight(.semibold)
                            Text(verbatim: handoff.task).textSelection(.enabled)
                        }
                    }.font(.system(size: 12)).foregroundStyle(Ink.secondary)
                        .padding(.leading, 45).frame(maxWidth: 570, alignment: .leading)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel("\(reply.member.name)\(handoff.title)，\(handoff.task)")
                }
                notes(at: index + 1)
            }
            if let record = turn.steps.first { toolRecords.padding(.leading, 45).id(record.id) }
            if let battle = turn.arena {
                ArenaScorecardView(store: store, turn: turn, battle: battle, review: arenaReview)
            } else if turn.state == .complete && turn.replies == nil &&
                        turn.consultations?.first?.letter?.explicit != true {
                incoming(name: directMember?.name ?? "本地助手", member: directMember, summary: false) { AnswerText(text: turn.answer) }
                if let showGroup {
                    Button(action: showGroup) { Label(turn.postedMessageID == nil ? "打开群聊" : "查看群消息", systemImage: "arrow.up.right") }
                        .buttonStyle(.link).padding(.leading, 47)
                }
            } else if turn.state == .working {
                let respondent = speaker ?? directMember
                if !parallel.isEmpty {
                    ParallelAgentStack(ids: parallel, members: members, fragments: fragments, paused: paused,
                                       replyModels: activeModels)
                } else if !partial.isEmpty, let respondent {
                    incoming(name: respondent.name, member: respondent, summary: false) {
                        Text(verbatim: partial).font(.system(size: 15)).lineSpacing(4)
                            .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                    }
                } else if paused || waiting || turn.consultations?.contains(where: { $0.state == .working }) != true {
                    HStack(spacing: 9) {
                        if let respondent { MemberAvatar(member: respondent, size: 32) }
                        if paused {
                            Image(systemName: "pause.circle").foregroundStyle(Ink.secondary)
                        } else { ProgressView().controlSize(.small) }
                        Text(progress.isEmpty ? (waiting ? "等待你的确认…" : "正在处理任务…") : progress)
                            .font(.callout).foregroundStyle(Ink.secondary)
                    }.accessibilityElement(children: .combine)
                }
                notes(at: nil, pending: true)
            } else if turn.state == .stopped || turn.state == .failed {
                HStack(spacing: 12) {
                    Label(turn.answer, systemImage: turn.state == .stopped ? "stop.circle" : "exclamationmark.triangle")
                        .font(.callout).foregroundStyle(Ink.secondary).textSelection(.enabled)
                    if !store.busyHere && !store.chat.isArchivedDirect && turn.isMemberPost != true && !turn.question.isEmpty {
                        if store.canRun(store.chat) {
                            Button("重试本轮") { store.regenerateTurn(turn.id) }
                                .buttonStyle(.link).font(.callout)
                        }
                        Button("放回输入框") { store.popTurnToDraft(turn.id); focus() }.disabled(store.chat.isArchivedDirect)
                            .buttonStyle(.link).font(.callout)
                    }
                }
            }
            if turn.state == .complete, turn.replies != nil, turn.postedTo != store.selected, let showGroup {
                Button(action: showGroup) { Label(turn.postedMessageID == nil ? "打开群聊" : "查看群消息", systemImage: "arrow.up.right") }
                    .buttonStyle(.link).padding(.leading, 45)
            }
            if turn.steps.contains(where: { $0.code == "accessibility_denied" }) {
                Button("打开辅助功能设置", action: openMacAccessibilitySettings)
                    .buttonStyle(.link).padding(.leading, 45)
            }
            if turn.state == .complete && store.replaceTargets[turn.id] != nil {
                ApplySelection(store: store,turn: turn).padding(.leading,45)
            }
            if turn.hasResults || turn.materialProgress != nil {
                TurnResults(store: store, turn: turn).frame(maxWidth: 590, alignment: .leading).padding(.leading, 45)
            }
            if turn.deliveryReport != nil || turn.checkpoint?.files.isEmpty == false {
                DeliveryReportCard(store: store, chatID: store.selected, turn: turn, openReview: openReview)
                    .frame(maxWidth: 590, alignment: .leading)
                    .padding(.leading, 45)
            }
            if store.chat.contextCompaction?.throughTurnID == turn.id, let anchor = store.chat.activeCompaction {
                HStack(spacing: 10) {
                    Rectangle().fill(Ink.line).frame(height: 1)
                    Button { store.openInspector(tab: .context) } label: {
                        Label("已压缩前 \(anchor.count) 轮上下文", systemImage: "arrow.down.right.and.arrow.up.left")
                    }.buttonStyle(.plain).fixedSize().help("查看摘要，原始消息均已保留")
                    Rectangle().fill(Ink.line).frame(height: 1)
                }.font(.caption).foregroundStyle(Ink.secondary)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private func notes(at index: Int?, pending: Bool = false) -> some View {
        ForEach((turn.notes ?? []).filter { (index == nil || $0.afterReplies == index) && (turn.state == .working && !$0.accepted) == pending }) { note in
            HStack {
                Spacer(minLength: 42)
                VStack(alignment: .trailing, spacing: 5) {
                    Text(verbatim: note.body).font(.system(size: 15)).lineSpacing(4).textSelection(.enabled)
                        .foregroundStyle(Ink.onSent).modifier(MessageBubble(outgoing: true))
                    if !note.accepted {
                        if turn.state == .working {
                            Text(paused ? "继续后处理" : "等待接收").font(.caption).foregroundStyle(Ink.secondary)
                        } else {
                            Button("本轮未接收，放回输入框") {
                                store.prepare(note.text, quoting: note.quote?.replyID)
                                focus()
                            }.buttonStyle(.link).font(.caption).disabled(store.chat.parkedDraft != nil)
                        }
                    }
                }.frame(maxWidth: 580, alignment: .trailing)
            }
        }
    }

    private func incoming<Content: View>(name: String, member: GroupMember?, summary: Bool,
                                          reply: GroupReply? = nil,
                                          @ViewBuilder message: () -> Content) -> some View {
        HStack(alignment: .top, spacing: 11) {
            if let member {
                if let current = members.first(where: { $0.id == member.id }) {
                    Button { store.messageMember(current.id) } label: { MemberAvatar(member: current, size: 36) }
                        .buttonStyle(.plain).help("私聊 · " + current.name).accessibilityLabel("打开" + current.name + "私聊")
                } else { MemberAvatar(member: member, size: 36) }
            } else { BrandMark(size: 32).accessibilityHidden(true) }
            VStack(alignment: .leading, spacing: 6) {
                let author = HStack(spacing: 5) {
                    if let member, let current = members.first(where: { $0.id == member.id }) {
                        Button(current.name) { store.messageMember(current.id) }
                            .buttonStyle(.plain).font(.system(size: 13, weight: .semibold)).help("私聊 · " + current.name)
                            .lineLimit(1)
                        Button { mention(current) } label: {
                            Image(systemName: "at").font(.system(size: 12)).foregroundStyle(Ink.secondary).frame(width: 21, height: 20)
                        }.buttonStyle(.plain).accessibilityLabel("点名" + current.name).help("群内点名")
                    } else { Text(name).font(.system(size: 13, weight: .semibold)).foregroundStyle(Ink.text) }
                }
                let actions = HStack(spacing: 5) {
                    if reply == nil, members.isEmpty, let label = turn.cloudLabel {
                        Text(verbatim: label).font(.system(size: 11)).foregroundStyle(Ink.secondary).lineLimit(1).help(label)
                    }
                    if let reply, let replyTo, let current = members.first(where: { $0.id == reply.member.id }) {
                        Button { replyTo(reply) } label: {
                            Image(systemName: "arrowshape.turn.up.left").font(.system(size: 12))
                                .foregroundStyle(Ink.secondary).frame(width: 25, height: 20).contentShape(Rectangle())
                        }.buttonStyle(.plain).help("引用这条消息，回复" + current.name)
                            .accessibilityLabel("回复" + current.name)
                    }
                    if members.isEmpty, turn.state == .complete, !turn.answer.isEmpty {
                        if copied == turn.id {
                            Image(systemName: "checkmark").font(.system(size: 11)).foregroundStyle(Ink.secondary)
                        }
                        Menu {
                            Button("复制消息", systemImage: "doc.on.doc") {
                                NSPasteboard.general.clearContents()
                                NSPasteboard.general.setString(turn.answer, forType: .string)
                                copied = turn.id
                                DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                                    if copied == turn.id { copied = nil }
                                }
                            }
                            if !store.busyHere && store.canRun(store.chat) && !turn.question.isEmpty {
                                Button("重新生成本轮", systemImage: "arrow.clockwise") {
                                    store.regenerateTurn(turn.id)
                                }
                            }
                            if !store.busyHere && !turn.question.isEmpty {
                                Button("编辑提问并重发", systemImage: "pencil") {
                                    store.popTurnToDraft(turn.id)
                                    focus()
                                }
                            }
                            Button(store.chat.gitWorkspace == nil ? "从这里新建分支" : "从这里分出对话（使用项目目录）", systemImage: "arrow.triangle.branch") {
                                store.branchDirect(through: turn.id)
                            }.disabled(store.chat.isArchivedDirect)
                            Divider()
                            Button("存入本会话记忆", systemImage: "bookmark") {
                                store.openInspector(tab: .memory, entry: TeamEntry(text: String(turn.answer.prefix(1200)), sourceID: turn.id))
                            }
                            Button("存入此 Agent 长期记忆", systemImage: "person.crop.circle.badge.plus") {
                                store.openInspector(tab: .memory, entry: TeamEntry(text: String(turn.answer.prefix(1200)), sourceID: turn.id),
                                                    memoryScope: .agent)
                            }
                            Button("加入任务列表", systemImage: "checkmark.circle") {
                                store.openInspector(tab: .tasks, entry: TeamEntry(text: String(turn.answer.prefix(1200)), kind: .task, sourceID: turn.id))
                            }
                        } label: { Image(systemName: "ellipsis").frame(width: 23, height: 20) }
                        .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().accessibilityLabel("私聊消息操作")
                    }
                    if let reply {
                        GroupReplyActions(store: store, reply: reply, question: turn.question, members: members,
                                          focus: focus, records: recordAction, pinned: pinned == reply.id, copied: $copied)
                    }
                }
                VStack(alignment: .leading, spacing: 1) {
                    if let reply {
                        if let caption = reply.modelCaption { GroupModelCaption(caption: caption) }
                    } else if let member, let caption = activeModels[member.id]?.caption {
                        GroupModelCaption(caption: caption)
                    }
                    if let member, let badge = peerBadge(for: member, reply: reply) {
                        ViewThatFits(in: .horizontal) {
                            HStack(spacing: 5) { author; badge; actions }.fixedSize()
                            VStack(alignment: .leading, spacing: 4) {
                                HStack(spacing: 5) { author; actions }
                                badge
                            }
                        }
                    } else {
                        HStack(spacing: 5) { author; actions }
                    }
                }
                VStack(alignment: .leading, spacing: 6) {
                    if summary {
                        Label("讨论总结", systemImage: "text.alignleft")
                            .font(.system(size: 12, weight: .semibold)).foregroundStyle(Ink.secondary)
                    }
                    message()
                }.modifier(MessageBubble(summary: summary, roleAccent: member.map { StudioRoleColor.color(for: $0.portraitIndex) }))
            }
            .frame(maxWidth: 590, alignment: .leading)
            Spacer(minLength: 36)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private func peerBadge(for member: GroupMember, reply: GroupReply?) -> PeerBadge? {
        let key: String?
        let peer: String?
        if let reply {
            key = reply.interaction ?? reply.phase
            peer = reply.peerTarget
        } else {
            guard turn.state == .working, speaker?.id == member.id else { return nil }
            key = store.live.interaction ?? store.live.phase
            peer = store.live.peerTarget
        }
        guard let key, let action = RoundtableInteraction(rawValue: key) else { return nil }
        let target = GroupMember.peerName(peer, in: members)
        return PeerBadge(action: action, peer: target, member: member, live: reply == nil,
                         voluntary: reply?.voluntary == true)
    }

    private var recordAction: (() -> Void)? {
        guard let first = turn.steps.first else { return nil }
        return { expanded = true; jump(first.id) }
    }

    private var toolRecords: some View {
        DisclosureGroup(isExpanded: $expanded) {
            VStack(alignment: .leading, spacing: 10) {
                ForEach(turn.steps) { step in
                    HStack(alignment: .top, spacing: 8) {
                        Image(systemName: step.ok ? "checkmark.circle" : "exclamationmark.circle")
                            .accessibilityLabel(step.ok ? "完成" : "失败")
                        VStack(alignment: .leading, spacing: 3) {
                            Text("\(step.speaker.map { $0 + " · " } ?? "")\(toolTitles[step.name] ?? step.name)   \(step.label)")
                                .font(.system(size: 12)).textSelection(.enabled)
                            if !step.detail.isEmpty {
                                Text(verbatim: step.detail).font(.system(size: 11, design: .monospaced)).textSelection(.enabled)
                            }
                        }
                    }
                }
            }.frame(maxWidth: .infinity, alignment: .leading).padding(.top, 6)
        } label: {
            Text("执行记录 · \(turn.steps.count) 项").font(.system(size: 12, weight: .medium))
        }.foregroundStyle(Ink.secondary)
    }
}

struct PeerBadge: View {
    let action: RoundtableInteraction
    let peer: String?
    let member: GroupMember
    let live: Bool
    let voluntary: Bool
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    private var tone: Color {
        switch action {
        case .supervise, .reopen: return Ink.caution
        case .verify: return live ? Ink.secondary : Ink.success
        default: return StudioRoleColor.color(for: member.portraitIndex)
        }
    }

    private var label: String {
        guard voluntary else { return action.badge(peer: peer, live: live) }
        let title: String
        switch action {
        case .supervise: title = "主动质疑"
        case .requirement: title = "补充条件"
        case .improve: title = "建议改进"
        default: title = "主动补充"
        }
        return title + (peer.map { " · 回应\($0)" } ?? "")
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
        Text(verbatim: label)
            .font(.system(size: 11.5, weight: .medium))
            .foregroundStyle(tone)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 7).padding(.vertical, 3)
            .background(tone.opacity(0.08), in: shape)
            .background {
                if reduceTransparency { shape.fill(Ink.received) }
                else { shape.fill(.ultraThinMaterial) }
            }
            .overlay { shape.strokeBorder(tone.opacity(0.24), lineWidth: 0.8) }
            .help(label)
    }
}

private enum Block { case prose(String), heading(String), code(String) }
struct AnswerText: View {
    let text: String
    var compact = false
    private var blocks: [Block] {
        var sections = [Block]()
        var lines = [String]()
        var code = false
        let fence = String(repeating: "\u{0060}", count: 3)
        func flush() {
            if !lines.isEmpty { sections.append(code ? .code(lines.joined(separator: "\n")) : .prose(lines.joined(separator: "\n"))) }
            lines.removeAll(keepingCapacity: true)
        }
        for line in text.components(separatedBy: "\n") {
            if line.trimmingCharacters(in: .whitespaces).hasPrefix(fence) {
                flush()
                code.toggle()
            } else if !code && line.isEmpty {
                flush()
            } else if !code, line.hasPrefix("#"), let firstSpace = line.firstIndex(of: " "),
                      line[..<firstSpace].allSatisfy({ $0 == "#" }) {
                flush()
                sections.append(.heading(String(line[line.index(after: firstSpace)...])))
            } else {
                lines.append(line)
            }
        }
        flush()
        return sections
    }
    private func inline(_ raw: String) -> AttributedString {
        (try? AttributedString(markdown: raw, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(raw)
    }
    var body: some View {
        VStack(alignment: .leading, spacing: compact ? 7 : 9) {
            ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
                switch block {
                case .prose(let raw): Text(inline(raw)).font(.system(size: compact ? 13.5 : 15)).lineSpacing(compact ? 3.5 : 4)
                case .heading(let raw): Text(inline(raw)).font(.system(size: compact ? 14.5 : 16, weight: .semibold))
                case .code(let raw):
                    Text(verbatim: raw).font(.system(size: compact ? 12 : 13, design: .monospaced)).padding(compact ? 8 : 10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Ink.rail, in: RoundedRectangle(cornerRadius: 7))
                }
            }
        }.textSelection(.enabled)
    }
}

struct WorkPlanCard: View {
    let steps: [WorkPlanStep]
    let note: String?
    let isWorking: Bool
    let members: [GroupMember]
    let showWorkflow: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var collapsed = false

    private var completedCount: Int { steps.filter { $0.status == .completed }.count }
    private var activeStep: WorkPlanStep? { steps.first { $0.status == .inProgress } }

    var body: some View {
        let allDone = !steps.isEmpty && completedCount == steps.count
        VStack(alignment: .leading, spacing: collapsed ? 0 : 10) {
            HStack(spacing: 12) {
                Button {
                    withAnimation(reduceMotion ? nil : .spring(response: 0.34, dampingFraction: 0.82)) {
                        collapsed.toggle()
                    }
                } label: {
                    HStack(spacing: 10) {
                        CircularProgressRing(
                            completed: completedCount,
                            total: steps.count,
                            size: 24,
                            tint: allDone ? Ink.success : Color(red: 0.44, green: 0.76, blue: 0.98)
                        )
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text("工作规划")
                                    .font(.system(size: 12.5, weight: .semibold))
                                    .foregroundStyle(Ink.text)
                                RollingNumberText(
                                    value: completedCount,
                                    suffix: " / \(steps.count)",
                                    font: .system(size: 11.5, weight: .semibold, design: .monospaced)
                                )
                                .foregroundStyle(Ink.secondary)
                            }
                            if let active = activeStep {
                                Text(active.title)
                                    .font(.system(size: 11.5))
                                    .foregroundStyle(Ink.secondary)
                                    .lineLimit(1)
                            } else if let note, !note.isEmpty {
                                Text(note)
                                    .font(.system(size: 11.5))
                                    .foregroundStyle(Ink.secondary)
                                    .lineLimit(1)
                            }
                        }
                        Spacer(minLength: 4)
                        Image(systemName: collapsed ? "chevron.down" : "chevron.up")
                            .font(.system(size: 10.5, weight: .semibold))
                            .foregroundStyle(Ink.secondary)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("工作规划，已完成 \(completedCount) 项，共 \(steps.count) 项")
                Button("拓扑图", systemImage: "point.3.connected.trianglepath.dotted", action: showWorkflow)
                    .buttonStyle(.borderless).font(.system(size: 12, weight: .medium)).fixedSize()
                    .accessibilityLabel("查看本轮拓扑图")
            }

            if !collapsed {
                if let note, !note.isEmpty, activeStep != nil {
                    Text(verbatim: note)
                        .font(.system(size: 11.5))
                        .foregroundStyle(Ink.secondary)
                }
                VStack(alignment: .leading, spacing: 7) {
                    ForEach(steps) { step in
                        planRow(step)
                    }
                }
            }
        }
        .padding(.horizontal, 13)
        .padding(.vertical, 11)
        .background(Ink.received, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
        .studioGlow(active: isWorking && !allDone, cornerRadius: 13, tint: Color(red: 0.44, green: 0.76, blue: 0.98))
    }

    private func planRow(_ step: WorkPlanStep) -> some View {
        let peer = step.owner.flatMap { owner in members.first(where: { $0.name == owner }) }
        return HStack(alignment: .firstTextBaseline, spacing: 8) {
            statusIcon(for: step.status)
                .frame(width: 15, alignment: .center)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(verbatim: step.title)
                        .font(.system(size: 13, weight: step.status == .inProgress ? .semibold : .regular))
                        .foregroundStyle(step.status == .completed ? Ink.secondary : Ink.text)
                        .strikethrough(step.status == .completed)
                        .fixedSize(horizontal: false, vertical: true)
                    if let owner = step.owner, !owner.isEmpty {
                        Text(verbatim: owner)
                            .font(.system(size: 10.5, weight: .medium))
                            .foregroundStyle(peer.map { StudioRoleColor.color(for: $0.portraitIndex) } ?? Ink.secondary)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 1.5)
                            .background(Ink.rail.opacity(0.85), in: Capsule())
                    }
                }
                if let stepNote = step.note, !stepNote.isEmpty {
                    Text(verbatim: stepNote)
                        .font(.system(size: 11.5))
                        .foregroundStyle(step.status == .blocked ? Ink.caution : Ink.secondary)
                }
            }
            Spacer(minLength: 0)
        }
    }

    @ViewBuilder
    private func statusIcon(for status: WorkPlanStatus) -> some View {
        switch status {
        case .completed:
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 12.5))
                .foregroundStyle(Ink.success)
        case .inProgress:
            if isWorking {
                ProgressView().controlSize(.mini)
            } else {
                Image(systemName: "arrow.triangle.2.circlepath.circle.fill")
                    .font(.system(size: 12.5))
                    .foregroundStyle(Color(red: 0.44, green: 0.76, blue: 0.98))
            }
        case .blocked:
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.system(size: 12))
                .foregroundStyle(Ink.caution)
        case .pending:
            Image(systemName: "circle")
                .font(.system(size: 12))
                .foregroundStyle(Ink.secondary.opacity(0.65))
        }
    }
}
