import Foundation

// One node per assignment. Unlike a fixed SOP, two tasks in adjacent
// columns need not depend on each other. Preserve the actual parent IDs.
extension Turn {
    mutating func trackTeamWorkflow(_ event: EngineEvent, group: GroupDefinition) -> Bool {
        guard let phase = teamPhase, sopSteps == nil,
              notes?.contains(where: { $0.accepted }) != true else { return false }
        var graph = workflow ?? .planning(group)
        switch event.kind {
        case "team_phase", "team_board":
            graph.applyBoard(teamBoard ?? [], group: group, phase: phase, participants: event.models ?? [])
        case "schedule" where event.name == "team":
            if let key = event.stepID, let index = graph.nodes.firstIndex(where: { $0.stepID == key }) {
                graph.nodes[index].readOnly = event.readOnly ?? true
            }
        case "planning", "speaking", "handoff", "plan":
            // The board is authoritative. A handoff does not create another
            // node, and a speaker may already be executing a different job.
            return true
        case "reply":
            guard let reply = replies?.last else { return true }
            if reply.voluntary == true, reply.stepID == nil, group.members.contains(where: { $0.id == reply.member.id }) {
                let id = "team-voice-" + reply.id.uuidString
                if !graph.nodes.contains(where: { $0.id == id }) {
                    var node = WorkflowNode(id: id, title: "主动补充", memberID: reply.member.id, memberName: reply.member.name,
                                            portraitIndex: reply.member.portraitIndex, phase: reply.phase ?? "assist", status: .completed, layer: 0)
                    node.replyID = reply.id
                    node.outputPreview = String(reply.text.prefix(240))
                    graph.nodes.append(node)
                    graph.connectBoard(teamBoard ?? [])
                    workflow = graph
                }
                return true
            }
            let index = graph.nodes.firstIndex { node in
                guard node.memberID == reply.member.id else { return false }
                if let key = reply.stepID { return node.stepID == key }
                return node.id == "team-\(reply.phase ?? "")-\(reply.member.id)"
            }
            guard let index else { return true } // late reply from a retired attempt
            graph.nodes[index].replyID = reply.id
            graph.nodes[index].outputPreview = String(reply.text.prefix(240))
            graph.nodes[index].activeTool = nil
            if reply.stepID == nil { graph.nodes[index].status = .completed }
        default:
            return false // Use the shared tool, delta and usage handlers.
        }
        workflow = graph
        return true
    }
}

private extension WorkflowGraph {
    mutating func applyBoard(_ tasks: [TeamTaskSnapshot], group: GroupDefinition, phase: String, participants: [String]) {
        guard let host = group.members.first else { return }
        func memberNode(_ id: String, member: GroupMember, label: String, kind: String) -> WorkflowNode {
            WorkflowNode(id: id, title: label, memberID: member.id, memberName: member.name,
                         portraitIndex: member.portraitIndex, phase: kind, status: .inProgress, layer: 0)
        }
        func appendStage(_ ids: [String], stage: String, label: String, kind: String) {
            for id in ids {
                let key = "team-\(stage)-\(id)"
                guard !nodes.contains(where: { $0.id == key }),
                      let member = group.members.first(where: { $0.id == id }) else { continue }
                nodes.append(memberNode(key, member: member, label: label, kind: kind))
            }
        }
        if phase == "kickoff" { appendStage(participants, stage: phase, label: "开局讨论", kind: "independent") }
        if phase == "review" { appendStage(participants, stage: phase, label: "成员互评", kind: "review") }
        if phase == "summary" {
            let lead = participants.count == 1 ? group.members.first(where: { $0.id == participants[0] }) : nil
            appendStage([(lead ?? host).id], stage: phase, label: "汇总结果与待处理项", kind: phase)
        }
        if let index = nodes.firstIndex(where: { $0.phase == "plan" }) {
            if phase == "kickoff" { nodes[index].status = .pending }
            else if phase == "plan" { nodes[index].status = .inProgress }
            else { nodes[index].status = .completed; nodes[index].activeTool = nil }
        }
        for task in tasks {
            let id = "team-task-" + task.id
            let member = group.members.first { $0.id == task.assignee }
            var node = nodes.first(where: { $0.id == id }) ?? WorkflowNode(
                id: id, title: task.title, memberID: nil, memberName: "待认领", portraitIndex: 0,
                phase: phase == "review" ? "repair" : "reply", status: .pending, layer: 0)
            let attempt = "team-\(task.id)-\(max(1, task.attempts))"
            if node.stepID != attempt {
                node.replyID = nil
                node.outputPreview = nil
                node.activeTool = nil
                node.readOnly = true
            }
            node.stepID = attempt
            node.memberID = member?.id
            node.memberName = member?.name ?? task.assigneeName ?? "待认领"
            node.portraitIndex = member?.portraitIndex ?? 0
            node.title = task.id + " · " + task.title
            node.instruction = task.detail.isEmpty ? task.title : task.detail
            node.status = task.deskState
            if node.status != .inProgress {
                node.activeTool = nil
                if !task.result.isEmpty { node.outputPreview = String(task.result.prefix(240)) }
            }
            if let index = nodes.firstIndex(where: { $0.id == id }) { nodes[index] = node }
            else { nodes.append(node) }
        }
        connectBoard(tasks)
    }

    mutating func connectBoard(_ tasks: [TeamTaskSnapshot]) {
        let kickoff = nodes.filter { $0.id.hasPrefix("team-kickoff-") }.map(\.id)
        let review = nodes.filter { $0.id.hasPrefix("team-review-") }.map(\.id)
        let planned = nodes.filter { $0.phase == "plan" }.map(\.id)
        let initial = nodes.filter { $0.id.hasPrefix("team-task-") && $0.phase != "repair" }.map(\.id)
        var parents = [String:[String]]()
        for id in planned { parents[id] = kickoff }
        for task in tasks {
            let id = "team-task-" + task.id
            let deps = task.dependsOn.map { "team-task-" + $0 }
            let repair = !initial.contains(id)
            if repair && !review.isEmpty {
                parents[id] = review + deps
            } else {
                parents[id] = deps.isEmpty ? planned : deps
            }
        }
        func leaves(_ ids: [String]) -> [String] {
            let sources = Set(ids.flatMap { parents[$0] ?? [] })
            return ids.filter { !sources.contains($0) }
        }
        for id in review { parents[id] = initial.isEmpty ? planned : leaves(initial) }
        var jobs = nodes.filter { $0.id.hasPrefix("team-task-") }.map(\.id) + review
        let volunteers = nodes.filter { $0.id.hasPrefix("team-voice-") }.map(\.id)
        for id in volunteers { parents[id] = jobs.isEmpty ? planned : leaves(jobs) }
        jobs += volunteers
        for node in nodes where node.phase == "summary" {
            parents[node.id] = jobs.isEmpty ? planned : leaves(jobs)
        }
        // Layer by longest path, not by board order. Bounds also keep a
        // malformed event from causing an unbounded layout pass.
        var levels = [String:Int]()
        var edges = [WorkflowEdge]()
        for _ in nodes.indices {
            let previous = levels.count
            for i in nodes.indices where levels[nodes[i].id] == nil {
                let id = nodes[i].id, sources = parents[id] ?? []
                guard sources.allSatisfy({ levels[$0] != nil }) else { continue }
                let level = (sources.compactMap { levels[$0] }.max() ?? -1) + 1
                nodes[i].layer = level
                levels[id] = level
                for source in sources {
                    edges.append(WorkflowEdge(from: source, to: id, kind: nodes[i].phase == "summary" ? "consensus" : "planned"))
                }
            }
            if previous == levels.count { break }
        }
        for i in nodes.indices where levels[nodes[i].id] == nil { nodes[i].status = .blocked }
        self.edges = edges
        nodes.sort { $0.layer < $1.layer }
    }
}
