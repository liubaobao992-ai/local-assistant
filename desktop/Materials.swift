import AppKit
import SwiftUI

struct SourceValue: Codable, Equatable {
    let value: String
    let location: String
    var rect: [Double]?
    var ambiguous: Bool?
    var review: Bool?
}

struct MaterialInfo: Codable, Identifiable, Equatable {
    let id: Int
    let name: String
    let state: String
    let notes: [String]
    let length: Int
    let included: Int
    var digest: String?
    var pages: Int?
    var sheets: [String]?
    var preview: String?
    var reviewCount: Int?
    var ocr: Bool?
    var incomplete: Bool?
    var duplicate: Int?
    var assessment: String?
    var inspect: Bool?
    var needsReview: Bool {
        state != "ready" || ocr == true || duplicate != nil || inspect == true ||
            fields?.values.contains(where:{ $0.ambiguous == true || $0.review == true }) == true ||
            fields?["tax"]?.value == "未说明"
    }
    var fields: [String: SourceValue]?
    var offset: Int?
    var status: String {
        switch state {
        case "ready": return "已读"
        case "partial": return incomplete == true ? "未读全" : "已分段"
        default: return "未读"
        }
    }
    var detail: String {
        var values = [status]
        if (pages ?? 0) > 0 { values.append("\(pages!) 页") }
        if let sheets, !sheets.isEmpty { values.append("\(sheets.count) 张表") }
        if ocr == true { values.append("图片识别") }
        if length > 0 { values.append(included < length ? "已附 \(included) / \(length) 字" : "\(length) 字") }
        if let duplicate { values.append("重复第 \(duplicate) 份") }
        return values.joined(separator: " · ")
    }
    var symbol: String {
        state == "failed" ? "exclamationmark.circle" : state == "partial" ? "circle.lefthalf.filled" :
            duplicate == nil ? "checkmark.circle" : "doc.on.doc"
    }
    var remaining: Int { max(0, length - (offset ?? 0) - included) }
}

struct DeliveryGoal: Codable, Equatable {
    enum Format: String, CaseIterable, Codable {
        case auto = "自动", book = "表格", document = "文稿", inventory = "文件清单", quotes = "逐份比价"
        var localTable: Bool { self == .inventory || self == .quotes }
        var expandsFolders: Bool { self == .book || localTable }
    }
    var format = Format.auto
    var owner = ""
    var requirement = ""
    var criteria = ""
    var taxIncluded = true
    var days = ""
    var folder = ""
    var payload: [String: Any] {
        var data: [String: Any] = ["format": format.rawValue, "owner": owner, "requirement": requirement,
                                   "criteria": criteria, "taxIncluded": taxIncluded, "folder": format == .auto ? "" : folder]
        data["maxDays"] = Int(days)
        return data
    }
    var title: String { requirement.isEmpty ? format.rawValue : requirement }
    var summary: String {
        var values = [format.rawValue, requirement, criteria]
        if format == .quotes {
            if taxIncluded { values.append("明确含税") }
            if let d = Int(days) { values.append("\(d) 天内") }
        }
        if format != .auto && !folder.isEmpty { values.append("保存到 " + folder) }
        return values.filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

extension ComposerAttachment {
    /// Inspect metadata only. Darwin's O_NOFOLLOW_ANY extends O_NOFOLLOW to
    /// every parent component. Normalize only the known macOS system aliases.
    static func selected(_ url: URL) -> ComposerAttachment? {
        guard url.isFileURL, url.path.hasPrefix("/"), !url.path.utf8.contains(0) else { return nil }
        let parts = url.path.split(separator: "/")
        guard !parts.contains(where: { part in
            let value = part.lowercased()
            return value.hasPrefix("shadowrocket") || value.hasPrefix("shadworket") || value.hasPrefix("shadworet")
                || value == "auth.json" || value == ".env" || value.hasPrefix(".env.")
        }) else { return nil }
        let path = ["tmp", "var", "etc"].contains(String(parts.first ?? "")) ? "/private" + url.path : url.path
        let fd = open(path, O_EVTONLY | O_NONBLOCK | O_NOFOLLOW_ANY)
        guard fd >= 0 else { return nil }
        defer { close(fd) }
        var info = stat()
        var buffer = [CChar](repeating: 0, count: Int(MAXPATHLEN))
        guard fstat(fd, &info) == 0, fcntl(fd, F_GETPATH, &buffer) == 0 else { return nil }
        let kind = info.st_mode & S_IFMT
        guard kind == S_IFREG || kind == S_IFDIR else { return nil }
        let canonical = URL(fileURLWithPath: String(cString: buffer), isDirectory: kind == S_IFDIR).standardizedFileURL.path
        return ComposerAttachment(path: canonical, isDirectory: kind == S_IFDIR)
    }

    func payload(verified: MaterialInfo? = nil) -> [String: Any] {
        var data: [String: Any] = ["path": path, "userSelected": userSelected]
        data["isDirectory"] = isDirectory
        data["offset"] = offset
        data["digest"] = verified?.digest ?? expectedDigest
        if verified?.state == "failed" { data["skip"] = true; data["skipReason"] = verified?.notes.first }
        return data
    }
}

extension Chat {
    var expandFoldersForTable: Bool {
        draftGoal?.format.expandsFolders == true ||
            draftAttachments?.contains(where: { $0.reviewOnly == true && $0.expandFoldersForTable == true }) == true
    }
}

struct MaterialDraft {
    static let limit = 128
    var files: [ComposerAttachment]
    var workspace: String
    var expandFoldersForTable = false
    var progress = "准备读取…"
    var entries = [MaterialInfo]()
    var failure = ""
    var finished = false
    var allowPartial = false
    var confirmedCloud = ""
    var extraction: String?
    var id = UUID()
    func entry(_ index: Int) -> MaterialInfo? { entries.indices.contains(index) ? entries[index] : nil }
    var allRead: Bool { entries.allSatisfy { $0.state == "ready" } }
    var summary: String {
        if !failure.isEmpty { return failure }
        return finished ? entries.materialSummary : progress
    }
}

extension Array where Element == MaterialInfo {
    var materialSummary: String {
        let done = filter { $0.state == "ready" }.count
        let parts = filter { $0.state == "partial" }.count
        let failed = count - done - parts
        let duplicate = filter { $0.duplicate != nil }.count
        let ocr = filter { $0.ocr == true }.count
        var values = ["已读 \(done) / \(count)"]
        if parts > 0 { values.append("\(parts) 部分") }
        if failed > 0 { values.append("\(failed) 未读") }
        if duplicate > 0 { values.append("\(duplicate) 重复") }
        if ocr > 0 { values.append("\(ocr) 识图") }
        return values.joined(separator: " · ")
    }
}

extension Engine {
    /// Short read-only operations and explicit local saves have no model or approval pipe.
    @MainActor func once(_ request: [String: Any], expecting kind: String = "diagnostics",
                          progress: @escaping (EngineEvent) -> Void = { _ in }) async throws -> EngineEvent {
        try await withTaskCancellationHandler(operation: {
            try Task.checkCancellation()
            return try await withCheckedThrowingContinuation { continuation in
                var result: EngineEvent?
                var error: String?
                do {
                    try start(request: request, event: { event in
                        if event.kind == "error" { error = event.text ?? "本机处理出错" }
                        if event.kind == kind { result = event }
                        if event.kind == "materialProgress" { progress(event) }
                    }, ended: { code in
                        if let result, code == 0, error == nil { continuation.resume(returning: result) }
                        else { continuation.resume(throwing: CheckpointIssue(error ?? "未收到本机回执，请重试。")) }
                    })
                } catch { continuation.resume(throwing: error) }
            }
        }, onCancel: { DispatchQueue.main.async { self.cancel() } })
    }

    @MainActor func localReply<T: Decodable>(_ request: [String: Any], as type: T.Type,
                                  progress: @escaping (EngineEvent) -> Void = { _ in }) async throws -> T {
        let event = try await once(request, progress: progress)
        guard let text = event.text else { throw CheckpointIssue("未收到处理结果。") }
        return try JSONDecoder().decode(type, from: Data(text.utf8))
    }
}

extension Workspace {
    func audience(_ chat: Chat) -> String {
        let members = chat.group?.members ?? chat.contact.map { [$0.member] } ?? []
        func source(_ s: AgentSettings) -> String {
            if chat.localOnly { return "本机" }
            let settings = s
            return settings.cloudLabel ?? ("本机" + (settings.model.isEmpty ? "" : " · " + settings.model))
        }
        if members.isEmpty { return source(effectiveProfile(for: chat)) }
        return members.map { $0.name + " · " + source(effectiveProfile(for: chat, member: $0)) }.joined(separator: "，")
    }
    func materialSelection(_ item: Chat) -> MaterialDraft? {
        guard let snapshot = materialDrafts[item.id], snapshot.files == item.draftAttachments,
              snapshot.workspace == item.workspace, snapshot.expandFoldersForTable == item.expandFoldersForTable else { return nil }
        return snapshot
    }
    // Keep only the transient extraction cache across edits to an attachment
    // list. Rebuild the ledger, recheck every digest and ask for fresh consent.
    func invalidateAttachmentReview(at index:Int) {
        let item=chats[index]
        let cache=materialDrafts[item.id].flatMap { $0.workspace == item.workspace ? $0.extraction : nil }
        guard let files=item.draftAttachments, !files.isEmpty, let cache, !cache.isEmpty else {
            materialDrafts[item.id]=nil
            return
        }
        materialDrafts[item.id] = MaterialDraft(files: files, workspace: item.workspace,
                                                expandFoldersForTable: item.expandFoldersForTable, extraction: cache)
    }
    var materialsCanSend: Bool {
        if let goal = chat.draftGoal, goal.format.localTable && (chat.draftAttachments ?? []).isEmpty { return false }
        guard chat.draftAttachments?.isEmpty == false else { return true }
        guard !liveHere, let d = materialSelection(chat), d.finished, d.failure.isEmpty,
              d.entries.contains(where: { $0.state != "failed" }), d.allRead || d.allowPartial else { return false }
        return !hasCloudMember(chat) || d.confirmedCloud == audience(chat)
    }
    func inspectResults(_ id: UUID?, material: Int? = nil) {
        featureTurnID = id
        featureMaterialID = material
        openInspector(tab: .results)
    }
    func assess(_ item: Chat, refresh:Bool=false) async {
        guard let files = item.draftAttachments, !files.isEmpty else { return }
        let chatID = item.id
        let cache = refresh ? nil : materialDrafts[chatID]?.extraction
        var draft = MaterialDraft(files: files, workspace: item.workspace,
                                  expandFoldersForTable: item.expandFoldersForTable, extraction: cache)
        let token = draft.id
        materialDrafts[chatID] = draft
        do {
            try await Task.sleep(for: .milliseconds(120))
            var request: [String: Any] = ["op": "materials", "workspace": item.workspace, "attachments": files.map { $0.payload() }]
            if draft.expandFoldersForTable { request["expandFoldersForTable"] = true }
            // Every file is still opened and rehashed. Only a byte-for-byte match skips OCR.
            request["draftExtraction"] = cache
            let response = try await featureEngine().once(request, expecting: "materials") { [weak self] e in
                guard let self, self.materialDrafts[chatID]?.id == token else { return }
                self.materialDrafts[chatID]?.progress = "读取 \(e.code ?? "") / \(files.count)  \(e.text ?? "")"
            }
            guard let data = response.materials, data.count == files.count,
                  data.enumerated().allSatisfy({ $0.offset + 1 == $0.element.id }) else {
                throw CheckpointIssue("文件清单不完整，请重新读取。")
            }
            draft.entries = data
            draft.extraction = response.text
        } catch { draft.failure = error.localizedDescription }
        guard !Task.isCancelled, materialDrafts[chatID]?.id == token else { return }
        draft.finished = true
        materialDrafts[chatID] = draft
    }
}

struct AttachmentChip: View {
    @ObservedObject var store: Workspace
    let chatID: UUID
    let item: ComposerAttachment
    let index: Int

    private func attachmentLabel(symbol: String, color: Color, title: String, caption: String) -> some View {
        HStack(spacing: 5) {
            Image(systemName: symbol).foregroundStyle(color)
            Text(verbatim: title).lineLimit(1).truncationMode(.middle).frame(maxWidth: 220)
            if !caption.isEmpty {
                Text(verbatim: caption).font(.system(size: 11, weight: .medium)).foregroundStyle(Ink.secondary)
            }
        }.font(.system(size: 11.5)).padding(.leading, 9).frame(minHeight: 24).contentShape(Rectangle())
    }

    var body: some View {
        let folder = item.isDirectory == true
        let inWS = item.isInside(workspace: store.chat.workspace)
        let status = store.materialSelection(store.chat)?.entry(index)
        let symbol: String = folder ? "folder.fill" : (status?.symbol ?? (inWS ? "doc.text" : "doc.badge.ellipsis"))
        let color: Color = status?.state == "failed" || status?.state == "partial" ? Ink.caution : Ink.secondary
        let title: String = folder ? item.fileName : item.displayLabel(workspace: store.chat.workspace)
        let caption: String = folder ? (inWS ? "文件夹" : "文件夹 · 只读") : (inWS ? "" : "只读")
        HStack(spacing: 3) {
            Button { store.inspectResults(nil, material: index + 1) } label: {
                attachmentLabel(symbol: symbol, color: color, title: title, caption: caption)
            }
            .buttonStyle(.plain)
            .help("查看附件详情 · " + item.path + (folder ? "\n右键可设为当前工作目录" : ""))
            .accessibilityLabel("查看附件详情 " + item.fileName)
            .accessibilityValue(caption + " " + (status?.detail ?? "正在本机读取"))
            Button { store.removeAttachment(item.id, from: chatID) } label: {
                Image(systemName: "xmark.circle.fill").font(.system(size: 11.5))
                    .foregroundStyle(Ink.secondary).frame(width: 22, height: 24).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel("移除附件 " + item.fileName).help("移除附件 " + item.fileName)
        }
        .padding(.trailing, 3)
        .background(Ink.tint.opacity(0.82), in: Capsule())
        .overlay(Capsule().strokeBorder(Ink.line, lineWidth: 0.75).allowsHitTesting(false))
        .contextMenu {
            if folder {
                Button("设为当前工作目录", systemImage: "folder") {
                    store.useAttachmentAsWorkspace(item.id, in: chatID)
                }.disabled(store.busyHere)
            }
            Button("移除附件", systemImage: "xmark") { store.removeAttachment(item.id, from: chatID) }
        }
    }
}

struct MaterialBar: View {
    @ObservedObject var store: Workspace
    @State private var retry = UUID()
    @State private var forceRefresh = false
    private struct Selection: Equatable {
        var id: UUID
        var workspace: String
        var files: [ComposerAttachment]?
        var expandFoldersForTable: Bool
        var retry: UUID
    }
    var body: some View {
        let chat = store.chat
        let d = store.materialSelection(chat)
        let cloud = store.hasCloudMember(chat)
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 7) {
                if d?.finished != true { ProgressView().controlSize(.small) }
                Button { store.inspectResults(nil) } label: {
                    HStack(spacing: 5) {
                        Text(d?.summary ?? "本机读取中…").lineLimit(1)
                        Image(systemName: "chevron.right").font(.caption2)
                    }
                }.buttonStyle(.plain).help("逐份查看读取情况与来源")
                    .accessibilityLabel("查看附件详情，" + (d?.summary ?? "读取中"))
                Spacer(minLength: 0)
                if d?.finished == true {
                    Button { forceRefresh = true; retry = UUID() } label: { Image(systemName: "arrow.clockwise") }
                        .buttonStyle(.plain).accessibilityLabel("重新读取文件").help("重新读取文件")
                }
                Label(cloud ? "含云端模型" : "本机模型", systemImage: cloud ? "cloud" : "internaldrive")
                    .foregroundStyle(cloud ? Ink.caution : Ink.secondary)
                    .help(store.audience(chat) + "。外部工具另按所选权限运行。")
            }.font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.text)
            if chat.draftAttachments?.contains(where: { $0.reviewOnly == true }) == true {
                Label("只复核本次附件，不读取历史或工作目录，不改文件",systemImage:"lock")
                    .font(.caption).foregroundStyle(Ink.secondary)
            }
            if let d, d.finished, d.failure.isEmpty {
                if !d.allRead && d.entries.contains(where: { $0.state != "failed" }) {
                    Toggle("按已读部分继续，并列出缺项", isOn: Binding(
                        get: { d.allowPartial }, set: { store.materialDrafts[chat.id]?.allowPartial = $0 }))
                } else if !d.allRead { Text("没有可用正文。请查看详情，补件后重新读取。").foregroundStyle(Ink.caution) }
                if cloud {
                    let includesFolders = d.files.contains { $0.isDirectory == true }
                    let scope = includesFolders ? "已读内容和按需读取的文件夹内原文" : "已读内容"
                    Toggle("允许本轮将\(scope)发给 \(store.audience(chat))", isOn: Binding(get: {
                        d.confirmedCloud == store.audience(chat)
                    }, set: { store.materialDrafts[chat.id]?.confirmedCloud = $0 ? store.audience(chat) : "" }))
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            if store.liveHere { Text("本轮结束后可发送新附件。").foregroundStyle(Ink.caution) }
        }.font(.caption).toggleStyle(.checkbox).padding(.horizontal, 4)
            .task(id: Selection(id: chat.id, workspace: chat.workspace, files: chat.draftAttachments,
                                expandFoldersForTable: chat.expandFoldersForTable, retry: retry)) {
                let explicit = forceRefresh
                forceRefresh = false
                await store.assess(chat,refresh:explicit)
            }
    }
}

struct DeliveryGoalEditor: View {
    @ObservedObject var store: Workspace
    let chatID: UUID
    @Environment(\.dismiss) private var dismiss
    @State private var goal: DeliveryGoal

    init(store: Workspace, chatID: UUID) {
        self.store = store
        self.chatID = chatID
        _goal = State(initialValue: store.chat.draftGoal ?? DeliveryGoal())
    }

    private var invalid: Bool {
        if goal.format == .quotes && !goal.days.isEmpty && !(0...36500).contains(Int(goal.days) ?? -1) { return true }
        return goal.requirement.count > 500 || goal.criteria.count > 1200
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("本轮交付").font(.headline)
            TextField("目标，例如整理本周项目进展", text: $goal.requirement, axis: .vertical).lineLimit(1...3)
            TextField("验收要求，例如每个数字标注原文件和位置", text: $goal.criteria, axis: .vertical).lineLimit(2...5)
            if let group = store.chat.group, [.smart, .roundtable].contains(group.mode) {
                Picker("负责人", selection: $goal.owner) {
                    Text("智能分工").tag("")
                    ForEach(group.members) { person in Text(person.name).tag(person.id) }
                }
            }
            Picker("交付方式", selection: $goal.format) {
                ForEach(DeliveryGoal.Format.allCases, id: \.self) { value in Text(value.rawValue).tag(value) }
            }
            if goal.format == .quotes {
                Toggle("仅比较明确含税的报价", isOn: $goal.taxIncluded)
                HStack {
                    Text("到货不超过")
                    TextField("不限", text: $goal.days).frame(width: 75)
                    Text("天")
                }
            }
            if goal.format.localTable {
                Text("本机提取并生成新的 Excel 表格，模型负责核对和说明。每份文件按一条记录处理，无法确认的项目会标出。")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            }
            if goal.format != .auto {
                TextField("输出子目录，留空使用工作目录", text: $goal.folder)
            }
            Divider()
            HStack {
                Button("清除") { store.setGoal(nil); dismiss() }
                    .disabled(store.selected != chatID || store.liveHere)
                Spacer()
                Button("取消") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("应用到本轮") {
                    store.setGoal(goal == DeliveryGoal() ? nil : goal)
                    dismiss()
                }.disabled(invalid || store.selected != chatID || store.liveHere).keyboardShortcut(.defaultAction)
            }
        }.padding(17).frame(width: 360).textFieldStyle(.roundedBorder)
    }
}

extension Workspace {
    /// File providers finish in arbitrary order. Always deliver the original order to the original draft.
    func loadDrop(_ providers: [NSItemProvider], into targetID: UUID) {
        let group = DispatchGroup()
        var items = [Int: URL]()
        for (i, provider) in providers.enumerated() {
            group.enter()
            _ = provider.loadObject(ofClass: URL.self) { url, _ in
                DispatchQueue.main.async {
                    if let url { items[i] = url }
                    group.leave()
                }
            }
        }
        group.notify(queue: .main) { [weak self] in
            guard let self else { return }
            let urls = items.sorted { $0.key < $1.key }.map(\.value)
            self.appendAttachments(urls, to: targetID)
            if urls.count < providers.count {
                self.materialNotices[targetID] = "有文件无法从来源应用读取，请在访达中重新选择。"
            }
        }
    }
}
