import SwiftUI

/// Templates contain instructions and matching rules, never model settings, approvals or tool receipts.
struct SOPStep: Codable, Identifiable, Equatable {
    var id: String
    var title: String
    var memberID: String?
    var memberName: String?
    var role: String
    var phase: String
    var instruction: String
    var layer: Int
    var readOnly = true
    var parallel = false
    var gate = false

    var payload: [String: Any] {
        var result: [String: Any] = ["id": id, "title": title, "role": role, "phase": phase,
            "instruction": instruction, "layer": layer, "readOnly": readOnly, "parallel": parallel, "gate": gate]
        result["memberID"] = memberID
        result["memberName"] = memberName
        return result
    }
}

struct SOPBlueprint: Codable, Identifiable, Equatable {
    var id = UUID()
    var name: String
    var steps: [SOPStep]
    var stages: Int { Set(steps.map(\.layer)).count }
    var shortName: String { name.hasSuffix(" SOP") ? String(name.dropLast(4)) : name }

    static let presets: [Self] = [
        Self(id: UUID(uuidString: "D340BB9C-6A63-432B-8BEF-41D520147A01")!, name: "功能开发与双审门禁 SOP", steps: [
            SOPStep(id: "implement", title: "拆解需求与实现", role: "engineer", phase: "reply",
                    instruction: "列出验收条件和改动范围，按用户授权实现最小完整改动。交接改动文件、验证办法与未覆盖项。", layer: 1, readOnly: false),
            SOPStep(id: "audit", title: "审计边界与安全性", role: "reviewer", phase: "review",
                    instruction: "依据实际改动核对输入边界、权限、兼容性、异常路径与回滚。发现明确缺陷时退回，写清复现方式和验收标准。", layer: 2),
            SOPStep(id: "test", title: "自动测试门禁", role: "tester", phase: "review",
                    instruction: "核对验收命令、退出码、测试覆盖和失败样例。缺少真实回执须标为未验证，不能将仅核对文件视为测试通过。", layer: 3, gate: true),
            SOPStep(id: "deliver", title: "交付总结", role: "host", phase: "summary",
                    instruction: "对照验收条件逐项报告完成度、审计和测试结论，列明仍受阻的事项及交付位置。", layer: 4)
        ]),
        Self(id: UUID(uuidString: "D340BB9C-6A63-432B-8BEF-41D520147A02")!, name: "红蓝对抗架构评审 SOP", steps: [
            SOPStep(id: "red", title: "独立立论 · 风险", role: "expert", phase: "independent",
                    instruction: "独立分析依赖与故障传播，给出最危险的失效场景、假设和可验证反例。", layer: 1, parallel: true),
            SOPStep(id: "blue", title: "独立立论 · 方案", role: "expert", phase: "independent",
                    instruction: "独立提出可落地方案，说明容量、成本、恢复路径及不适用条件。", layer: 1, parallel: true),
            SOPStep(id: "red-check", title: "交叉质询 · 反例", role: "expert", phase: "review",
                    instruction: "对照双方论据，指出方案中未经证明的前提及能推翻它的最小实验。", layer: 2, parallel: true),
            SOPStep(id: "blue-check", title: "交叉质询 · 补强", role: "expert", phase: "review",
                    instruction: "逐一回应风险，列出无法消除的约束、备选设计和切换成本。", layer: 2, parallel: true),
            SOPStep(id: "decide", title: "共识与风险裁决", role: "host", phase: "summary",
                    instruction: "区分共识、未决分歧和事实证据，给出采纳建议、风险负责人及验证顺序。", layer: 3)
        ]),
        Self(id: UUID(uuidString: "D340BB9C-6A63-432B-8BEF-41D520147A03")!, name: "缺陷定位与自愈修复 SOP", steps: [
            SOPStep(id: "locate", title: "只读定位根因", role: "engineer", phase: "reply",
                    instruction: "只读搜索调用路径和日志，区分症状与原因，给出复现条件、证据位置与待验证假设。", layer: 1),
            SOPStep(id: "fix", title: "最小改动修复", role: "engineer", phase: "reply",
                    instruction: "复核根因后仅修复必要路径，保留无关行为并添加防回归用例。说明改动和回滚方法。", layer: 2, readOnly: false),
            SOPStep(id: "verify", title: "回归验证核对", role: "reviewer", phase: "review",
                    instruction: "对照复现步骤、修复前后表现及实际测试报告复验。未通过则明确退回，列出剩余风险。", layer: 3, gate: true)
        ])
    ]

    /// A repair is conditional on a new verdict. Do not bake a past defect into a future run.
    static func template(nodes: [WorkflowNode], direct: Bool, includeAttempt: String? = nil) -> [SOPStep] {
        let selected = nodes.filter {
            $0.phase != "plan" && ($0.id == includeAttempt || !["revision", "recheck"].contains($0.incoming?.phase ?? ""))
        }.sorted { $0.layer < $1.layer }
        let levels = Set(selected.map(\.layer)).sorted()
        return selected.enumerated().map { offset, node in
            // A fixed SOP can replay the work, but has no live roundtable or
            // blackboard. Send only the phases the SOP runner understands.
            let phase: String
            switch RoundtableInteraction(rawValue: node.phase) {
            case .supervise, .verify, .reopen: phase = "review"
            case .improve: phase = "repair"
            case .askHelp, .assist, .requirement, .replyPeer: phase = "reply"
            case nil: phase = node.phase
            }
            let role: String
            switch phase {
            case "summary": role = "host"
            case "independent": role = "expert"
            case "review": role = node.gate ? "tester" : "reviewer"
            default: role = "engineer"
            }
            let parallel = selected.filter { $0.layer == node.layer }.count > 1
            return SOPStep(id: "step-\(offset + 1)", title: String(node.title.prefix(160)),
                memberID: direct ? nil : node.memberID, memberName: direct ? nil : node.memberName,
                role: role, phase: phase, instruction: String((node.instruction.isEmpty ? node.title : node.instruction).prefix(4000)),
                layer: (levels.firstIndex(of: node.layer) ?? 0) + 1,
                readOnly: parallel || node.readOnly || (phase != node.phase && phase != "repair"),
                parallel: parallel, gate: node.gate)
        }
    }

    func resolved(for chat: Chat) -> [SOPStep] {
        steps.enumerated().map { offset, original in
            var step = original
            if let group = chat.group {
                if let member = group.members.first(where: { $0.id == step.memberID }) {
                    step.memberName = member.name
                } else if step.memberID != nil {
                    // An old identity can never grant a different group permission to write.
                    step.memberID = nil
                    step.memberName = nil
                    step.readOnly = true
                }
            } else {
                step.memberID = chat.contact?.member.id
                step.memberName = chat.recipient
                step.parallel = false
                step.layer = offset + 1
            }
            return step
        }
    }
}

struct WorkflowRestart {
    let source: UUID
    let steps: [SOPStep]
    let inputs: [String]
    let peers: [String]
    var history: [Turn]
    let checkout: GitWorkspace?
    let review: Bool
    let prompt: String
    let files: [ComposerAttachment]
}

extension Chat {
    /// The source turn itself and everything after it stay out of both history channels.
    func workflowRestart(turnID: UUID, nodeID: String, replacement: GroupMember? = nil) -> WorkflowRestart? {
        guard let index = turns.firstIndex(where: { $0.id == turnID }) else { return nil }
        let turn = turns[index]
        guard turn.state != .working, !turn.question.isEmpty,
              let graph = turn.inferredWorkflow(group: group, direct: contact?.member),
              let target = graph.nodes.first(where: { $0.id == nodeID }),
              target.status == .completed || target.status == .blocked else { return nil }
        var earlier = self
        let origin = turn.workflowSourceID.flatMap { id in
            turns[..<index].firstIndex { $0.id == id || $0.workflowSourceID == id }
        }
        let limit = origin ?? index
        earlier.turns = Array(turns.prefix(limit))
        if let cut = book.cutAfter, let boundary = turns.firstIndex(where: { $0.id == cut }), boundary >= limit {
            earlier.turns = []
        }
        let retained = graph.nodes.filter {
            $0.phase != "plan" && $0.status == .completed && ($0.layer < target.layer || ($0.layer == target.layer && $0.id != nodeID))
        }
        let suffix = graph.nodes.filter { $0.id == nodeID || $0.layer > target.layer }
        var steps = SOPBlueprint.template(nodes: suffix, direct: group == nil, includeAttempt: nodeID)
        if target.phase == "repair", let recheck = suffix.first(where: { $0.incoming?.phase == "recheck" }) {
            var review = SOPBlueprint.template(nodes: [recheck], direct: group == nil, includeAttempt: recheck.id)[0]
            review.id = "recheck"
            review.layer = 2
            for i in steps.indices.dropFirst() { steps[i].layer += 1 }
            steps.insert(review, at: 1)
        }
        if steps.isEmpty, target.phase == "plan" {
            steps = [SOPStep(id: "restart", title: "重新规划与执行", role: "engineer", phase: "reply",
                             instruction: "按原始要求重新制定计划并继续执行。", layer: 1, readOnly: false)]
        }
        guard !steps.isEmpty, steps.count <= 12 else { return nil }
        if let replacement {
            steps[0].memberID = replacement.id
            steps[0].memberName = replacement.name
        }
        func evidence(_ node: WorkflowNode) -> String {
            let records = turn.steps.filter { node.toolIDs.contains($0.id) }.map {
                "\($0.name) · \($0.label) · \($0.ok ? "成功" : "失败") \($0.detail)"
            }
            return (["\(node.memberName) · \(node.title)", turn.workflowOutput(for: node)] + records).joined(separator: "\n")
        }
        // Siblings are available to downstream reviewers only, never to the independent retry.
        var inputs = retained.filter { $0.layer < target.layer }.map(evidence) + (turn.workflowInputs ?? [])
        var peers = retained.filter { $0.layer == target.layer }.map(evidence)
        if target.layer > 1 { inputs += turn.workflowPeers ?? [] } else { peers += turn.workflowPeers ?? [] }
        let boundary = target.phase == "plan" ? 0 : target.replyID.flatMap { id in
            turn.replies?.firstIndex { $0.id == id }
        } ?? (turn.replies?.count ?? 0)
        let notes = (turn.notes ?? []).filter { $0.accepted && $0.afterReplies <= boundary }
        if let quote = turn.quote { inputs.insert("引用 · \(quote.name)\n\(quote.text)", at: 0) }
        if turn.checkpoint?.restoredAt != nil { inputs.append("上游文件改动已回滚，请先重新核对。") }
        // Match the bridge's notes budget while reserving room for every upstream step.
        func excerpts(_ rows: [String]) -> [String] {
            let allowance = min(1500, 6000 / max(1, rows.count))
            return rows.map { row in
                guard row.unicodeScalars.count > allowance else { return row }
                return String(row.unicodeScalars.prefix(max(0, allowance - 1))) + "…"
            }
        }
        let prompt = ([turn.question] + notes.map(\.text)).joined(separator: "\n")
        return WorkflowRestart(source: turn.workflowSourceID ?? turnID, steps: steps, inputs: excerpts(inputs), peers: excerpts(peers),
                               history: group == nil ? earlier.completedContextTurns : earlier.contextTurns,
                               checkout: turn.checkpointGitWorkspace ?? gitWorkspace,
                               review: turn.checkpointGitWorkspace != nil,
                               prompt: prompt, files: turn.sourceFiles ?? [])
    }
}

@MainActor extension Workspace {
    var workflowAvailable: Bool {
        chat.group != nil || chat.turns.contains { $0.workflow != nil || $0.plan?.isEmpty == false }
    }
    var showingWorkflow: Bool { workflowChatID == selected && workflowAvailable }
    func showWorkflow(_ turnID: UUID? = nil) {
        workflowTurnID = turnID
        workflowChatID = selected
    }

    var selectedBlueprint: SOPBlueprint? {
        (SOPBlueprint.presets + blueprints).first { $0.id == chat.draftBlueprintID }
    }

    func workflowCandidates(for node: WorkflowNode) -> [GroupMember] {
        let group = chat.group
        let peers = group?.members ?? []
        let agents = personalAgents.filter { group?.joinIssue($0) == nil }.map(\.member)
        return (peers + agents).filter { $0.id != node.memberID }
    }
}

struct SOPMenu: View {
    @ObservedObject var store: Workspace
    let compact: Bool
    var body: some View {
        Menu {
            SOPMenuContents(store: store)
        } label: {
            HStack(spacing: 5) {
                Image(systemName: "square.stack.3d.up")
                Text(compact ? "SOP" : "套用 SOP 蓝图")
            }.font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.secondary).frame(height: 26)
        }
        .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
        .disabled(store.busyHere || store.chat.sendingUnavailableReason != nil)
        .accessibilityLabel("套用 SOP 蓝图").help("套用 SOP 蓝图，发送一次后自动解除")
    }
}

struct SOPMenuContents: View {
    @ObservedObject var store: Workspace

    var body: some View {
        Section("内置蓝图") { entries(SOPBlueprint.presets) }
        if !store.blueprints.isEmpty {
            Section("我的蓝图") { entries(store.blueprints) }
            Menu("删除蓝图", systemImage: "trash") {
                ForEach(store.blueprints) { item in
                    Button(item.name, role: .destructive) { store.deleteBlueprint(item.id) }
                }
            }
        }
        if store.selectedBlueprint != nil { Button("取消挂载") { store.attachBlueprint(nil) } }
    }

    private func entries(_ items: [SOPBlueprint]) -> some View {
        ForEach(items) { item in
            Button {
                store.attachBlueprint(item.id)
            } label: {
                if item.id == store.selectedBlueprint?.id { Label(item.name, systemImage: "checkmark") }
                else { Text(item.name) }
            }
        }
    }
}
