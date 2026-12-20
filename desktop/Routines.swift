import AppKit
import SwiftUI
import Foundation
import CryptoKit

struct MonitoredFile: Codable, Equatable {
    let name: String
    let tag: String
    let digest: String
}

struct ScanReport: Decodable {
    var folderID: String
    var files: [MonitoredFile]
    var skipped: Int
    var delayed: Int
}

struct DesktopRoutine: Identifiable, Codable, Equatable {
    enum Trigger: String, Codable, CaseIterable, Identifiable {
        case manual = "手动复用", daily = "每天", weekly = "每周", interval = "固定间隔", folder = "有新文件时"
        var id: Self { self }
        var timed: Bool { self == .daily || self == .weekly || self == .interval }
    }
    enum Status: String,Codable {
        case ready = "已就绪", paused = "已暂停", offline = "等待本机模型", running = "执行中", review = "待核实", missed = "待补跑", waiting = "等待空闲"
    }
    var id = UUID()
    var title = ""
    var prompt = ""
    var goal: DeliveryGoal?
    var workspace = ""
    var workspaceID = ""
    var trigger = Trigger.manual
    var hour = 9
    var minute = 0
    var weekday = 2
    var interval = 60
    var folder: String?
    var folderID: String?
    var allowNewFiles = false
    var allowWorkspace = false
    var includeExisting = false
    var next: Date?
    var lastDate: Date?
    var lastTurnID: UUID?
    var seen = Set<String>()
    var snapshot = [MonitoredFile]()
    var submitted = [MonitoredFile]()
    var state = Status.ready
    var note = ""
    var unread = false
    var ownerKey = ""
    var canEdit: Bool { state != .running && state != .review }
    var active: Bool { trigger != .manual && state != .paused }
    var requiresDecision: Bool { state == .review || state == .missed }
    var schedule: String {
        let hm = String(format:"%02d:%02d",hour,minute)
        switch trigger {
        case .daily: return "每天 " + hm
        case .weekly: return ["周日","周一","周二","周三","周四","周五","周六"][max(1,min(weekday,7))-1] + " " + hm
        case .interval: return "每 \(interval) 分钟"
        case .folder: return "新文件 · " + ((folder ?? "") as NSString).lastPathComponent
        case .manual: return "手动模板"
        }
    }
    func nextTime(after now: Date, calendar: Calendar = .current) -> Date? {
        switch trigger {
        case .daily, .weekly:
            var match = DateComponents()
            if trigger == .weekly { match.weekday = weekday }
            match.hour = hour; match.minute = minute; match.second = 0
            return calendar.nextDate(after:now,matching:match,matchingPolicy:.nextTime)
        case .interval: return now.addingTimeInterval(TimeInterval(max(1,interval))*60)
        default: return nil
        }
    }
    func due(_ now:Date) -> Bool {
        guard active, !requiresDecision, state != .running else {return false}
        return trigger == .folder || state == .offline || state == .waiting || (next ?? now) <= now
    }
    mutating func recover() {
        guard state == .running else {return}
        state = .review
        unread = true
        note = "上次运行已中断，可能已有成果。请核对回执后再处理，未自动重发。"
    }
    func fresh(_ files:[MonitoredFile]) -> [MonitoredFile] {
        var known = seen
        return Array(files.filter { known.insert($0.digest).inserted }.prefix(16))
    }
    mutating func settle(_ turn:Turn,now:Date) {
        guard turn.routineID == id && lastTurnID == turn.id else {return}
        lastDate = now
        if turn.routineOffline == true, turn.steps.isEmpty, turn.checkpoint == nil {
            state = .offline; note = "没有执行工具，连接恢复后继续。"
            return
        }
        unread = true
        if turn.state == .complete && !turn.steps.contains(where:{!$0.ok}) &&
           !(turn.materials ?? []).contains(where: { $0.state == "failed" || $0.incomplete == true }) &&
           !(turn.plan ?? []).contains(where: { $0.status == .blocked }) &&
           (!allowNewFiles || goal?.format == nil || goal?.format == .auto || !turn.resultFiles.isEmpty) {
            seen.formUnion(submitted.map(\.digest))
            note = "完成" + (submitted.isEmpty ? "" : " · \(submitted.count) 份资料") + " · \(turn.resultFiles.count) 个文件"
            submitted = []
            state = .ready
            next = nextTime(after:now)
        } else {
            state = .review
            note = "本次未完整交付。请先查看执行记录和已生成文件，不会自动重复写入。"
        }
    }
    mutating func acknowledge(retry:Bool,now:Date) {
        guard requiresDecision else { return }
        if !retry { seen.formUnion(submitted.map(\.digest)) }
        submitted = []
        state = retry ? .waiting : .ready
        unread = false
        next = retry ? now : nextTime(after:now)
        note = retry ? "已确认重新执行" : "已核实，跳过这次执行"
    }
    var payload:[String:Any] {
        var data:[String:Any] = ["id":id.uuidString,"allowNewFiles":allowNewFiles,"allowWorkspace":allowWorkspace,
                                 "workspace":workspace,"workspaceID":workspaceID]
        data["folder"] = folder
        data["folderID"] = folderID
        return data
    }
    static func folderIdentity(_ path:String) -> String? {
        var info = stat()
        guard lstat(path,&info)==0, (info.st_mode & S_IFMT) == S_IFDIR else {return nil}
        return "\(UInt32(bitPattern:info.st_dev)):\(info.st_ino)"
    }
}

struct RoutineEditorRequest: Identifiable {
    let id = UUID()
    let chatID:UUID
    var value: DesktopRoutine
}

extension Workspace {
    // Freeze the identities, capabilities and model route approved when the rule was saved.
    func routineOwnerKey(_ chat: Chat) -> String {
        var scope:[String:Any] = ["recipient":chat.group == nil ? chat.agentMemoryKey : chat.id.uuidString,
                                   "endpoint": localEndpoint]
        if let group = chat.group { scope["group"] = group.payload }
        else { scope["contact"] = chat.contact?.member.payload }
        scope["defaults"] = assistantSettings?.payload
        if let choice = chat.modelOverride { scope["model"] = [choice.source.rawValue, choice.name] }
        if let choices = chat.memberModels, !choices.isEmpty {
            scope["memberModels"] = choices.mapValues { [$0.source.rawValue, $0.name] }
        }
        guard let data = try? JSONSerialization.data(withJSONObject: scope, options: [.sortedKeys]) else { return "" }
        return SHA256.hash(data:data).map { String(format:"%02x",$0) }.joined()
    }
    var outstandingRoutines: [(UUID,DesktopRoutine)] {
        chats.flatMap { chat in (chat.routines ?? []).filter { $0.unread || $0.requiresDecision }.map { (chat.id,$0) } }
    }
    var keepForRoutines: Bool { chats.contains { ($0.routines ?? []).contains(where:\.active) } }
    func routine(_ id:UUID, in chatID:UUID) -> DesktopRoutine? {
        chats.first(where: { $0.id == chatID })?.routines?.first(where: { $0.id == id })
    }
    func editRoutine(from turn:Turn?=nil,existing:DesktopRoutine?=nil) {
        let current = chat
        var rule = existing ?? DesktopRoutine()
        if existing == nil {
            rule.prompt = turn?.question ?? current.draft
            rule.goal = turn == nil ? current.draftGoal : turn?.goal
            let subject = rule.goal?.requirement.trimmingCharacters(in:.whitespacesAndNewlines) ?? ""
            let text = subject.isEmpty ? rule.prompt : subject
            let sentence = text.split(whereSeparator:{ "。\n？！".contains($0) }).first.map(String.init) ?? text
            let compact = sentence.split(whereSeparator:\.isWhitespace).joined(separator:" ")
            rule.title = compact.count > 42 ? String(compact.prefix(41)) + "…" : compact
            rule.workspace = current.projectKey
            rule.ownerKey = routineOwnerKey(current)
        }
        openInspector(tab:.tasks)
        routineEditor = RoutineEditorRequest(chatID:current.id,value:rule)
    }
    func showRoutine(_ rule:DesktopRoutine,chatID:UUID) {
        guard chats.contains(where:{ $0.id == chatID }) else {return}
        select(chatID)
        studioSection = .chat
        var updated = rule
        updated.unread = false
        _ = storeRoutine(updated,for:chatID)
        if let id = rule.lastTurnID, chat.turns.first(where:{$0.id==id})?.hasResults == true {
            inspectResults(id)
        } else { openInspector(tab:.tasks) }
        bringChatWindowForward?()
    }
}

/// A single app-owned timer checks persisted rules. No separate launch daemon or default jobs.
@MainActor final class RoutineRunner {
    private weak var store: Workspace?
    private var timer: Timer?
    private var wake: NSObjectProtocol?
    private var active = Set<UUID>()
    private var checks: [UUID:[CheckedContinuation<Void,Never>]] = [:]
    private var nextProbe = Date.distantPast
    func start(_ store:Workspace) {
        self.store = store
        guard timer == nil else {return}
        let t = Timer(timeInterval:25,repeats:true) { [weak self] _ in
            Task { @MainActor in await self?.tick() }
        }
        t.tolerance = 3
        timer = t
        RunLoop.main.add(t,forMode:.common)
        wake = NSWorkspace.shared.notificationCenter.addObserver(forName:NSWorkspace.didWakeNotification,object:nil,queue:.main) { [weak self] _ in
            Task { @MainActor in await self?.tick() }
        }
        Task { [weak self,weak store] in await store?.recoverInterruptedFiles(); await self?.tick() }
    }
    func shutdown() {
        timer?.invalidate(); timer = nil
        if let wake { NSWorkspace.shared.notificationCenter.removeObserver(wake) }
        wake = nil
        store = nil
    }
    func scan(_ rule:DesktopRoutine,baseline:Bool=false) async throws -> ScanReport {
        guard let store,let folder = rule.folder else { throw CheckpointIssue("请选择用于读取资料的文件夹。") }
        var request: [String:Any] = ["op":"scanInputs","folder":folder,"baseline":baseline]
        request["folderID"] = rule.folderID
        request["prior"] = Dictionary(rule.snapshot.map { ($0.name,["tag":$0.tag,"digest":$0.digest]) },uniquingKeysWith:{ a,_ in a })
        return try await store.featureEngine().localReply(request,as:ScanReport.self)
    }

    func configure(_ input:DesktopRoutine,for id:UUID,now:Date = Date()) async throws {
        guard let store,let chat=store.chats.first(where:{$0.id==id}),!chat.isArchivedDirect else { throw CheckpointIssue("原会话不可用。") }
        var rule = input
        let previous = store.routine(rule.id,in:id)
        guard previous?.canEdit != false else { throw CheckpointIssue("请先核查上次运行结果。") }
        guard !rule.title.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
              !rule.prompt.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
              rule.prompt.utf8.count <= 24000 else { throw CheckpointIssue("请填写任务名称与指令，指令最多 24 KB。") }
        let root = chat.projectKey
        guard let identity = DesktopRoutine.folderIdentity(root) else { throw CheckpointIssue("工作目录不可用。") }
        rule.workspace = root
        rule.workspaceID = identity
        rule.ownerKey = store.routineOwnerKey(chat)
        guard !rule.ownerKey.isEmpty else { throw CheckpointIssue("无法确认任务的接收人。") }
        guard (0...23).contains(rule.hour), (0...59).contains(rule.minute), (1...7).contains(rule.weekday),
              (1...10080).contains(rule.interval), rule.title.count <= 96 else {
            throw CheckpointIssue("请检查执行时间和任务名称，名称最多 96 字。")
        }
        if let goal = rule.goal, goal.format == .quotes, !goal.days.isEmpty, !(0...36500).contains(Int(goal.days) ?? -1) {
            throw CheckpointIssue("到货天数应在 0 到 36500 之间，也可留空。")
        }
        if rule.trigger != .manual {
            guard !store.hasCloudMember(chat) else { throw CheckpointIssue("自动执行仅限本机模型。请使用本机成员，或启用群内仅本机协作。") }
            if rule.trigger == .folder && rule.folder == nil { throw CheckpointIssue("请明确选择监听目录。") }
            if rule.goal?.format.localTable == true && (rule.folder == nil || !rule.allowNewFiles) {
                throw CheckpointIssue("附件清单和比价表需要资料目录和新建文件权限。")
            }
            if let format = rule.goal?.format, format != .auto, !rule.allowNewFiles {
                throw CheckpointIssue("交付文件需要允许新建成果，或改选自动并仅在聊天中回答。")
            }
            if rule.allowNewFiles {
                let settings: AgentSettings
                if let group = chat.group {
                    guard let owner = group.members.first(where: { $0.id == rule.goal?.owner }) ?? group.firstExecutor ?? group.members.first else {
                        throw CheckpointIssue("请先选择负责人。")
                    }
                    if let id = rule.goal?.owner, !id.isEmpty && owner.id != id {
                        throw CheckpointIssue("原负责人已离开，请重新选择。")
                    }
                    settings = owner.settings ?? AgentSettings()
                } else { settings = chat.contact.map { $0.member.settings ?? AgentSettings() } ?? store.assistantSettings ?? AgentSettings() }
                let tool = rule.goal?.format.localTable == true ? "export_materials" : "export_result"
                guard settings.tools == .inherit, settings.capabilities?.denied.contains(tool) != true else {
                    throw CheckpointIssue("负责人没有相应的文件权限，请检查成员设置。")
                }
            }
            if rule.allowNewFiles, chat.group != nil && chat.group?.workspaceTools != true {
                throw CheckpointIssue("请先启用该群的工作区工具。")
            }
        } else { rule.folder = nil; rule.allowNewFiles = false; rule.allowWorkspace = false }
        if let folder = rule.folder {
            guard !folder.hasPrefix(root + "/自动化成果/"), folder != root + "/自动化成果" else {
                throw CheckpointIssue("不可监听自身的输出目录。")
            }
            if previous?.folder != folder || previous?.folderID != DesktopRoutine.folderIdentity(folder) || previous?.trigger == .manual {
                rule.folderID = nil
                rule.snapshot = []
                let scan = try await scan(rule,baseline:true)
                rule.folderID = scan.folderID
                rule.snapshot = scan.files
                rule.seen = rule.includeExisting ? [] : Set(scan.files.map(\.digest))
                rule.note = rule.includeExisting ? "已授权现有与新增文件" : "已记录 \(scan.files.count) 份原文件，仅处理新增内容"
                if scan.skipped > 0 { rule.note += " · 跳过 \(scan.skipped) 份不支持的资料" }
            }
        } else { rule.snapshot = []; rule.folderID = nil; rule.seen = [] }
        rule.next = rule.nextTime(after:now)
        rule.state = .ready
        rule.unread = false
        guard self.store != nil,previous == store.routine(rule.id,in:id),!Task.isCancelled,
              let current = store.chats.first(where:{$0.id==id}), current.projectKey == root,
              store.routineOwnerKey(current) == rule.ownerKey,
              store.storeRoutine(rule,for:id) else { throw CheckpointIssue("任务已变化或保存失败，请重新核对。") }
    }
    func tick(now:Date=Date()) async {
        guard let store,store.keepForRoutines,store.storageError.isEmpty else {return}
        let list = store.chats.flatMap { chat in (chat.routines ?? []).filter{$0.due(now)}.map { (chat.id,$0.id) } }
        for (chat,rule) in list {
            await run(rule,in:chat,now:now)
        }
    }
    func run(_ id:UUID,in chatID:UUID,manual:Bool=false, now:Date = Date()) async {
        guard let store, let chat = store.chats.first(where:{ $0.id == chatID }), store.storageError.isEmpty,
              let initial = store.routine(id,in:chatID), initial.trigger != .manual,
              !initial.requiresDecision, initial.state != .running, initial.state != .paused,
              manual || initial.due(now) else { return }
        // A wake, timer and manual check can overlap an asynchronous folder scan.
        // Let all callers observe its completed result before they evaluate the next tick.
        guard active.insert(id).inserted else {
            await withCheckedContinuation { checks[id,default:[]].append($0) }
            if manual, !Task.isCancelled, let current = store.routine(id,in:chatID), current.lastTurnID == initial.lastTurnID,
               current.state != .running && !current.requiresDecision {
                await run(id,in:chatID,manual:true,now:now)
            }
            return
        }
        defer {
            active.remove(id)
            let pending = checks.removeValue(forKey:id) ?? []
            for continuation in pending { continuation.resume() }
        }
        var rule = initial
        func set(_ status:DesktopRoutine.Status,_ note:String) {
            guard self.store != nil, store.routine(id,in:chatID)==initial else {return}
            rule.state = status
            rule.note = note
            if rule.requiresDecision {rule.unread = true}
            if rule != initial { _ = store.storeRoutine(rule,for:chatID) }
        }
        if !manual && rule.trigger.timed && rule.state == .ready, let next = rule.next, now.timeIntervalSince(next)>180 {
            set(.missed,"错过了执行时间。可补跑一次或跳过，不累计重复任务。")
            return
        }
        guard !chat.isArchivedDirect,chat.sendingUnavailableReason == nil, !store.hasCloudMember(chat),
              rule.workspace == chat.projectKey, rule.workspaceID == DesktopRoutine.folderIdentity(rule.workspace),
              !rule.ownerKey.isEmpty, rule.ownerKey == store.routineOwnerKey(chat) else {
            set(.review,"会话、接收人、工作目录或模型已变化，未发送。"); return
        }
        if let _ = rule.folder {
            do {
                let report = try await scan(rule)
                rule.snapshot = report.files
                rule.submitted = rule.fresh(report.files)
                guard !rule.submitted.isEmpty else {
                    if rule.trigger.timed && report.delayed == 0 { rule.next = rule.nextTime(after:now) }
                    if !manual, rule.trigger == .folder, initial.state == .ready, report.delayed == 0, report.skipped == 0,
                       !initial.note.hasPrefix("等待") { set(.ready,initial.note); return }
                    let info = report.delayed > 0 ? "等待 \(report.delayed) 份文件写入完成" : "没有新的不同内容"
                    set(.ready,info + (report.skipped > 0 ? " · 已跳过 \(report.skipped) 份不支持的资料" : ""))
                    return
                }
            } catch {
                set(.review,error.localizedDescription);return
            }
        }
        guard store.routine(id,in:chatID)==initial,self.store != nil else {return}
        if store.isRunning(chatID) || store.runningChats.contains(where:{$0.projectKey == rule.workspace}) {
            set(.waiting,"工作目录正在使用，空闲后继续。");return
        }
        if store.connection != .ready {
            set(.offline,"本机模型尚未连接，恢复后继续。")
            if store.connection == .offline && now >= nextProbe { nextProbe = now.addingTimeInterval(50); store.connect() }
            return
        }
        if !store.beginRoutine(rule,in:chatID) {
            set(.review,"任务没有启动，请核实工作目录、会话和存储状态。")
        }
    }
}
