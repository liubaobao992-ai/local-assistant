import SwiftUI

// The scorecard is a receipt for one specific turn, even if a participant's
// conversation later continues, is renamed, or has its worktree retired.
struct ArenaContender: Codable, Identifiable {
    let chatID: UUID
    var id: UUID { chatID }
    let turnID: UUID
    let member: GroupMember?
    let model: String
    var name: String { member?.name ?? "本地助手" }
    var state: TurnState = .working
    var summary = ""
    var elapsed: TimeInterval?
    var deliveryReport: DeliveryReport?
    var usage: ModelUsage?
    var stats: GitStats?
    var statsError: String?
    var score: Int?
    var comment: String?

    var eligible: Bool { state == .complete && (stats?.changedFiles ?? 0) > 0 }
    var producedResult: Bool {
        state == .complete && (!summary.isEmpty || (stats?.changedFiles ?? 0) > 0)
    }

    mutating func collect(_ turn: Turn?) {
        guard let turn, turn.id == turnID, turn.state != .working else {
            state = .failed
            summary = "未能启动此选手，请检查会话存储和模型。"
            return
        }
        state = turn.state
        summary = String(turn.answer.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1200))
        if let start = turn.startedAt, let end = turn.finishedAt { elapsed = max(0, end.timeIntervalSince(start)) }
        deliveryReport = turn.deliveryReport
        usage = turn.usage
    }

    var testLabel: String {
        switch deliveryReport?.status {
        case "passed", "repaired": return "测试通过"
        case "verified_files": return "仅核验文件"
        case nil: return "未运行测试"
        default: return "未通过"
        }
    }

    // Deliberately exclude absolute paths, command arguments, logs and chat history.
    var judgeInput: [String: Any] {
        var record: [String: Any] = [
            "chatID": chatID.uuidString, "name": name, "state": state.rawValue, "eligible": eligible,
            "summary": state == .complete ? summary : "", "tests": testLabel
        ]
        if let stats {
            record["stats"] = ["changedFiles": stats.changedFiles, "addedLines": stats.addedLines,
                               "removedLines": stats.removedLines, "commits": stats.commits,
                               "files": stats.files.map { String($0.path.prefix(180)) }] as [String: Any]
        }
        if let report = deliveryReport {
            record["verification"] = ["status": report.status, "durationMs": report.durationMs,
                                      "repairAttempts": report.repairAttempts] as [String: Any]
        }
        record["usage"] = usage?.json
        record["elapsedSeconds"] = elapsed
        return record
    }
}

struct ArenaBattle: Codable {
    let repository: GitRepository
    let verification: Bool
    let judgeName: String?
    let judgeModel: String?
    var contenders: [ArenaContender]
    var recommendedChatID: UUID?
    var reason: String?
    var notice: String?
    var winnerChatID: UUID?
    var commitHash: String?
    var mergedFiles: Int?
    var mergedAt: Date?

    var finishedCount: Int { contenders.filter { $0.state != .working }.count }
    var recommended: ArenaContender? { contenders.first { $0.chatID == recommendedChatID } }
    var winner: ArenaContender? { contenders.first { $0.chatID == winnerChatID } }

    mutating func applyVerdict(_ text: String) throws {
        struct Verdict: Decodable {
            struct Score: Decodable {
                let chatID: UUID
                let score: Int
                let comment: String
            }
            let recommendedChatID: UUID?
            let reason: String
            let scores: [Score]
        }
        // Accept Markdown fences, but never infer a winner from prose or an
        // unknown ID. A bad response leaves manual review and adoption available.
        let invalid = GitIssue("裁判未返回有效的评分和推荐，请手动对比方案。")
        guard let start = text.firstIndex(of: "{"), let end = text.lastIndex(of: "}"), start < end,
              let verdict = try? JSONDecoder().decode(Verdict.self, from: Data(text[start...end].utf8)),
              verdict.scores.count == contenders.count,
              Set(verdict.scores.map(\.chatID)) == Set(contenders.map(\.chatID)),
              verdict.scores.allSatisfy({ (0...100).contains($0.score) && !$0.comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }),
              !verdict.reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw invalid }
        if let choice = verdict.recommendedChatID {
            guard contenders.contains(where: { $0.chatID == choice && $0.eligible }) else { throw invalid }
        } else if contenders.contains(where: \.eligible) { throw invalid }
        for index in contenders.indices {
            let row = verdict.scores.first { $0.chatID == contenders[index].chatID }
            contenders[index].score = row?.score
            contenders[index].comment = row.map { String($0.comment.prefix(240)) }
        }
        recommendedChatID = verdict.recommendedChatID
        reason = String(verdict.reason.prefix(800))
    }

    var transcript: String {
        var lines = contenders.map { entry in
            let stats = entry.stats.map { "\($0.changedFiles) 个文件 +\($0.addedLines) / −\($0.removedLines)" } ?? "统计不可用"
            let score = entry.score.map { " · \($0) 分" } ?? ""
            return "\(entry.name) · \(stats) · \(entry.testLabel)\(score)"
        }
        if let recommended { lines.append("裁判推荐 " + recommended.name) }
        if let reason { lines.append(reason) }
        if let notice { lines.append(notice) }
        if let winner, let commitHash { lines.insert("已采纳合入 · \(winner.name) · \(commitHash)", at: 0) }
        return lines.joined(separator: "\n")
    }
}

// Runtime only. Never replay a contestant, cloud request or merge on restore.
@MainActor final class ArenaSession {
    let turnID: UUID
    let judge: AgentSettings?
    var pending: Set<UUID>
    var answer: String?
    var error: String?

    init(turnID: UUID, contenders: [ArenaContender], judge: AgentSettings?) {
        self.turnID = turnID
        self.pending = Set(contenders.map(\.chatID))
        self.judge = judge
    }

    func judgeRequest(question: String, battle: ArenaBattle, endpoint: String) throws -> [String: Any] {
        guard var settings = judge else { throw GitIssue("未指定裁判。") }
        settings.tools = .off
        settings.prompt = ""
        let allowed = ["tools", "model", "provider", "temperature", "maxTokens", "effort"]
        let evidence: [String: Any] = ["task": question, "contenders": battle.contenders.map(\.judgeInput)]
        let data = try JSONSerialization.data(withJSONObject: evidence, options: [.sortedKeys])
        var request: [String: Any] = ["op": "arenaJudge", "prompt": String(decoding: data, as: UTF8.self),
                                      "settings": settings.payload.filter { allowed.contains($0.key) }]
        if !endpoint.isEmpty && !settings.source.cloud { request["localUrl"] = endpoint }
        return request
    }
}

// MARK: - In-canvas comparison

struct ArenaScorecardView: View {
    @ObservedObject var store: Workspace
    let turn: Turn
    let battle: ArenaBattle
    let review: ((UUID) -> Void)?
    @State private var width: CGFloat = 0
    @State private var confirmingCleanup = false
    @State private var cleanupNotice = ""

    private var working: Bool { turn.state == .working }
    private var columns: [GridItem] {
        let count = battle.contenders.count
        let capacity = max(1, Int((width + 10) / 226))
        // Prefer two equal rows to a stranded fourth participant.
        let n = count == 4 && capacity == 3 ? 2 : min(count, capacity)
        return Array(repeating: GridItem(.flexible(minimum: 0), spacing: 10, alignment: .top), count: n)
    }

    private var header: some View {
        let title = Label("多方案赛马竞技 · \(battle.contenders.count) 位选手并行实战", systemImage: "flag.checkered")
            .font(.system(size: 15, weight: .semibold)).accessibilityAddTraits(.isHeader)
        let progress = Text("已完成 \(battle.finishedCount) / \(battle.contenders.count)")
            .monospacedDigit().foregroundStyle(Ink.secondary)
        return VStack(alignment: .leading, spacing: 9) {
            ViewThatFits(in: .horizontal) {
                HStack { title.fixedSize(); Spacer(); progress.fixedSize() }
                VStack(alignment: .leading, spacing: 5) { title; progress }
            }
            if working {
                ProgressView(value: Double(battle.finishedCount), total: Double(max(1, battle.contenders.count)))
                    .progressViewStyle(.linear).tint(Ink.accent).accessibilityLabel("赛马完成进度")
                if battle.finishedCount == battle.contenders.count {
                    Text(store.activityStatus(for: store.selected) + "…").foregroundStyle(Ink.secondary)
                }
            }
            if let judge = battle.judgeName, !working, battle.reason != nil {
                HStack(alignment: .firstTextBaseline) {
                    if let recommended = battle.recommended {
                        Label("裁判推荐 · " + recommended.name, systemImage: "rosette")
                            .font(.headline).foregroundStyle(Ink.success)
                    } else { Text("裁判未推荐方案").font(.headline) }
                    Spacer(minLength: 4)
                    Text(judge + " · " + (battle.judgeModel ?? "只读评审")).lineLimit(1).truncationMode(.middle)
                        .foregroundStyle(Ink.secondary).layoutPriority(-1)
                }
                if let reason = battle.reason {
                    Text(verbatim: reason).font(.body).lineSpacing(3).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                }
            }
            if let notice = battle.notice {
                Text(verbatim: notice).foregroundStyle(Ink.caution).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            header
            LazyVGrid(columns: columns, alignment: .leading, spacing: 10) {
                ForEach(battle.contenders) { entry in
                    ArenaPlayerCard(store: store, entry: entry, battle: battle, turnID: turn.id,
                                    working: working, review: review)
                }
            }
            .background(GeometryReader { geo in
                Color.clear.onChange(of: geo.size.width, initial: true) { _, value in width = value }
            })
            if let winner = battle.winner, let hash = battle.commitHash {
                receipt(winner, hash: hash)
            }
        }
        .font(.callout).foregroundStyle(Ink.text).padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
            VisualEffectGlass(material: .hudWindow, blendingMode: .withinWindow).clipShape(shape)
            shape.fill(Ink.rail.opacity(0.76))
        }
        .studioGlow(active: working, cornerRadius: 16)
        .accessibilityElement(children: .contain)
    }

    private func receipt(_ winner: ArenaContender, hash: String) -> some View {
        let losers = store.arenaLosers(battle, parent: store.selected)
        return VStack(alignment: .leading, spacing: 8) {
            Label("\(winner.name) 的 \(battle.mergedFiles ?? 0) 个文件已合入 \(battle.repository.branch)", systemImage: "arrow.triangle.merge")
                .foregroundStyle(Ink.secondary).textSelection(.enabled).help(hash)
            if !losers.isEmpty {
                Button("清理其余未采纳工作树", systemImage: "trash") { confirmingCleanup = true }
                    .disabled(store.arenaWrites.contains(store.selected))
                    .confirmationDialog("清理 \(losers.count) 个未采纳工作树？", isPresented: $confirmingCleanup, titleVisibility: .visible) {
                        Button("移除这些工作树", role: .destructive) {
                            Task {
                                do {
                                    let warnings = try await store.cleanupArenaLosers(turnID: turn.id)
                                    cleanupNotice = warnings.isEmpty ? "已清理未采纳工作树，保留对话记录。" : warnings.joined(separator: "\n")
                                } catch { cleanupNotice = error.localizedDescription }
                            }
                        }
                        Button("取消", role: .cancel) {}
                    } message: {
                        Text("以下工作树的未提交改动和被忽略文件将被删除，无法撤销。保留对话和未合入的提交。\n" +
                             losers.map { $0.title + " · " + $0.workspace }.joined(separator: "\n"))
                    }
            }
            if !cleanupNotice.isEmpty { Text(verbatim: cleanupNotice).foregroundStyle(Ink.secondary).textSelection(.enabled) }
        }
    }
}

private struct ArenaPlayerCard: View {
    @ObservedObject var store: Workspace
    let entry: ArenaContender
    let battle: ArenaBattle
    let turnID: UUID
    let working: Bool
    let review: ((UUID) -> Void)?
    @State private var checking = false
    @State private var applying = false
    @State private var check: GitMergeCheck?
    @State private var failure = ""

    private var child: Chat? { store.chats.first { $0.id == entry.chatID && $0.arenaParentID == store.selected } }
    private var color: Color { entry.member.map { StudioRoleColor.color(for: $0.portraitIndex) } ?? Ink.accent }
    private var active: Bool { working && entry.state == .working }
    private var chosen: Bool { battle.winnerChatID == entry.chatID }
    private var recommended: Bool { battle.recommendedChatID == entry.chatID }
    private var locked: Bool { working || store.arenaWrites.contains(store.selected) || store.isRunning(entry.chatID) }

    private var identity: some View {
        HStack(spacing: 9) {
            if let member = entry.member { MemberAvatar(member: member, size: 34) }
            else { BrandMark(size: 32) }
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: entry.name).font(.headline).lineLimit(1).help(entry.name)
                Text(verbatim: entry.model).font(.caption).foregroundStyle(Ink.secondary)
                    .lineLimit(1).truncationMode(.middle).help(entry.model)
            }
            Spacer(minLength: 0)
            if let score = entry.score {
                Text("\(score) 分").font(.system(size: 15, weight: .semibold)).monospacedDigit()
                    .fixedSize().foregroundStyle(recommended ? Ink.success : Ink.text)
                    .accessibilityLabel("裁判评分 \(score) 分")
            }
        }
    }

    private var status: (String, String, Color) {
        if active {
            let waiting = store.approval(for: entry.chatID) != nil
            return (store.activityStatus(for: entry.chatID), waiting ? "hand.raised" : "clock", waiting ? Ink.caution : color)
        }
        if entry.state == .failed { return ("执行失败", "exclamationmark.triangle", Ink.caution) }
        if entry.state == .stopped { return ("已停止", "stop.circle", Ink.secondary) }
        if entry.statsError != nil { return ("统计失败", "exclamationmark.triangle", Ink.caution) }
        if entry.stats?.changedFiles == 0 { return ("无改动", "minus.circle", Ink.secondary) }
        switch entry.deliveryReport?.status {
        case "passed", "repaired": return (entry.testLabel, "checkmark.seal.fill", Ink.success)
        case "verified_files", nil: return (entry.testLabel, "doc.text.magnifyingglass", Ink.secondary)
        default: return (entry.testLabel, "exclamationmark.triangle.fill", Ink.caution)
        }
    }

    private var details: some View {
        let badge = status
        let stats = entry.stats
        let live = active ? child?.turns.first : nil
        let usage = entry.usage ?? live?.usage
        let tokens = usage.flatMap { row in
            row.reported > 0 ? (row.reported < row.calls ? "≥" : "") + row.total.formatted() : nil
        } ?? "—"
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Label(badge.0, systemImage: badge.1).font(.callout.weight(.medium)).lineLimit(2)
                    .padding(.horizontal, 8).padding(.vertical, 4)
                    .background(badge.2.opacity(0.11), in: Capsule()).foregroundStyle(badge.2)
                if let report = entry.deliveryReport {
                    Text("返工 \(report.repairAttempts) 次").foregroundStyle(Ink.secondary).font(.caption).monospacedDigit()
                        .help("验收耗时 \(report.durationMs) ms")
                }
            }
            HStack(spacing: 5) {
                if let stats {
                    Text("\(stats.changedFiles) 个文件")
                    Spacer(minLength: 0)
                    Text("+\(stats.addedLines)").foregroundStyle(Ink.success)
                    Text("−\(stats.removedLines)").foregroundStyle(Ink.caution)
                } else {
                    Text(working ? "赛后汇总改动" : "暂无改动统计")
                        .font(.callout).foregroundStyle(Ink.secondary)
                }
            }.font(.system(size: 14, weight: .semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
                .accessibilityElement(children: .combine)
            ViewThatFits(in: .horizontal) {
                HStack { duration(live); Spacer(minLength: 6); tokenLabel(tokens) }.fixedSize(horizontal: false, vertical: true)
                VStack(alignment: .leading, spacing: 3) { duration(live); tokenLabel(tokens) }
            }.font(.caption).foregroundStyle(Ink.secondary)
            Divider()
            Text(verbatim: summary(live)).lineSpacing(2).lineLimit(4, reservesSpace: true)
                .frame(maxWidth: .infinity, alignment: .topLeading).textSelection(.enabled).help(summary(live))
            if let comment = entry.comment {
                Text(verbatim: "裁判 · " + comment).lineLimit(2, reservesSpace: true)
                    .foregroundStyle(Ink.secondary).help(comment).textSelection(.enabled)
            }
            if let issue = entry.statsError { Text(verbatim: issue).foregroundStyle(Ink.caution).textSelection(.enabled) }
        }
    }

    private func tokenLabel(_ tokens: String) -> some View {
        Text("\(tokens) Token").font(.system(.caption, design: .monospaced)).fixedSize()
    }

    @ViewBuilder private func duration(_ live: Turn?) -> some View {
        if let start = live?.startedAt {
            Text(start, style: .timer).monospacedDigit().accessibilityLabel("已用时")
        } else {
            Text(entry.elapsed.map { String(format: "耗时 %.1f 秒", $0) } ?? "耗时 —").monospacedDigit().fixedSize()
        }
    }

    private func summary(_ live: Turn?) -> String {
        if let live {
            return live.plan?.first(where: { $0.status == .inProgress })?.title ??
                live.steps.last?.label ?? "正在独立工作树中处理需求…"
        }
        return entry.summary.isEmpty ? "没有回答摘要" : entry.summary
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            identity
            details
            HStack(spacing: 14) {
                Button("查看对话") { store.select(entry.chatID) }.disabled(child == nil)
                Button("审阅 Diff") { review?(entry.chatID) }.disabled(child?.gitWorkspace == nil || review == nil)
            }.buttonStyle(.link).frame(minHeight: 24)
            if let check, battle.winnerChatID == nil || applying {
                confirmation(check)
            } else if chosen {
                Label("已采纳合入 · " + (battle.commitHash ?? ""), systemImage: "checkmark.circle.fill")
                    .foregroundStyle(Ink.success).textSelection(.enabled)
            } else if child?.arenaRetired == true {
                Text("工作树已清理").foregroundStyle(Ink.secondary)
            } else if battle.winnerChatID != nil {
                Text("未采纳 · 已保留工作树").foregroundStyle(Ink.secondary)
            } else if child?.gitWorkspace == nil {
                Text("原工作树会话已移除").foregroundStyle(Ink.secondary)
            } else if !entry.eligible && !working {
                Text(entry.stats?.changedFiles == 0 ? "没有可合入的改动" : "本轮未交付可合入方案")
                    .frame(minHeight: 30).foregroundStyle(Ink.secondary)
            } else {
                Button {
                    checking = true
                    failure = ""
                    Task {
                        defer { checking = false }
                        do {
                            let result = try await store.checkArenaMerge(turnID: turnID, chatID: entry.chatID)
                            if result.canApply { check = result }
                            else {
                                failure = result.reason.contains("未提交的本地修改")
                                    ? "主仓库仍有本地修改。请提交或用 git stash 贮藏，已暂存的修改也需处理。"
                                    : result.reason
                            }
                        } catch { failure = error.localizedDescription }
                    }
                } label: {
                    Text(checking ? "正在预检…" : working ? "等待赛马结束" : "采纳并合入主分支")
                        .font(.callout.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 30)
                        .foregroundStyle(recommended ? Ink.onAccent : Ink.text)
                        .background(recommended ? Ink.accent : Ink.tint, in: Capsule())
                }.buttonStyle(InteractivePressStyle())
                    .disabled(locked || checking || !entry.eligible)
                    .opacity(locked ? 0.64 : 1)
                    .help("只读预检后，确认合入到 " + battle.repository.branch)
            }
            if !failure.isEmpty { Text(verbatim: failure).foregroundStyle(Ink.caution).textSelection(.enabled) }
        }
        .padding(12).frame(maxWidth: .infinity, alignment: .leading)
        .background {
            let shape = RoundedRectangle(cornerRadius: 13, style: .continuous)
            VisualEffectGlass(material: .hudWindow, blendingMode: .withinWindow).clipShape(shape)
            shape.fill(Ink.received.opacity(0.88))
            shape.strokeBorder(color.opacity(chosen || recommended ? 0.75 : 0.3), lineWidth: chosen || recommended ? 1.35 : 0.85)
        }
        .accessibilityElement(children: .contain).accessibilityLabel(entry.name + "的方案")
    }

    private func confirmation(_ result: GitMergeCheck) -> some View {
        let branch = result.targetBranch ?? battle.repository.branch
        let changed = result.tree != entry.stats?.tree
        return VStack(alignment: .leading, spacing: 7) {
            if !chosen {
                Text("预检通过 · \(result.changedFiles) 个文件").fontWeight(.semibold)
                Text(verbatim: (battle.repository.repository as NSString).abbreviatingWithTildeInPath)
                    .font(.system(.caption, design: .monospaced)).foregroundStyle(Ink.secondary)
                    .lineLimit(2).truncationMode(.middle).help(battle.repository.repository)
                Text("未提交改动将在选手分支提交，随后" + (result.fastForward ? "快进到" : "合并到") + "「" + branch + "」。")
                    .fixedSize(horizontal: false, vertical: true)
                if changed {
                    Text("代码在评分后有变化，原成绩不代表当前版本。请先审阅最新 Diff。").foregroundStyle(Ink.caution)
                } else if entry.deliveryReport?.status != "passed" && entry.deliveryReport?.status != "repaired" {
                    Text("此方案没有通过测试的记录。").foregroundStyle(Ink.caution)
                }
            }
            HStack {
                AsyncCompleteButton(title: "确认合入", disabled: locked || applying) { done in
                    applying = true
                    failure = ""
                    Task { @MainActor in
                        do {
                            try await store.adoptArenaWinner(turnID: turnID, chatID: entry.chatID, expectedSnapshot: result.snapshot)
                            done(true)
                            try? await Task.sleep(for: .milliseconds(1150))
                        } catch {
                            failure = error.localizedDescription
                            done(false)
                        }
                        applying = false
                        check = nil
                    }
                }
                if !applying { Button("取消") { check = nil }.buttonStyle(.plain) }
            }
        }
    }
}
