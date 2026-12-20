import AppKit
import SwiftUI

enum TurnState: String, Codable { case working, complete, failed, stopped }

enum WorkPlanStatus: String, Codable {
    case pending
    case inProgress = "in_progress"
    case completed
    case blocked

    var label: String {
        switch self {
        case .pending: return "待处理"
        case .inProgress: return "进行中"
        case .completed: return "已完成"
        case .blocked: return "受阻"
        }
    }
}

struct WorkPlanStep: Codable, Identifiable, Equatable {
    var id: String
    var title: String
    var status: WorkPlanStatus
    var owner: String?
    var note: String?
}

struct ToolStep: Codable, Identifiable {
    var id = UUID()
    var name: String
    var label: String
    var ok: Bool
    var detail: String
    var speaker: String?
    var code: String?
}

struct TeamTaskSnapshot: Codable, Identifiable, Equatable {
    var id: String
    var title: String
    var detail = ""
    var creator: String?
    var creatorName: String?
    var assignee: String?
    var assigneeName: String?
    var status: String
    var dependsOn = [String]()
    var result = ""
    var needsWrite = false
    var attempts = 0
    var unreachable = false

    private enum CodingKeys: String, CodingKey {
        case id, title, detail, creator, creatorName = "creator_name", assignee,
             assigneeName = "assignee_name", status, dependsOn = "depends_on", result,
             needsWrite = "needs_write", attempts, unreachable
    }

    init(id: String, title: String, detail: String = "", creator: String? = nil, creatorName: String? = nil,
         assignee: String? = nil, assigneeName: String? = nil, status: String = "pending",
         dependsOn: [String] = [], result: String = "", needsWrite: Bool = false, attempts: Int = 0,
         unreachable: Bool = false) {
        self.id = id; self.title = title; self.detail = detail; self.creator = creator; self.creatorName = creatorName
        self.assignee = assignee; self.assigneeName = assigneeName; self.status = status; self.dependsOn = dependsOn
        self.result = result; self.needsWrite = needsWrite; self.attempts = attempts; self.unreachable = unreachable
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        title = try c.decode(String.self, forKey: .title)
        detail = try c.decodeIfPresent(String.self, forKey: .detail) ?? ""
        creator = try c.decodeIfPresent(String.self, forKey: .creator)
        creatorName = try c.decodeIfPresent(String.self, forKey: .creatorName)
        assignee = try c.decodeIfPresent(String.self, forKey: .assignee)
        assigneeName = try c.decodeIfPresent(String.self, forKey: .assigneeName)
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? "pending"
        dependsOn = try c.decodeIfPresent([String].self, forKey: .dependsOn) ?? []
        result = try c.decodeIfPresent(String.self, forKey: .result) ?? ""
        needsWrite = try c.decodeIfPresent(Bool.self, forKey: .needsWrite) ?? false
        attempts = try c.decodeIfPresent(Int.self, forKey: .attempts) ?? 0
        unreachable = try c.decodeIfPresent(Bool.self, forKey: .unreachable) ?? false
    }
}

struct TeamMessage: Codable, Identifiable, Equatable {
    var id: String
    // The engine restarts M1, M2… every turn. Composer quotes must not.
    var quoteID: UUID? = UUID()
    var from: String
    var to: String
    var text: String
    var fromName: String?
    var toName: String?
    var kind: String
    var replyTo: String?

    private enum CodingKeys: String, CodingKey {
        case id, quoteID, from, to, text, fromName = "from_name", toName = "to_name", kind, replyTo = "reply_to"
    }

    init(id: String = UUID().uuidString, from: String, to: String, text: String,
         fromName: String? = nil, toName: String? = nil, kind: String = "message", replyTo: String? = nil) {
        self.id = id; self.from = from; self.to = to; self.text = text
        self.fromName = fromName; self.toName = toName; self.kind = kind; self.replyTo = replyTo
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(String.self, forKey: .id) ?? UUID().uuidString
        // A pre-2.10 archive must round-trip untouched until a user actually
        // quotes this message. Old M1 identifiers alone are not unique.
        quoteID = try c.decodeIfPresent(UUID.self, forKey: .quoteID)
        from = try c.decode(String.self, forKey: .from)
        to = try c.decode(String.self, forKey: .to)
        text = try c.decode(String.self, forKey: .text)
        fromName = try c.decodeIfPresent(String.self, forKey: .fromName)
        toName = try c.decodeIfPresent(String.self, forKey: .toName)
        kind = try c.decodeIfPresent(String.self, forKey: .kind) ?? "message"
        replyTo = try c.decodeIfPresent(String.self, forKey: .replyTo)
    }
}

struct TeamConsult: Codable, Identifiable, Equatable {
    var id: String
    var from: String
    var to: String
    var question: String
    var answer: String
    var fromName: String?
    var toName: String?
    var mode: String
    var replyTo: String?
    var error: String?

    private enum CodingKeys: String, CodingKey {
        case id, from, to, question, answer, fromName = "from_name", toName = "to_name", mode, replyTo = "reply_to", error
    }

    init(id: String = UUID().uuidString, from: String, to: String, question: String, answer: String,
         fromName: String? = nil, toName: String? = nil, mode: String = "consult", replyTo: String? = nil,
         error: String? = nil) {
        self.id = id
        self.from = from; self.to = to; self.question = question; self.answer = answer
        self.fromName = fromName; self.toName = toName
        self.mode = mode; self.replyTo = replyTo; self.error = error
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(String.self, forKey: .id) ?? UUID().uuidString
        from = try c.decode(String.self, forKey: .from)
        to = try c.decode(String.self, forKey: .to)
        question = try c.decode(String.self, forKey: .question)
        answer = try c.decodeIfPresent(String.self, forKey: .answer) ?? ""
        fromName = try c.decodeIfPresent(String.self, forKey: .fromName)
        toName = try c.decodeIfPresent(String.self, forKey: .toName)
        mode = try c.decodeIfPresent(String.self, forKey: .mode) ?? "consult"
        replyTo = try c.decodeIfPresent(String.self, forKey: .replyTo)
        error = try c.decodeIfPresent(String.self, forKey: .error)
    }
}

struct Turn: Codable, Identifiable {
    var id = UUID()
    var question: String
    var answer = ""
    // Correlates a missing-input question with the immediately following
    // composer reply. Opaque hashes only, never an approval or server config.
    var lookupContext: String?
    var steps = [ToolStep]()
    var state: TurnState = .working
    var replies: [GroupReply]?
    var startedAt: Date?
    var finishedAt: Date?
    var usage: ModelUsage?
    var remoteRequestID: UUID?
    var postedTo: UUID?
    var postedMessageID: UUID?
    // An in-app member post has one speaker and no originating public user message.
    var isMemberPost: Bool?
    var quote: GroupQuote?
    var cloudLabel: String?
    var notes: [GroupNote]?
    var ownerID: String?
    var memberUsage: [String:ModelUsage]?
    var attachedFiles: [String]?
    var plan: [WorkPlanStep]?
    var planNote: String?
    var blackboard: TeamBlackboard?
    var workflow: WorkflowGraph?
    var sopSteps: [SOPStep]?
    var workflowSourceID: UUID?
    var workflowInputs: [String]?
    var workflowPeers: [String]?
    var checkpoint: TurnCheckpoint?
    var checkpointGitWorkspace: GitWorkspace?
    var deliveryReport: DeliveryReport?
    var arena: ArenaBattle?
    var missionDismissed: Bool?
    var reviewCommit: String?
    var sourceFiles: [ComposerAttachment]?
    var materials: [MaterialInfo]?
    var outputRoot: String?
    var goal: DeliveryGoal?
    var revisedFiles: [CheckpointFile]?
    var resultInfo: String?
    var materialProgress: String?
    var routineID: UUID?
    var routineOffline: Bool?
    var consultations: [SquadConsultation]?
    // Set even before the first event, so an interrupted submission stays out
    // of ordinary session search and future prompts.
    var isDirectLetter: Bool?
    var teamBoard: [TeamTaskSnapshot]?
    var teamMessages: [TeamMessage]?
    var teamConsults: [TeamConsult]?
    var teamPhase: String?
    var questionWithQuote: String {
        guard let quote else { return question }
        return "回复 \(quote.name) · \(quote.preview.prefix(160))\n" + question
    }
}

enum ChatKind: String, CaseIterable {
    case direct = "私聊"
    case group = "群聊"
}

struct ComposerAttachment: Codable, Identifiable, Equatable {
    var id = UUID()
    var path: String
    var userSelected: Bool = true
    var offset: Int?
    var expectedDigest: String?
    var reviewOnly: Bool?
    var isDirectory: Bool?
    var expandFoldersForTable: Bool?
    var fileName: String { (path as NSString).lastPathComponent }
    func isInside(workspace: String) -> Bool {
        let ws = URL(fileURLWithPath: workspace).standardizedFileURL.path
        let file = URL(fileURLWithPath: path).standardizedFileURL.path
        return file == ws || file.hasPrefix(ws.hasSuffix("/") ? ws : ws + "/")
    }
    func displayLabel(workspace: String) -> String {
        let ws = URL(fileURLWithPath: workspace).standardizedFileURL.path
        let file = URL(fileURLWithPath: path).standardizedFileURL.path
        let prefix = ws.hasSuffix("/") ? ws : ws + "/"
        if file.hasPrefix(prefix) {
            return String(file.dropFirst(prefix.count))
        }
        return fileName
    }
}

struct DirectContact: Codable {
    var groupID: UUID?
    var groupTitle: String
    var member: GroupMember
    var archived: Bool?
    var sourceLocalOnly: Bool?
    var archiveLabel: String? {
        guard archived == true else { return nil }
        return member.agentID == nil ? "成员已移出名单" : "Agent 已删除"
    }
}

struct Chat: Codable, Identifiable {
    var id = UUID()
    var createdAt: Date? = Date()
    var workspace: String
    var gitWorkspace: GitWorkspace?
    var gitReviewDraft: GitReviewDraft?
    var gitReviewQueue: [GitReviewDraft]?
    var projectDirectory: String { gitWorkspace?.repository ?? workspace }
    var turns = [Turn]()
    var draft = ""
    var group: GroupDefinition?
    var contact: DirectContact?
    var archivedAssistant: Bool?
    var draftReplyID: UUID?
    var pinnedReplyID: UUID?
    var parkedDraft: GroupDraft?
    var notebook: Notebook?
    var customTitle: String?
    var isPinned: Bool?
    var draftAttachments: [ComposerAttachment]?
    var draftGoal: DeliveryGoal?
    var draftBlueprintID: UUID?
    var routines: [DesktopRoutine]?
    var verificationGate: VerificationGateConfig?
    var arenaParentID: UUID?
    var arenaRetired: Bool?
    var privateSession: Bool?
    var directLocalOnly: Bool?
    var modelOverride: ConversationModel?
    var memberModels: [String: ConversationModel]?
    var contextCompaction: ContextCompaction?
    var isArenaController: Bool { turns.first?.arena != nil }
    var draftQuote: GroupQuote? {
        guard let id = draftReplyID, let group else { return nil }
        for turn in turns.reversed() {
            if let reply = turn.replies?.first(where: { $0.id == id }),
               let member = group.members.first(where: { $0.id == reply.member.id }) {
                return GroupQuote(replyID: id, memberID: member.id, name: member.name, text: String(reply.text.prefix(1200)))
            }
            if let message = turn.teamMessages?.first(where: { $0.quoteID == id }),
               let author = group.members.first(where: { $0.id == message.from }) {
                return GroupQuote(replyID: id, memberID: author.id, name: author.name, text: String(message.text.prefix(1200)))
            }
        }
        return nil
    }
    var kind: ChatKind { group == nil ? .direct : .group }
    var isArchivedDirect: Bool { isArenaController || arenaRetired == true || archivedAssistant == true || contact?.archived == true }
    var sendingUnavailableReason: String? {
        if isArenaController { return "请在选手对话中继续任务。" }
        if arenaRetired == true { return "工作树已清理，保留对话和验收记录。" }
        if archivedAssistant == true { return "本地助手已删除，原私聊记录和草稿保留在这里。" }
        if let contact, contact.archived == true {
            return contact.member.agentID == nil ? "这位成员已移出成员列表，原私聊记录保留在这里。" : "这位 Agent 已删除，原私聊记录保留在这里。"
        }
        if let group, group.members.count < 2 { return "群聊至少需要两位成员，添加成员后可继续对话。" }
        return nil
    }
    var recipient: String { group?.title ?? contact?.member.name ?? "本地助手" }
    var agentMemoryKey: String { contact?.remoteID ?? "assistant" }
    var firstQuestionTopic: String {
        turns.first?.question.split(whereSeparator: \.isWhitespace).joined(separator: " ") ?? ""
    }
    var memberContacts: [DirectContact] {
        guard let group = group?.distinctPortraits else { return [] }
        return group.members.map {
            DirectContact(groupID: id, groupTitle: group.title, member: $0,
                          sourceLocalOnly: $0.agentID == nil && localOnly ? true : nil)
        }
    }
    var explicitTitle: String? {
        guard let text = customTitle?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return nil }
        return text
    }
    var title: String {
        if let explicitTitle { return explicitTitle }
        if let group { return group.title }
        if let contact { return contact.member.name }
        return firstQuestionTopic.isEmpty ? "新的私聊" : String(firstQuestionTopic.prefix(48))
    }
}

struct Archive: Codable {
    var commandPolicy: CommandPolicyMode?
    var version = 1
    var selected: UUID
    var chats: [Chat]
    var assistantSettings: AgentSettings?
    var templates: [TeamTemplate]?
    var projects: [String:[TeamEntry]]?
    var agentMemories: [String:[TeamEntry]]?
    var personalAgents: [PersonalAgent]?
    var defaultAgentRemoved: Bool?
    var blueprints: [SOPBlueprint]?
    var missions: [MissionCard]?
}

struct GroupPost {
    let groupID: UUID
    let title: String
    let member: GroupMember
    let text: String
    var inviteReplies = false
    var preview: String { "发送到「\(title)」 · \(member.name)\n\(text)" + (inviteReplies ? "\n" + GroupDefinition.replyNotice : "") }
}
struct Approval {
    let id: String
    var chatID: UUID? = nil
    let command: String
    let speaker: String
    let question: String
    let isMCP: Bool
    var commandPrefix: [String]? = nil
    var prefixDisplay: String? { commandPrefix.map(CommandRules.display) }
    var isMacUI = false
    var webRequest: WebAction?
    var macRequest: MacUIRequest?
    var macMember: String?
    var post: GroupPost?
    var groupAction: ChatGroupPlan? = nil
    var action: String { webRequest != nil ? "请求使用独立网页" : groupAction != nil ? "请求操作群聊" : post != nil ? "请求在群里发言" : isMacUI ? "请求操作 Mac 应用" : isMCP ? "请求调用 MCP 工具" : "请求运行终端命令" }
    var icon: String { webRequest != nil ? "globe" : groupAction != nil || post != nil ? "bubble.left.and.bubble.right" : isMacUI ? "macwindow" : isMCP ? "network" : "terminal" }
    var allowTitle: String { macRequest?.observes == true ? "允许本轮读取" : groupAction?.button ?? (post != nil ? "确认发送" : "允许一次") }
}
struct ChatRun {
    let chatID: UUID
    let worker: Engine
    var turnID: UUID?
    var arenaSession: ArenaSession?
    var stopping = false
    var pendingPost: GroupReply?
    var deniedRequest = false
    var reactingTo: UUID?
    var approval: Approval?
    var directUserRead = false
    var live = LiveGroup()
    // Keep the request's provider stable for later web/Mac consent prompts
    // even if the global default changes in another window while it runs.
    var modelDefaults: AgentSettings?
    var replyModels = [String: ReplyModel]()
    var speaking: String?
    var activeTool: String?
    var webReaders = [String:BackgroundWeb]()
    var webTask: Task<Void,Never>?
    var pauseReason: String?
    var macOperation: MacInvocation?
    var macEditGrants = Set<MacEditGrant>()
    var macReadGrants = Set<MacEditGrant>()
}
struct MacEditGrant: Hashable {
    let app: String
    let member: String?
}

// A cancelled queued action still owes the worker one decision. Cancelling a
// BlockOperation before it starts would skip both the action and that receipt.
final class MacInvocation: @unchecked Sendable {
    let grant: MacEditGrant
    private let lock = NSLock()
    private var cancelled = false
    init(_ grant:MacEditGrant) { self.grant = grant }
    var isCancelled:Bool { lock.withLock { cancelled } }
    func cancel() { lock.withLock { cancelled = true } }
}
enum Connection { case checking, ready, offline }

@MainActor final class Workspace: ObservableObject {
    @Published private(set) var chats: [Chat] { didSet { cachedSessions = nil } }
    @Published private(set) var selected: UUID
    @Published private(set) var connection = Connection.checking
    @Published private(set) var modelName = ""
    @Published private(set) var models = [String]()
    @Published private(set) var detectedLocalEndpoint = ""
    @Published private(set) var detectedEngineLabel = ""
    @Published var localEndpoint: String = UserDefaults.standard.string(forKey: "localModelEndpoint") ?? "" {
        didSet { UserDefaults.standard.set(localEndpoint, forKey: "localModelEndpoint") }
    }
    @Published private(set) var assistantSettings: AgentSettings?
    @Published private(set) var personalAgents = [PersonalAgent]()
    @Published private(set) var defaultAgentRemoved = false
    var privateRecipients: [PrivateRecipient] {
        PrivateRecipient.quickDirectory(chats: chats, current: chat, agents: personalAgents, includeAssistant: !defaultAgentRemoved,
                                        sessions: directSessions)
    }
    let handoff = MacHandoff()
    let routineRunner = RoutineRunner()
    @Published var routineEditor: RoutineEditorRequest?
    @Published var intake: Intake?
    @Published var pendingIntakes = [Intake]()
    var intakeSources = [UUID: SelectedRange]()
    @Published var replaceTargets = [UUID: SelectedRange]()
    @Published var materialDrafts = [UUID: MaterialDraft]()
    @Published var materialNotices = [UUID: String]()
    @Published var featureTurnID: UUID?
    @Published var featureMaterialID: Int?
    @Published var agentSelection: PrivateRecipient.ID?
    @Published var mcpSelection: String?
    @Published var agentForm: AgentFormRequest?
    @Published var agentDrafts = [PrivateRecipient.ID: AgentSettings]()

    @Published private(set) var connectionError = ""
    // Opaque entity references belong to one live conversation only. Never encode them in Archive.
    private var volatileScopes = [UUID:(turn:UUID, payload:String)]()
    // Only an explicitly provisioned, fingerprinted route can run a direct
    // read. The user may require individual confirmation for this session.
    @Published private var confirmEachRead = Set<UUID>()
    func supportsDirectRead(_ chat: Chat) -> Bool {
        if chat.group == nil, let owner = privateRoutes[chat.projectKey]?.executorID,
           owner != chat.contact?.member.agentID { return false }
        guard chat.memoryOnly, (chat.group == nil || chat.group?.workspaceTools == true),
              let pin = privateRoutes[chat.projectKey]?.directReadPin else { return false }
        return pin.count == 64 && pin.allSatisfy(\.isHexDigit)
    }
    func directReadEnabled(_ chat: Chat) -> Bool {
        supportsDirectRead(chat) && !confirmEachRead.contains(chat.id)
    }
    func toggleDirectRead(_ chat: Chat) {
        guard !isRunning(chat.id), supportsDirectRead(chat) else { return }
        if !confirmEachRead.insert(chat.id).inserted { confirmEachRead.remove(chat.id) }
    }
    private struct PrivateRoute: Decodable {
        var server: String?
        var reasoningModel: String?
        var executorID: UUID?
        var directReadPin: String?
    }
    private lazy var privateRoutes: [String:PrivateRoute] = {
        let file = archiveURL.deletingLastPathComponent().appendingPathComponent("private-mcp-routes.json")
        guard let info = try? FileManager.default.attributesOfItem(atPath:file.path),
              info[.type] as? FileAttributeType == .typeRegular,
              let mode = info[.posixPermissions] as? NSNumber, mode.intValue & 0o077 == 0,
              let raw = try? Data(contentsOf:file),
              let entries = try? JSONDecoder().decode([String:PrivateRoute].self,from:raw) else { return [:] }
        return entries.filter { VolatileWorkspaces.paths.contains($0.key) }
    }()
    // Agent identity comes from the desktop registry, never a name or a prompt.
    private func boundRoot(_ members: [GroupMember]) -> String? {
        let ids = Set(members.compactMap(\.agentID))
        let roots = privateRoutes.filter { item in item.value.executorID.map(ids.contains) == true }
        return roots.count == 1 ? roots.first?.key : nil
    }

    func mcpWorkspace(_ server: String, for recipient: PrivateRecipient) -> String? {
        let matches = privateRoutes.filter { $0.value.server == server }
        guard matches.count == 1, let path = matches.first?.key else { return nil }
        if let member = recipient.contact?.member, let existing = boundRoot([member]),
           Chat.canonicalDirectory(existing) != Chat.canonicalDirectory(path) { return nil }
        return path
    }

    func openProtectedMCP(_ server: String, agent: PrivateRecipient) {
        guard let path = mcpWorkspace(server,for:agent), VolatileWorkspaces.paths.contains(path) else { return }
        studioSection = .chat
        openPrivateChat(workspace:path, contact:agent.contact)
        bringChatWindowForward?()
    }
    // Existing history may be retained exactly as loaded. Never copy new turns,
    // drafts or mutations to earlier messages into the saved prefix.
    private var retainedHistory = [UUID:[Turn]]()
    // Retained turns are for explicit history browsing. They are neither a
    // live task nor a source of follow-up requests in a new private session.
    func currentSession(_ item: Chat) -> Chat {
        guard item.memoryOnly, let old = retainedHistory[item.id], !old.isEmpty else { return item }
        let priorIDs = Set(old.map(\.id))
        var live = item
        live.turns.removeAll { priorIDs.contains($0.id) }
        return live
    }

    private func bindPrivateAgent(_ source: Chat, existing: Chat? = nil) -> Chat {
        let members = source.group?.members ?? source.contact.map { [$0.member] } ?? []
        guard let path = boundRoot(members) else { return source }
        var item = source
        if let existing, !existing.memoryOnly, !existing.turns.isEmpty {
            retainedHistory[item.id] = existing.turns
        }
        item.workspace = path
        item.privateSession = true
        if item.group != nil && item.group?.workspaceTools == nil {
            item.group?.workspaceTools = true
        }
        return item
    }
    private func storageProjection(_ item: Chat) -> Chat {
        var projected = item.forStorage
        if item.memoryOnly, let retained = retainedHistory[item.id] {
            let ids = Set(item.turns.map(\.id))
            projected.turns = retained.filter { ids.contains($0.id) }
        }
        return projected
    }
    func fixedReasoningModel(for item: Chat) -> String? {
        item.memoryOnly ? privateRoutes[item.projectKey]?.reasoningModel : nil
    }
    private var volatileModel: String? { fixedReasoningModel(for: activeChat ?? chat) }
    @Published private(set) var runs = [UUID: ChatRun]() { didSet { cachedSessions = nil } }
    private var cachedSessions: DirectSessions?
    var directSessions: DirectSessions {
        if let cachedSessions { return cachedSessions }
        let sessions = DirectSessions(chats: chats, runningIDs: Set(runs.keys))
        cachedSessions = sessions
        return sessions
    }
    @Published private(set) var storageError = ""
    @Published var monitorSection = "会话"
    @Published var missions = [MissionCard]()
    @Published var deskColumns = DeskColumns()
    @Published var deskQueues = [UUID: DeskQueue]()
    @Published private(set) var dispatchingMissions = Set<UUID>()
    @Published var missionNotice = ""
    @Published var missionDestination: MissionDestination?
    let missionDragSession = UUID()

    func showMissionControl() {
        monitorSection = "看板"
        studioSection = .monitor
    }
    func showMacControl() {
        monitorSection = "电脑控制"
        studioSection = .monitor
    }
    @Published var studioSection: StudioSection = .chat {
        didSet {
            // Seed the panes before the first SwiftUI layout pass. On macOS a
            // change during onAppear can precede the GeometryReader subscription.
            if studioSection == .orchestration { reconcileDesk() }
        }
    }
    @Published var inspectorSnap: InspectorSnap = .collapsed
    @Published var inspectorRequest = TeamPanelRequest(tab: .memory)
    @Published var renameCandidate: UUID?
    @Published var deleteCandidate: UUID?
    @Published var groupEditor: GroupEditorRequest?
    @Published var privatePickerBehavior: DirectOpenBehavior?
    var choosingPrivateRecipient: Bool { privatePickerBehavior != nil }
    @Published var choosingGitWorkspace = false
    private(set) var creatingArena = false
    @Published private(set) var arenaWrites = Set<UUID>()
    private(set) var gitWorkspacePreselectedRecipient: PrivateRecipient.ID?
    @Published private(set) var creatingGitWorkspace = false
    @Published var teamPanel: TeamPanelRequest?
    @Published private(set) var templates = [TeamTemplate]()
    @Published private(set) var blueprints = [SOPBlueprint]()
    @Published var workflowChatID: UUID?
    @Published var workflowTurnID: UUID?
    @Published private(set) var projects = [String:[TeamEntry]]()
    @Published private(set) var agentMemories = [String:[TeamEntry]]()
    var projectEntries: [TeamEntry] { projects[chat.projectKey] ?? [] }

    func isRunning(_ id: UUID) -> Bool { runs[id] != nil }
    func isStopping(_ id: UUID) -> Bool { runs[id]?.stopping == true }
    func approval(for id: UUID) -> Approval? { runs[id]?.approval }
    func liveState(for id: UUID) -> LiveGroup { runs[id]?.live ?? LiveGroup() }
    func speakingMember(for id: UUID) -> String? { runs[id]?.speaking }

    var runningChats: [Chat] {
        let active = chats.filter { runs[$0.id] != nil }
        return active.sorted { a, b in
            let aPending = runs[a.id]?.approval != nil
            let bPending = runs[b.id]?.approval != nil
            if aPending != bPending { return aPending }
            if a.id == selected { return true }
            if b.id == selected { return false }
            return (a.turns.last?.startedAt ?? .distantPast) > (b.turns.last?.startedAt ?? .distantPast)
        }
    }
    var pendingApprovals: [(chat: Chat, approval: Approval)] {
        runningChats.compactMap { item in
            guard let app = runs[item.id]?.approval else { return nil }
            return (item, app)
        }
    }
    var backgroundApprovals: [(chat: Chat, approval: Approval)] {
        pendingApprovals.filter { $0.chat.id != selected }
    }
    var running: UUID? { runs[selected] != nil ? selected : runningChats.first?.id }
    var stopping: Bool { runs[selected]?.stopping ?? (running.flatMap { runs[$0]?.stopping } ?? false) }
    var approval: Approval? { runs[selected]?.approval ?? pendingApprovals.first?.approval }
    var live: LiveGroup { runs[selected]?.live ?? (running.flatMap { runs[$0]?.live } ?? LiveGroup()) }
    var speaking: String? { runs[selected]?.speaking ?? running.flatMap { runs[$0]?.speaking } }
    var activeTool: String? { runs[selected]?.activeTool ?? running.flatMap { runs[$0]?.activeTool } }

    func openInspector(tab: TeamTab, entry: TeamEntry? = nil, memoryScope: MemoryScope = .conversation) {
        studioSection = .chat
        inspectorRequest = TeamPanelRequest(tab: tab, entry: entry, memoryScope: memoryScope)
        if inspectorSnap == .collapsed {
            inspectorSnap = .compact
        }
    }

    func changeBook(_ book: Notebook, for id: UUID) {
        guard let i = chats.firstIndex(where: { $0.id == id }) else { return }
        chats[i].notebook = book
        save()
    }
    func changeProjectEntries(_ entries: [TeamEntry]) {
        guard !chat.memoryOnly else { return }
        projects[chat.projectKey] = entries.isEmpty ? nil : entries
        save()
    }
    func agentMemoryEntries(for chat: Chat) -> [TeamEntry] {
        chat.kind == .direct ? agentMemories[chat.agentMemoryKey] ?? [] : []
    }
    func saveAgentMemory(_ entry: TeamEntry, for chat: Chat) {
        guard !chat.memoryOnly, chat.kind == .direct, entry.kind == .memory,
              !entry.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        var entries = agentMemoryEntries(for: chat)
        if let index = entries.firstIndex(where: { $0.id == entry.id }) { entries[index] = entry }
        else { entries.insert(entry, at: 0) }
        agentMemories[chat.agentMemoryKey] = entries
        save()
    }
    func deleteAgentMemory(_ id: UUID, for chat: Chat) {
        guard chat.kind == .direct else { return }
        let entries = agentMemoryEntries(for: chat).filter { $0.id != id }
        agentMemories[chat.agentMemoryKey] = entries.isEmpty ? nil : entries
        save()
    }
    func runningGroupContact(_ groupID: UUID) -> Bool {
        chats.contains { $0.contact?.groupID == groupID && $0.contact?.member.agentID == nil && isRunning($0.id) }
    }
    func changeRules(_ rules: TeamRules) {
        guard chat.group != nil, !busyHere,
              chat.localOnly == rules.localOnly || !runningGroupContact(selected) else { return }
        chats[index].group?.rules = rules
        for i in chats.indices where chats[i].contact?.groupID == selected && chats[i].contact?.member.agentID == nil {
            chats[i].contact?.sourceLocalOnly = rules.localOnly ? true : nil
        }
        save()
    }
    func setDirectLocalOnly(_ enabled: Bool) {
        guard writable, chat.kind == .direct, !chat.isArchivedDirect, !busyHere,
              chat.contact?.sourceLocalOnly != true else { return }
        let old = chat.directLocalOnly
        chats[index].directLocalOnly = enabled ? true : nil
        save()
        if !storageError.isEmpty { chats[index].directLocalOnly = old }
    }
    @discardableResult
    func chooseConversationModel(_ choice: ConversationModel?, in id: UUID, memberID: String? = nil) -> String? {
        guard selected == id, !chat.isArchivedDirect, groupEditor == nil else { return "会话已切换或正在编辑，请重新选择。" }
        guard !isRunning(id) else { return "本轮结束后可以切换模型。" }
        guard writable else { return storageError }
        guard !chat.memoryOnly else { return "临时会话使用工作区指定的模型。" }
        if let choice {
            guard choice.valid, memberID != nil || choice.source != .inherit else { return "请选择可用的模型。" }
            if chat.localOnly && choice.source.cloud { return "当前会话仅允许本机模型。" }
        }
        let old = chat
        var updated = old
        if let memberID {
            guard old.group?.members.contains(where: { $0.id == memberID }) == true else { return "成员已移除。" }
            var changes = old.memberModels ?? [:]
            changes[memberID] = choice
            updated.memberModels = changes.isEmpty ? nil : changes
        } else {
            updated.modelOverride = choice
        }
        guard updated.memberModels != old.memberModels || updated.modelOverride != old.modelOverride else { return nil }
        chats[index] = updated
        save()
        if !storageError.isEmpty { chats[index] = old; return storageError }
        materialDrafts[id]?.confirmedCloud = ""
        return nil
    }

    func storeTemplate(_ item: TeamTemplate) {
        templates.removeAll { $0.id == item.id }
        templates.insert(item, at: 0)
        save()
    }
    func deleteTemplate(_ id: UUID) {
        templates.removeAll { $0.id == id }
        save()
    }
    @Published var hudMode = HUDMode.saved {
        didSet { UserDefaults.standard.set(hudMode.rawValue, forKey: "activityHUDMode") }
    }
    @Published var hudPlacement = HUDPlacement.saved {
        didSet { UserDefaults.standard.set(hudPlacement.rawValue, forKey: "activityHUDPlacement") }
    }
    var bringChatWindowForward: (() -> Void)?
    let remote: RemoteHub
    let providers = ProviderUsageStore()

    private var probe: Engine?
    @Published var commandPolicy: CommandPolicyMode = .smart {
        didSet { if commandPolicy != oldValue { save() } }
    }
    func setCommandPolicy(_ mode: CommandPolicyMode) {
        commandPolicy = mode
    }
    @Published private(set) var commandRulesRevision = 0
    private var commandRules: CommandRules { CommandRules(directory: archiveURL.deletingLastPathComponent()) }
    @Published private(set) var commandRulesError: String?

    func trustedPrefixes(for workspace: String) -> [[String]] {
        do {
            let rows = try commandRules.entries(in: workspace)
            if commandRulesError != nil { commandRulesError = nil }
            return rows
        } catch {
            commandRulesError = "读取命令前缀失败：" + error.localizedDescription
            return []
        }
    }

    private func changePrefixes(_ change: CommandRules.Change, in workspace: String) {
        do {
            try commandRules.change(change, in: workspace)
            commandRulesError = nil
            commandRulesRevision += 1
        } catch {
            commandRulesError = "保存命令前缀失败：" + error.localizedDescription
        }
    }

    func addTrustedPrefix(_ prefix: [String], for workspace: String) {
        changePrefixes(.add(prefix), in: workspace)
    }

    func removeTrustedPrefix(_ prefix: [String], for workspace: String) {
        changePrefixes(.remove(prefix), in: workspace)
    }

    func clearTrustedPrefixes(for workspace: String) {
        changePrefixes(.clear, in: workspace)
    }

    private let archiveURL: URL
    let gitService: GitService
    private let engineScript: URL?
    @Published private(set) var gitWrites = Set<String>()
    @Published private(set) var restoringCheckpoints = [UUID: String]()
    private let worktreeStorage: String
    private var writable = true
    private var draftSave: DispatchWorkItem?

    init(supportDirectory: URL? = nil, gitService: GitService = GitService(), engineScript: URL? = Engine.bundledScript,
         initialLocalEndpoint: String? = nil) {
        remote = RemoteHub(supportDirectory: supportDirectory)
        if let initialLocalEndpoint { _localEndpoint = Published(initialValue: initialLocalEndpoint) }
        let fm = FileManager.default
        let override = ProcessInfo.processInfo.environment["LOCAL_AGENT_SUPPORT_DIR"]
            .flatMap { $0.isEmpty ? nil : URL(fileURLWithPath: $0, isDirectory: true) }
        let support = supportDirectory ?? override ?? fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent(Bundle.main.bundleIdentifier ?? "local.mac.LocalAgentDesktop", isDirectory: true)
        archiveURL = support.appendingPathComponent("conversations.json")
        self.gitService = gitService
        self.engineScript = engineScript
        worktreeStorage = support.appendingPathComponent("GitWorktrees", isDirectory: true).path
        let source = Bundle.main.url(forResource: "DefaultWorkspace", withExtension: "txt")
            .flatMap { try? String(contentsOf: $0, encoding: .utf8) }?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let initial = Chat(workspace: fm.fileExists(atPath: source) ? source : fm.urls(for: .documentDirectory, in: .userDomainMask)[0].path, group: .standard)
        chats = [initial]
        selected = initial.id
        do {
            try fm.createDirectory(at: support, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            if fm.fileExists(atPath: archiveURL.path) {
                let saved = try PortraitArchive.decode(Data(contentsOf: archiveURL))
                guard saved.version == 1, !saved.chats.isEmpty,
                      Set(saved.chats.map(\.id)).count == saved.chats.count else { throw CocoaError(.fileReadCorruptFile) }
                _commandPolicy = Published(initialValue: saved.commandPolicy ?? .smart)
                chats = saved.chats
                assistantSettings = saved.assistantSettings
                personalAgents = saved.personalAgents ?? []
                defaultAgentRemoved = saved.defaultAgentRemoved ?? false
                templates = saved.templates ?? []
                blueprints = saved.blueprints ?? []
                missions = saved.missions ?? []
                projects = saved.projects ?? [:]
                agentMemories = saved.agentMemories ?? [:]
                selected = chats.contains { $0.id == saved.selected } ? saved.selected : chats[0].id
                // Never restart a tool merely because the previous app stopped mid-turn.
                var recovered = false
                for i in chats.indices {
                    let old = chats[i]
                    let item = bindPrivateAgent(old, existing:old)
                    if item.memoryOnly && old.privateSession == true && !old.turns.isEmpty {
                        retainedHistory[old.id] = old.turns
                    }
                    if old.workspace != item.workspace || old.privateSession != item.privateSession ||
                       old.group?.workspaceTools != item.group?.workspaceTools {
                        chats[i] = item
                        recovered = true
                    }
                }
                let localGroups = Set(chats.filter { $0.group?.rules?.localOnly == true }.map(\.id))
                // Branch chats were historically prepended with their parent's checkout.
                var ownedPaths = Set<String>()
                for i in chats.indices.reversed() {
                    if let contact = chats[i].contact, contact.member.agentID == nil,
                       let source = contact.groupID, localGroups.contains(source), contact.sourceLocalOnly != true {
                        chats[i].contact?.sourceLocalOnly = true
                        recovered = true
                    }
                    if defaultAgentRemoved, chats[i].group == nil, chats[i].contact == nil, chats[i].archivedAssistant != true {
                        chats[i].archivedAssistant = true
                        recovered = true
                    }
                    if let link = chats[i].gitWorkspace, !ownedPaths.insert(URL(fileURLWithPath: link.path).resolvingSymlinksInPath().path).inserted {
                        chats[i].gitReviewDraft = chats[i].gitReviewDraft?.recordingOrigin(link)
                        chats[i].gitReviewQueue = chats[i].gitReviewQueue?.map { $0.recordingOrigin(link) }
                        chats[i].workspace = link.repository
                        chats[i].gitWorkspace = nil
                        recovered = true
                    }
                    if chats[i].gitReviewQueue == nil, let old = chats[i].gitReviewDraft,
                       !old.comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        chats[i].gitReviewQueue = [old]
                        chats[i].gitReviewDraft = nil
                        recovered = true
                    }
                    let priorMode = chats[i].group?.mode
                    chats[i].group?.adoptSmartDefault()
                    if priorMode != chats[i].group?.mode { recovered = true }
                    for j in chats[i].turns.indices {
                        if chats[i].turns[j].consultations != nil, chats[i].turns[j].stopConsultations() { recovered = true }
                        guard chats[i].turns[j].state == .working else { continue }
                        chats[i].turns[j].state = .stopped
                        chats[i].turns[j].answer = "上次运行已中断。可以查看执行记录后继续。"
                        chats[i].turns[j].finishWorkflow()
                        if var battle = chats[i].turns[j].arena {
                            for k in battle.contenders.indices where battle.contenders[k].state == .working {
                                battle.contenders[k].state = .stopped
                            }
                            battle.notice = "上次运行已中断，未自动重跑或合并。请检查各选手工作区。"
                            chats[i].turns[j].arena = battle
                        }
                        recovered = true
                    }
                }
                for i in chats.indices {
                    let group = chats[i].group, direct = chats[i].contact?.member
                    for j in chats[i].turns.indices where chats[i].turns[j].workflow == nil {
                        if let graph = chats[i].turns[j].inferredWorkflow(group: group, direct: direct) {
                            chats[i].turns[j].workflow = graph
                        }
                    }
                    guard var rules = chats[i].routines else { continue }
                    for k in rules.indices where rules[k].state == .running {
                        if let completed = chats[i].turns.last(where: { $0.id == rules[k].lastTurnID }),
                           completed.state == .complete, let date = completed.finishedAt {
                            rules[k].settle(completed, now: date)
                        } else { rules[k].recover() }
                        recovered = true
                    }
                    chats[i].routines = rules
                }
                if syncMissionStages() || recovered { save() }
            }
        } catch {
            writable = false
            storageError = "无法载入会话文件。为保留原记录，本次更改仅保存在窗口中。\(error.localizedDescription)"
        }
        remote.onRequest = { [weak self] method, path, body in
            self?.remoteRequest(method, path, body) ?? (503, ["error": "本地助手已退出"])
        }
    }

    private var index: Int { chats.firstIndex { $0.id == selected } ?? 0 }
    var chat: Chat { chats[index] }
    var busyHere: Bool { runs[selected] != nil }
    var liveHere: Bool {
        guard let run = runs[selected] else { return false }
        return chat.group != nil && chat.turns.last?.state == .working && !run.stopping && run.live.phase != "chatAction"
    }
    var needsMention: Bool {
        if chat.isCompressCommand { return false }
        if selectedBlueprint != nil || (liveHere && chat.turns.last?.sopSteps != nil) { return false }
        if liveHere && GroupCommand(chat.draft) != .steer { return false }
        guard let group = chat.group, group.mode == .mention else { return false }
        return chat.draftQuote == nil && !group.hasRecipient(chat.draft)
    }
    func quoteReply(_ reply: GroupReply?) {
        guard chat.group != nil else { return }
        chats[index].draftReplyID = reply?.id
        save()
    }
    func quoteMessage(_ message: TeamMessage, in turnID: UUID? = nil) {
        guard chat.group?.members.contains(where: { $0.id == message.from }) == true,
              let i = chat.turns.firstIndex(where: { (turnID == nil || $0.id == turnID) && $0.teamMessages?.contains(message) == true }),
              let j = chat.turns[i].teamMessages?.firstIndex(of: message) else { return }
        let id = message.quoteID ?? UUID()
        chats[index].turns[i].teamMessages?[j].quoteID = id
        chats[index].draftReplyID = id
        save()
    }
    private var effectiveSettings: AgentSettings {
        let active = activeChat ?? chat
        let member = active.group?.members.first { $0.id == speaking } ?? active.group?.members.first
        return effectiveProfile(for: active, member: member)
    }
    var effectiveModel: String {
        if let name = volatileModel { return "Codex · " + name }
        if let group = (activeChat ?? chat).group, speaking == nil {
            let labels = Set(group.members.map { member -> String in
                let s = effectiveProfile(for: activeChat ?? chat, member: member)
                return s.cloudLabel ?? (s.model.isEmpty ? modelName : s.model)
            })
            if labels.count > 1 { return "混合模型" }
        }
        let model = effectiveSettings.model
        return model.isEmpty ? modelName : model
    }
    func hasCloudMember(_ item: Chat) -> Bool {
        if item.localOnly { return false }
        let members = item.group?.members ?? item.contact.map { [$0.member] } ?? []
        if members.isEmpty { return effectiveProfile(for: item).source.cloud }
        return members.contains { effectiveProfile(for: item, member: $0).source.cloud }
    }
    func needsLocalEngine(_ item: Chat) -> Bool {
        if item.memoryOnly { return false }
        if item.localOnly { return true }
        let members = item.group?.members ?? item.contact.map { [$0.member] } ?? []
        if members.isEmpty { return !effectiveProfile(for: item).source.cloud }
        if let group = item.group, group.mode == .mention, item.draftBlueprintID == nil {
            let text = item.draft
            let everyone = text.contains("@全体") || text.contains("＠全体") || text.localizedCaseInsensitiveContains("@everyone")
            if !everyone {
                let targeted = group.members.filter { text.contains("@" + $0.name) || text.contains("＠" + $0.name) }
                if !targeted.isEmpty {
                    return targeted.contains { !effectiveProfile(for: item, member: $0).source.cloud }
                }
                if let quote = item.draftQuote, let target = group.members.first(where: { $0.id == quote.memberID }) {
                    return !effectiveProfile(for: item, member: target).source.cloud
                }
            }
        }
        return members.contains { !effectiveProfile(for: item, member: $0).source.cloud }
    }
    func hasOfflineLocalMember(_ item: Chat) -> Bool {
        connection == .offline && needsLocalEngine(item)
    }
    func canRun(_ item: Chat) -> Bool {
        item.sendingUnavailableReason == nil && !arenaReserved(item) && !gitWriteInProgress(in: item.workspace)
            && (connection == .ready || !needsLocalEngine(item))
    }

    func canRunReview(_ item: Chat) -> Bool {
        guard let group = item.group, group.mode == .mention, let executor = group.firstExecutor else { return canRun(item) }
        var target = item
        target.draft = "@" + executor.name
        target.draftReplyID = nil
        return canRun(target)
    }

    private func arenaReserved(_ item: Chat) -> Bool {
        guard let parent = item.arenaParentID else { return false }
        return runs[parent]?.arenaSession != nil || arenaWrites.contains(parent)
    }

    func gitWriteInProgress(in directory: String, startingContender: UUID? = nil) -> Bool {
        let racing = runs.values.contains { $0.arenaSession != nil }
        guard racing || !gitWrites.isEmpty || !restoringCheckpoints.isEmpty else { return false }
        let path = Chat.canonicalDirectory(directory)
        if racing && chats.contains(where: { owner in
            guard let link = owner.gitWorkspace, owner.id != startingContender, arenaReserved(owner) else { return false }
            return Self.overlap(path, link.path)
        }) { return true }
        return gitWrites.contains { Self.overlap(path, $0) } || restoringCheckpoints.values.contains { Self.overlap(path, $0) }
    }

    func canWriteCheckout(_ link: GitWorkspace) -> Bool {
        !gitWriteInProgress(in: link.path) &&
        !chats.contains { $0.gitWorkspace == link && arenaReserved($0) } &&
        !runningChats.contains {
            let path = URL(fileURLWithPath: $0.workspace).resolvingSymlinksInPath().path
            return Self.overlap(path, link.path)
        }
    }

    func setVerificationGate(_ config: VerificationGateConfig, for chatID: UUID) {
        guard let i = chats.firstIndex(where: { $0.id == chatID }), chats[i].verificationGate != config else { return }
        chats[i].verificationGate = config
        save()
    }

    private static func overlap(_ a: String, _ b: String) -> Bool {
        a == b || a == "/" || b == "/" || a.hasPrefix(b + "/") || b.hasPrefix(a + "/")
    }

    func canRestoreCheckpoint(chatID: UUID, turnID: UUID) -> Bool {
        guard writable, !isRunning(chatID),
              let owner = chats.first(where: { $0.id == chatID }), !arenaReserved(owner), owner.arenaRetired != true,
              let turn = owner.turns.first(where: { $0.id == turnID }), turn.state != .working,
              let checkpoint = turn.checkpoint, checkpoint.restoredAt == nil, !checkpoint.files.isEmpty else { return false }
        if runs.isEmpty && gitWrites.isEmpty && restoringCheckpoints.isEmpty { return true }
        let path = Chat.canonicalDirectory(turn.outputRoot ?? turn.checkpointGitWorkspace?.path ?? owner.workspace)
        return !gitWriteInProgress(in: path) && !runningChats.contains { Self.overlap(path, $0.projectKey) }
    }

    func recordRevision(turnID: UUID, file: CheckpointFile, chatID: UUID? = nil) {
        guard let i = chats.firstIndex(where: { $0.id == (chatID ?? selected) }),
              let j = chats[i].turns.firstIndex(where: { $0.id == turnID }) else { return }
        let saved = chats[i].turns[j].revisedFiles ?? []
        chats[i].turns[j].revisedFiles = saved + [file]
        save()
    }

    func restoreCheckpoint(chatID: UUID, turnID: UUID, file: String? = nil, confirmation: String? = nil) async throws {
        guard selected == chatID, canRestoreCheckpoint(chatID: chatID, turnID: turnID),
              let turn = chat.turns.first(where: { $0.id == turnID }), let checkpoint = turn.checkpoint else {
            throw CheckpointIssue("工作目录正在使用，或检查点状态已变化。请回到原会话核对。")
        }
        let link = turn.checkpointGitWorkspace ?? chat.gitWorkspace
        let path = turn.outputRoot ?? link?.path ?? chat.workspace
        let pending = checkpoint.files.map(\.path).filter { !(checkpoint.restoredPaths ?? []).contains($0) }
        let requested = file.map { [$0] } ?? pending
        guard !requested.isEmpty, Set(requested).isSubset(of: Set(pending)) else { throw CheckpointIssue("此文件已撤回或不在本轮。") }
        var confirmations = [String:String]()
        if let file, let confirmation { confirmations[file] = confirmation }
        restoringCheckpoints[chatID] = Chat.canonicalDirectory(path)
        defer { restoringCheckpoints.removeValue(forKey: chatID) }
        let engine = Engine(script: engineScript, supportDirectory: archiveURL.deletingLastPathComponent())
        try await engine.restore(checkpoint, workspace: path, link: link, selected: requested, confirmations: confirmations)
        guard let i = chats.firstIndex(where: { $0.id == chatID }),
              let j = chats[i].turns.firstIndex(where: { $0.id == turnID && $0.checkpoint?.id == checkpoint.id }) else {
            throw CheckpointIssue("文件已恢复，但原会话不再可用。")
        }
        chats[i].turns[j].checkpoint?.restoredPaths = (checkpoint.restoredPaths ?? []) + requested
        if requested.count == pending.count { chats[i].turns[j].checkpoint?.restoredAt = Date() }
        save()
        if !storageError.isEmpty { throw CheckpointIssue("文件已恢复。" + storageError) }
    }
    var modelStatus: String {
        if volatileModel != nil { return "临时会话 · 脱敏推理" }
        if (activeChat ?? chat).localOnly && connection == .ready { return "仅本机协作" }
        if let group = (activeChat ?? chat).group, speaking == nil, !(activeChat ?? chat).localOnly {
            let sources = Set(group.members.map { effectiveProfile(for: activeChat ?? chat, member: $0).source })
            if let cloud = sources.first(where: { $0.cloud }) {
                return sources.count > 1 ? (connection == .offline ? "部分成员需本机服务" : "群内含云端模型") : cloud.label
            }
        }
        if effectiveSettings.source.cloud { return effectiveSettings.source.label }
        switch connection {
        case .ready: return detectedEngineLabel.isEmpty ? "本机已连接" : detectedEngineLabel
        case .checking: return "正在连接"
        case .offline: return "本机模型离线"
        }
    }
    var shortModel: String {
        var name = effectiveModel.components(separatedBy: "/").last ?? effectiveModel
        if let suffix = name.range(of: "-Abliterated-Sushi-", options: .caseInsensitive) { name = String(name[..<suffix.lowerBound]) }
        return name
    }

    func save() {
        draftSave?.cancel()
        guard writable else { return }
        syncMissionStages()
        do {
            let data = try PortraitArchive.encode(Archive(commandPolicy: commandPolicy, selected: selected, chats: chats.map(storageProjection), assistantSettings: assistantSettings,
                                                               templates: templates.isEmpty ? nil : templates, projects: projects.isEmpty ? nil : projects,
                                                               agentMemories: agentMemories.isEmpty ? nil : agentMemories,
                                                               personalAgents: personalAgents.isEmpty ? nil : personalAgents,
                                                               defaultAgentRemoved: defaultAgentRemoved ? true : nil,
                                                               blueprints: blueprints.isEmpty ? nil : blueprints,
                                                               missions: missions.isEmpty ? nil : missions))
            // Set permissions before the atomic replacement. A failed save must leave the old archive intact.
            let staged = archiveURL.deletingLastPathComponent().appendingPathComponent(".conversations-\(UUID().uuidString)")
            defer { try? FileManager.default.removeItem(at: staged) }
            try data.write(to: staged, options: .withoutOverwriting)
            try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: staged.path)
            guard rename(staged.path, archiveURL.path) == 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
            storageError = ""
        } catch {
            storageError = "会话保存失败。\(error.localizedDescription)"
        }
    }

    func updateDraft(_ text: String, in id: UUID? = nil) {
        guard let i = chats.firstIndex(where: { $0.id == (id ?? selected) }), chats[i].draft != text else { return }
        chats[i].draft = text
        scheduleDraftSave()
    }

    private func scheduleDraftSave() {
        draftSave?.cancel()
        let item = DispatchWorkItem { [weak self] in self?.save() }
        draftSave = item
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35, execute: item)
    }


    func select(_ id: UUID) {
        guard chats.contains(where: { $0.id == id }) else { return }
        selected = id
        save()
    }

    func createGitChats(repository: GitRepository, recipients: [PrivateRecipient], title: String) async throws {
        _ = try await createGitBatch(repository: repository, recipients: recipients, title: title) { $0 }
    }

    func dispatchMission(_ id: UUID, to target: MissionTarget) async throws {
        guard let card = missions.first(where: { $0.id == id }) else { throw GitIssue("任务已移除。") }
        guard dispatchingMissions.insert(id).inserted else { throw GitIssue("任务正在派发，请勿重复操作。") }
        defer { dispatchingMissions.remove(id) }
        guard writable, storageError.isEmpty else { throw GitIssue(storageError) }
        guard let engineScript, FileManager.default.isReadableFile(atPath: engineScript.path) else {
            throw GitIssue("找不到本地助手执行组件，请检查应用是否完整。")
        }
        try await routeMission(card, to: target)
    }

    // Link the card to the exact turn in the same archive write that creates it.
    // A new Git checkout is still eligible for rollback until its worker starts.
    func launchMission(_ launch: MissionLaunch, owners: [Chat]) throws {
        let card = launch.card
        guard let i = missions.firstIndex(where: { $0.id == card.id }), missions[i] == card,
              let owner = owners.first else { throw GitIssue("任务已变化，请重新派发。") }
        try validateMission(launch, owners: owners)
        let before = chats
        let position: Int
        if let existing = chats.firstIndex(where: { $0.id == owner.id }) {
            position = existing
        } else {
            chats.insert(contentsOf: owners, at: 0)
            position = 0
        }
        let turnID = owner.isArenaController ? owner.turns[0].id : UUID()
        var linked = card
        linked.stage = .inProgress
        linked.linkedChatID = owner.id
        linked.linkedTurnID = turnID
        linked.dispatchLabel = launch.label(for: owner)
        linked.updatedAt = Date()
        missions[i] = linked
        if owner.isArenaController {
            save()
            if storageError.isEmpty { return }
        } else {
            // Reusing a room must not change the test command for future messages.
            if !before.contains(where: { $0.id == owner.id }) { chats[position].verificationGate = launch.gate }
            if beginTurn(at: position, prompt: launch.prompt, blueprint: launch.blueprint,
                         missionTurnID: turnID, missionGate: launch.gate) {
                return
            }
        }
        chats = before
        missions[i] = card
        if storageError.isEmpty { save() }
        throw GitIssue(storageError.isEmpty ? "未能启动任务，请检查会话、模型和工作区后重试。" : storageError)
    }

    func createMissionWorktree(_ launch: MissionLaunch, repository: GitRepository, agent: PrivateRecipient) async throws {
        let profile = arenaSettings(agent)
        _ = try await createGitBatch(repository: repository, recipients: [agent], title: launch.card.title,
                                     mission: launch) { owners in
            guard self.arenaSettings(agent) == profile else { throw GitIssue("模型已变化，请重新派发。") }
            return owners
        }
    }

    // Save every checkout owner and the optional scorecard in a single archive
    // transaction before any worker is allowed to touch the new directories.
    private func createGitBatch(repository: GitRepository, recipients: [PrivateRecipient], title: String, arena: Bool = false,
                                mission: MissionLaunch? = nil,
                                prepare: ([Chat]) throws -> [Chat]) async throws -> [Chat] {
        guard writable, !creatingGitWorkspace, !recipients.isEmpty,
              Set(recipients.map(\.id)).count == recipients.count else {
            throw GitIssue("请确认会话存储可用，并选择参与的 Agent。")
        }
        creatingGitWorkspace = true
        defer { creatingGitWorkspace = false }
        if arena {
            let target = try await gitService.request(GitWorkspace.self, GitRequest(op: "ordinary", source: repository.repository))
            guard target.gitDir == repository.commonDir, repository.branch != "分离的 HEAD" else {
                throw GitIssue("赛马需要可合入的目标分支，请选择主仓库并切换到目标分支。")
            }
        }
        var names = recipients.map(\.name)
        if let mission, !arena { names = ["mission-" + mission.card.id.uuidString.prefix(8).lowercased()] }
        let links = try await gitService.request([GitWorkspace].self, GitRequest(op: "create", info: repository,
                                    storage: worktreeStorage, names: names))
        do {
            let available = mission.map { self.arenaCandidates(in: $0.workspace) } ?? privateRecipients
            guard links.count == recipients.count else { throw GitIssue("Git 返回的工作区数量不匹配。") }
            let task = title.trimmingCharacters(in: .whitespacesAndNewlines)
            let name = task.isEmpty ? (repository.repository as NSString).lastPathComponent : String(task.prefix(60))
            let participants = try zip(recipients, links).map { recipient, link -> Chat in
                guard let current = available.first(where: { $0.id == recipient.id }) else {
                    throw GitIssue("参与的 Agent 已变化，请重新选择。")
                }
                var item = Chat(workspace: link.path, gitWorkspace: link, contact: current.contact)
                item.customTitle = "\(current.name) · \(name)"
                if mission?.card.localOnly == true { item.directLocalOnly = true }
                return item
            }
            let newChats = try prepare(participants)
            if let mission {
                try launchMission(mission, owners: newChats)
                return newChats
            }
            let previous = selected
            chats.insert(contentsOf: newChats, at: 0)
            selected = newChats[0].id
            save()
            if !storageError.isEmpty {
                let added = Set(newChats.map(\.id))
                chats.removeAll { added.contains($0.id) }
                selected = previous
                throw GitIssue(storageError)
            }
            studioSection = .chat
            inspectorSnap = .collapsed
            return newChats
        } catch {
            _ = try await gitService.request(Bool.self, GitRequest(op: "rollback", storage: worktreeStorage, links: links))
            throw error
        }
    }

    func setReviewDraft(_ draft: GitReviewDraft?, chatID: UUID) {
        guard let i = chats.firstIndex(where: { $0.id == chatID }),
              chats[i].gitReviewDraft != draft else { return }
        if chats[i].gitReviewQueue == nil { chats[i].gitReviewQueue = [] }
        chats[i].gitReviewDraft = draft
        scheduleDraftSave()
    }

    func enqueueReview(in id: UUID) {
        guard let i = chats.firstIndex(where: { $0.id == id }), let draft = chats[i].gitReviewDraft,
              !draft.comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        chats[i].gitReviewQueue = (chats[i].gitReviewQueue ?? []) + [draft]
        chats[i].gitReviewDraft = nil
        save()
    }

    func removeReview(at offset: Int, in id: UUID) {
        guard let i = chats.firstIndex(where: { $0.id == id }),
              chats[i].gitReviewQueue?.indices.contains(offset) == true else { return }
        chats[i].gitReviewQueue?.remove(at: offset)
        save()
    }

    func editQueuedReview(at offset: Int, in id: UUID) {
        guard let i = chats.firstIndex(where: { $0.id == id }), chats[i].gitReviewDraft == nil,
              let queue = chats[i].gitReviewQueue, queue.indices.contains(offset) else { return }
        chats[i].gitReviewDraft = queue[offset]
        chats[i].gitReviewQueue?.remove(at: offset)
        save()
    }

    func sendReviewFeedback(in chatID: UUID, batch: Bool = false, expected: GitWorkspace? = nil) async throws {
        guard selected == chatID else { throw GitIssue("所选会话已变化。") }
        let original = chat
        func drafts(_ target: Chat) -> [GitReviewDraft] {
            batch ? target.gitReviewQueue ?? [] : [target.gitReviewDraft].compactMap { $0 }
        }
        let items = drafts(original)
        guard !items.isEmpty, items.allSatisfy({ !$0.comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }) else {
            throw GitIssue("请选择代码行并填写反馈。")
        }
        let link: GitWorkspace
        if let managed = original.gitWorkspace { link = managed }
        else { link = try await gitService.request(GitWorkspace.self, GitRequest(op: "ordinary", source: original.workspace)) }
        guard expected == nil || expected == link else { throw GitIssue("仓库或分支已变化，请重新打开审阅。") }
        let stale = try await gitService.request([Int].self, GitRequest(op: "checkReview", link: link, reviews: items))
        if !stale.isEmpty {
            let locations = stale.filter { items.indices.contains($0) }.map {
                "第 \($0 + 1) 条 · \(items[$0].file) · \(items[$0].line.location)"
            }.joined(separator: "\n")
            throw GitIssue("以下反馈的代码行已变化，请重新选择位置。\n" + locations)
        }
        guard selected == chatID, chat.workspace == original.workspace, chat.gitWorkspace == original.gitWorkspace,
              drafts(chat) == items, !busyHere, canRunReview(chat), writable else { throw GitIssue("会话或反馈状态已变化，反馈已保留。") }
        let prompt = batch ? GitReviewDraft.batchPrompt(items, branch: link.branch) : items[0].prompt(branch: link.branch)
        guard beginTurn(at: index, prompt: prompt, reviewLink: link, batch: batch) else {
            throw GitIssue(storageError.isEmpty ? "发送失败，反馈已保留。" : storageError)
        }
    }

    func commitReview(in id: UUID, link: GitWorkspace, message: String) async throws -> String {
        guard let chat = chats.first(where: { $0.id == id }) else { throw GitIssue("会话已删除。") }
        let current: GitWorkspace
        if let managed = chat.gitWorkspace { current = managed }
        else { current = try await gitService.request(GitWorkspace.self, GitRequest(op: "ordinary", source: chat.workspace)) }
        guard selected == id, self.chat.workspace == chat.workspace, current == link, canWriteCheckout(link) else {
            throw GitIssue("工作目录正在使用或已变化，请刷新后再提交。")
        }
        gitWrites.insert(link.path)
        defer { gitWrites.remove(link.path) }
        let lastTurn = chat.turns.last?.id
        let hash = try await gitService.request(String.self, GitRequest(op: "commit", link: link, message: message))
        if let lastTurn, let i = chats.firstIndex(where: { $0.id == id }),
           let j = chats[i].turns.firstIndex(where: { $0.id == lastTurn }) {
            chats[i].turns[j].reviewCommit = hash
            save()
        }
        return hash
    }

    @discardableResult func removeManagedChat(_ id: UUID, deleteUnmergedBranch: Bool = false) async throws -> GitRemovalResult {
        guard writable, let index = chats.firstIndex(where: { $0.id == id }), let link = chats[index].gitWorkspace,
              canWriteCheckout(link), chats.filter({ $0.gitWorkspace?.path == link.path }).count == 1 else {
            throw GitIssue("工作树正在使用或已变化。")
        }
        let checkout = Chat.canonicalDirectory(link.path)
        if let other = chats.first(where: { $0.id != id && ($0.projectKey == checkout || $0.projectKey.hasPrefix(checkout + "/")) }) {
            throw GitIssue("「\(displayTitle(for: other))」仍使用这个工作树。可以仅删除当前对话并保留代码。")
        }
        let original = chats[index], wasSelected = selected == id, wasOnlyChat = chats.count == 1
        gitWrites.insert(link.path)
        defer { gitWrites.remove(link.path) }
        // Persist the deletion before removing files. A failed archive write leaves the checkout intact.
        guard deleteChat(id) else { throw GitIssue(storageError) }
        let next = selected
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        let blank = wasOnlyChat ? try? encoder.encode(chat) : nil
        do {
            return try await gitService.request(GitRemovalResult.self, GitRequest(op: "remove", storage: worktreeStorage,
                                                    link: link, deleteUnmergedBranch: deleteUnmergedBranch))
        } catch {
            let stillSelected = selected == next
            if let blank, let i = chats.firstIndex(where: { $0.id == next }), (try? encoder.encode(chats[i])) == blank {
                chats.remove(at: i)
            }
            chats.insert(original, at: min(index, chats.count))
            if wasSelected && stillSelected { selected = id }
            save()
            throw error
        }
    }

    @discardableResult
    func revealChat(_ id: UUID) -> Bool {
        guard chats.contains(where: { $0.id == id }), let bringChatWindowForward,
              !choosingPrivateRecipient, groupEditor == nil, deleteCandidate == nil,
              !NSApp.windows.contains(where: { $0.attachedSheet != nil && $0.isVisible }) else { return false }
        studioSection = .chat
        if selected != id { select(id) }
        bringChatWindowForward()
        return true
    }

    func siblingDirectChats(for chat: Chat) -> [Chat] { directSessions.siblings(of: chat) }

    func displayTitle(for chat: Chat) -> String {
        guard let contact = chat.contact, chat.explicitTitle == nil,
              siblingDirectChats(for: chat).count > 1 else { return chat.title }
        let topic = chat.firstQuestionTopic
        return contact.member.name + " · " + (topic.isEmpty ? "新对话" : String(topic.prefix(28)))
    }

    func concurrentSameWorkspaceChats(for chat: Chat) -> [Chat] {
        guard !runs.isEmpty else { return [] }
        let path = Chat.canonicalDirectory(chat.gitWorkspace?.path ?? chat.workspace)
        return runningChats.filter {
            $0.id != chat.id && Chat.canonicalDirectory($0.gitWorkspace?.path ?? $0.workspace) == path
        }
    }

    func startNewSessionWithCurrentAgent() {
        guard chat.kind == .direct, !chat.isArchivedDirect else { return }
        openPrivateChat(workspace: chat.workspace, contact: chat.contact, behavior: .createNew)
    }

    func showGitWorkspaceCreator(forCurrentAgent: Bool = false, arena: Bool = false) {
        creatingArena = arena
        gitWorkspacePreselectedRecipient = forCurrentAgent ? currentAgentID : nil
        choosingGitWorkspace = true
    }

    func openPrivateChat(workspace: String? = nil, contact: DirectContact? = nil, createNew: Bool = false) {
        openPrivateChat(workspace: workspace, contact: contact, behavior: createNew ? .createNew : .resumeLatest)
    }

    func openPrivateChat(workspace: String? = nil, contact: DirectContact? = nil, behavior: DirectOpenBehavior) {
        guard contact != nil || !defaultAgentRemoved else { privatePickerBehavior = behavior; return }
        if let contact {
            guard contact.archived != true else { return }
            if let id = contact.member.agentID {
                guard personalAgents.contains(where: { $0.id == id }) else { return }
            } else if groupContaining(contact) == nil, !chats.contains(where: {
                $0.contact?.remoteID == contact.remoteID && $0.contact?.archived != true
            }) { return }
        }
        let path = contact.flatMap { boundRoot([$0.member]) } ?? workspace ?? chat.projectDirectory
        if let existing = directSessions.existing(workspace: path, contact: contact, behavior: behavior) {
            if let contact, contact.member.agentID != nil, !isRunning(existing.id),
               let i = chats.firstIndex(where: { $0.id == existing.id }) {
                chats[i].contact = contact
            }
            select(existing.id)
            return
        }
        let item = bindPrivateAgent(Chat(workspace: path, contact: contact))
        chats.insert(item, at: 0)
        select(item.id)
    }

    func messageMember(_ memberID: String) {
        guard let contact = chat.memberContacts.first(where: { $0.member.id == memberID }) else { return }
        openPrivateChat(contact: contact)
    }

    var currentAgentID: PrivateRecipient.ID {
        if chat.isArchivedDirect { return .assistant }
        if let c = chat.contact {
            let source = chats.first { $0.id == c.groupID && $0.group?.members.contains(where: { $0.id == c.member.id }) == true }
            return c.recipientID(in: source?.workspace ?? chat.projectDirectory)
        }
        if let member = chat.memberContacts.first { return member.recipientID(in: chat.workspace) }
        return .assistant
    }

    func settings(for id: PrivateRecipient.ID) -> AgentSettings? {
        switch id {
        case .assistant: return assistantSettings
        case let .agent(agentID): return personalAgents.first { $0.id == agentID }?.settings
        case let .member(group, member, _):
            return chats.first { $0.id == group }?.group?.members.first { $0.id == member }?.settings ??
                chats.compactMap(\.contact).first { $0.groupID == group && $0.member.id == member }?.member.settings
        }
    }

    func agentIsBusy(_ id: PrivateRecipient.ID) -> Bool {
        switch id {
        case .assistant:
            return chats.contains { $0.group == nil && $0.contact == nil && runs[$0.id] != nil }
        case let .agent(agentID):
            return chats.contains {
                runs[$0.id] != nil && ($0.contact?.member.agentID == agentID ||
                    $0.group?.members.contains(where: { $0.agentID == agentID }) == true ||
                    $0.turns.last?.consultations?.contains(where: {
                        $0.state == .working && $0.letter?.recipient.id == agentID
                    }) == true)
            }
        case let .member(group, member, _):
            return runs[group] != nil || chats.contains {
                runs[$0.id] != nil && $0.contact?.groupID == group && $0.contact?.member.id == member
            }
        }
    }

    func saveAgent(_ id: PrivateRecipient.ID, value: AgentSettings) -> String? {
        guard !agentIsBusy(id), groupEditor == nil else { return "请等该 Agent 当前任务或群聊编辑结束后再保存。" }
        guard writable else { return storageError }
        if let issue = value.validation { return issue }
        let before = chats, previous = assistantSettings
        let normalized = value.normalizingDepartment()
        let saved = normalized == AgentSettings() ? nil : normalized
        switch id {
        case .assistant: assistantSettings = saved
        case let .agent(agentID):
            guard var profile = personalAgents.first(where: { $0.id == agentID }) else { return "Agent 已移除。" }
            profile.settings = saved
            return persistPersonalAgent(profile)
        case let .member(group, member, _):
            var found = false
            for i in chats.indices {
                if chats[i].id == group, let j = chats[i].group?.members.firstIndex(where: { $0.id == member }) {
                    chats[i].group?.members[j].settings = saved
                    found = true
                }
                if chats[i].contact?.archived != true, chats[i].contact?.groupID == group, chats[i].contact?.member.id == member {
                    chats[i].contact?.member.settings = saved
                    found = true
                }
            }
            guard found else { return "成员已移除，请重新选择。" }
        }
        save()
        if !storageError.isEmpty {
            chats = before
            assistantSettings = previous
            return storageError
        }
        return nil
    }

    func personalAgentIssue(_ profile: PersonalAgent) -> String? {
        if let issue = profile.member.identityIssue { return issue }
        if let issue = profile.settings?.departmentIssue { return issue }
        if profile.name == "本地助手" { return "这个名字已由默认助手使用。" }
        if personalAgents.contains(where: { $0.id != profile.id && $0.name.localizedCaseInsensitiveCompare(profile.name) == .orderedSame }) {
            return "已有同名的独立 Agent，请换一个名字。"
        }
        for group in chats.compactMap(\.group) where group.members.contains(where: { $0.agentID == profile.id }) {
            if group.members.contains(where: { $0.agentID != profile.id && $0.name == profile.name }) {
                return "「\(group.title)」已有同名成员，请换一个名字。"
            }
        }
        return nil
    }

    func savePersonalAgent(_ profile: PersonalAgent) -> String? {
        var updated = profile
        updated.name = profile.name.trimmingCharacters(in: .whitespacesAndNewlines)
        updated.role = profile.role.trimmingCharacters(in: .whitespacesAndNewlines)
        updated.settings = updated.settings?.normalizingDepartment()
        if let old = personalAgents.first(where: { $0.id == profile.id }) {
            // Identity editing and model configuration have independent drafts.
            updated.settings = old.settings
            guard !agentIsBusy(.agent(profile.id)), groupEditor == nil else { return "请等该 Agent 当前任务或群聊编辑结束后再修改资料。" }
        }
        if let issue = personalAgentIssue(updated) { return issue }
        return persistPersonalAgent(updated)
    }

    private func persistPersonalAgent(_ profile: PersonalAgent) -> String? {
        guard writable else { return storageError }
        let previous = personalAgents, before = chats, oldTemplates = templates
        if let i = personalAgents.firstIndex(where: { $0.id == profile.id }) { personalAgents[i] = profile }
        else { personalAgents.insert(profile, at: 0) }
        for i in chats.indices {
            if chats[i].contact?.member.agentID == profile.id { chats[i].contact?.member = profile.member }
            if let j = chats[i].group?.members.firstIndex(where: { $0.agentID == profile.id }) {
                chats[i].group?.members[j] = profile.member
            }
        }
        for i in templates.indices where templates[i].group.members.contains(where: { $0.agentID == profile.id }) {
            let old = templates[i]
            var group = old.group
            group.refreshProfiles([profile])
            templates[i] = TeamTemplate(id: old.id, name: old.name, group: group)
        }
        save()
        guard storageError.isEmpty else {
            personalAgents = previous; chats = before; templates = oldTemplates
            return storageError
        }
        return nil
    }

    /// Retire an identity everywhere it can run, while retaining conversation history and drafts.
    func deletePersonalAgent(_ id: UUID) -> String? {
        guard writable else { return storageError }
        guard let index = personalAgents.firstIndex(where: { $0.id == id }) else { return "这位 Agent 已删除。" }
        guard !agentIsBusy(.agent(id)) else { return "这位 Agent 的私聊或所在群正在工作，请等任务结束后再删除。" }
        guard agentForm?.existing?.id != id, groupEditor?.group.members.contains(where: { $0.agentID == id }) != true else {
            return "请先结束相关的资料或群聊编辑，再删除这位 Agent。"
        }
        let oldAgents = personalAgents, oldChats = chats, oldTemplates = templates
        personalAgents.remove(at: index)
        for i in chats.indices {
            if chats[i].contact?.member.agentID == id {
                chats[i].contact?.archived = true
                chats[i].contact?.groupID = nil
                chats[i].contact?.groupTitle = "已删除的 Agent"
                chats[i].contact?.member.settings = nil
            }
            if let removed = chats[i].group?.members.first(where: { $0.agentID == id }) {
                chats[i].group?.removePersonalAgent(id)
                chats[i].memberModels?.removeValue(forKey: removed.id)
                chats[i].notebook?.grants.removeAll { $0 == removed.id }
                if chats[i].draftQuote == nil { chats[i].draftReplyID = nil }
            }
        }
        for i in templates.indices where templates[i].group.members.contains(where: { $0.agentID == id }) {
            let template = templates[i]
            var group = template.group
            group.removePersonalAgent(id)
            templates[i] = TeamTemplate(id: template.id, name: template.name, group: group)
        }
        save()
        guard storageError.isEmpty else {
            personalAgents = oldAgents
            chats = oldChats
            templates = oldTemplates
            return storageError
        }
        agentDrafts.removeValue(forKey: .agent(id))
        if agentSelection == .agent(id) {
            if personalAgents.isEmpty { agentSelection = defaultAgentRemoved ? privateRecipients.first?.id : .assistant }
            else { agentSelection = .agent(personalAgents[min(index, personalAgents.count - 1)].id) }
        }
        return nil
    }

    func groupContaining(_ contact: DirectContact) -> GroupDefinition? {
        guard let group = chats.first(where: { $0.id == contact.groupID })?.group,
              group.members.contains(where: { $0.id == contact.member.id }) else { return nil }
        return group
    }

    func removeAgent(_ recipient: PrivateRecipient) -> String? {
        switch recipient.id {
        case .assistant:
            guard writable else { return storageError }
            guard !defaultAgentRemoved else { return "本地助手已删除。" }
            guard !agentIsBusy(.assistant) else { return "请等本地助手当前的任务完成后再删除。" }
            let before = chats
            defaultAgentRemoved = true
            for i in chats.indices where chats[i].group == nil && chats[i].contact == nil {
                chats[i].archivedAssistant = true
            }
            save()
            guard storageError.isEmpty else { defaultAgentRemoved = false; chats = before; return storageError }
            if agentSelection == .assistant { agentSelection = privateRecipients.first?.id }
            return nil
        case let .agent(id):
            return deletePersonalAgent(id)
        case let .member(groupID, memberID, _):
            guard let contact = recipient.contact else { return "找不到这位成员。" }
            guard var group = groupContaining(contact) else { return archiveFormerMember(contact) }
            guard groupEditor?.chatID != groupID else { return "请先保存或取消群聊编辑。" }
            group.removeMember(memberID)
            return saveGroup(group, editing: groupID)
        }
    }

    func archiveFormerMember(_ contact: DirectContact) -> String? {
        guard writable else { return storageError }
        guard let groupID = contact.groupID, contact.member.agentID == nil, groupContaining(contact) == nil else {
            return "这位成员仍在群聊中，请从群聊设置管理。"
        }
        guard !agentIsBusy(contact.recipientID(in: chat.workspace)), groupEditor?.chatID != groupID else {
            return "请等这位成员的任务或群聊编辑结束后再移出。"
        }
        let matches = chats.indices.filter { chats[$0].contact?.remoteID == contact.remoteID && chats[$0].contact?.archived != true }
        guard !matches.isEmpty else { return "这位成员已移出成员列表。" }
        let previous = chats
        for i in matches {
            chats[i].contact?.archived = true
            chats[i].contact?.member.settings = nil
        }
        save()
        guard storageError.isEmpty else { chats = previous; return storageError }
        for i in matches {
            let key = contact.recipientID(in: chats[i].workspace)
            agentDrafts.removeValue(forKey: key)
            if agentSelection == key { agentSelection = defaultAgentRemoved ? privateRecipients.first?.id : .assistant }
        }
        return nil
    }

    func addPersonalAgent(_ agentID: UUID, to chatID: UUID) -> String? {
        guard writable else { return storageError }
        guard let profile = personalAgents.first(where: { $0.id == agentID }),
              let i = chats.firstIndex(where: { $0.id == chatID }), var group = chats[i].group else { return "群聊或 Agent 已变更。" }
        guard !isRunning(chatID), groupEditor == nil else { return "请在群聊任务或编辑结束后添加。" }
        if let reason = group.joinIssue(profile) { return reason }
        let old = group
        group.members.append(profile.member)
        if let issue = group.validation(allowSmallGroup: true) { return issue }
        chats[i].group = group
        save()
        if !storageError.isEmpty { chats[i].group = old; return storageError }
        return nil
    }

    func openGroupEditor(edit: Bool = false) {
        if edit, let group = chat.group {
            guard !busyHere else { return }
            groupEditor = GroupEditorRequest(chatID: selected, group: group)
        } else {
            groupEditor = GroupEditorRequest(chatID: nil, group: suggestedNewGroup)
        }
    }

    var suggestedNewGroup: GroupDefinition {
        var group = GroupDefinition.standard
        let used = privateRecipients.compactMap { $0.contact?.member }
        var occupied = Set<Int>()
        for i in group.members.indices {
            let style = GroupMember.unusedStyle(in: used, excluding: occupied)
            group.members[i].style = style
            occupied.insert(style)
        }
        return group
    }

    @discardableResult func saveGroup(_ group: GroupDefinition, editing id: UUID?) -> String? {
        guard writable else { return storageError }
        var group = group
        group.refreshProfiles(personalAgents)
        if let issue = group.validation(allowSmallGroup: id != nil) { return issue }
        group.modeChosen = true
        let before = chats, priorSelection = selected
        var retired = Set<String>()
        if let id {
            guard !isRunning(id), let i = chats.firstIndex(where: { $0.id == id }), let original = chats[i].group else {
                return "群聊正在工作或已移除。"
            }
            if (original.rules?.localOnly == true) != (group.rules?.localOnly == true), runningGroupContact(id) {
                return "请等待群成员的私聊任务结束后再修改仅本机协作。"
            }
            let remaining = Set(group.members.map(\.id))
            let removed = original.members.filter { !remaining.contains($0.id) }
            guard !removed.contains(where: { agentIsBusy(.member(id, $0.id, chats[i].workspace)) }) else {
                return "被移除的成员仍在执行任务，请等任务结束后再保存。"
            }
            retired = Set(removed.filter { $0.agentID == nil }.map(\.id))
            chats[i].group = group
            chats[i] = bindPrivateAgent(chats[i], existing:before[i])
            chats[i].notebook?.grants.removeAll { !remaining.contains($0) }
            chats[i].memberModels = chats[i].memberModels?.filter { remaining.contains($0.key) }
            if chats[i].draftQuote == nil { chats[i].draftReplyID = nil }
            for j in chats.indices {
                guard var contact = chats[j].contact, contact.groupID == id, contact.archived != true else { continue }
                contact.groupTitle = group.title
                contact.sourceLocalOnly = contact.member.agentID == nil && group.rules?.localOnly == true ? true : nil
                if let member = group.members.first(where: { $0.id == contact.member.id }) { contact.member = member }
                else if contact.member.agentID != nil { contact.groupID = nil; contact.groupTitle = "我的 Agent" }
                else if retired.contains(contact.member.id) { contact.archived = true; contact.member.settings = nil }
                chats[j].contact = contact
            }
            save()
        } else {
            let item = bindPrivateAgent(Chat(workspace: chat.projectDirectory, group: group))
            chats.insert(item, at: 0)
            select(item.id)
        }
        guard storageError.isEmpty else { chats = before; selected = priorSelection; return storageError }
        if let id, !retired.isEmpty {
            func wasRemoved(_ key: PrivateRecipient.ID) -> Bool {
                if case let .member(room, member, _) = key { return room == id && retired.contains(member) }
                return false
            }
            agentDrafts = agentDrafts.filter { !wasRemoved($0.key) }
            if let key = agentSelection, wasRemoved(key) { agentSelection = privateRecipients.first?.id }
        }
        if groupEditor?.chatID == id { groupEditor = nil }
        return nil
    }

    func toggleGroupTools() {
        guard !busyHere, let group = chat.group else { return }
        chats[index].group?.workspaceTools = group.workspaceTools != true
        save()
    }

    @discardableResult func deleteChat(_ id: UUID) -> Bool {
        guard writable, !isRunning(id), restoringCheckpoints[id] == nil, !arenaWrites.contains(id),
              let i = chats.firstIndex(where: { $0.id == id }), !arenaReserved(chats[i]) else { return false }
        let previousChats = chats, previousSelection = selected
        let removed = chats[i]
        retainedHistory.removeValue(forKey:id)
        volatileScopes.removeValue(forKey:id)
        confirmEachRead.remove(id)
        chats.remove(at: i)
        for j in chats.indices where chats[j].contact?.groupID == id && chats[j].contact?.sourceLocalOnly == true {
            chats[j].directLocalOnly = true
            chats[j].contact?.sourceLocalOnly = nil
        }
        for j in chats.indices where chats[j].contact?.groupID == id && chats[j].contact?.member.agentID != nil {
            chats[j].contact?.groupID = nil
            chats[j].contact?.groupTitle = "我的 Agent"
        }
        if chats.isEmpty { chats = [Chat(workspace: removed.projectDirectory, archivedAssistant: defaultAgentRemoved ? true : nil)] }
        if selected == id { selected = chats.first(where: { $0.kind == removed.kind })?.id ?? chats[0].id }
        save()
        if !storageError.isEmpty {
            chats = previousChats
            selected = previousSelection
            return false
        }
        deskQueues.removeValue(forKey: id)
        invalidateDeskPrerequisite(id, item: nil)
        deskColumns.reconcile(available: chats.map(\.id), selected: selected)
        return true
    }

    func toggleChatPin(_ id: UUID) {
        guard let i = chats.firstIndex(where: { $0.id == id }) else { return }
        chats[i].isPinned = chats[i].isPinned == true ? nil : true
        save()
    }

    func renameChat(_ id: UUID, title: String) {
        guard let i = chats.firstIndex(where: { $0.id == id }) else { return }
        let trimmed = String(title.trimmingCharacters(in: .whitespacesAndNewlines).prefix(48))
        if chats[i].group != nil, !isRunning(id), !trimmed.isEmpty {
            chats[i].group?.title = trimmed
            chats[i].customTitle = nil
            for j in chats.indices where chats[j].contact?.groupID == id {
                chats[j].contact?.groupTitle = trimmed
            }
        } else {
            chats[i].customTitle = trimmed.isEmpty ? nil : trimmed
        }
        save()
    }

    func markdownTranscript(for id: UUID) -> String {
        guard let item = chats.first(where: { $0.id == id }) else { return "" }
        var lines = ["# " + item.title, "", "- 类型：\(item.kind.rawValue)", "- 工作区：`\(item.workspace)`", ""]
        for (idx, turn) in item.turns.enumerated() {
            lines.append("## 第 \(idx + 1) 轮")
            if turn.isMemberPost != true {
                lines.append("")
                lines.append("**我**：")
                lines.append(turn.questionWithQuote)
                if let files = turn.attachedFiles, !files.isEmpty {
                    lines.append("")
                    lines.append("> 附件：" + files.joined(separator: "、"))
                }
            }
            if let plan = turn.plan, !plan.isEmpty {
                let done = plan.filter { $0.status == .completed }.count
                lines.append("")
                lines.append("### 工作规划（\(done)/\(plan.count)）")
                if let note = turn.planNote, !note.isEmpty {
                    lines.append("> " + note)
                }
                for p in plan {
                    let box = p.status == .completed ? "[x]" : (p.status == .inProgress ? "[-]" : "[ ]")
                    let who = p.owner.map { " · \($0)" } ?? ""
                    lines.append("- \(box) \(p.title)\(who)")
                }
            }
            if let board = turn.blackboard, !board.items.isEmpty {
                lines += ["", "### 团队协作黑板", board.summary, ""]
                for entry in board.items {
                    lines.append("- [\(entry.isClosed ? "x" : " ")] \(entry.id) · \(entry.kindLabel) · \(entry.from) → \(entry.to) · \(entry.statusLabel) · \(entry.title)")
                    if let detail = entry.detail { lines.append("  - " + detail) }
                    if let resolution = entry.resolution { lines.append("  - " + resolution) }
                }
            }
            if !turn.steps.isEmpty {
                lines.append("")
                lines.append("### 工具记录")
                for s in turn.steps {
                    let who = s.speaker.map { "[\($0)] " } ?? ""
                    lines.append("- \(s.ok ? "✓" : "✗") \(who)`\(s.name)` · \(s.label)")
                }
            }
            if let replies = turn.replies, !replies.isEmpty {
                for r in replies {
                    lines.append("")
                    lines.append("**\(r.member.name)**\(r.summary ? "（讨论总结）" : "")：")
                    lines.append(r.text)
                    if let h = r.handoff {
                        lines.append("> \(h.title)：\(h.task)")
                    }
                }
            } else if !turn.answer.isEmpty {
                lines.append("")
                lines.append("**\(item.recipient)**：")
                lines.append(turn.answer)
            }
            lines += turn.deliveryMarkdown
            lines.append("")
        }
        return lines.joined(separator: "\n")
    }

    func exportChatMarkdown(_ id: UUID) {
        guard let item = chats.first(where: { $0.id == id }) else { return }
        let panel = NSSavePanel()
        panel.title = "导出对话为 Markdown"
        let safeName = item.title.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
        panel.nameFieldStringValue = (safeName.isEmpty ? "对话记录" : safeName) + ".md"
        let content = markdownTranscript(for: id)
        let finish: (NSApplication.ModalResponse) -> Void = { choice in
            guard choice == .OK, let url = panel.url else { return }
            try? content.write(to: url, atomically: true, encoding: .utf8)
        }
        if let window = NSApp.keyWindow { panel.beginSheetModal(for: window, completionHandler: finish) }
        else { panel.begin(completionHandler: finish) }
    }

    func addAttachment(_ url: URL, to id: UUID? = nil) {
        appendAttachments([url], to: id ?? selected)
    }

    func appendAttachments(_ urls: [URL], to targetID: UUID) {
        guard let i = chats.firstIndex(where: { $0.id == targetID }) else { return }
        var files = chats[i].draftAttachments ?? []
        var known = Set(files.map(\.path))
        var overflow = 0, skipped = 0
        for url in urls where url.isFileURL {
            guard let item = ComposerAttachment.selected(url) else { skipped += 1; continue }
            if !known.insert(item.path).inserted { continue }
            if files.count >= MaterialDraft.limit { overflow += 1; continue }
            files.append(item)
        }
        var notices = [String]()
        if overflow > 0 { notices.append("每批最多 \(MaterialDraft.limit) 份，另有 \(overflow) 份请分批添加") }
        if skipped > 0 { notices.append("已跳过 \(skipped) 个链接、受保护或不可用的项目，请选择可读取的原件") }
        materialNotices[targetID] = notices.isEmpty ? nil : notices.joined(separator: "。")
        guard !files.isEmpty, files != chats[i].draftAttachments else { return }
        chats[i].draftAttachments = files
        invalidateAttachmentReview(at:i)
        save()
    }

    func removeAttachment(_ attachmentID: UUID, from id: UUID? = nil) {
        let targetID = id ?? selected
        guard let i = chats.firstIndex(where: { $0.id == targetID }) else { return }
        guard chats[i].draftAttachments?.contains(where:{ $0.id == attachmentID }) == true else { return }
        chats[i].draftAttachments?.removeAll { $0.id == attachmentID }
        if chats[i].draftAttachments?.isEmpty == true { chats[i].draftAttachments = nil }
        invalidateAttachmentReview(at:i)
        save()
    }

    func chooseAttachments() {
        let panel = NSOpenPanel()
        panel.title = "添加参考文件或文件夹"
        panel.prompt = "附加到本轮消息"
        panel.canChooseFiles = true
        panel.canChooseDirectories = true
        panel.resolvesAliases = false
        panel.allowsMultipleSelection = true
        panel.directoryURL = URL(fileURLWithPath: chat.workspace)
        let targetID = selected
        let finish: (NSApplication.ModalResponse) -> Void = { [weak self] choice in
            guard choice == .OK, let self else { return }
            self.appendAttachments(panel.urls, to: targetID)
        }
        if let window = NSApp.keyWindow { panel.beginSheetModal(for: window, completionHandler: finish) }
        else { panel.begin(completionHandler: finish) }
    }

    @discardableResult
    func handleDroppedURLs(_ urls: [URL]) -> Bool {
        let fileURLs = urls.filter(\.isFileURL)
        guard !fileURLs.isEmpty else { return false }
        appendAttachments(fileURLs, to: selected)
        return true
    }

    func useAttachmentAsWorkspace(_ attachmentID: UUID, in chatID: UUID) {
        guard chatID == selected, !busyHere,
              let item = chat.draftAttachments?.first(where: { $0.id == attachmentID }),
              item.isDirectory == true else { return }
        guard let folder = ComposerAttachment.selected(URL(fileURLWithPath: item.path, isDirectory: true)),
              folder.isDirectory == true, folder.path == item.path else {
            materialNotices[chatID] = "文件夹已移动或无法使用，请重新添加。"
            return
        }
        applyWorkspacePath(folder.path)
        if chat.workspace == folder.path { removeAttachment(attachmentID, from: chatID) }
    }

    func applyWorkspacePath(_ path: String) {
        guard path != chat.workspace else { return }
        if chat.gitWorkspace != nil || chat.contact != nil {
            openPrivateChat(workspace: path, contact: chat.contact)
        } else if chat.turns.isEmpty && !busyHere && !chat.memoryOnly {
            chats[index].workspace = path
            chats[index].verificationGate = nil
            save()
        } else if let group = chat.group {
            let fresh = bindPrivateAgent(Chat(workspace: path, group: group))
            chats.insert(fresh, at: 0)
            select(fresh.id)
        } else {
            openPrivateChat(workspace: path)
        }
    }

    func branchDirect(through turnID: UUID) {
        guard chat.group == nil, !chat.isArchivedDirect, let tIdx = chat.turns.firstIndex(where: { $0.id == turnID }) else { return }
        var history = Array(chat.turns.prefix(tIdx + 1))
        for k in history.indices {
            history[k].remoteRequestID = nil
            history[k].usage = nil
            history[k].checkpoint = nil
            history[k].checkpointGitWorkspace = nil
            history[k].arena = nil
            history[k].routineID = nil
            history[k].routineOffline = nil
        }
        var item = Chat(workspace: chat.projectDirectory, turns: history, contact: chat.contact)
        item.directLocalOnly = chat.directLocalOnly
        item.customTitle = String(("分支 · " + chat.title).prefix(44))
        chats.insert(item, at: 0)
        select(item.id)
    }

    func regenerateTurn(_ turnID: UUID) {
        guard !busyHere, canRun(chat), let tIdx = chat.turns.firstIndex(where: { $0.id == turnID }) else { return }
        let targetTurn = chat.turns[tIdx]
        guard targetTurn.isMemberPost != true, !targetTurn.question.isEmpty else { return }
        // Retrying never erases later messages and never silently replays a side effect.
        guard targetTurn.sourceFiles?.isEmpty != false, !targetTurn.needsReviewBeforeRetry,
              chat.draft.isEmpty, chat.draftGoal == nil, chat.draftAttachments == nil,
              chat.draftReplyID == nil, chat.draftBlueprintID == nil else { popTurnToDraft(turnID); return }
        chats[index].draftReplyID = targetTurn.quote?.replyID
        chats[index].draftGoal = targetTurn.goal
        beginTurn(at: index, prompt: targetTurn.question)
    }

    func popTurnToDraft(_ turnID: UUID) {
        guard !busyHere, restoringCheckpoints[selected] == nil, !chat.isArchivedDirect,
              let t = chat.turns.first(where: { $0.id == turnID }),
              t.isMemberPost != true, !t.question.isEmpty else { return }
        stageWork(t.question, files: t.sourceFiles ?? [], goal: t.goal, quote: t.quote?.replyID)
        if t.needsReviewBeforeRetry { materialNotices[selected] = "上次可能已产生改动。请核对成果和工具记录，再决定是否重发。" }
    }

    @discardableResult
    func stageWork(_ text: String, files: [ComposerAttachment], goal: DeliveryGoal? = nil, quote: UUID? = nil) -> Bool {
        guard !chat.isArchivedDirect, files.count <= MaterialDraft.limit else { return false }
        if !chat.draft.isEmpty || chat.draftReplyID != nil || chat.draftAttachments != nil || chat.draftGoal != nil || chat.draftBlueprintID != nil {
            guard chat.parkedDraft == nil else {
                materialNotices[selected] = "已有两份草稿。请先发送或恢复一份，再添加新的任务。"
                return false
            }
            chats[index].parkedDraft = GroupDraft(text: chat.draft, replyID: chat.draftReplyID, files: chat.draftAttachments, goal: chat.draftGoal, blueprintID: chat.draftBlueprintID)
            chats[index].draftBlueprintID = nil
        }
        intakeSources[selected] = nil
        chats[index].draft = text
        chats[index].draftAttachments = files.isEmpty ? nil : files
        chats[index].draftGoal = goal
        chats[index].draftReplyID = quote
        materialDrafts[selected] = nil
        materialNotices[selected] = nil
        save()
        return true
    }

    func setGoal(_ goal: DeliveryGoal?) {
        let previous = chat.expandFoldersForTable
        chats[index].draftGoal = goal
        if previous != chat.expandFoldersForTable { invalidateAttachmentReview(at: index) }
        save()
    }

    func chooseFolder() {
        let panel = NSOpenPanel()
        panel.title = "选择工作目录"
        panel.prompt = "使用此文件夹"
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.allowsMultipleSelection = false
        panel.directoryURL = URL(fileURLWithPath: chat.workspace)
        let target = selected
        let finish: (NSApplication.ModalResponse) -> Void = { [weak self] choice in
            guard choice == .OK, let path = panel.url?.resolvingSymlinksInPath().path,
                  let self, self.selected == target, path != self.chat.workspace else { return }
            self.applyWorkspacePath(path)
        }
        if let window = NSApp.keyWindow { panel.beginSheetModal(for: window, completionHandler: finish) }
        else { panel.begin(completionHandler: finish) }
    }

    func setLocalEndpoint(_ url: String) {
        localEndpoint = url.trimmingCharacters(in: .whitespacesAndNewlines)
        probe?.cancel()
        probe = nil
        connect()
    }

    func connect() {
        guard probe == nil else { return }
        connection = .checking
        connectionError = ""
        let engine = Engine(script: engineScript, supportDirectory: archiveURL.deletingLastPathComponent())
        probe = engine
        var req: [String: Any] = ["op": "check"]
        if !localEndpoint.isEmpty { req["localUrl"] = localEndpoint }
        do {
            try engine.start(request: req, event: { [weak self] e in
                guard let self else { return }
                if e.kind == "model" {
                    self.models = e.models ?? []
                    self.modelName = e.text ?? ""
                    self.detectedLocalEndpoint = e.label ?? ""
                    self.detectedEngineLabel = e.detail ?? ""
                    self.connection = .ready
                }
                if e.kind == "error" { self.offline(e.text ?? "模型连接失败") }
            }, ended: { [weak self] _ in
                guard let self else { return }
                self.probe = nil
                if self.connection == .checking { self.offline("模型进程未返回连接状态") }
            })
        } catch {
            probe = nil
            offline(error.localizedDescription)
        }
    }

    private func offline(_ message: String) {
        connection = .offline
        connectionError = message
    }

    func togglePin(_ reply: GroupReply) {
        guard chat.group != nil else { return }
        chats[index].pinnedReplyID = chat.pinnedReplyID == reply.id ? nil : reply.id
        save()
    }

    func branch(_ reply: GroupReply) {
        guard let item = chat.branch(through: reply.id) else { return }
        chats.insert(item, at: 0)
        select(item.id)
    }

    func prepareTask(_ text: String, source: UUID?) {
        prepare(text, quoting: chat.group == nil ? nil : source)
    }
    func prepare(_ text: String, quoting id: UUID?) {
        guard chat.group != nil || id == nil else { return }
        if !stageWork(text,files:[],quote:id) { NSSound.beep() }
    }

    func restoreDraft() {
        guard chat.parkedDraft != nil else { return }
        consumeDraft(at: index)
        save()
    }

    private func consumeDraft(at i: Int) {
        let old = chats[i].parkedDraft
        chats[i].draft = old?.text ?? ""
        chats[i].draftReplyID = old?.replyID
        chats[i].parkedDraft = nil
        chats[i].draftAttachments = old?.files
        chats[i].draftGoal = old?.goal
        chats[i].draftBlueprintID = old?.blueprintID
        materialDrafts[chats[i].id] = nil
        materialNotices[chats[i].id] = nil
    }

    func pauseGroup(_ pause: Bool) {
        guard liveHere else { return }
        pauseWork(pause,chatID:selected)
    }

    func summarizeNow() {
        guard liveHere, let run = runs[selected], run.live.phase != "summary",
              (!run.live.redirecting || run.live.isPaused) else { return }
        submitNote(.summary, prompt: "给我结论", quote: nil)
        save()
    }

    private func submitNote(_ command: GroupCommand, prompt: String, quote: GroupQuote?) {
        guard var run = runs[selected], let j = chat.turns.indices.last else { return }
        let note = GroupNote(text: prompt, quote: quote, afterReplies: chat.turns[j].replies?.count ?? 0,
                             completedSteps: chat.turns[j].steps.count)
        if chat.turns[j].notes == nil { chats[index].turns[j].notes = [] }
        chats[index].turns[j].notes?.append(note)
        run.live.redirecting = true
        let pendingApproval = run.approval
        let wasPaused = run.live.isPaused
        runs[selected] = run
        run.worker.control(command, note: note)
        // A superseded approval must never authorize a different proposal.
        if let pendingApproval { _ = decide(false, for: pendingApproval.id) }
        if command == .summary && wasPaused { pauseGroup(false) }
    }

    @discardableResult
    func compactContext(consumingCommand: Bool = false) -> Bool {
        guard !busyHere else {
            materialNotices[selected] = "请等本轮结束后再压缩上下文。"
            return false
        }
        guard let anchor = chat.compactedContext() else {
            materialNotices[selected] = chat.book.historyCount == 0
                ? "当前不带历史对话，请先在上下文中开启最近对话。"
                : "当前话题至少需要两轮已完成的对话才能压缩。"
            return false
        }
        let previous = chat
        chats[index].contextCompaction = anchor
        // Persist the marker and the consumed command in one archive update.
        // Keep every attachment, delivery setting and parked draft intact.
        if consumingCommand && previous.isCompressCommand { chats[index].draft = "" }
        save()
        guard storageError.isEmpty else {
            chats[index] = previous
            return false
        }
        openInspector(tab: .context)
        return true
    }

    // A letter is a separate submission. Never take the ordinary composer’s
    // draft, files, delivery goal, blueprint or pending quote along with it.
    private var ordinaryAgents: [PersonalAgent] {
        let protected = Set(privateRoutes.values.compactMap(\.executorID))
        return personalAgents.filter { !protected.contains($0.id) }
    }
    // Preview a fresh department discussion without transferring conversation history or grants.
    func departmentDiscussion(for lead:PrivateRecipient) -> GroupDefinition? {
        guard case let .agent(id) = lead.id, !chat.memoryOnly,
              let host = ordinaryAgents.first(where: { $0.id == id }),
              let name = host.settings?.departmentName, !name.isEmpty else { return nil }
        let colleagues = ordinaryAgents.filter { $0.id != id && $0.settings?.inDepartment(name) == true }
        guard !colleagues.isEmpty, colleagues.count < GroupDefinition.memberLimit else { return nil }
        return GroupDefinition(title:name + " · 讨论",members:[host.member] + colleagues.map(\.member),
                               mode:.smart,workspaceTools:false)
    }
    var letterRecipients: [PersonalAgent] {
        guard let id = chat.contact?.member.agentID, !chat.memoryOnly, chat.group == nil,
              !chat.isArchivedDirect, ordinaryAgents.contains(where: { $0.id == id }) else { return [] }
        let department = chat.contact?.member.settings?.departmentName ?? ""
        let candidates = ordinaryAgents.filter { $0.id != id }
        guard !department.isEmpty else { return candidates }
        return candidates.filter { $0.settings?.inDepartment(department) == true } +
            candidates.filter { $0.settings?.inDepartment(department) != true }
    }
    var letterPermission: Bool {
        let settings = chat.contact?.member.settings
        return settings?.tools != .off && settings?.capabilities?.denied.contains("ask_agent") != true
    }
    func localRecipients(in origin: Chat) -> Set<UUID> {
        let key = origin.projectKey
        return Set(chats.compactMap { item in
            guard item.localOnly, item.group == nil, !item.isArchivedDirect,
                  item.projectKey == key else { return nil }
            return item.contact?.member.agentID
        })
    }
    @discardableResult
    func sendLetter(from source: UUID, to id: UUID, text: String) -> Bool {
        let body = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard selected == source, writable, !busyHere, canRun(chat), letterPermission,
              (1...800).contains(body.unicodeScalars.count),
              let peer = letterRecipients.first(where: { $0.id == id }),
              !hasCloudMember(chat) || !localRecipients(in: chat).contains(id) else { return false }
        let request = ["target": "agent/" + id.uuidString, "text": body]
        guard beginTurn(at: index, prompt: "给 \(peer.name) 发消息：\(body)", directMessage: request) else { return false }
        workflowChatID = nil
        return true
    }

    func send() {
        if chat.isCompressCommand {
            compactContext(consumingCommand: true)
            return
        }
        let rawDraft = chat.draft.trimmingCharacters(in: .whitespacesAndNewlines)
        let hasAttachments = !(chat.draftAttachments ?? []).isEmpty
        let goalText = chat.draftGoal?.requirement ?? ""
        let prompt = rawDraft.isEmpty ? (!goalText.isEmpty ? goalText : (hasAttachments ? "请按本轮要求处理附件并总结要点。" : "")) : rawDraft
        guard !prompt.isEmpty, !needsMention else { return }
        if !materialsCanSend { return }
        if liveHere {
            guard !hasAttachments, chat.draftGoal == nil else {
                materialNotices[selected] = "本轮进行中。附件和交付要求已保留，请在本轮结束后发送。"
                return
            }
            guard runs[selected] != nil else { return }
            let command = GroupCommand(prompt)
            let quote = chat.draftQuote
            consumeDraft(at: index)
            switch command {
            case .pause, .resume:
                pauseGroup(command == .pause)
            case .stop:
                stop(chatID: selected)
            case .steer, .summary:
                submitNote(command, prompt: prompt, quote: quote)
            }
            save()
            return
        }
        guard !busyHere, canRun(chat) else { return }
        if selectedBlueprint != nil && chat.draftGoal?.format.localTable == true {
            materialNotices[selected] = "本机表格导出需单独运行，请取消 SOP 或更换交付格式。"
            return
        }
        if beginTurn(at: index, prompt: prompt, blueprint: selectedBlueprint, userSubmission: true), showingWorkflow {
            workflowTurnID = nil
        }
    }

    func postRemoteMessage(_ body: [String: Any]) -> (Int, [String: Any]) {
        guard let suppliedID = body["requestID"] as? String, let requestID = UUID(uuidString: suppliedID),
              let raw = body["text"] as? String else { return (400, ["error": "消息或请求编号无效"]) }
        let prompt = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !prompt.isEmpty, prompt.utf8.count <= 32_768 else { return (400, ["error": "请输入 32 KB 以内的消息"]) }
        let targetID = (body["chat"] as? String).flatMap(UUID.init(uuidString:))
        if body["chat"] != nil && targetID == nil { return (400, ["error": "会话编号无效"]) }
        let recipient = body["recipient"] as? String
        guard body["recipient"] == nil || (recipient != nil && targetID == nil) else {
            return (400, ["error": "请选择一位私聊成员或一段会话"])
        }
        let newSession = body["newSession"] as? Bool == true
        let recipientKey = recipient ?? "assistant"
        for existing in chats {
            if let turn = existing.turns.first(where: { $0.remoteRequestID == requestID }) {
                let sameTarget = targetID.map { $0 == existing.id }
                    ?? (existing.kind == .direct && existing.agentMemoryKey == recipientKey)
                guard turn.question == prompt, sameTarget else {
                    return (409, ["error": "同一请求编号对应了不同的消息"])
                }
                return (200, ["ok": true, "chat": existing.id.uuidString])
            }
        }
        guard writable else {
            return (503, ["error": "请先在 Mac 上检查模型连接和会话存储"])
        }
        let position: Int
        var inserted = false
        if let targetID {
            guard let i = chats.firstIndex(where: { $0.id == targetID }) else { return (404, ["error": "找不到这段会话"]) }
            if let reason = chats[i].sendingUnavailableReason { return (409, ["error": reason]) }
            if let group = chats[i].group, group.mode == .mention,
               !group.hasRecipient(prompt) {
                return (400, ["error": "请在消息中 @ 一位成员，例如 @" + (group.members.first?.name ?? "主持人")])
            }
            position = i
        } else {
            if recipientKey == "assistant" && defaultAgentRemoved { return (409, ["error": "本地助手已删除，请选择其他成员。"]) }
            let directory = PrivateRecipient.directory(chats: chats, current: chat, agents: personalAgents,
                                                        includeAssistant: !defaultAgentRemoved)
            guard let person = directory.first(where: { $0.remoteID == recipientKey }) else {
                return (404, ["error": "成员已变更，请重新选择"])
            }
            if let existing = directSessions.existing(workspace: person.workspace, contact: person.contact,
                                                      behavior: newSession ? .createNew : .resumeLatest, preferIdle: true),
               let i = chats.firstIndex(where: { $0.id == existing.id }) {
                position = i
            } else {
                chats.insert(Chat(workspace: person.workspace, contact: person.contact), at: 0)
                inserted = true
                position = 0
            }
        }
        guard !isRunning(chats[position].id) else {
            if inserted { chats.remove(at: position) }
            return (409, ["error": "这段对话正在执行任务，请稍后再发或切换到其他会话"])
        }
        guard canRun(chats[position]) else {
            if inserted { chats.remove(at: position) }
            return (503, ["error": "请检查所选会话的模型连接"])
        }
        guard beginTurn(at: position, prompt: prompt, remoteID: requestID) else {
            if inserted { chats.remove(at: position) }
            return (503, ["error": "Mac 无法保存会话，本次任务未运行。请检查存储后重试。"])
        }
        return (200, ["ok": true, "chat": chats[position].id.uuidString])
    }

    @discardableResult
    func storeRoutine(_ rule: DesktopRoutine, for chatID: UUID, remove: Bool = false) -> Bool {
        guard writable, let i = chats.firstIndex(where: { $0.id == chatID }) else { return false }
        let previous = chats[i].routines
        var list = previous ?? []
        if let k = list.firstIndex(where: { $0.id == rule.id }) {
            guard list[k].state != .running || (!remove && rule.state == .running && list[k].lastTurnID == rule.lastTurnID) else { return false }
            if remove { list.remove(at: k) } else { list[k] = rule }
        } else {
            guard !remove && !chats.contains(where: { $0.routines?.contains(where: { $0.id == rule.id }) == true }) else { return false }
            list.append(rule)
        }
        chats[i].routines = list.isEmpty ? nil : list
        save()
        guard storageError.isEmpty else { chats[i].routines = previous; return false }
        return true
    }

    func beginRoutine(_ rule: DesktopRoutine, in chatID: UUID) -> Bool {
        guard let i = chats.firstIndex(where: { $0.id == chatID }), writable, storageError.isEmpty,
              let original = routine(rule.id, in: chatID), !original.requiresDecision,
              original.active, original.state != .running, !chats[i].isArchivedDirect,
              rule.workspace == chats[i].projectKey, rule.workspaceID == DesktopRoutine.folderIdentity(rule.workspace),
              rule.ownerKey == routineOwnerKey(chats[i]), !hasCloudMember(chats[i]), connection == .ready,
              !runningChats.contains(where: { Self.overlap($0.projectKey, rule.workspace) }) else { return false }
        return beginTurn(at: i, prompt: rule.prompt, routine: rule)
    }

    // Recover the receipt of an interrupted local write without sending any request to a model.
    func recoverInterruptedFiles() async {
        let pending = chats.flatMap { chat in
            chat.turns.filter { $0.state == .stopped && $0.finishedAt == nil && $0.outputRoot != nil && $0.checkpoint == nil }
                .map { (chat.id, $0) }
        }
        for (chatID, turn) in pending {
            guard let root = turn.outputRoot, !Task.isCancelled else { continue }
            let request: [String:Any] = ["op":"checkpoint", "action":"inspect", "workspace":root, "id":turn.id.uuidString]
            guard let event = try? await featureEngine().once(request, expecting:"checkpoint"),
                  let files = event.files, !files.isEmpty, event.id == turn.id.uuidString,
                  let i = chats.firstIndex(where: { $0.id == chatID }),
                  let j = chats[i].turns.firstIndex(where: { $0.id == turn.id && $0.checkpoint == nil }) else { continue }
            chats[i].turns[j].checkpoint = TurnCheckpoint(id:turn.id.uuidString,files:files)
            save()
        }
    }

    // A queued prompt is an independent submission. Do not consume a newer
    // draft or attach files, goals, a reply target or SOP staged in that pane.
    func launchDeskItem(_ id: UUID, prompt: String) throws -> UUID {
        guard writable, storageError.isEmpty, let i = chats.firstIndex(where: { $0.id == id }),
              groupEditor?.chatID != id, !creatingArena, runs[id] == nil,
              let engineScript, FileManager.default.isReadableFile(atPath: engineScript.path) else {
            throw GitIssue("会话、存储或执行组件暂不可用。")
        }
        let before = chats[i]
        guard beginTurn(at: i, prompt: prompt, queued: true), let turn = chats[i].turns.last else {
            chats[i] = before
            if storageError.isEmpty { save() }
            throw GitIssue("未能启动任务，请检查会话和工作区。")
        }
        return turn.id
    }

    // A companion can address a different chat without moving the Mac selection or replacing its draft.
    @discardableResult
    private func beginTurn(at position: Int, prompt: String, remoteID: UUID? = nil, reviewLink: GitWorkspace? = nil,
                           batch: Bool = false, arenaTurnID: UUID? = nil, routine: DesktopRoutine? = nil,
                           blueprint: SOPBlueprint? = nil, restart: WorkflowRestart? = nil,
                           missionTurnID: UUID? = nil, missionGate: VerificationGateConfig? = nil,
                           approvedPost: Bool = false, directMessage: [String:String]? = nil, queued: Bool = false,
                           userSubmission: Bool = false) -> Bool {
        let chat = chats[position]
        let actors = chat.group?.members ?? chat.contact.map { [$0.member] } ?? []
        if let bound = boundRoot(actors), (!chat.memoryOnly || chat.projectKey != Chat.canonicalDirectory(bound)) { return false }
        let workspace = reviewLink?.path ?? restart?.checkout?.path ?? chat.workspace
        if chat.memoryOnly && (remoteID != nil || workspace != chat.workspace || routine != nil || missionTurnID != nil || arenaTurnID != nil) { return false }
        guard !gitWriteInProgress(in: workspace, startingContender: arenaTurnID == nil ? nil : chat.id),
              runs[chat.id] == nil, chat.sendingUnavailableReason == nil,
              arenaTurnID != nil || !arenaReserved(chat) else { return false }
        let review = reviewLink != nil
        let fromComposer = !queued && directMessage == nil && !approvedPost && remoteID == nil && !review && arenaTurnID == nil && routine == nil && restart == nil && missionTurnID == nil
        let workflowSteps = restart?.steps ?? blueprint?.resolved(for: chat)
        let quote = fromComposer ? chat.draftQuote : nil
        let goal = fromComposer ? chat.draftGoal : routine?.goal
        var attachments: [ComposerAttachment] = restart?.files ?? (fromComposer ? (chat.draftAttachments ?? []) :
            (routine?.submitted.compactMap { file in
                guard let folder = routine?.folder, (file.name as NSString).lastPathComponent == file.name else { return nil }
                return ComposerAttachment(path: URL(fileURLWithPath:folder).appendingPathComponent(file.name).path,
                                          userSelected:true,expectedDigest:file.digest)
            } ?? []))
        if let routine, attachments.count != routine.submitted.count { return false }
        let id = chat.id
        var request: [String: Any] = ["op":"run", "workspace":workspace, "prompt":prompt, "nativeMacControl":true, "commandPolicy": commandPolicy.rawValue]
        request["chatID"] = chat.id.uuidString
        request["allowCloud"] = hasCloudMember(chat)
        if let link = reviewLink ?? restart?.checkout ?? chat.gitWorkspace { request["gitWorkspace"] = link.payload }
        if review || restart?.review == true { request["gitReview"] = true }
        if !localEndpoint.isEmpty { request["localUrl"] = localEndpoint }
        if !attachments.isEmpty {
            let expand = fromComposer ? chat.expandFoldersForTable :
                (goal?.format.expandsFolders == true || attachments.contains { $0.expandFoldersForTable == true })
            if expand { request["expandFoldersForTable"] = true }
            // Retain the exact reading mode for later review, paging and workflow retries.
            for i in attachments.indices where attachments[i].isDirectory == true {
                attachments[i].expandFoldersForTable = expand
            }
            if attachments.contains(where: { $0.reviewOnly == true }) { request["materialReview"] = true }
            let reviewed = fromComposer ? materialSelection(chat) : nil
            request["draftExtraction"] = reviewed?.extraction
            request["attachments"] = attachments.enumerated().map { offset, item in
                item.payload(verified: reviewed?.entry(offset))
            }
        }
        request["defaultModel"] = assistantSettings?.model
        request["defaultProvider"] = assistantSettings?.provider?.rawValue
        request["defaultEffort"] = assistantSettings?.effort
        if let defaults = assistantSettings {
            if defaults.temperature != 0 { request["defaultTemperature"] = defaults.temperature }
            if defaults.maxTokens != 4096 { request["defaultMaxTokens"] = defaults.maxTokens }
        }
        if arenaTurnID != nil {
            request["arenaContender"] = true
            request["nativeMacControl"] = false
        } else if workflowSteps == nil {
            if directMessage == nil {
                request["chatDirectory"] = ChatGroupDirectory(origin: chat, chats: chats, agents: personalAgents).payload
            }
            if routine == nil, request["materialReview"] as? Bool != true, chat.group == nil, !chat.memoryOnly {
                let directory = ChatGroupDirectory(origin: chat, chats: chats, agents: ordinaryAgents)
                request["squadDirectory"] = directory.delegationPayload(
                    defaults: assistantSettings, includeAssistant: !defaultAgentRemoved,
                    localPeers: localRecipients(in: chat), letters: AgentLetter.context(for: chat, in: chats),
                    manualLetter: directMessage != nil)
            }
        }
        let context = restart == nil ? chat.context(project: projects[chat.projectKey] ?? [], agentMemories: agentMemories) : TeamContext()
        // A workflow retry owns its own earlier history. Never include a later summary in it.
        let anchor = restart == nil ? chat.activeCompaction : nil
        let prior = restart?.history.filter { $0.isDirectLetter != true } ?? chat.modelTurns
        if userSubmission && fromComposer && !chat.memoryOnly && workflowSteps == nil &&
            attachments.isEmpty && quote == nil && goal == nil {
            request["lookupContext"] = chat.pendingLookup
        }
        if let group = chat.requestGroup(defaults: assistantSettings) {
            var payload = group.payload(in: chat.id)
            // One explicit composer submission owns a goal. A forwarded message,
            // saved blueprint, retry or quoted reply keeps its original routing.
            if userSubmission && fromComposer && workflowSteps == nil && quote == nil && group.mode.acceptsGoals {
                payload["goalDispatch"] = true
            }
            payload["sopSteps"] = workflowSteps?.map(\.payload)
            payload["workflowInputs"] = restart?.inputs
            payload["workflowPeers"] = restart?.peers
            payload["replyTo"] = quote?.payload
            payload["live"] = true
            payload["context"] = context.shared
            payload["memberContext"] = context.personal
            request["group"] = payload
            var history = prior.flatMap(\.groupHistory)
            if let anchor {
                history.insert(["speaker": "历史摘要", "text": anchor.marker + "\n" + anchor.summary], at: 0)
            }
            request["groupHistory"] = history
        } else {
            request["context"] = context.shared
            request["sopSteps"] = workflowSteps?.map(\.payload)
            request["workflowInputs"] = restart?.inputs
            var history = prior.flatMap {
                let rollback = $0.checkpoint?.restoredAt == nil ? "" : "\n[本轮文件改动已回滚]"
                return [["role":"user","content":$0.question], ["role":"assistant","content":$0.answer + rollback]]
            }
            if let anchor {
                history.insert(contentsOf: [["role": "user", "content": anchor.marker],
                                            ["role": "assistant", "content": anchor.summary]], at: 0)
            }
            request["history"] = history
            let mainSettings = chat.contact == nil ? assistantSettings : chat.contact?.member.settings
            let settings = chat.localOnly || chat.modelOverride != nil
                ? effectiveProfile(for: chat) : mainSettings
            if chat.localOnly {
                request["localOnly"] = true
                request["defaultProvider"] = ModelSource.local.rawValue
                request["defaultModel"] = settings?.model
                request["defaultEffort"] = settings?.effort
            }
            if let contact = chat.contact {
                var recipient = contact.member.payload
                recipient["settings"] = agentPayload(settings, actor: contact.remoteID)
                if arenaTurnID == nil, let groupID = contact.groupID, let group = chats.first(where: { $0.id == groupID })?.group,
                   group.members.contains(where: { $0.id == contact.member.id }) {
                    recipient["sourceGroup"] = ["id": groupID.uuidString, "title": group.title]
                }
                request["contact"] = recipient
            } else {
                request["settings"] = agentPayload(settings, actor: "assistant")
            }
        }
        if let directMessage {
            guard !chat.memoryOnly, request["squadDirectory"] != nil else { return false }
            request["directMessage"] = directMessage
            request["nativeMacControl"] = false
            request.removeValue(forKey: "context")
            request.removeValue(forKey: "history")
        }
        if fromComposer {
            consumeDraft(at: position)
        }
        request["goal"] = goal?.payload
        let attachedLabels = attachments.isEmpty ? nil : attachments.map { $0.displayLabel(workspace: chat.workspace) }
        var turn = Turn(question: prompt, replies: chat.group == nil ? nil : [],
                        startedAt: Date(), remoteRequestID: remoteID, quote: quote,
                        attachedFiles: attachedLabels, checkpointGitWorkspace: reviewLink)
        if directMessage != nil { turn.isDirectLetter = true }
        turn.sopSteps = workflowSteps
        turn.workflowSourceID = restart?.source
        turn.workflowInputs = restart?.inputs
        turn.workflowPeers = restart?.peers
        if restart?.review == true { turn.checkpointGitWorkspace = restart?.checkout }
        if let group = chat.group { turn.workflow = .planning(group) }
        if let assignedID = arenaTurnID ?? missionTurnID { turn.id = assignedID }
        if fromComposer, let source = intakeSources.removeValue(forKey:id), prompt.contains("【引用资料，仅供参考】") {
            replaceTargets[turn.id] = source
        }
        if var rule = routine {
            guard let k = chat.routines?.firstIndex(where: { $0.id == rule.id }) else { return false }
            turn.routineID = rule.id
            request["routine"] = rule.payload
            rule.lastTurnID = turn.id
            rule.state = .running
            rule.note = "本机执行中"
            rule.unread = false
            chats[position].routines?[k] = rule
        }
        turn.goal = goal
        turn.outputRoot = workspace
        turn.sourceFiles = attachments.isEmpty ? nil : attachments
        request["checkpointID"] = turn.id.uuidString
        request["verificationGate"] = (missionGate ?? chat.verificationGate)?.payload
        if chat.memoryOnly {
            let liveContext = currentSession(chat).contextTurns
            if let prior = volatileScopes[chat.id],
               liveContext.contains(where: { $0.id == prior.turn && $0.state == .complete }) {
                request["volatileScope"] = prior.payload
                request["volatileScopeCurrent"] = liveContext.last?.id == prior.turn
            }
            // Untrusted context for short follow-ups. No assistant replies or full transcript.
            request["volatileRequests"] = Array(liveContext.reversed().compactMap { turn -> String? in
                guard turn.state == .complete else { return nil }
                let raw = turn.isMemberPost == true ? turn.replies?.first?.text ?? "" : turn.question
                return raw.isEmpty || raw.count > 800 ? nil : raw
            }.prefix(4))
            request["approvedPost"] = approvedPost
            if userSubmission && fromComposer && quote == nil && workflowSteps == nil && directReadEnabled(chat) &&
                attachments.isEmpty && goal == nil && replaceTargets[turn.id] == nil && !rawRequestIsReference(prompt) {
                request["directUserRead"] = true
            }
            request["memoryOnly"] = true
            request["localOnly"] = true
            request["nativeMacControl"] = false
            request["defaultProvider"] = ModelSource.local.rawValue
            for key in ["chatDirectory", "squadDirectory", "checkpointID", "verificationGate", "goal",
                        "history", "groupHistory", "context", "attachments", "draftExtraction"] {
                request.removeValue(forKey: key)
            }
            if var group = request["group"] as? [String:Any] {
                // Target the quoted speaker without sending their message to the planner.
                request["volatileReplyMember"] = quote?.memberID
                var rules = group["rules"] as? [String:Any] ?? [:]
                rules["localOnly"] = true
                group["rules"] = rules
                for key in ["context", "memberContext", "replyTo"] { group.removeValue(forKey: key) }
                request["group"] = group
            }
        }
        if !queued, deskQueues[id]?.armed == true {
            pauseDeskQueue(id, reason: "本会话开始了另一项任务，请核对后继续队列。")
        }
        chats[position].turns.append(turn)
        save()
        // A retry must be able to find this request ID on disk before any tool runs.
        if (!fromComposer || workflowSteps != nil) && !storageError.isEmpty {
            chats[position] = chat
            return false
        }
        let engine = Engine(script: engineScript, supportDirectory: archiveURL.deletingLastPathComponent())
        var newRun = ChatRun(chatID: id, worker: engine, turnID: turn.id)
        newRun.modelDefaults = assistantSettings
        newRun.directUserRead = request["directUserRead"] as? Bool == true
        runs[id] = newRun
        do {
            try startChatEngine(engine, request: request, chatID: id)
        } catch {
            if missionTurnID != nil || queued {
                runs.removeValue(forKey: id)
                return false
            }
            handle(EngineEvent(kind: "error", text: error.localizedDescription), chatID: id)
            end(id)
            if review { return false }
        }
        if review {
            if batch { chats[position].gitReviewQueue = [] }
            else { chats[position].gitReviewDraft = nil }
            save()
        }
        return true
    }

    private func rawRequestIsReference(_ prompt: String) -> Bool {
        prompt.contains("【引用资料") || prompt.contains("\n>") || prompt.hasPrefix(">")
    }

    func featureEngine() -> Engine { Engine(script: engineScript, supportDirectory: archiveURL.deletingLastPathComponent()) }
    var featureDirectory: URL { archiveURL.deletingLastPathComponent() }

    // An old worker may still have events buffered on the main queue. Never
    // let it publish into a replacement turn, close it or release its waiters.
    private func startChatEngine(_ engine: Engine, request: [String:Any], chatID: UUID) throws {
        try engine.start(request: request, event: { [weak self, weak engine] event in
            guard let self, let engine, self.runs[chatID]?.worker === engine else { return }
            self.handle(event, chatID: chatID)
        }, ended: { [weak self, weak engine] code in
            guard let self, let engine, self.runs[chatID]?.worker === engine else { return }
            self.end(chatID, exitCode: code)
        })
    }
    private func handle(_ e: EngineEvent, chatID: UUID) {
        guard var run = runs[chatID], let i = chats.firstIndex(where: { $0.id == chatID }),
              let j = chats[i].turns.indices.last else { return }
        if let postID = run.reactingTo {
            // An already committed post must survive worker exit, silence and cancellation.
            guard !run.stopping, chats[i].turns[j].id == postID else { return }
            if e.kind == "error" { materialNotices[chatID] = "消息已发送，成员回应中断。\(e.text ?? "")" }
            guard ["considering", "speaking", "memberModel", "reply", "usage", "paused", "resumed"].contains(e.kind) else { return }
        }
        defer {
            if e.kind == "approval", syncMissionStages() { save() }
        }
        func track() {
            guard run.reactingTo == nil else { return }
            let group = chats[i].group, direct = chats[i].contact?.member
            chats[i].turns[j].trackWorkflow(e, group: group, direct: direct)
        }
        if (e.kind == "answer" || e.kind == "reply"), chats[i].memoryOnly,
           !run.stopping, let scope = e.detail {
            if scope.isEmpty || scope.utf8.count > 32768 {
                volatileScopes.removeValue(forKey: chatID)
            } else {
                volatileScopes[chatID] = (chats[i].turns[j].id,scope)
            }
        }
        switch e.kind {
        case "squadStart", "squadReply", "squadDone":
            guard !run.stopping, !chats[i].memoryOnly, var event = e.squadEvent else { return }
            if case .start(var record) = event, record.isPeer {
                record.letter = AgentLetter(event: e, origin: chats[i], agents: ordinaryAgents)
                event = .start(record)
            }
            event = event.withPortrait(for: e, chats: chats, agents: ordinaryAgents)
            guard chats[i].turns[j].applySquadEvent(event) else { return }
            if case .start(let consultation) = event {
                if e.label == "letter" { chats[i].turns[j].isDirectLetter = true }
                run.live.partial = ""
                run.activeTool = consultation.isPeer ? "ask_agent" : "consult_expert_squad"
                runs[chatID] = run
            } else if case .done = event, run.activeTool == "consult_expert_squad" || run.activeTool == "ask_agent" {
                run.activeTool = nil
                runs[chatID] = run
            }
            save()
        case "workflow", "stepOutput":
            track()
            if e.kind == "stepOutput" {
                run.live.partial = ""
                runs[chatID] = run
            }
            save()
        case "routineOffline":
            guard chats[i].turns[j].routineID != nil else { break }
            chats[i].turns[j].routineOffline = true
            chats[i].turns[j].state = .stopped
            chats[i].turns[j].answer = e.text ?? "本机模型离线，尚未执行。"
            save()
            connect()
        case "materialProgress":
            chats[i].turns[j].materialProgress = "正在读取 " + (e.code ?? "") + " / " + (e.detail ?? "") + "  " + (e.text ?? "")
        case "materials":
            chats[i].turns[j].materials = e.materials
            chats[i].turns[j].materialProgress = nil
            save()
        case "resultInfo":
            if let entries=e.materials { chats[i].turns[j].materials = entries }
            chats[i].turns[j].resultInfo = e.text
            save()
        case "parallel":
            track()
            run.live.concurrent = e.models ?? []
            run.live.fragments = [:]
            run.live.queue = []
            run.speaking = nil
            run.activeTool = nil
            runs[chatID] = run
        case "schedule":
            track()
            if e.name == "draft_queue" {
                run.live.queue = e.models ?? []
                runs[chatID] = run
                break
            }
            if e.name == "team" {
                // A rolling dispatch adds a worker. The latest board owns
                // the active set and the other workers' live text.
                run.speaking = nil
                run.activeTool = nil
                run.live.phase = "execute"
                run.live.queue = []
                runs[chatID] = run
                break
            }
            run.live.roundtable = e.name == "roundtable"
            run.live.concurrent = []
            run.live.fragments = [:]
            run.live.queue = e.models ?? []
            run.live.phase = e.phase ?? ""
            run.live.interaction = nil
            run.live.peerTarget = nil
            runs[chatID] = run
            if let owner = e.target, !owner.isEmpty { chats[i].turns[j].ownerID = owner }
        case "peer_board":
            guard !run.stopping, chats[i].group == nil, !chats[i].memoryOnly,
                  chats[i].turns[j].state == .working, let tasks = e.tasks, !tasks.isEmpty else { return }
            chats[i].turns[j].teamBoard = tasks
            chats[i].turns[j].teamPhase = "peer"
            run.live.partial = ""
            run.activeTool = tasks.contains(where: { !$0.unreachable && ["in_progress", "pending"].contains($0.status) })
                ? "delegate_tasks" : nil
            runs[chatID] = run
            save()
        case "team_board":
            if let tasks = e.tasks {
                chats[i].turns[j].teamBoard = tasks
                let active = tasks.filter { $0.status == "in_progress" }.compactMap(\.assignee)
                if run.live.phase == "execute" || !active.isEmpty || chats[i].turns[j].teamPhase == "execute" {
                    run.live.concurrent = active
                    run.live.fragments = run.live.fragments.filter { active.contains($0.key) }
                    if active.isEmpty { run.speaking = nil; run.live.partial = "" }
                    runs[chatID] = run
                }
                track()
                save()
            }
        case "team_phase":
            if let phase = e.phase, ["kickoff", "plan", "execute", "review", "summary"].contains(phase) {
                chats[i].turns[j].teamPhase = phase
                run.live.phase = phase
                run.live.concurrent = e.models ?? []
                run.live.fragments = [:]
                run.live.queue = []
                run.live.partial = ""
                run.speaking = nil
                run.activeTool = nil
                runs[chatID] = run
                track()
                save()
            }
        case "team_message":
            if let from = e.from, let to = e.to ?? e.target, let text = e.text {
                let item = TeamMessage(id: e.id ?? UUID().uuidString, from: from, to: to, text: text,
                                       fromName: e.fromName, toName: e.toName,
                                       kind: e.messageKind ?? "message", replyTo: e.replyTo)
                if chats[i].turns[j].teamMessages == nil { chats[i].turns[j].teamMessages = [] }
                // Equal answers can be legitimate replies to different questions.
                if !(chats[i].turns[j].teamMessages ?? []).contains(where: { $0.id == item.id }) {
                    chats[i].turns[j].teamMessages?.append(item)
                }
                save()
            }
        case "team_consult":
            if let from = e.from, let to = e.to ?? e.target, let question = e.question ?? e.text,
               let answer = e.answer ?? e.detail ?? e.error {
                let item = TeamConsult(id: e.id ?? UUID().uuidString, from: from, to: to,
                                       question: question, answer: answer,
                                       fromName: e.fromName, toName: e.toName,
                                       mode: e.mode ?? "consult", replyTo: e.replyTo, error: e.error)
                if chats[i].turns[j].teamConsults == nil { chats[i].turns[j].teamConsults = [] }
                if !(chats[i].turns[j].teamConsults ?? []).contains(where: {
                    $0.id == item.id && $0.mode == item.mode && $0.answer == item.answer
                }) { chats[i].turns[j].teamConsults?.append(item) }
                save()
            }
        case "paused":
            if run.live.pausing { run.live.paused = true; run.live.pausing = false; runs[chatID] = run }
        case "resumed":
            run.live.paused = false
            runs[chatID] = run
        case "accepted":
            if let k = chats[i].turns[j].notes?.firstIndex(where: { $0.id.uuidString == e.id }) {
                let count = chats[i].turns[j].replies?.count ?? 0
                let steps = chats[i].turns[j].steps.count
                chats[i].turns[j].notes?[k].afterReplies = count
                chats[i].turns[j].notes?[k].completedSteps = steps
                chats[i].turns[j].notes?[k].accepted = true
                track()
                run.live.redirecting = chats[i].turns[j].notes?.contains(where: { !$0.accepted }) == true
                run.live.partial = ""
                run.live.queue = []
                run.live.interaction = nil
                run.live.peerTarget = nil
                run.live.concurrent = []
                run.live.fragments = [:]
                run.speaking = nil
                run.activeTool = nil
                runs[chatID] = run
                save()
            }
        case "delta":
            if !run.stopping, !run.live.redirecting, let text = e.text {
                track()
                if let id = e.member, run.live.concurrent.contains(id) {
                    run.live.fragments[id, default: ""].append(text)
                    runs[chatID] = run
                } else if e.member == nil, run.live.concurrent.count == 1, let only = run.live.concurrent.first {
                    run.live.fragments[only, default: ""].append(text)
                    runs[chatID] = run
                } else if e.member == nil {
                    run.live.partial.append(text)
                    runs[chatID] = run
                }
            }
        case "model":
            modelName = e.text ?? modelName
            if let updated = e.models { models = updated }
            if let endpoint = e.label { detectedLocalEndpoint = endpoint }
            if let engineTitle = e.detail { detectedEngineLabel = engineTitle }
            connection = .ready
        case "approval":
            guard let id = e.id, let command = e.command, !run.stopping else { return }
            if run.live.redirecting {
                run.worker.decide(id, allow: false)
                return
            }
            let name = chats[i].group?.members.first { $0.id == e.member }?.name ?? chats[i].contact?.member.name ?? "本地助手"
            if e.name == "webPage" {
                do {
                    let actor = e.member ?? ""
                    guard run.approval == nil, run.webTask == nil, command.utf8.count < 16384,
                          canControlMac(in: chats[i], member:e.member),
                          accessFor(chats[i],member:e.member).denied.contains("web_page") == false else {
                        throw CheckpointIssue("本轮未启用独立网页。")
                    }
                    let request = try JSONDecoder().decode(WebAction.self,from:Data(command.utf8))
                    let browser = run.webReaders[actor] ?? BackgroundWeb()
                    run.webReaders[actor] = browser
                    let explanation = try browser.preview(request)
                    runs[chatID] = run
                    if let explanation {
                        let warning = macUsesCloud(in:chats[i],member:e.member) ? "\n读取的网页正文将提供给所选云端模型。" : ""
                        run.approval = Approval(id:id,chatID:chatID,command:explanation+warning,speaker:name,
                            question:chats[i].turns[j].question,isMCP:false,webRequest:request,macMember:e.member)
                        runs[chatID] = run
                    } else { executeWeb(request, id:id, chatID:chatID, member:actor) }
                } catch {
                    run.worker.decide(id,allow:false,native:["code":"page_unavailable","error":error.localizedDescription])
                }
                return
            }
            if e.name == "macControl" {
                guard run.approval == nil, run.macOperation == nil, command.utf8.count <= 100_000,
                      let request = try? JSONDecoder().decode(MacUIRequest.self, from: Data(command.utf8)),
                      canControlMac(in: chats[i], member: e.member), allowedMac(request,in:chats[i],member:e.member) else {
                    run.worker.decide(id, allow: false, native: ["code":"tools_unavailable","error":"该成员的工具权限或群聊工作区工具未开启。"])
                    return
                }
                guard MacControl.authorized else {
                    run.worker.decide(id, allow: false, native: ["code":"accessibility_denied","error":MacControl.permissionError])
                    return
                }
                let grant = MacEditGrant(app: request.app, member: e.member)
                let cloudRead = request.observes && macUsesCloud(in: chats[i], member: e.member)
                if !run.live.isPaused && ((request.observes && (!cloudRead || run.macReadGrants.contains(grant))) ||
                    (request.routineEdit && run.macEditGrants.contains(grant))) {
                    executeMac(request, id: id, chatID: chatID, member:e.member)
                } else {
                    let preview = cloudRead ? "读取 " + request.app + " 的窗口文字并发送给所选云端模型。本轮仅授权这位成员读取这个 App。" : (e.label ?? request.app)
                    let mode = request.background == true ? "后台控件 · " : request.observes ? "" : "允许操作前台窗口 · "
                    run.approval = Approval(id: id, chatID: chatID, command: mode + preview,
                                            speaker: name, question: chats[i].turns[j].question, isMCP: false,
                                            isMacUI: true, macRequest: request, macMember: e.member)
                    runs[chatID] = run
                }
                return
            }
            var post: GroupPost?
            if e.name == "chatGroup" {
                do {
                    guard run.approval == nil, command.utf8.count <= 32_768 else { throw ChatActionIssue("群操作请求无效。") }
                    let proposal = try JSONDecoder().decode(ChatGroupCommand.self, from: Data(command.utf8))
                    let plan = try prepareChatAction(proposal, origin: chats[i], speaker: e.member)
                    run.approval = Approval(id: id, chatID: chatID, command: plan.preview, speaker: name,
                                            question: chats[i].turns[j].question, isMCP: false, groupAction: plan)
                    runs[chatID] = run
                } catch {
                    run.worker.decide(id, allow: false, message: error.localizedDescription)
                }
                return
            }
            if e.name == "groupPost" {
                guard let c = chats[i].contact, (c.member.settings?.tools ?? .inherit) == .inherit, let groupID = c.groupID, !isRunning(groupID), e.target == groupID.uuidString,
                      let g = chats.first(where: { $0.id == c.groupID })?.group, g.title == e.label,
                      let m = g.members.first(where: { $0.id == c.member.id }),
                      !command.isEmpty, command.unicodeScalars.count <= 4000,
                      chats[i].turns[j].postedTo == nil else {
                    run.worker.decide(id, allow: false)
                    return
                }
                post = GroupPost(groupID: groupID, title: g.title, member: m.publicIdentity, text: command,
                                 inviteReplies: g.allowsReplies(to: command, request: chats[i].turns[j].question))
            }
            if e.name == "mcp", run.directUserRead {
                // A forwarded task, a replay and a second call cannot inherit this gesture.
                run.directUserRead = false
                runs[chatID] = run
                if run.approval == nil, !run.live.isPaused, !run.deniedRequest, directReadEnabled(chats[i]),
                   let scope = e.readScope, let route = privateRoutes[chats[i].projectKey],
                   scope == route.directReadPin,
                   (chats[i].group == nil ? e.member == nil :
                        (route.executorID?.uuidString == e.member && chats[i].group?.members.contains(where: { $0.id == e.member }) == true)) {
                    run.worker.decide(id, allow: true)
                    return
                }
            }
            run.approval = Approval(id: id, chatID: chatID, command: post?.preview ?? command, speaker: name,
                                    question: chats[i].turns[j].notes?.last(where: { $0.accepted })?.text ?? chats[i].turns[j].question,
                                    isMCP: e.name == "mcp", commandPrefix: e.name == "command" ? e.prefix : nil, isMacUI: e.name == "macUI" || e.name == "foreground", post: post)
            runs[chatID] = run
        case "usage":
            track()
            var usage = chats[i].turns[j].usage ?? ModelUsage()
            usage.record(input: e.inputTokens, output: e.outputTokens)
            chats[i].turns[j].usage = usage
            if let member = e.member {
                var totals = chats[i].turns[j].memberUsage ?? [:]
                totals[member, default: ModelUsage()].record(input: e.inputTokens, output: e.outputTokens)
                chats[i].turns[j].memberUsage = totals
            }
            save()
        case "commandRulesChanged":
            commandRulesRevision += 1
        case "checkpoint":
            if let key = e.id, key == chats[i].turns[j].id.uuidString, let files = e.files, !files.isEmpty {
                chats[i].turns[j].checkpoint = TurnCheckpoint(id: key, files: files)
                save()
            }
        case "delivery":
            if let report = e.report {
                chats[i].turns[j].deliveryReport = report
                save()
            }
        case "toolStart":
            track()
            run.live.partial = ""
            run.activeTool = e.name
            runs[chatID] = run
        case "tool":
            run.activeTool = chats[i].turns[j].consultations?.last(where: { $0.state == .working })
                .map { $0.isPeer ? "ask_agent" : "consult_expert_squad" }
            runs[chatID] = run
            let speaker = chats[i].group?.members.first(where: { $0.id == e.member })?.name
            chats[i].turns[j].steps.append(ToolStep(name: e.name ?? "", label: e.label ?? "", ok: e.ok ?? false, detail: e.detail ?? "", speaker: speaker, code: e.code))
            track()
            save()
        case "blackboard":
            guard chats[i].group != nil, let board = e.blackboard else { return }
            chats[i].turns[j].blackboard = board
            save()
        case "interaction":
            guard !run.stopping, !run.live.redirecting, let member = e.member, member == run.speaking,
                  let phase = e.phase, RoundtableInteraction(rawValue: phase) != nil else { return }
            run.live.interaction = phase
            run.live.peerTarget = e.target
            runs[chatID] = run
            track()
        case "plan":
            if let planSteps = e.plan, !planSteps.isEmpty {
                chats[i].turns[j].plan = planSteps
                track()
                if let note = e.detail, !note.isEmpty {
                    chats[i].turns[j].planNote = note
                }
                save()
            }
        case "memberModel":
            if let id = e.member, let model = e.replyModel, chats[i].group?.members.contains(where: { $0.id == id }) == true {
                run.replyModels[id] = model
                runs[chatID] = run
            }
        case "considering":
            run.live.partial = ""
            run.live.interaction = nil
            run.speaking = nil
            run.activeTool = "considering"
            runs[chatID] = run
        case "planning":
            track()
            run.speaking = e.member
            run.activeTool = "plan_group"
            runs[chatID] = run
        case "speaking":
            track()
            run.live.phase = e.phase ?? ""
            run.live.interaction = e.phase.flatMap { RoundtableInteraction(rawValue: $0)?.rawValue }
            run.live.peerTarget = e.target
            run.live.partial = ""
            run.speaking = e.member
            run.activeTool = nil
            runs[chatID] = run
        case "reply":
            if let id = e.member, e.stepID?.hasPrefix("team-") != true {
                run.live.concurrent.removeAll { $0 == id }
                run.live.fragments[id] = nil
            }
            run.live.partial = ""
            runs[chatID] = run
            if let m = chats[i].group?.members.first(where: { $0.id == e.member }), let text = e.text {
                if !chats[i].memoryOnly {
                    chats[i].turns[j].lookupContext = e.lookupContext
                }
                let count = chats[i].turns[j].steps.count
                let interaction = e.phase.flatMap { RoundtableInteraction(rawValue: $0)?.rawValue }
                chats[i].turns[j].replies?.append(GroupReply(member: m.publicIdentity, text: text, summary: e.phase == "summary",
                                                             completedSteps: count, replyModel: e.replyModel, phase: e.phase, stepID: e.stepID,
                                                             interaction: interaction, peerTarget: e.target, voluntary: e.voluntary))
                track()
                save()
            }
        case "handoff":
            if let k = chats[i].turns[j].replies?.indices.last,
               chats[i].turns[j].replies?[k].member.id == e.member,
               let target = chats[i].group?.members.first(where: { $0.id == e.target }),
               let task = e.text {
                chats[i].turns[j].replies?[k].handoff = GroupHandoff(recipient: target.name, task: task, phase: e.phase)
                track()
                save()
            }
        case "done":
            chats[i].turns[j].state = .complete
            chats[i].turns[j].finishWorkflow()
            run.speaking = nil
            runs[chatID] = run
            save()
        case "answer":
            if chats[i].turns[j].postedTo == nil {
                chats[i].turns[j].answer = e.text ?? ""
                if !chats[i].memoryOnly {
                    chats[i].turns[j].lookupContext = e.lookupContext
                }
                if chats[i].turns[j].usage != nil {
                    let resolved = effectiveProfile(for: chats[i])
                    chats[i].turns[j].cloudLabel = chats[i].localOnly ? nil : resolved.cloudLabel
                }
            }
            chats[i].turns[j].state = .complete
            chats[i].turns[j].finishWorkflow()
            save()
        case "error":
            // A serial group can still fail during a later assignment after saving a chat action.
            guard chats[i].turns[j].postedTo == nil || chats[i].turns[j].state == .working else { break }
            chats[i].turns[j].answer = e.text ?? "任务失败"
            chats[i].turns[j].state = .failed
            chats[i].turns[j].finishWorkflow()
            save()
            connect()
        default: break
        }
    }

    private func end(_ id: UUID, exitCode: Int32 = -1) {
        guard let finishedRun = runs.removeValue(forKey: id) else { return }
        finishedRun.macOperation?.cancel()
        finishedRun.webTask?.cancel()
        for browser in finishedRun.webReaders.values { browser.cancel() }
        if finishedRun.reactingTo != nil { return }
        if let i = chats.firstIndex(where: { $0.id == id }), let j = chats[i].turns.indices.last {
            chats[i].turns[j].finishedAt = Date()
            chats[i].turns[j].stopConsultations()
            if chats[i].turns[j].state == .working {
                chats[i].turns[j].state = finishedRun.stopping ? .stopped : .failed
                chats[i].turns[j].answer = finishedRun.stopping ? "任务已停止。已完成的工具操作列在执行记录中。" : "任务进程意外结束。可以查看执行记录后继续。"
            }
            chats[i].turns[j].finishWorkflow()
            let turn = chats[i].turns[j]
            if let ruleID = turn.routineID, let k = chats[i].routines?.firstIndex(where: { $0.id == ruleID }) {
                chats[i].routines?[k].settle(turn, now: Date())
            }
        }
        arenaContenderEnded(id)
        save()
        finishDeskTurn(id, run: finishedRun, exitCode: exitCode)
        if !finishedRun.stopping, let post = finishedRun.pendingPost, storageError.isEmpty {
            respondToPost(post, in: id)
        }
    }

    @discardableResult
    func decide(_ allow: Bool, for id: String, allowEditingForTurn: Bool = false, rememberPrefix: Bool = false) -> Bool {
        guard let targetEntry = runs.first(where: { $0.value.approval?.id == id }) else { return false }
        let chatID = targetEntry.key
        var run = targetEntry.value
        guard let pending = run.approval, !run.stopping else { return false }
        if !allow { run.deniedRequest = true }
        run.approval = nil
        runs[chatID] = run
        if syncMissionStages() { save() }
        if let request = pending.webRequest {
            if allow && !run.live.isPaused { executeWeb(request,id:id,chatID:chatID,member:pending.macMember ?? "") }
            else { run.worker.decide(id,allow:false) }
            return true
        }
        if let request = pending.macRequest {
            guard allow, !run.live.isPaused, let chat = chats.first(where: { $0.id == chatID }),
                  canControlMac(in: chat, member: pending.macMember), allowedMac(request,in:chat,member:pending.macMember) else {
                run.worker.decide(id, allow: false)
                return true
            }
            if request.observes {
                run.macReadGrants.insert(MacEditGrant(app: request.app, member: pending.macMember))
                runs[chatID] = run
            }
            if allowEditingForTurn && request.routineEdit {
                run.macEditGrants.insert(MacEditGrant(app: request.app, member: pending.macMember))
                runs[chatID] = run
            }
            executeMac(request, id: id, chatID: chatID, member:pending.macMember)
            return true
        }
        if let plan = pending.groupAction {
            guard allow else {
                run.worker.decide(id, allow: false, message: "已取消，群聊没有更改。")
                return true
            }
            do {
                let receipt = try commitChatAction(plan, originID: chatID)
                var directory: [String: Any]?
                if run.live.phase != "chatAction", let origin = chats.first(where: { $0.id == chatID && $0.group != nil }) {
                    directory = ChatGroupDirectory(origin: origin, chats: chats, agents: personalAgents).payload
                }
                run.worker.decide(id, allow: true, message: receipt, chatDirectory: directory)
                return true
            } catch {
                run.worker.decide(id, allow: false, message: error.localizedDescription)
                return false
            }
        }
        if allow, let post = pending.post {
            let committed = deliver(post, fromChat: chatID)
            run.worker.decide(pending.id, allow: committed)
            return committed
        }
        // The worker writes to the turn's resolved workspace and signals after the rule is on disk.
        run.worker.decide(pending.id, allow: allow, rememberPrefix: allow && rememberPrefix && pending.commandPrefix != nil)
        return true
    }

    private func prepareChatAction(_ command: ChatGroupCommand, origin: Chat, speaker: String?, createID: UUID = UUID()) throws -> ChatGroupPlan {
        guard writable else { throw ChatActionIssue(storageError) }
        guard let turn = origin.turns.last, turn.state == .working, turn.postedTo == nil else {
            throw ChatActionIssue("这次请求已经结束。")
        }
        let policy = origin.group?.members.first(where: { $0.id == speaker })?.settings?.tools
            ?? (origin.group == nil && origin.contact == nil ? assistantSettings?.tools : origin.contact?.member.settings?.tools)
        guard (policy ?? .inherit) == .inherit else { throw ChatActionIssue("这位 Agent 的工具权限为只读或关闭。") }
        let directory = ChatGroupDirectory(origin: origin, chats: chats, agents: personalAgents)
        var plan = try directory.plan(command, speaker: speaker, createID: createID)
        plan.privateTask = boundRoot(plan.group.members) != nil && plan.group.workspaceTools != false
        guard (origin.id == plan.target || !isRunning(plan.target)), groupEditor?.chatID != plan.target else {
            throw ChatActionIssue("目标群正在运行或编辑，请稍后再试。")
        }
        return plan
    }

    private func commitChatAction(_ approved: ChatGroupPlan, originID: UUID) throws -> String {
        guard let i = chats.firstIndex(where: { $0.id == originID }), let j = chats[i].turns.indices.last else {
            throw ChatActionIssue("原对话已关闭。")
        }
        let plan = try prepareChatAction(approved.command, origin: chats[i], speaker: approved.speaker, createID: approved.target)
        guard plan.target == approved.target, plan.preview == approved.preview,
              plan.writer.id == approved.writer.id, plan.group.members.map(\.id) == approved.group.members.map(\.id) else {
            throw ChatActionIssue("群或成员已经变更，请重新确认。")
        }
        let before = chats
        let now = Date()
        var turn = chats[i].turns[j]
        turn.postedTo = plan.target
        turn.answer = plan.receipt
        if chats[i].group == nil || runs[originID]?.live.phase == "chatAction" {
            turn.state = .complete
        }
        turn.steps.append(ToolStep(name: plan.tool, label: plan.group.title, ok: true, detail: plan.receipt, speaker: plan.writer.name))
        var destination: Turn?
        if let text = plan.message {
            let reply = GroupReply(member: plan.writer, text: text, summary: false)
            if plan.target == originID {
                turn.replies?.append(reply)
                turn.postedMessageID = reply.id
            } else {
                destination = Turn(question: "", state: .complete, replies: [reply], startedAt: now, finishedAt: now, isMemberPost: true)
                turn.postedMessageID = destination?.id
            }
        }
        if let actor = chats[i].group?.members.first(where: { $0.id == plan.speaker }) {
            if plan.target != originID || plan.command.kind != .post {
                turn.replies?.append(GroupReply(member: actor.publicIdentity, text: plan.receipt, summary: false))
            }
        }
        if let group = chats[i].group, let reply = turn.replies?.last {
            turn.trackWorkflow(EngineEvent(kind: "tool"), group: group, direct: nil)
            turn.workflow?.complete(reply, group: group)
        }
        chats[i].turns[j] = turn
        if plan.command.kind == .create {
            let groupChat = Chat(id: plan.target, workspace: chats[i].projectDirectory, turns: destination.map { [$0] } ?? [], group: plan.group)
            chats.insert(bindPrivateAgent(groupChat), at: 0)
        } else if let k = chats.firstIndex(where: { $0.id == plan.target }) {
            chats[k].group = plan.group
            chats[k] = bindPrivateAgent(chats[k], existing:before[k])
            if let destination { chats[k].turns.append(destination) }
        }
        save()
        guard storageError.isEmpty else { chats = before; throw ChatActionIssue(storageError) }
        if plan.inviteReplies, let post = (destination ?? turn).replies?.last {
            if plan.privateTask, plan.target != originID,
               let k = chats.firstIndex(where: { $0.id == plan.target }), chats[k].memoryOnly {
                // A newly approved first task goes straight to the authorized reader.
                // Approval of every data access is still separate. Never replay on load.
                _ = beginTurn(at:k, prompt:post.text, approvedPost:true)
            } else if plan.target == originID {
                runs[originID]?.pendingPost = post
            } else {
                respondToPost(post, in: plan.target)
            }
        }
        return plan.receipt
    }

    // Commit the private receipt and public message before any optional response.
    private func deliver(_ post: GroupPost, fromChat sourceChatID: UUID) -> Bool {
        guard writable, let i = chats.firstIndex(where: { $0.id == sourceChatID }),
              let c = chats[i].contact, c.groupID == post.groupID, c.member.id == post.member.id,
              let j = chats[i].turns.indices.last, chats[i].turns[j].state == .working,
              chats[i].turns[j].postedTo == nil,
              let g = chats.firstIndex(where: { $0.id == post.groupID }), i != g, !isRunning(post.groupID),
              let group = chats[g].group, group.title == post.title,
              group.members.contains(where: { $0.id == post.member.id && $0.name == post.member.name }) else { return false }
        let previous = chats[i].turns[j]
        let now = Date()
        let reply = GroupReply(member: post.member, text: post.text, summary: false)
        chats[g].turns.append(Turn(question: "", state: .complete, replies: [reply],
                                   startedAt: now, finishedAt: now, isMemberPost: true))
        chats[i].turns[j].postedTo = post.groupID
        chats[i].turns[j].postedMessageID = chats[g].turns.last?.id
        chats[i].turns[j].answer = "已发送到「\(post.title)」：\(post.text)"
        chats[i].turns[j].state = .complete
        chats[i].turns[j].steps.append(ToolStep(name: "send_to_group", label: post.title,
                                               ok: true, detail: "", speaker: post.member.name))
        save()
        if !storageError.isEmpty {
            chats[g].turns.removeLast()
            chats[i].turns[j] = previous
            return false
        }
        if post.inviteReplies { respondToPost(reply, in: post.groupID) }
        return true
    }

    // Only a newly committed public post enters this path. Restoring history,
    // saving a draft and receiving a voluntary reply never enqueue another run.
    private func respondToPost(_ post: GroupReply, in id: UUID) {
        guard writable, !isRunning(id), let room = chats.first(where: { $0.id == id }),
              !room.memoryOnly, var group = room.group, group.peerInitiative,
              let turn = room.turns.last, turn.state == .complete, turn.replies?.last?.id == post.id,
              group.members.contains(where: { $0.id != post.member.id && $0.settings?.participation != "mention" }) || group.hasRecipient(post.text)
        else { return }
        group.workspaceTools = false
        for index in group.members.indices {
            let actor = group.members[index]
            group.members[index].settings = room.modelProfile(member: actor, defaults: assistantSettings, forceLocal: true)
        }
        var payload = group.payload(in:id)
        payload["live"] = true
        var request: [String: Any] = ["op": "run", "prompt": "群内消息", "group": payload,
            "peerPost": ["member": post.member.id, "name": post.member.name, "text": post.text]]
        if !localEndpoint.isEmpty { request["localUrl"] = localEndpoint }
        let engine = featureEngine()
        runs[id] = ChatRun(chatID: id, worker: engine, reactingTo: turn.id, activeTool: "considering")
        do {
            try startChatEngine(engine, request: request, chatID: id)
        } catch {
            runs.removeValue(forKey: id)
            materialNotices[id] = "消息已发送，暂时无法启动成员讨论。"
        }
    }

    private func macUsesCloud(in chat: Chat, member: String?) -> Bool {
        if chat.localOnly { return false }
        let actor = chat.group?.members.first { $0.id == member }
        return effectiveProfile(for: chat, member: actor).source.cloud
    }

    private func canControlMac(in chat: Chat, member: String?) -> Bool {
        if let group = chat.group {
            guard group.workspaceTools == true, let actor = group.members.first(where: { $0.id == member }) else { return false }
            return (actor.settings?.tools ?? .inherit) == .inherit
        }
        let policy = chat.contact.map { $0.member.settings?.tools ?? .inherit } ?? assistantSettings?.tools ?? .inherit
        return !chat.isArchivedDirect && policy == .inherit
    }

    private func accessFor(_ chat: Chat, member:String?) -> MemberAccess {
        if let group = chat.group {
            return group.members.first(where: { $0.id == member })?.settings?.capabilities ?? MemberAccess()
        }
        if let contact = chat.contact { return contact.member.settings?.capabilities ?? MemberAccess() }
        return assistantSettings?.capabilities ?? MemberAccess()
    }

    private func allowedMac(_ request:MacUIRequest,in chat:Chat,member:String?) -> Bool {
        let access = accessFor(chat,member:member)
        return !access.denied.contains("mac_ui") && (access.apps.isEmpty || access.apps.contains(where:{ $0.lowercased() == request.app.lowercased() })) &&
            (request.takeover != true || access.mode == .takeover) &&
            (access.mode != .background || request.background == true)
    }

    private func executeWeb(_ request:WebAction,id:String,chatID:UUID,member:String) {
        guard var run = runs[chatID], !run.stopping, let browser = run.webReaders[member] else { return }
        run.webTask = Task { @MainActor [weak self] in
            var reply: [String:Any]
            do { reply = try await browser.perform(request) }
            catch { reply = ["error":error.localizedDescription,"code":"page_unavailable"] }
            guard let self, var latest = self.runs[chatID],latest.webReaders[member] === browser,!latest.stopping else { return }
            latest.webTask = nil
            self.runs[chatID] = latest
            latest.worker.decide(id,allow:reply["error"]==nil,native:reply)
        }
        runs[chatID] = run
    }

    func pauseWork(_ paused:Bool, chatID:UUID, reason:String? = nil) {
        guard var run = runs[chatID], !run.stopping,run.arenaSession == nil else { return }
        run.live.pausing = paused
        run.live.paused = false
        run.pauseReason = paused ? reason : nil
        if paused {
            run.macOperation?.cancel()
            run.webTask?.cancel()
            run.macReadGrants.removeAll()
            run.macEditGrants.removeAll()
        }
        runs[chatID] = run
        run.worker.control(paused ? .pause : .resume)
    }

    func revokeControl(_ grant:MacEditGrant,chatID:UUID) {
        guard var run = runs[chatID] else { return }
        if run.macOperation?.grant == grant { run.macOperation?.cancel() }
        run.macEditGrants.remove(grant)
        run.macReadGrants.remove(grant)
        runs[chatID] = run
    }

    private func executeMac(_ request: MacUIRequest, id: String, chatID: UUID, member:String?) {
        guard var run = runs[chatID], !run.stopping else { return }
        let operation = MacInvocation(MacEditGrant(app:request.app,member:member))
        run.macOperation = operation
        runs[chatID] = run
        MacControl.queue.async { [weak self] in
            guard self != nil else { return }
            let result = MacControl.response(request, cancelled: { operation.isCancelled })
            DispatchQueue.main.async { [weak self] in
                guard let self, var current = self.runs[chatID], current.macOperation === operation else { return }
                current.macOperation = nil
                self.runs[chatID] = current
                if !current.stopping {
                    if let code = result["code"] as? String, ["stale_window","stale_element","outcome_unknown"].contains(code) {
                        self.pauseWork(true,chatID:chatID,reason:"目标已变化或回执不完整。请先核对窗口，再继续。")
                    }
                    current.worker.decide(id, allow: result["error"] == nil, native: result)
                }
            }
        }
    }

    func stop(chatID: UUID? = nil) {
        let target = chatID ?? (runs[selected] != nil ? selected : running)
        guard let target, var run = runs[target] else { return }
        run.stopping = true
        run.macOperation?.cancel()
        run.webTask?.cancel()
        for browser in run.webReaders.values { browser.cancel() }
        run.macEditGrants.removeAll()
        run.macReadGrants.removeAll()
        run.approval = nil
        runs[target] = run
        if let i = chats.firstIndex(where: { $0.id == target }), let j = chats[i].turns.indices.last,
           chats[i].turns[j].stopConsultations() { save() }
        run.worker.cancel()
        if let session = run.arenaSession {
            for child in session.pending { stop(chatID: child) }
        }
    }

    func shutdown() {
        deskQueues.removeAll()
        volatileScopes.removeAll()
        confirmEachRead.removeAll()
        routineRunner.shutdown()
        handoff.shutdown()
        remote.stop()
        for id in Array(runs.keys) { stop(chatID: id) }
        probe?.cancel()
        save()
    }
}

// MARK: - Parallel Git worktrees

extension Workspace {
    func arenaSettings(_ person: PrivateRecipient) -> AgentSettings {
        guard let member = person.contact?.member else { return assistantSettings ?? AgentSettings() }
        return (member.settings ?? AgentSettings()).resolved(using: assistantSettings)
    }

    func arenaModelLabel(_ person: PrivateRecipient) -> String {
        let settings = arenaSettings(person)
        let local = settings.model.isEmpty ? modelName : settings.model
        return settings.cloudLabel ?? (local.isEmpty ? "本机模型" : "本机 · " + local)
    }

    func startArena(repository: GitRepository, recipients: [PrivateRecipient], prompt: String,
                    verification: Bool = true, judge: PrivateRecipient?, command: String = "",
                    mission: MissionLaunch? = nil) async throws {
        let task = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !task.isEmpty else { throw GitIssue("请填写赛马需求。") }
        guard (2...4).contains(recipients.count), Set(recipients.map(\.remoteID)).count == recipients.count else {
            throw GitIssue("请选择 2 至 4 位不同的选手。")
        }
        let people = recipients + [judge].compactMap { $0 }
        let profiles = people.map(arenaSettings)
        let localOnly = mission.map { $0.card.localOnly == true } ?? chat.localOnly
        guard !localOnly || !profiles.contains(where: { $0.source.cloud }) else {
            throw GitIssue("当前会话仅限本机，请选择本机选手和裁判。")
        }
        for (person, profile) in zip(people, profiles) {
            if let issue = profile.validation { throw GitIssue(person.name + " · " + issue) }
            if !profile.source.cloud && connection != .ready {
                throw GitIssue("请先连接「\(person.name)」使用的本机模型。")
            }
        }
        let title = String((mission?.card.title ?? task).split(whereSeparator: \.isWhitespace).joined(separator: " ").prefix(32))
        let parent = UUID()
        let gate = VerificationGateConfig(enabled: verification, command: command.trimmingCharacters(in: .whitespacesAndNewlines))
        let batch = try await createGitBatch(repository: repository, recipients: recipients, title: title, arena: true,
                                             mission: mission) { participants in
            let available = mission.map { self.arenaCandidates(in: $0.workspace) } ?? self.privateRecipients
            for (person, profile) in zip(people, profiles) {
                guard let current = available.first(where: { $0.id == person.id }),
                      self.arenaSettings(current) == profile else { throw GitIssue("Agent 或模型已变化，请重新选择。") }
            }
            var children = participants
            for index in children.indices {
                children[index].customTitle = "赛马 · \(children[index].recipient) · \(title)"
                children[index].verificationGate = gate
                children[index].arenaParentID = parent
            }
            let contenders = zip(children, recipients).map { child, person in
                ArenaContender(chatID: child.id, turnID: UUID(), member: child.contact?.member.publicIdentity,
                               model: self.arenaModelLabel(person))
            }
            let battle = ArenaBattle(repository: repository, verification: verification, judgeName: judge?.name,
                                     judgeModel: judge.map(self.arenaModelLabel), contenders: contenders)
            let turn = Turn(question: task, startedAt: Date(), arena: battle)
            var controller = Chat(id: parent, workspace: repository.repository, turns: [turn], customTitle: "赛马擂台 · " + title)
            if mission?.card.localOnly == true { controller.directLocalOnly = true }
            return [controller] + children
        }
        guard let turn = batch.first?.turns.first, let battle = turn.arena else { return }
        let session = ArenaSession(turnID: turn.id, contenders: battle.contenders, judge: judge == nil ? nil : profiles.last)
        runs[parent] = ChatRun(chatID: parent, worker: featureEngine(), arenaSession: session, activeTool: "并行赛马")
        // beginTurn only spawns a process. Do not await one engine before starting the next.
        for entry in battle.contenders {
            guard let position = chats.firstIndex(where: { $0.id == entry.chatID }) else { continue }
            if !beginTurn(at: position, prompt: task, arenaTurnID: entry.turnID) {
                arenaContenderEnded(entry.chatID)
            }
        }
    }

    private func arenaContenderEnded(_ id: UUID) {
        guard let player = chats.first(where: { $0.id == id }), let parent = player.arenaParentID,
              let session = runs[parent]?.arenaSession, session.pending.remove(id) != nil,
              let i = chats.firstIndex(where: { $0.id == parent }), var battle = chats[i].turns.first?.arena,
              let k = battle.contenders.firstIndex(where: { $0.chatID == id }) else { return }
        battle.contenders[k].collect(player.turns.last)
        chats[i].turns[0].arena = battle
        guard session.pending.isEmpty else { return }
        runs[parent]?.activeTool = "汇总 Git 改动"
        Task { await collectArena(parent: parent, session: session) }
    }

    private func collectArena(parent: UUID, session: ArenaSession) async {
        guard let turn = chats.first(where: { $0.id == parent })?.turns.first, var battle = turn.arena else { return }
        let service = gitService
        await withTaskGroup(of: (Int, GitStats?, String?).self) { group in
            for (index, player) in battle.contenders.enumerated() {
                let link = chats.first { $0.id == player.chatID && $0.arenaParentID == parent }?.gitWorkspace
                group.addTask {
                    guard let link else { return (index, nil, "工作树已移除。") }
                    do {
                        let result = try await service.request(GitStats.self, GitRequest(op: "stats", link: link))
                        return (index, result, nil)
                    } catch { return (index, nil, error.localizedDescription) }
                }
            }
            for await (index, stats, issue) in group {
                battle.contenders[index].stats = stats
                battle.contenders[index].statsError = issue
            }
        }
        guard let i = chats.firstIndex(where: { $0.id == parent }), let run = runs[parent],
              run.arenaSession === session, chats[i].turns.first?.id == session.turnID else { return }
        chats[i].turns[0].arena = battle
        save()
        guard !run.stopping, session.judge != nil, battle.contenders.filter(\.producedResult).count >= 2 else {
            if !run.stopping && session.judge != nil { session.error = "产出结果的选手不足两位，已跳过裁判评分。" }
            finishArena(parent: parent, session: session)
            return
        }
        runs[parent]?.activeTool = "裁判评分"
        do {
            let request = try session.judgeRequest(question: turn.question, battle: battle, endpoint: localEndpoint)
            try run.worker.start(request: request, event: { [weak self] event in
                guard let self, self.runs[parent]?.arenaSession === session else { return }
                switch event.kind {
                case "usage": self.handle(event, chatID: parent)
                case "answer": session.answer = event.text
                case "error": session.error = event.text ?? "裁判未返回结果。"
                default: break
                }
            }, ended: { [weak self] code in
                if code != 0 || session.answer == nil {
                    session.error = session.error ?? "裁判推理中断，请手动审阅方案。"
                }
                self?.finishArena(parent: parent, session: session)
            })
        } catch {
            session.error = error.localizedDescription
            finishArena(parent: parent, session: session)
        }
    }

    private func finishArena(parent: UUID, session: ArenaSession) {
        guard let i = chats.firstIndex(where: { $0.id == parent }), let run = runs[parent],
              run.arenaSession === session, var battle = chats[i].turns.first?.arena else { return }
        if run.stopping { battle.notice = "已停止赛马，保留各选手的改动。" }
        else if let issue = session.error { battle.notice = issue }
        else if let answer = session.answer {
            do { try battle.applyVerdict(answer) }
            catch { battle.notice = error.localizedDescription }
        }
        chats[i].turns[0].arena = battle
        chats[i].turns[0].answer = battle.transcript
        chats[i].turns[0].finishedAt = Date()
        chats[i].turns[0].state = run.stopping ? .stopped : .complete
        runs.removeValue(forKey: parent)
        save()
    }
}

extension Workspace {
    // Bind both ends of adoption to the original archive entries. Never infer
    // the target from the current folder or an Agent's most recent conversation.
    private func arenaCandidate(turnID: UUID, chatID: UUID) throws -> GitWorkspace {
        guard writable, !busyHere, !arenaWrites.contains(selected),
              let turn = chat.turns.first, turn.id == turnID, turn.state != .working,
              let battle = turn.arena, battle.winnerChatID == nil,
              let entry = battle.contenders.first(where: { $0.chatID == chatID }), entry.eligible,
              let child = chats.first(where: { $0.id == chatID && $0.arenaParentID == selected }),
              child.turns.first?.id == entry.turnID, let link = child.gitWorkspace,
              child.workspace == link.path, link.repository == chat.workspace,
              link.repository == battle.repository.repository, link.base == battle.repository.base,
              link.commonDir == battle.repository.commonDir, link.repositoryBranch == battle.repository.branch else {
            throw GitIssue("赛马或工作树状态已改变，请回到原擂台核对。")
        }
        let paths = [link.repository, link.path]
        let busyPaths = Array(gitWrites) + Array(restoringCheckpoints.values) + runningChats.map(\.projectKey)
        guard !paths.contains(where: { path in busyPaths.contains { Self.overlap(path, $0) } }) else {
            throw GitIssue("主仓库或选手工作树正在使用，请等任务完成后再合入。")
        }
        return link
    }

    func checkArenaMerge(turnID: UUID, chatID: UUID) async throws -> GitMergeCheck {
        let link = try arenaCandidate(turnID: turnID, chatID: chatID)
        let check = try await gitService.request(GitMergeCheck.self, GitRequest(op: "checkMerge", storage: worktreeStorage, link: link))
        guard try arenaCandidate(turnID: turnID, chatID: chatID) == link else {
            throw GitIssue("工作树已变化，请重新预检。")
        }
        return check
    }

    @discardableResult
    func adoptArenaWinner(turnID: UUID, chatID: UUID, expectedSnapshot: String) async throws -> GitMergeResult {
        let link = try arenaCandidate(turnID: turnID, chatID: chatID)
        guard !expectedSnapshot.isEmpty else { throw GitIssue("请先预检并确认合入。") }
        let parent = selected
        let message = "采纳方案 · " + (chats.first { $0.id == chatID }?.title ?? link.branch)
        arenaWrites.insert(parent)
        gitWrites.formUnion([link.repository, link.path])
        defer {
            gitWrites.subtract([link.repository, link.path])
            arenaWrites.remove(parent)
        }
        save()
        guard storageError.isEmpty else { throw GitIssue(storageError) }
        let request = GitRequest(op: "applyWinner", storage: worktreeStorage, link: link,
                                 commitMessage: message, expectedSnapshot: expectedSnapshot)
        let result = try await gitService.request(GitMergeResult.self, request)
        guard let i = chats.firstIndex(where: { $0.id == parent }), var battle = chats[i].turns.first?.arena else {
            throw GitIssue("已合入 \(result.commitHash)，但无法更新原擂台。")
        }
        battle.winnerChatID = chatID
        battle.commitHash = result.commitHash
        battle.mergedFiles = result.changedFiles
        battle.mergedAt = Date()
        chats[i].turns[0].arena = battle
        chats[i].turns[0].answer = battle.transcript
        save()
        if !storageError.isEmpty { throw GitIssue("已合入 \(result.commitHash)。" + storageError) }
        return result
    }

    func arenaLosers(_ battle: ArenaBattle, parent: UUID) -> [Chat] {
        guard let winner = battle.winnerChatID else { return [] }
        return battle.contenders.compactMap { entry in
            guard entry.chatID != winner else { return nil }
            return chats.first { $0.id == entry.chatID && $0.arenaParentID == parent && $0.gitWorkspace != nil }
        }
    }

    // Retire only the losing checkouts, preserving each transcript and any
    // unmerged commits. Save the detached owner before removing its directory.
    func cleanupArenaLosers(turnID: UUID) async throws -> [String] {
        let parent = selected
        guard writable, !busyHere, !arenaWrites.contains(parent),
              let turn = chat.turns.first, turn.id == turnID, let battle = turn.arena,
              battle.commitHash != nil, battle.winnerChatID != nil else { throw GitIssue("请先确认已采纳的方案。") }
        let losers = arenaLosers(battle, parent: parent)
        for child in losers {
            guard let link = child.gitWorkspace, child.workspace == link.path,
                  link.repository == battle.repository.repository, link.base == battle.repository.base,
                  link.commonDir == battle.repository.commonDir, canWriteCheckout(link),
                  !chats.contains(where: { $0.id != child.id && ($0.projectKey == link.path || $0.projectKey.hasPrefix(link.path + "/")) }) else {
                throw GitIssue("「\(child.title)」的工作树正在使用或已变化。")
            }
        }
        let paths = losers.compactMap { $0.gitWorkspace?.path }
        arenaWrites.insert(parent)
        gitWrites.formUnion(paths)
        defer { gitWrites.subtract(paths); arenaWrites.remove(parent) }
        var warnings = [String]()
        for child in losers {
            guard let link = child.gitWorkspace, let i = chats.firstIndex(where: { $0.id == child.id }) else { continue }
            chats[i].arenaRetired = true
            chats[i].gitWorkspace = nil
            save()
            do {
                guard storageError.isEmpty else { throw GitIssue(storageError) }
                let result = try await gitService.request(GitRemovalResult.self, GitRequest(op: "remove", storage: worktreeStorage, link: link))
                if !result.branchRemoved { warnings.append(result.warning ?? "保留未合入的分支 " + link.branch) }
            } catch {
                if let j = chats.firstIndex(where: { $0.id == child.id }) {
                    chats[j].gitWorkspace = link
                    chats[j].arenaRetired = nil
                    save()
                }
                warnings.append(child.title + " · " + error.localizedDescription)
            }
        }
        return warnings
    }
}

@MainActor extension Workspace {
    @discardableResult
    func saveBlueprint(name: String, turn: Turn) -> String? {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (1...48).contains(name.count) else { return "蓝图名称需要 1 至 48 个字符。" }
        guard !(SOPBlueprint.presets + blueprints).contains(where: { $0.name == name }) else {
            return "已存在同名蓝图，请换一个名称。"
        }
        guard turn.state != .working, let graph = turn.inferredWorkflow(group: chat.group, direct: chat.contact?.member)
        else { return "请在本轮结束后保存流程。" }
        let steps = SOPBlueprint.template(nodes: graph.nodes, direct: chat.group == nil)
        guard (1...12).contains(steps.count) else { return "蓝图需要 1 至 12 个可执行步骤。" }
        blueprints.insert(SOPBlueprint(name: name, steps: steps), at: 0)
        save()
        if !storageError.isEmpty { blueprints.removeFirst(); return storageError }
        return nil
    }

    func deleteBlueprint(_ id: UUID) {
        guard blueprints.contains(where: { $0.id == id }) else { return }
        blueprints.removeAll { $0.id == id }
        for i in chats.indices {
            if chats[i].draftBlueprintID == id { chats[i].draftBlueprintID = nil }
            if chats[i].parkedDraft?.blueprintID == id { chats[i].parkedDraft?.blueprintID = nil }
        }
        save()
    }

    func attachBlueprint(_ id: UUID?) {
        guard !busyHere, id == nil || (SOPBlueprint.presets + blueprints).contains(where: { $0.id == id }) else { return }
        chats[index].draftBlueprintID = id
        save()
    }

    @discardableResult
    func rerunWorkflow(turnID: UUID, nodeID: String, replacement: GroupMember? = nil) -> String? {
        let original = chat
        guard !busyHere, restoringCheckpoints[selected] == nil, original.sendingUnavailableReason == nil,
              let source = original.turns.first(where: { $0.id == turnID }),
              let node = source.workflow?.nodes.first(where: { $0.id == nodeID }) else {
            return "此会话暂时无法重跑，请先结束当前任务。"
        }
        let peer = workflowCandidates(for: node).first { $0.id == replacement?.id }
        guard replacement == nil || peer != nil else { return "接手成员已不可用，请重新选择。" }
        guard var restart = original.workflowRestart(turnID: turnID, nodeID: nodeID, replacement: peer) else {
            return "无法提取本步与后续分工。请检查是否有 1 至 12 个可执行步骤。"
        }
        var destination = original
        // A guest never becomes a member of the source conversation. Carry only
        // the explicitly selected task and its upstream results into a new chat.
        if let peer, original.group?.members.contains(where: { $0.id == peer.id }) != true {
            guard let agent = personalAgents.first(where: { $0.id == peer.agentID }) else { return "该 Agent 已移除。" }
            if var group = original.group {
                guard group.joinIssue(agent) == nil else { return "这位 Agent 无法加入当前编队。" }
                group.members.append(peer)
                group.title = String(("重跑 · " + group.title).prefix(40))
                destination = Chat(workspace: original.workspace, group: group,
                                   modelOverride: original.modelOverride, memberModels: original.memberModels)
            } else {
                destination = Chat(workspace: original.workspace, contact: agent.contact)
                destination.directLocalOnly = original.localOnly ? true : nil
                destination.customTitle = String(("重跑 · " + original.title).prefix(44))
            }
            destination.verificationGate = original.verificationGate
            restart.history = []
        }
        if let group = destination.group {
            for step in restart.steps {
                if let id = step.memberID, !group.members.contains(where: { $0.id == id && $0.name == step.memberName }) {
                    return "历史步骤中的成员已变更，请重新指派或保存为蓝图后套用。"
                }
            }
        }
        guard canRun(destination) else { return "当前模型或工作区不可用，请检查连接与工作区状态。" }
        let fork = destination.id != original.id
        if fork { chats.insert(destination, at: 0) }
        let position = fork ? 0 : index
        guard beginTurn(at: position, prompt: restart.prompt, restart: restart) else {
            if fork { chats.removeFirst() }
            return storageError.isEmpty ? "本次重跑未启动，请检查工作区和模型。" : storageError
        }
        if fork { select(destination.id) }
        showWorkflow()
        return nil
    }
}

// Detaching or archiving a card suppresses only its linked automatic projection.
// The chat, its other turns, the checkout and every approval remain intact.
extension Workspace {
    func removeMission(_ row: MissionRow, requeue: Bool = false) throws {
        guard !dispatchingMissions.contains(row.id),
              let current = missionRows().first(where: { $0.id == row.id && $0.live == row.live }),
              current.card == row.card, current.approvals.isEmpty, !current.working,
              current.chat.map({ arenaWrites.contains($0.id) }) != true,
              !requeue || (!row.live && row.stage != .backlog) else {
            throw ChatActionIssue("任务仍在运行、等待审批或已经变化。请核对最新状态。")
        }
        let oldMissions = missions, oldChats = chats
        if let i = chats.firstIndex(where: { $0.id == row.card.linkedChatID }),
           let j = chats[i].turns.firstIndex(where: { $0.id == row.card.linkedTurnID }) {
            chats[i].turns[j].missionDismissed = true
        }
        if !row.live, let index = missions.firstIndex(where: { $0.id == row.id }) {
            if requeue {
                var card = missions[index]
                card.linkedChatID = nil
                card.linkedTurnID = nil
                card.dispatchLabel = nil
                card.stage = .backlog
                card.updatedAt = Date()
                missions[index] = card
            } else { missions.remove(at: index) }
        }
        save()
        if !storageError.isEmpty {
            missions = oldMissions
            chats = oldChats
            throw ChatActionIssue(storageError)
        }
    }
}
