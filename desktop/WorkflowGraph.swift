import Foundation

struct WorkflowNode: Codable, Identifiable, Equatable {
    var id: String
    var title: String
    var memberID: String?
    var memberName: String
    var portraitIndex: Int
    var phase: String
    var status: WorkPlanStatus
    var layer: Int
    var replyID: UUID?
    var outputPreview: String?
    var toolCount = 0
    var tokens: Int?
    var instruction = ""
    var activeTool: String?
    var toolIDs = [UUID]()
    var stepID: String?
    var readOnly = true
    var gate = false
    // Only direct steps need separate bodies. Group bodies live on the original bubble.
    var output: String?
    var incoming: GroupHandoff?

    var phaseLabel: String {
        switch phase {
        case "plan": return "调度规划"
        case "independent": return "独立立论"
        case "review": return gate ? "验收门禁" : (title.contains("质询") ? "交叉质询" : "复核")
        case "repair": return "缺陷返工"
        case "summary": return "共识汇总"
        case "verify" where status != .completed: return "监督复核"
        default: return RoundtableInteraction(rawValue: phase)?.label ?? (readOnly ? "分析" : "执行")
        }
    }

    mutating func record(_ tool: ToolStep) {
        guard !toolIDs.contains(tool.id) else { return }
        toolIDs.append(tool.id)
        toolCount = toolIDs.count
        activeTool = nil
    }

    static func phase(for title: String) -> String {
        if title.contains("独立立论") { return "independent" }
        if title.contains("汇总") || title.contains("总结") || title.contains("裁决") { return "summary" }
        if title.contains("返工") { return "repair" }
        if title.range(of: "复核|评审|验收|质询|审计|验证|回归测试", options: .regularExpression) != nil { return "review" }
        return "reply"
    }
}

struct WorkflowEdge: Codable, Identifiable, Equatable {
    var from: String
    var to: String
    var kind: String
    var reason: String?
    var id: String { "\(from.utf8.count):\(from)\(to)" }

    var loopLabel: String? {
        switch kind {
        case "revision": return "退回修正"
        case "supervise", "reopen": return RoundtableInteraction(rawValue: kind)?.label
        default: return nil
        }
    }

    var handoffLabel: String? {
        if kind == "recheck" { return "交还复核" }
        return loopLabel ?? RoundtableInteraction(rawValue: kind)?.label
    }
}

struct WorkflowGraph: Codable, Equatable {
    var nodes = [WorkflowNode]()
    var edges = [WorkflowEdge]()

    // A revision is a new attempt in a later column. The arc points to that
    // attempt, never back into an already completed node (the graph stays acyclic).
    mutating func connectLayers() {
        edges = []
        if nodes.count > 1, nodes.first?.phase == "plan" {
            let jobs = nodes.dropFirst()
            let levels = Set(jobs.map(\.layer)).count
            nodes[0].title = "\(levels) 个阶段 · \(jobs.count) 项分工"
            nodes[0].outputPreview = jobs.filter { $0.layer == 1 }.map(\.memberName).joined(separator: "、") +
                (jobs.filter { $0.layer == 1 }.count > 1 ? " 并行开始" : " 先接手")
        }
        let layers = Dictionary(grouping: nodes, by: \.layer)
        var previous = [WorkflowNode]()
        for layer in layers.keys.sorted() {
            let next = layers[layer] ?? []
            for node in next {
                for source in previous {
                    let kind = node.incoming.map { $0.phase ?? "handoff" }
                        ?? (node.phase == "summary" ? "consensus" : next.count > 1 ? "parallel" : "planned")
                    edges.append(WorkflowEdge(from: source.id, to: node.id, kind: kind, reason: node.incoming?.task))
                }
            }
            previous = next
        }
    }

    static func planning(_ group: GroupDefinition) -> Self {
        let host = group.members.first
        return Self(nodes: [WorkflowNode(id: "planning", title: "调度规划", memberID: host?.id,
            memberName: host?.name ?? "主持人", portraitIndex: host?.portraitIndex ?? 0,
            phase: "plan", status: .inProgress, layer: 0)])
    }

    private mutating func finishPlanning() {
        if nodes.first?.phase == "plan" { nodes[0].status = .completed; nodes[0].activeTool = nil }
    }

    mutating func seed(_ steps: [SOPStep], group: GroupDefinition) {
        finishPlanning()
        let levels = Array(Set(steps.map(\.layer))).sorted()
        for step in steps {
            guard let m = group.members.first(where: { $0.id == step.memberID }) else { continue }
            let layer = (levels.firstIndex(of: step.layer) ?? 0) + 1
            nodes.append(WorkflowNode(id: "sop-" + step.id, title: step.title, memberID: m.id,
                memberName: m.name, portraitIndex: m.portraitIndex, phase: step.phase, status: .pending,
                layer: layer, instruction: step.instruction, stepID: step.id, readOnly: step.readOnly, gate: step.gate))
        }
        connectLayers()
    }

    // Expand the older coordinator's single shared debate step into one card per peer.
    mutating func seedLegacy(_ plan: [WorkPlanStep], group: GroupDefinition, parallel: Bool) {
        guard nodes.count == 1, !plan.isEmpty else { return }
        finishPlanning()
        var layer = 0
        var peers = [GroupMember]()
        for (offset, step) in plan.enumerated() {
            var phase = WorkflowNode.phase(for: step.title)
            if step.title.contains("交叉质询"), peers.count > 1 {
                layer += 1
                for peer in peers {
                    nodes.append(WorkflowNode(id: "cross-\(nodes.count)", title: step.title, memberID: peer.id,
                        memberName: peer.name, portraitIndex: peer.portraitIndex, phase: "review",
                        status: .pending, layer: layer, instruction: step.title))
                }
                continue
            }
            guard let m = group.members.first(where: { $0.name == step.owner }) else { continue }
            if phase == "summary" && m.id != group.members.first?.id { phase = "reply" }
            let together = phase == "independent" || (parallel && phase != "summary")
            layer = together ? max(1, layer) : layer + 1
            if together { peers.append(m) }
            nodes.append(WorkflowNode(id: "plan-\(offset)", title: step.title, memberID: m.id, memberName: m.name,
                portraitIndex: m.portraitIndex, phase: together ? "independent" : phase,
                status: .pending, layer: layer, instruction: step.title, stepID: step.id,
                readOnly: together || m.id != group.firstExecutor?.id || phase != "reply"))
        }
        connectLayers()
    }

    private var lastLayer: Int {
        nodes.filter { $0.status != .pending }.map(\.layer).max() ?? 0
    }

    // Match the next occurrence, not just the member. One member can review, return,
    // and review again. Existing IDs and attached tool receipts survive rescheduling.
    @discardableResult
    mutating func activate(_ m: GroupMember, phase: String, group: GroupDefinition, stepID: String? = nil,
                           layer: Int? = nil, incoming: GroupHandoff? = nil, pending: Bool = false) -> Int {
        finishPlanning()
        if let running = nodes.firstIndex(where: { $0.memberID == m.id && $0.status == .inProgress }),
           phase != "repair" || nodes[running].phase == "repair" {
            if nodes[running].phase != "repair" { nodes[running].phase = phase }
            return running
        }
        let dynamic = ["revision", "recheck"].contains(incoming?.phase ?? "")
        let match = dynamic || (pending && incoming == nil) ? nil : nodes.firstIndex {
            $0.status == .pending && $0.memberID == m.id && (stepID == nil || $0.stepID == stepID || $0.stepID == nil)
                && ($0.phase == phase || ($0.phase != "summary" && phase != "summary"))
        }
        let target = layer ?? (lastLayer + 1)
        if let i = match {
            if let layer { nodes[i].layer = layer }
            if incoming?.phase == "handoff", nodes[i].layer > target {
                for j in nodes.indices where nodes[j].layer >= target && nodes[j].status == .pending {
                    nodes[j].layer += 1
                }
                nodes[i].layer = target
            }
            if let stepID {
                if let prior = nodes.last(where: { $0.stepID == stepID }) {
                    nodes[i].readOnly = prior.readOnly
                    nodes[i].gate = prior.gate
                }
                nodes[i].stepID = stepID
            }
            nodes[i].phase = phase
            nodes[i].status = pending ? .pending : .inProgress
            if let incoming {
                // A requirement and a challenge can both go to the same next
                // speaker. Keep that one card in sync with the final handoff.
                if nodes[i].incoming != nil, let kind = incoming.phase, RoundtableInteraction(rawValue: kind) != nil {
                    nodes[i].title = incoming.task
                    nodes[i].instruction = incoming.task
                }
                nodes[i].incoming = incoming
                if nodes[i].instruction.isEmpty { nodes[i].instruction = incoming.task }
            }
            connectLayers()
            return i
        }
        let template = stepID.flatMap { key in nodes.last { $0.stepID == key && $0.memberID == m.id } }
        let title = incoming?.task ?? template?.title ?? (phase == "summary" ? "汇总依据与最终结论" : m.role)
        let writable = !["summary","independent","review"].contains(phase) && m.id == group.firstExecutor?.id
            && (group.mode != .roundtable || group.workspaceTools == true)
        var sequence = nodes.count
        while nodes.contains(where: { $0.id == "run-\(sequence)" }) { sequence += 1 }
        let node = WorkflowNode(id: "run-\(sequence)", title: title, memberID: m.id,
            memberName: m.name, portraitIndex: m.portraitIndex, phase: phase, status: pending ? .pending : .inProgress,
            layer: target, instruction: incoming?.task ?? template?.instruction ?? title,
            stepID: stepID, readOnly: template?.readOnly ?? !writable, gate: template?.gate ?? false, incoming: incoming)
        if nodes.contains(where: { $0.layer == target && $0.status == .pending }) {
            for i in nodes.indices where nodes[i].layer >= target && nodes[i].status == .pending {
                nodes[i].layer += 1
            }
        }
        let i = nodes.firstIndex { $0.layer > target } ?? nodes.count
        nodes.insert(node, at: i)
        connectLayers()
        return i
    }

    mutating func parallel(_ ids: [String], group: GroupDefinition) {
        let layer = lastLayer + 1
        let reviewing = nodes.contains { $0.phase == "independent" && $0.replyID != nil }
        for id in ids {
            guard let m = group.members.first(where: { $0.id == id }) else { continue }
            let planned = nodes.first { $0.memberID == id && $0.status == .pending }
            // A single SOP layer may be split across several worker batches.
            if let planned, planned.id.hasPrefix("sop-") {
                activate(m, phase: planned.phase, group: group, stepID: planned.stepID, layer: planned.layer)
            } else {
                activate(m, phase: planned?.phase == "review" || reviewing ? "review" : "independent", group: group, layer: layer)
            }
        }
        // A serial plan emitted before the parallel event may have reserved extra columns.
        compactLayers()
    }

    mutating func compactLayers() {
        let layers = Array(Set(nodes.map(\.layer))).sorted()
        for i in nodes.indices { nodes[i].layer = layers.firstIndex(of: nodes[i].layer) ?? 0 }
        connectLayers()
    }

    mutating func complete(_ reply: GroupReply, group: GroupDefinition) {
        let i = activate(reply.member, phase: reply.interaction ?? reply.phase ?? (reply.summary ? "summary" : "reply"),
                         group: group, stepID: reply.stepID)
        nodes[i].replyID = reply.id
        nodes[i].status = .completed
        nodes[i].activeTool = nil
        nodes[i].outputPreview = String(reply.text.prefix(240))
    }

    mutating func handoff(_ transfer: GroupHandoff, to member: GroupMember, group: GroupDefinition) {
        if let kind = transfer.phase, RoundtableInteraction(rawValue: kind) != nil {
            activate(member, phase: kind, group: group, incoming: transfer, pending: true)
            return
        }
        let phase = transfer.phase == "revision" ? "repair" : transfer.phase == "recheck" ? "review"
            : nodes.first { $0.memberID == member.id && $0.status == .pending }?.phase
                ?? WorkflowNode.phase(for: transfer.task)
        activate(member, phase: phase, group: group, incoming: transfer, pending: true)
    }

    mutating func direct(_ plan: [WorkPlanStep], member: GroupMember?, sop: [SOPStep]?) {
        let prior = nodes
        nodes = plan.enumerated().map { offset, step in
            let template = sop?.first { $0.id == step.id }
            var node = prior.first { $0.stepID == step.id }
                ?? WorkflowNode(id: "step-" + step.id, title: step.title, memberID: member?.id,
                    memberName: member?.name ?? step.owner ?? "本地助手", portraitIndex: member?.portraitIndex ?? 0,
                    phase: template?.phase ?? WorkflowNode.phase(for: step.title), status: step.status, layer: offset)
            node.layer = offset
            node.title = step.title
            node.instruction = template?.instruction ?? step.title
            node.readOnly = template?.readOnly ?? (node.phase == "review" || node.phase == "summary")
            node.gate = template?.gate ?? false
            node.stepID = step.id
            node.status = step.status
            if node.status != .inProgress { node.activeTool = nil }
            if let note = step.note, !note.isEmpty, node.output == nil { node.outputPreview = note }
            return node
        }
        connectLayers()
    }

    mutating func finish(_ state: TurnState, answer: String, direct: Bool) {
        let failed = state == .failed || state == .stopped
        let active = nodes.indices.filter { nodes[$0].status == .inProgress }
        for i in active {
            nodes[i].activeTool = nil
            // A worker exiting successfully is not a receipt from every
            // parallel speaker. Keep missing assignments visible for review.
            let missingReply = !direct && nodes[i].phase != "plan" && nodes[i].replyID == nil &&
                nodes[i].output?.isEmpty != false
            nodes[i].status = failed || missingReply ? .blocked : .completed
            if failed { nodes[i].outputPreview = String(answer.prefix(240)) }
        }
        if direct, let i = active.last ?? nodes.indices.last, !answer.isEmpty, nodes[i].output == nil {
            nodes[i].outputPreview = String(answer.prefix(240))
        }
    }
}

extension Turn {
    func workflowOutput(for node: WorkflowNode) -> String {
        if let id = node.replyID, let reply = replies?.first(where: { $0.id == id }) { return reply.text }
        if let output = node.output { return output }
        if node.phase == "plan" {
            let jobs = workflow?.nodes.filter { $0.phase != "plan" }.map { "\($0.memberName) · \($0.title)" } ?? []
            return ([planNote].compactMap { $0 } + jobs).joined(separator: "\n")
        }
        if node.status == .blocked && !answer.isEmpty && state != .complete { return answer }
        if replies == nil && workflow?.nodes.last?.id == node.id && state == .complete { return answer }
        return node.outputPreview ?? ""
    }

    // Only reconstruct when the archive has no event-backed graph. Missing measurements
    // remain unknown instead of distributing the same total to every appearance.
    func inferredWorkflow(group: GroupDefinition?, direct: GroupMember? = nil) -> WorkflowGraph? {
        if let workflow { return workflow }
        let plan = plan ?? []
        guard var group, let replies else {
            guard !plan.isEmpty else { return nil }
            var graph = WorkflowGraph()
            graph.direct(plan, member: direct, sop: sopSteps)
            if state != .working { graph.finish(state, answer: answer, direct: true) }
            return graph
        }
        guard isMemberPost != true, !replies.isEmpty || !plan.isEmpty || state != .complete else { return nil }
        for reply in replies where !group.members.contains(where: { $0.id == reply.member.id }) {
            group.members.append(reply.member)
        }
        var graph = WorkflowGraph.planning(group)
        let debate = plan.contains { $0.title.contains("交叉质询") } || planNote?.contains("交叉质询") == true
        let roundtable = blackboard != nil || replies.contains { $0.interaction != nil }
        let parallel = !roundtable && (debate || plan.contains { $0.title.contains("独立立论") } ||
            replies.contains { $0.phase == "independent" } ||
            (replies.count > 1 && !replies.contains { $0.handoff != nil } &&
                (group.mode == .independent || group.mode == .debate || planNote?.contains("并行") == true ||
                 question.contains("并行") || question.contains("各自独立"))))
        if let sopSteps { graph.seed(sopSteps, group: group) }
        else if !roundtable { graph.seedLegacy(plan, group: group, parallel: parallel) }
        var seen = Set<String>()
        var claimed = Set<UUID>()
        for (offset, original) in replies.enumerated() {
            var reply = original
            reply.phase = reply.interaction ?? reply.phase
            let incoming = offset > 0 ? replies[offset - 1].handoff : nil
            let planned = graph.nodes.first { $0.status == .pending && $0.memberID == reply.member.id }
            if reply.phase == nil {
                if reply.summary { reply.phase = "summary" }
                else if incoming?.phase == "revision" { reply.phase = "repair" }
                else if incoming?.phase == "recheck" || reply.handoff?.phase == "revision" { reply.phase = "review" }
                else if parallel && incoming == nil { reply.phase = seen.contains(reply.member.id) ? "review" : "independent" }
                else { reply.phase = planned?.phase ?? WorkflowNode.phase(for: incoming?.task ?? reply.member.role) }
            }
            let layer: Int? = parallel && incoming == nil && !reply.summary && sopSteps == nil
                ? (seen.contains(reply.member.id) ? 2 : 1) : nil
            let i = graph.activate(reply.member, phase: reply.phase ?? "reply", group: group,
                                   stepID: reply.stepID, layer: layer)
            graph.complete(reply, group: group)
            let end = max(0, min(steps.count, reply.completedSteps ?? steps.count))
            for step in steps.prefix(end) where !claimed.contains(step.id) &&
                (step.speaker == reply.member.name || (step.speaker == nil && reply.completedSteps != nil)) {
                graph.nodes[i].record(step)
                claimed.insert(step.id)
            }
            if replies.filter({ $0.member.id == reply.member.id }).count == 1,
               let measured = memberUsage?[reply.member.id], measured.reported > 0 {
                graph.nodes[i].tokens = measured.total
            }
            seen.insert(reply.member.id)
            if let transfer = reply.handoff, let member = group.members.first(where: { $0.name == transfer.recipient }) {
                graph.handoff(transfer, to: member, group: group)
            }
        }
        if state == .failed || state == .stopped, let i = graph.nodes.firstIndex(where: { $0.status == .pending }) {
            graph.nodes[i].status = .blocked
            for step in steps where !claimed.contains(step.id) { graph.nodes[i].record(step) }
        }
        if state != .working { graph.finish(state, answer: answer, direct: false) }
        graph.compactLayers()
        return graph
    }

    mutating func trackWorkflow(_ event: EngineEvent, group: GroupDefinition?, direct: GroupMember?) {
        if let group, trackTeamWorkflow(event, group: group) { return }
        var graph = workflow ?? group.map(WorkflowGraph.planning) ?? WorkflowGraph()
        let member = group?.members.first { $0.id == event.member }
        let active = graph.nodes.firstIndex { $0.status == .inProgress && (event.member == nil || $0.memberID == event.member) }
        switch event.kind {
        case "workflow":
            if let group, let steps = event.sopSteps, !steps.isEmpty {
                sopSteps = steps
                if graph.nodes.count == 1 { graph.seed(steps, group: group) }
            }
        case "planning":
            if let active { graph.nodes[active].activeTool = "plan_group" }
        case "plan":
            guard let plan else { return }
            if let group {
                if sopSteps == nil {
                    graph.seedLegacy(plan, group: group, parallel: plan.filter { $0.status == .inProgress }.count > 1)
                }
                for step in plan where step.status == .blocked {
                    if let i = graph.nodes.lastIndex(where: { $0.stepID == step.id }) {
                        graph.nodes[i].status = .blocked
                        graph.nodes[i].activeTool = nil
                    }
                }
            } else {
                graph.direct(plan, member: direct, sop: sopSteps)
            }
        case "parallel":
            if let group { graph.parallel(event.models ?? [], group: group) }
        case "schedule":
            if let group, sopSteps == nil, graph.nodes.count == 1, let queue = event.models, !queue.isEmpty {
                // Discussion and @mention modes can have a queue without a WorkPlan.
                for (offset, id) in queue.enumerated() {
                    guard let m = group.members.first(where: { $0.id == id }) else { continue }
                    let summary = offset == queue.count - 1 && offset > 0 && id == group.members.first?.id
                    let phase = event.phases?.count == queue.count ? event.phases![offset] :
                        (summary ? "summary" : (offset == 0 ? event.phase ?? "reply" : "reply"))
                    graph.activate(m, phase: phase, group: group, layer: offset + 1, pending: true)
                }
            }
        case "speaking":
            if let group, let member {
                // A budget cutoff may hand the floor straight to the host without
                // a reply for the current task. Keep its receipts on a separate
                // node even when the host was also the interrupted speaker.
                if event.phase == "summary", sopSteps == nil {
                    let running = graph.nodes.indices.filter { graph.nodes[$0].status == .inProgress }
                    if running.count == 1, let i = running.first,
                       graph.nodes[i].phase != "plan", graph.nodes[i].phase != "summary",
                       !graph.nodes.indices.contains(where: { $0 != i && graph.nodes[$0].layer == graph.nodes[i].layer }) {
                        graph.nodes[i].status = .blocked
                        graph.nodes[i].activeTool = nil
                    }
                }
                if event.phase == "repair", let active, graph.nodes[active].phase != "repair" {
                    graph.nodes[active].status = .blocked
                    graph.nodes[active].activeTool = nil
                    graph.handoff(GroupHandoff(recipient: member.name, task: "自动验收未通过，修正后重新验证", phase: "revision"),
                                  to: member, group: group)
                }
                let phase = event.phase == "chatAction" ? "reply" : event.phase ?? "reply"
                let index = graph.activate(member, phase: phase, group: group, stepID: event.stepID)
                if let readOnly = event.readOnly { graph.nodes[index].readOnly = readOnly }
            }
        case "interaction":
            guard member != nil, let active, let phase = event.phase,
                  RoundtableInteraction(rawValue: phase) != nil else { return }
            graph.nodes[active].phase = phase
        case "delta":
            guard let active, let text = event.text else { return }
            graph.nodes[active].outputPreview = String(((graph.nodes[active].outputPreview ?? "") + text).suffix(240))
        case "usage":
            if let active, let input = event.inputTokens, let output = event.outputTokens, input >= 0, output >= 0 {
                graph.nodes[active].tokens = (graph.nodes[active].tokens ?? 0) + input + output
            }
        case "toolStart":
            if let active {
                graph.nodes[active].activeTool = event.name
                graph.nodes[active].outputPreview = nil
            }
        case "tool":
            if let active, let step = steps.last { graph.nodes[active].record(step) }
        case "reply":
            if let group, let reply = replies?.last { graph.complete(reply, group: group) }
        case "stepOutput":
            if let i = graph.nodes.firstIndex(where: { $0.stepID == event.stepID }), let text = event.text {
                graph.nodes[i].output = text
                graph.nodes[i].outputPreview = String(text.prefix(240))
            }
        case "handoff":
            if let group, let target = group.members.first(where: { $0.id == event.target }),
               let transfer = replies?.last?.handoff {
                graph.handoff(transfer, to: target, group: group)
            }
        case "accepted":
            graph.nodes.removeAll { $0.phase != "plan" && $0.replyID == nil && $0.toolIDs.isEmpty && sopSteps == nil }
            for i in graph.nodes.indices where graph.nodes[i].status == .inProgress {
                graph.nodes[i].activeTool = nil
                graph.nodes[i].outputPreview = nil
                graph.nodes[i].status = sopSteps == nil ? .blocked : .pending
            }
            graph.compactLayers()
        default: return
        }
        if let tasks = event.assignments, sopSteps == nil {
            for i in graph.nodes.indices where graph.nodes[i].phase != "plan" && graph.nodes[i].phase != "summary" &&
                graph.nodes[i].replyID == nil {
                guard let id = graph.nodes[i].memberID, let task = tasks[id] else { continue }
                // The planner's opening assignment is stale on a later peer request.
                if let kind = graph.nodes[i].incoming?.phase, RoundtableInteraction(rawValue: kind) != nil { continue }
                graph.nodes[i].instruction = task
                if graph.nodes[i].phase != "review" { graph.nodes[i].title = String(task.prefix(160)) }
            }
        }
        if !graph.nodes.isEmpty { workflow = graph }
    }

    mutating func finishWorkflow() {
        guard state != .working else { return }
        workflow?.finish(state, answer: answer, direct: replies == nil)
    }
}
