import Foundation

enum MissionTarget: Hashable {
    case assistant
    case agent(UUID)
    case group(UUID)
    case standardGroup
    case worktree
    case arena([String])
}

/// Immutable through Git preflight and checkout creation. The store verifies
/// that the card, its project and its blueprint still match before launch.
struct MissionLaunch {
    let card: MissionCard
    let workspace: String
    let blueprint: SOPBlueprint?
    let prompt: String
    let gate: VerificationGateConfig

    func label(for owner: Chat) -> String {
        if let battle = owner.turns.first?.arena { return "赛马 · \(battle.contenders.count) 位选手" }
        if let link = owner.gitWorkspace { return "独立工作树 · " + link.branch }
        if let group = owner.group { return "群聊 · " + group.title }
        return "私聊 · " + owner.recipient
    }
}

@MainActor extension Workspace {
    /// Personal agents are reusable. Group-only identities belong to the
    /// original project, even when a private copy still exists elsewhere.
    func arenaCandidates(in workspace: String) -> [PrivateRecipient] {
        guard workspace.hasPrefix("/"), !workspace.utf8.contains(0) else { return [] }
        let path = Chat.canonicalDirectory(workspace)
        let groups = chats.filter { $0.group != nil && $0.projectKey == path }
        let directory = PrivateRecipient.directory(chats: groups, current: Chat(workspace: path),
                                                   agents: personalAgents, includeAssistant: !defaultAgentRemoved)
        var seen = Set<String>()
        return directory.filter { seen.insert($0.remoteID).inserted }
    }

    /// Never introduce an unselected cloud provider for automatic scoring.
    func missionJudge(in workspace: String, excluding selected: [String]) -> PrivateRecipient? {
        guard connection == .ready else { return nil }
        let available = arenaCandidates(in: workspace).filter { person in
            let profile = arenaSettings(person)
            return !selected.contains(person.remoteID) && !profile.source.cloud && profile.validation == nil
        }
        return available.first { $0.contact?.member.id == "host" } ?? available.first
    }

    private func missionBlueprint(_ id: UUID?) throws -> SOPBlueprint? {
        guard let id else { return nil }
        guard let blueprint = (SOPBlueprint.presets + blueprints).first(where: { $0.id == id }) else {
            throw GitIssue("这份 SOP 蓝图已移除，请先编辑任务并重新选择。")
        }
        guard (1...12).contains(blueprint.steps.count),
              Set(blueprint.steps.map(\.id)).count == blueprint.steps.count else {
            throw GitIssue("SOP 蓝图的步骤无效，请重新选择。")
        }
        return blueprint
    }

    private func missionWorkspace(_ card: MissionCard) throws -> String {
        guard !Task.isCancelled else { throw GitIssue("已取消派发。") }
        let path = card.workspace
        let fm = FileManager.default
        var directory: ObjCBool = false
        guard path.hasPrefix("/"), !path.utf8.contains(0),
              fm.fileExists(atPath: path, isDirectory: &directory), directory.boolValue,
              fm.isReadableFile(atPath: path), fm.isExecutableFile(atPath: path) else {
            throw GitIssue("项目目录不存在或不可访问，请重新选择文件夹。")
        }
        let canonical = Chat.canonicalDirectory(path)
        guard storageError.isEmpty else { throw GitIssue(storageError) }
        guard !gitWriteInProgress(in: canonical) else {
            throw GitIssue("项目正在提交、合入或恢复文件，请稍后再派发。")
        }
        return canonical
    }

    func routeMission(_ card: MissionCard, to target: MissionTarget) async throws {
        guard card.stage == .backlog, card.linkedChatID == nil, card.linkedTurnID == nil else {
            throw GitIssue("只能派发尚未关联会话的待办任务。")
        }
        if let issue = card.validation { throw GitIssue(issue) }
        let title = card.title.trimmingCharacters(in: .whitespacesAndNewlines)
        let prompt = card.prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.utf8.contains(0), !prompt.utf8.contains(0) else {
            throw GitIssue("任务标题或需求含有无效字符。")
        }
        let command = (card.verificationCommand ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !card.verificationEnabled || !command.contains(where: \.isNewline) else {
            throw GitIssue("验收命令需写在一行内，可留空自动识别。")
        }
        let workspace = try missionWorkspace(card)
        let gate = VerificationGateConfig(enabled: card.verificationEnabled, command: card.verificationEnabled ? command : "")
        let launch = MissionLaunch(card: card, workspace: workspace, blueprint: try missionBlueprint(card.blueprintID),
                                   prompt: prompt, gate: gate)
        switch target {
        case .assistant, .agent:
            var contact: DirectContact?
            if case let .agent(id) = target {
                guard let agent = personalAgents.first(where: { $0.id == id }) else {
                    throw GitIssue("这位 Agent 已移除，请重新选择。")
                }
                contact = agent.contact
            } else if defaultAgentRemoved {
                throw GitIssue("本地助手已移除，请选择其他 Agent。")
            }
            var owner = Chat(workspace: workspace, contact: contact, customTitle: title)
            owner.directLocalOnly = card.localOnly == true ? true : nil
            try launchMission(launch, owners: [owner])
        case let .group(id):
            guard let room = chats.first(where: { $0.id == id && $0.group != nil }),
                  room.projectKey == workspace else { throw GitIssue("请选择同一项目中的现有群聊。") }
            try launchMission(launch, owners: [room])
        case .standardGroup:
            var team = suggestedNewGroup
            team.title = String(("协作 · " + title).prefix(40))
            team.modeChosen = true
            team.workspaceTools = true
            if card.localOnly == true { team.rules = TeamRules(localOnly: true) }
            try launchMission(launch, owners: [Chat(workspace: workspace, group: team)])
        case .worktree:
            guard !defaultAgentRemoved, let assistant = privateRecipients.first(where: { $0.contact == nil }) else {
                throw GitIssue("本地助手已移除，无法创建独立工作树会话。")
            }
            let profile = arenaSettings(assistant)
            try validateMissionRecipient(assistant, launch: launch)
            let repository = try await missionRepository(launch)
            guard arenaSettings(assistant) == profile else { throw GitIssue("模型已变化，请重新派发。") }
            try await createMissionWorktree(launch, repository: repository, agent: assistant)
        case let .arena(ids):
            guard launch.blueprint == nil else { throw GitIssue("赛马不支持 SOP 蓝图，请先移除蓝图或改用独立工作树。") }
            guard (2...3).contains(ids.count), Set(ids).count == ids.count else {
                throw GitIssue("请选择 2 至 3 位不同的赛马选手。")
            }
            let candidates = arenaCandidates(in: workspace)
            let people = try ids.map { id -> PrivateRecipient in
                guard let person = candidates.first(where: { $0.remoteID == id }) else {
                    throw GitIssue("参赛成员已变化，请重新选择。")
                }
                try validateMissionRecipient(person, launch: launch)
                return person
            }
            let profiles = people.map(arenaSettings)
            let repository = try await missionRepository(launch)
            guard profiles == people.map(arenaSettings) else { throw GitIssue("模型已变化，请重新派发。") }
            try await startArena(repository: repository, recipients: people, prompt: prompt,
                                 verification: gate.enabled, judge: missionJudge(in: workspace, excluding: ids),
                                 command: gate.command, mission: launch)
        }
    }

    private func missionRepository(_ launch: MissionLaunch) async throws -> GitRepository {
        let repository = try await gitService.request(GitRepository.self, GitRequest(op: "info", source: launch.workspace))
        // Git returns a physical path (e.g. /private/var), whereas Foundation can
        // canonicalize the same directory to /var. Compare using one spelling.
        guard Chat.canonicalDirectory(repository.repository) == launch.workspace else {
            throw GitIssue("请将任务的项目目录设为 Git 仓库根目录，再创建独立工作树。")
        }
        guard missions.contains(launch.card), try missionWorkspace(launch.card) == launch.workspace else {
            throw GitIssue("任务或项目目录已变化，请重新派发。")
        }
        return repository
    }

    private func validateMissionRecipient(_ person: PrivateRecipient, launch: MissionLaunch) throws {
        let settings = arenaSettings(person)
        if let issue = settings.validation { throw GitIssue(person.name + " · " + issue) }
        if settings.source.cloud && (launch.card.localOnly == true || person.contact?.sourceLocalOnly == true) {
            throw GitIssue("任务或成员仅限本机，请选择本机模型。")
        }
        guard settings.source.cloud || connection == .ready else {
            throw GitIssue("请先连接「\(person.name)」使用的本机模型。")
        }
    }

    /// Check again after any asynchronous Git work, before archiving or running
    /// even the first contender. The existing composer must remain untouched.
    func validateMission(_ launch: MissionLaunch, owners: [Chat]) throws {
        guard try missionWorkspace(launch.card) == launch.workspace,
              try missionBlueprint(launch.card.blueprintID) == launch.blueprint else {
            throw GitIssue("项目或 SOP 蓝图已变化，请重新派发。")
        }
        for owner in owners where !owner.isArenaController {
            guard Chat.canonicalDirectory(owner.projectDirectory) == launch.workspace,
                  !isRunning(owner.id), groupEditor?.chatID != owner.id else {
                throw GitIssue("目标会话正在执行、编辑或已更换项目，请稍后重试。")
            }
            if let issue = owner.sendingUnavailableReason { throw GitIssue(issue) }
            if let team = owner.group {
                if let issue = team.rosterValidation() { throw GitIssue(issue) }
                guard !pendingApprovals.contains(where: {
                    $0.approval.groupAction?.target == owner.id || $0.approval.post?.groupID == owner.id
                }) else { throw GitIssue("这个群有待确认的邀请或消息，请先处理。") }
                if launch.card.localOnly == true && !owner.localOnly {
                    throw GitIssue("任务仅限本机，请先为这个群开启「仅本机协作」。")
                }
                if team.mode == .mention && launch.blueprint == nil && !team.hasRecipient(launch.prompt) {
                    throw GitIssue("这个群仅点名发言，请在任务需求中 @ 成员或 @全体。")
                }
                for member in team.members {
                    let settings = effectiveProfile(for: owner, member: member)
                    if let issue = settings.validation { throw GitIssue(member.name + " · " + issue) }
                    if launch.card.localOnly == true && settings.source.cloud {
                        throw GitIssue("任务仅限本机，请先将群内成员和默认模型设为本机。")
                    }
                }
            } else {
                let person = PrivateRecipient(contact: owner.contact, workspace: launch.workspace, source: "")
                try validateMissionRecipient(person, launch: launch)
            }
            var request = owner
            request.draft = launch.prompt
            request.draftReplyID = nil
            request.draftBlueprintID = launch.card.blueprintID
            guard canRun(request) else { throw GitIssue("请检查本机模型连接及工作区状态后再派发。") }
        }
    }
}
