import Foundation

/// A frozen set of work selected for a lane's first item. Never store a
/// prompt, a reply, a path or a member profile in another lane's queue.
struct DeskPrerequisite: Identifiable {
    let id: UUID  // source chat
    var items: Set<UUID>
    var executing: UUID?
    var completed = Set<UUID>()
    var failure: String?

    var remaining: Int { items.count + (executing == nil ? 0 : 1) }
    var satisfied: Bool { failure == nil && remaining == 0 && !completed.isEmpty }

    mutating func finish(_ turn: UUID, failure: String?) {
        guard executing == turn, self.failure == nil else { return }
        if let failure { self.failure = failure }
        else {
            executing = nil
            completed.insert(turn)
        }
    }
}

@MainActor extension Workspace {
    func deskSourceTitles(_ ids: Set<UUID>) -> [UUID: String] {
        guard !ids.isEmpty else { return [:] }
        var titles = [UUID: String](), groups = [String: [UUID]]()
        for chat in chats where ids.contains(chat.id) {
            let title = chat.memoryOnly ? (chat.group?.title ?? chat.contact?.member.name ?? "临时会话") : displayTitle(for: chat)
            groups[title, default: []].append(chat.id)
        }
        for (title, matches) in groups {
            for (index, id) in matches.enumerated() {
                titles[id] = matches.count > 1 ? "\(title) · \(index + 1)" : title
            }
        }
        return titles
    }

    private func deskSource(_ id: UUID) -> DeskPrerequisite? {
        guard let item = chats.first(where: { $0.id == id }) else { return nil }
        var active: UUID?
        if let run = runs[id] {
            guard !run.stopping, run.reactingTo == nil, run.arenaSession == nil,
                  let turn = item.turns.last, turn.id == run.turnID,
                  turn.state == .working || turn.state == .complete else { return nil }
            active = turn.id
        }
        let ids = Set(deskQueues[id]?.items.map(\.id) ?? [])
        guard active != nil || !ids.isEmpty else { return nil }
        return DeskPrerequisite(id: id, items: ids, executing: active)
    }

    private func wouldCycle(_ source: UUID, target: UUID) -> Bool {
        var path = [source], visited = Set<UUID>()
        while let next = path.popLast() {
            if next == target { return true }
            guard visited.insert(next).inserted else { continue }
            // A running turn does not depend on what is queued behind it.
            for edge in deskQueues[next]?.prerequisites ?? [] where edge.failure == nil && !edge.items.isEmpty {
                path.append(edge.id)
            }
        }
        return false
    }

    func deskChoices(for target: UUID) -> [DeskPrerequisite] {
        let selected = Set(deskQueues[target]?.prerequisites.map(\.id) ?? [])
        return chats.compactMap { item in
            guard item.id != target, !selected.contains(item.id),
                  runs[item.id] != nil || deskQueues[item.id] != nil,
                  !wouldCycle(item.id, target: target) else { return nil }
            return deskSource(item.id)
        }
    }

    func addDeskPrerequisite(_ source: UUID, to target: UUID) throws {
        guard var queue = deskQueues[target], !queue.armed, !queue.items.isEmpty else {
            throw GitIssue("先入队并暂停后续执行，再设置前置任务。")
        }
        guard !wouldCycle(source, target: target) else { throw GitIssue("这两个队列会互相等待，请换一个前置会话。") }
        guard let edge = deskSource(source) else { throw GitIssue("该会话已经结束或中断，请重新选择。") }
        guard !queue.prerequisites.contains(where: { $0.id == source }) else { return }
        queue.prerequisites.append(edge)
        queue.waitUntilIdle = false
        deskQueues[target] = queue
    }

    func removeDeskPrerequisite(_ source: UUID, from target: UUID) {
        guard var queue = deskQueues[target], !queue.armed else { return }
        queue.prerequisites.removeAll { $0.id == source }
        if !queue.hasFailedPrerequisite { queue.notice = "" }
        deskQueues[target] = queue
    }

    func validateDeskPrerequisites(_ queue: DeskQueue) throws {
        for edge in queue.prerequisites {
            guard edge.failure == nil, let item = chats.first(where: { $0.id == edge.id }),
                  edge.executing == nil || runs[edge.id]?.turnID == edge.executing,
                  edge.items.isSubset(of: Set(deskQueues[edge.id]?.items.map(\.id) ?? [])),
                  edge.completed.isSubset(of: Set(item.turns.filter { $0.deskBlocker == nil }.map(\.id))) else {
                throw GitIssue("前置任务失效，请核对后移除或重新选择。")
            }
        }
    }

    // Replace just the selected item ID with its actual worker turn.
    func bindDeskPrerequisite(_ source: UUID, item: UUID, turn: UUID) {
        for (id, var queue) in deskQueues {
            guard let n = queue.prerequisites.firstIndex(where: { $0.id == source && $0.failure == nil && $0.items.contains(item) }) else { continue }
            queue.prerequisites[n].items.remove(item)
            queue.prerequisites[n].executing = turn
            deskQueues[id] = queue
        }
    }

    func invalidateDeskPrerequisite(_ source: UUID, item: UUID?) {
        for (id, var queue) in deskQueues {
            guard let n = queue.prerequisites.firstIndex(where: { $0.id == source }),
                  item.map({ queue.prerequisites[n].items.contains($0) }) ?? true else { continue }
            queue.prerequisites[n].failure = item == nil ? "会话已移除" : "所选任务已移出队列"
            queue.pause("前置任务已移除，请核对后重新选择。")
            deskQueues[id] = queue
        }
    }
}
