import AppKit
import SwiftUI
import PDFKit
import CryptoKit
import ImageIO

extension Turn {
    var resultFiles: [CheckpointFile] { (checkpoint?.files ?? deliveryReport?.changedFiles ?? []) + (revisedFiles ?? []) }
    var hasResults: Bool { !resultFiles.isEmpty || materials?.isEmpty == false || goal != nil }
    var requiresAttention: Bool {
        state == .failed || state == .stopped || deliveryReport?.status == "failed" ||
        (materials ?? []).contains { $0.state != "ready" || ($0.reviewCount ?? 0) > 0 } ||
        (plan ?? []).contains { $0.status == .blocked } || steps.contains { !$0.ok }
    }
    var needsReviewBeforeRetry: Bool {
        !resultFiles.isEmpty || postedTo != nil || isDirectLetter == true || consultations?.contains(where: { $0.letter != nil }) == true || steps.contains {
            !["list_files","read_file","search_text","read_material","search_library","load_skill","load_rule","update_plan","search_mcp_tools"].contains($0.name)
        }
    }
    func fileURL(_ item: CheckpointFile, in workspace: String) -> URL? {
        let base = URL(fileURLWithPath: outputRoot ?? checkpointGitWorkspace?.path ?? workspace).standardizedFileURL.resolvingSymlinksInPath()
        let url = base.appendingPathComponent(item.path).standardizedFileURL
        guard !item.path.hasPrefix("/"), !item.path.split(separator: "/").contains(".."),
              !url.pathComponents.contains(where: { $0.lowercased().hasPrefix("shadowrocket") }),
              url.path.hasPrefix(base.path == "/" ? "/" : base.path + "/"),
              url.resolvingSymlinksInPath().path == url.path else { return nil }
        return url
    }
    func restored(_ path: String) -> Bool {
        guard checkpoint?.files.contains(where: { $0.path == path }) == true else { return false }
        return checkpoint?.restoredAt != nil || checkpoint?.restoredPaths?.contains(path) == true
    }
}

private struct PreviewTarget: Identifiable {
    let id = UUID()
    let url: URL
    var info: MaterialInfo?
    var field: SourceValue?
    var turn: Turn?
    var file: CheckpointFile?
    var root: String?
}

struct TurnResults: View {
    @ObservedObject var store: Workspace
    let turn: Turn
    @State private var preview: PreviewTarget?
    private var title: String {
        if let progress = turn.materialProgress, turn.state == .working { return progress }
        var parts = [String]()
        if let key = turn.goal?.owner.nonEmpty ?? turn.ownerID,
           let owner = store.chat.group?.members.first(where: { $0.id == key }) { parts.append(owner.name + "负责") }
        if let rows = turn.materials, !rows.isEmpty { parts.append(rows.materialSummary) }
        if turn.resultFiles.count > 1 { parts.append("\(turn.resultFiles.count) 个文件") }
        return parts.isEmpty ? turn.goal?.title ?? "本轮成果" : parts.joined(separator: " · ")
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            if let info = turn.resultInfo {
                Text(verbatim: info).font(.system(size: 13, weight: .medium)).textSelection(.enabled)
            }
            ForEach(turn.resultFiles.suffix(3)) { f in
                if !turn.restored(f.path), let url = turn.fileURL(f, in: store.chat.workspace) {
                    HStack(spacing: 9) {
                        Button {
                            preview = PreviewTarget(url: url, turn: turn, file: f, root: turn.outputRoot ?? store.chat.workspace)
                        } label: {
                            HStack(spacing: 9) {
                                Image(nsImage: NSWorkspace.shared.icon(forFile: url.path)).resizable().frame(width: 29, height: 29)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(url.shortResultName).fontWeight(.medium).lineLimit(1).truncationMode(.middle).help(url.lastPathComponent)
                                    Text(f.caption).font(.caption).foregroundStyle(Ink.secondary)
                                }
                                Spacer(minLength: 3)
                                Image(systemName: "eye").foregroundStyle(Ink.secondary)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain).accessibilityLabel("预览 " + url.lastPathComponent)
                        if turn.state == .complete && !store.chat.isArchivedDirect && f.id == turn.resultFiles.last?.id {
                            Button { store.editRoutine(from:turn) } label: { Image(systemName:"clock.arrow.circlepath").frame(width:25,height:25) }
                                .buttonStyle(.plain).help("存为自动化…").accessibilityLabel("将本轮存为自动化")
                        }
                        Button { ResultFiles.reveal(url) } label: { Image(systemName: "folder").frame(width: 25, height: 25) }
                            .buttonStyle(.plain).help("在访达中显示").accessibilityLabel("在访达中显示 " + url.lastPathComponent)
                    }
                }
            }
            Button { store.inspectResults(turn.id) } label: {
                HStack(spacing: 6) {
                    Image(systemName: turn.requiresAttention ? "exclamationmark.circle" : "doc.text.magnifyingglass")
                    Text(title).lineLimit(2)
                    Spacer(minLength: 0)
                    Text("详情").fixedSize()
                    Image(systemName: "chevron.right").font(.caption2)
                }.font(.system(size: 12.5, weight: .medium)).foregroundStyle(turn.requiresAttention ? Ink.caution : Ink.secondary)
                    .contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel("查看本轮成果和来源，" + title)
        }.padding(.horizontal, 12).padding(.vertical, 10)
            .background(Ink.field, in: RoundedRectangle(cornerRadius: 12))
            .sheet(item: $preview) { EvidenceSheet(store: store, target: $0) }
    }
}

private extension String {
    var nonEmpty: String? { isEmpty ? nil : self }
}

extension CheckpointFile {
    var caption: String {
        let status = action == "created" ? "新建" : action == "revision" ? "修订副本" : "修改"
        return status + (bytes.map { " · " + ByteCountFormatter.string(fromByteCount: Int64($0), countStyle: .file) } ?? "")
    }
}

private enum ResultFiles {
    static func reveal(_ url: URL) { NSWorkspace.shared.activateFileViewerSelecting([url]) }
    static func open(_ url: URL, numbers: Bool = false) {
        guard (try? url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true,
              !FileManager.default.isExecutableFile(atPath: url.path),
              ["pdf","docx","xlsx","csv","txt","rtf","md","png","jpeg","jpg","tiff","heic","pptx","pages","numbers","key"].contains(url.pathExtension.lowercased()) else {
            reveal(url)
            return
        }
        if numbers, let app = ["com.apple.Numbers","com.apple.iWork.Numbers","com.apple.Numbers-CreatorStudio"]
            .compactMap({ NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) }).first {
            NSWorkspace.shared.open([url], withApplicationAt: app, configuration: NSWorkspace.OpenConfiguration())
        } else { NSWorkspace.shared.open(url) }
    }
    static func save(_ url: URL, error: @escaping (String) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = url.deletingPathExtension().lastPathComponent + "-副本." + url.pathExtension
        panel.begin { result in
            guard result == .OK, let dest = panel.url else { return }
            do { try FileManager.default.copyItem(at: url, to: dest); reveal(dest) }
            catch let issue { error("请另选未使用的文件名。" + issue.localizedDescription) }
        }
    }
}

struct ResultsPane: View {
    @ObservedObject var store: Workspace
    let jump: (UUID) -> Void
    @State private var preview: PreviewTarget?
    @State private var search = ""
    @State private var needsCheck = false
    @State private var notice = ""
    @State private var selection = Set<Int>()
    @State private var change: FileChange?
    private var turns: [Turn] { store.chat.turns.reversed().filter { $0.hasResults } }
    private var draft: MaterialDraft? { store.materialSelection(store.chat) }
    private var turn: Turn? { turns.first(where: { $0.id == store.featureTurnID }) ?? (draft == nil ? turns.first : nil) }
    private var infos: [MaterialInfo] { if let turn { return turn.materials ?? [] }; return draft?.entries ?? [] }
    private var sources: [ComposerAttachment] { if let turn { return turn.sourceFiles ?? [] }; return draft?.files ?? [] }
    private var selectedInfos: [MaterialInfo] {
        infos.filter { row in
            let matches = search.isEmpty || row.name.localizedCaseInsensitiveContains(search) ||
            row.fields?.values.contains { $0.value.localizedCaseInsensitiveContains(search) } == true
            return matches && (!needsCheck || row.needsReview)
        }.sorted { a,b in
            if a.id == b.id { return false }
            if a.id == store.featureMaterialID { return true }
            if b.id == store.featureMaterialID { return false }
            return a.id < b.id
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            if draft == nil && turns.isEmpty {
                Label("还没有文件成果", systemImage: "doc.text").font(.headline)
                Text("拖入文件或文件夹，或在输入框里选择交付方式。这里会按轮次保存文件、来源和修改记录。")
                    .font(.callout).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
                Button("添加附件") { store.chooseAttachments() }
            } else {
                heading
                if !notice.isEmpty { Text(notice).foregroundStyle(Ink.caution).font(.callout) }
                if let turn {
                    if let goal = turn.goal { Text(goal.summary).font(.callout).textSelection(.enabled) }
                    if let text = turn.resultInfo { Text(verbatim: text).fontWeight(.medium).textSelection(.enabled) }
                    if !turn.resultFiles.isEmpty { outputs(turn) }
                } else {
                    Text("本次接收方").font(.headline)
                    Text(store.audience(store.chat)).font(.callout).textSelection(.enabled)
                    Text("本机提取正文。发送后，附件作为只读资料提供给本轮成员。MCP、命令和网页可能另行联网，权限在「Agent」中管理。")
                        .font(.caption).foregroundStyle(Ink.secondary)
                }
                if !infos.isEmpty { materials }
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
            .sheet(item: $preview) { EvidenceSheet(store: store, target: $0) }
            .sheet(item: $change) { ChangeSheet(store: store, change: $0) }
            .onChange(of: store.featureTurnID) { _,_ in search = ""; needsCheck = false; selection = []; notice = "" }
            .onChange(of: store.featureMaterialID) { _,id in
                if id != nil { search = ""; needsCheck = false }
            }
            .onChange(of: store.selected) { _,_ in search = ""; needsCheck = false; selection = []; notice = "" }
    }

    private var heading: some View {
        HStack(spacing: 6) {
            Menu {
                if draft != nil { Button("正在准备的附件") { store.inspectResults(nil) } }
                ForEach(Array(turns.enumerated()), id: \.element.id) { i, item in
                    Button("第 \(turns.count - i) 次交付  " + String(item.question.prefix(24))) { store.inspectResults(item.id) }
                }
            } label: {
                Text(turn.map { String($0.question.prefix(38)) } ?? "正在准备的附件").lineLimit(1)
            }.frame(maxWidth: .infinity)
            if let turn {
                Button { jump(turn.id) } label: { Image(systemName: "arrow.up.backward") }
                    .help("跳到原消息").accessibilityLabel("跳到原消息")
            }
        }
    }

    private func outputs(_ t: Turn) -> some View {
        let root = t.outputRoot ?? store.chat.workspace
        return VStack(alignment: .leading, spacing: 10) {
            Text("交付文件 · \(t.resultFiles.count)").font(.headline)
            ForEach(t.resultFiles) { file in
                if let url = t.fileURL(file, in: root) {
                    let restored = t.restored(file.path)
                    HStack {
                        Button { preview = PreviewTarget(url: url, turn: t, file: file, root: root) } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Label(url.shortResultName, systemImage: "doc.text").lineLimit(1).truncationMode(.middle)
                                Text(restored ? "已撤回" : file.caption).font(.caption).foregroundStyle(Ink.secondary)
                            }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                        }.buttonStyle(.plain).disabled(restored).help(file.path)
                        if !restored {
                            Menu {
                                Button("预览与修订") { preview = PreviewTarget(url: url, turn: t, file: file, root: root) }
                                Button("打开") { ResultFiles.open(url) }
                                if ["xlsx","csv"].contains(url.pathExtension.lowercased()) {
                                    Button("用 Numbers 打开") { ResultFiles.open(url, numbers: true) }
                                }
                                Button("在访达中显示") { ResultFiles.reveal(url) }
                                Button("另存副本…") { ResultFiles.save(url) { notice = $0 } }
                                if let cp = t.checkpoint, cp.files.contains(file) {
                                    Divider()
                                    Button("查看改动与单文件撤回…") {
                                        change = FileChange(chat: store.selected, turn: t.id, checkpoint: cp.id, file: file, workspace: root)
                                    }
                                }
                            } label: { Image(systemName: "ellipsis.circle") }
                                .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
                                .accessibilityLabel("文件操作 " + file.path)
                        }
                    }
                } else { Text("文件路径已变化，请核对工作目录。").foregroundStyle(Ink.caution) }
            }
            Text("撤回范围仅包含内置文件工具记录的改动。命令、MCP、网页和外部应用操作另行核对。")
                .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
        }
    }

    private var materials: some View {
        VStack(alignment: .leading, spacing: 10) {
            Divider()
            Text("资料与出处").font(.headline)
            Text(infos.materialSummary).font(.callout).foregroundStyle(Ink.secondary)
            if infos.count > 2 {
                TextField("搜索文件、金额或报价号", text: $search).textFieldStyle(.roundedBorder)
                let checkCount = infos.filter(\.needsReview).count
                Toggle(turn?.goal?.format == .quotes ? "仅看例外和待核对项（\(checkCount)）" : "仅看待核实和重复项（\(checkCount)）", isOn: $needsCheck)
                    .toggleStyle(.checkbox).disabled(checkCount == 0 && !needsCheck)
            }
            if turn != nil && !store.busyHere {
                HStack {
                    Menu(selection.isEmpty ? "复核所选" : "复核 \(selection.count) 份") {
                        Button("交给当前会话") { queue(selection, member: nil) }
                        ForEach(store.chat.group?.members ?? []) { member in Button("@" + member.name) { queue(selection, member: member) } }
                    }.disabled(selection.isEmpty)
                    if infos.contains(where: { $0.state != "ready" }) {
                        Button("继续未读") { queue(Set(infos.filter { $0.state != "ready" }.map(\.id)), member: nil, continuing: true) }
                    }
                }
            }
            if selectedInfos.isEmpty { Text("没有匹配的资料").foregroundStyle(Ink.secondary) }
            LazyVStack(alignment: .leading, spacing: 11) {
                ForEach(selectedInfos) { row in
                    if row.id > 0, sources.indices.contains(row.id - 1) {
                        sourceRow(row, sources[row.id-1])
                        Divider()
                    }
                }
            }
        }
    }

    private func sourceRow(_ row: MaterialInfo, _ file: ComposerAttachment) -> some View {
        let url = URL(fileURLWithPath: file.path)
        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                if turn != nil && !store.busyHere {
                    Toggle("选择" + file.fileName, isOn: Binding(get: { selection.contains(row.id) }, set: {
                        if $0 { selection.insert(row.id) } else { selection.remove(row.id) }
                    })).labelsHidden().toggleStyle(.checkbox)
                }
                if file.isDirectory == true {
                    Button { ResultFiles.reveal(url) } label: {
                        Label("\(row.id). " + file.fileName, systemImage: "folder.fill")
                            .lineLimit(1).truncationMode(.middle).fontWeight(.medium)
                    }.buttonStyle(.plain).help("在访达中显示 · " + file.path)
                } else {
                    Button { preview = PreviewTarget(url: url, info: row) } label: {
                        Text("\(row.id). " + file.fileName).lineLimit(1).truncationMode(.middle).fontWeight(.medium)
                    }.buttonStyle(.plain).disabled(row.state == "failed").help(file.path)
                }
                Spacer(minLength: 0)
                if turn == nil {
                    Button { store.removeAttachment(file.id) } label: { Image(systemName: "xmark.circle") }
                        .buttonStyle(.plain).help("移除").accessibilityLabel("移除 " + file.fileName)
                } else {
                    Menu {
                        if file.isDirectory != true {
                            Button("预览原文") { preview = PreviewTarget(url: url, info: row) }.disabled(row.state == "failed")
                        }
                        Button("在访达中显示") { ResultFiles.reveal(url) }
                        Button("仅复核这一份") { queue([row.id], member: nil) }
                        ForEach(store.chat.group?.members ?? []) { member in
                            Button("@" + member.name + " 复核此份") { queue([row.id], member: member) }
                        }
                        if row.remaining > 0 { Button("从未读位置继续") { queue([row.id], member: nil, continuing: true) } }
                    } label: { Image(systemName: "ellipsis") }.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
                }
            }
            if let assessment=row.assessment {
                Label(assessment,systemImage:row.needsReview ? "exclamationmark.circle" : "checkmark.circle")
                    .font(.caption.weight(.medium)).foregroundStyle(row.needsReview ? Ink.caution : Ink.text)
            }
            Text(row.detail).font(.caption).foregroundStyle(row.state == "ready" ? Ink.secondary : Ink.caution)
            if file.isDirectory != true, let fields = row.fields {
                ForEach(["name","code","price","days","tax"],id: \.self) { key in
                    if let f = fields[key] {
                        Button { preview = PreviewTarget(url: url, info: row, field: f) } label: {
                            HStack(alignment: .firstTextBaseline) {
                                Text(fieldLabel(key)).foregroundStyle(Ink.secondary)
                                Text(verbatim: f.value).fontWeight(key == "price" ? .semibold : .regular).lineLimit(2)
                                Spacer(minLength: 2)
                                if f.review == true || f.ambiguous == true { Image(systemName: "exclamationmark.triangle").foregroundStyle(Ink.caution) }
                                Text(f.location).font(.caption).foregroundStyle(Ink.secondary).lineLimit(2)
                                Image(systemName: "chevron.right").font(.caption2)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain).help("查看原文 · " + f.location)
                    }
                }
            } else if let previewText = row.preview {
                Text(verbatim: previewText).font(.caption).lineLimit(3).foregroundStyle(Ink.secondary)
            }
            ForEach(Array(row.notes.enumerated()),id:\.offset) { _,note in
                Text(note).font(.caption).foregroundStyle(note.hasPrefix("仅展示有内容的行") ? Ink.secondary : Ink.caution)
                    .fixedSize(horizontal:false,vertical:true)
            }
        }.font(.system(size: 12.5)).padding(.vertical, 3)
    }
    private func fieldLabel(_ key: String) -> String {
        ["name":"供应商","code":"报价号","price":"总价","days":"到货","tax":"税费"][key] ?? key
    }
    private func queue(_ ids: Set<Int>, member: GroupMember?, continuing: Bool = false) {
        let batch = infos.filter { ids.contains($0.id) }
        if store.stageReview(batch,sources:sources,turn:turn,member:member,continuing:continuing) {
            notice = "已放入输入框，确认后发送。"
        } else { notice = store.materialNotices[store.selected] ?? "请核对所选资料。" }
    }
}

private struct FileChange: Identifiable {
    let id = UUID()
    let chat: UUID
    let turn: UUID
    let checkpoint: String
    let file: CheckpointFile
    let workspace: String
}

struct ChangePreview: Decodable {
    let path: String
    let changed: Bool
    let missing: Bool
    let diff: String
    let confirmation: String
}

private struct ChangeSheet: View {
    @ObservedObject var store: Workspace
    let change: FileChange
    @Environment(\.dismiss) var dismiss
    @State private var result: ChangePreview?
    @State private var error = ""
    @State private var busy = false
    @State private var confirm = false
    var body: some View {
        VStack(alignment: .leading, spacing: 15) {
            Text(change.file.path).font(.headline).lineLimit(2)
            if let result {
                if result.changed {
                    Label(result.missing ? "原文件已移走或删除。" : "交付后文件有变动。确认撤回会在同目录保留一份“人工修改”副本。",
                          systemImage: "exclamationmark.triangle").foregroundStyle(Ink.caution)
                        .fixedSize(horizontal: false, vertical: true)
                }
                ScrollView {
                    Text(verbatim: result.diff.isEmpty ? "当前文件与原件无文本差异。" : result.diff)
                        .font(.system(.callout,design: .monospaced)).textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                Text(change.file.action == "created" ? "仅移除本轮新建的这个文件，其他成果保留。" : "仅恢复这个文件到本轮开始前的版本。")
                    .font(.callout)
            } else if error.isEmpty { ProgressView() }
            Spacer()
            if !error.isEmpty { Text(error).foregroundStyle(Ink.caution) }
            HStack {
                Button("关闭") { dismiss() }.keyboardShortcut(.cancelAction).disabled(busy)
                Spacer()
                Button("撤回此文件…") { confirm = true }.disabled(result?.confirmation.isEmpty != false || busy || !store.canRestoreCheckpoint(chatID: change.chat, turnID: change.turn))
            }
        }.padding(22).frame(width: 550, height: 410)
            .task {
                do {
                    result = try await store.featureEngine().localReply(["op":"reviewChange","id":change.checkpoint,"path":change.file.path,
                                                                         "workspace":change.workspace],as: ChangePreview.self)
                } catch { self.error = error.localizedDescription }
            }
            .confirmationDialog("确认撤回“\(change.file.path)”？",isPresented:$confirm) {
                Button(result?.changed == true && result?.missing == false ? "备份人工修改并撤回" : "确认撤回",role:.destructive) {
                    busy = true
                    Task {
                        do {
                            try await store.restoreCheckpoint(chatID: change.chat, turnID: change.turn, file: change.file.path,
                                                        confirmation: result?.changed == true ? result?.confirmation : nil)
                            dismiss()
                        } catch { self.error = error.localizedDescription }
                        busy = false
                    }
                }
            }
    }
}

struct EvidenceRow: Decodable {
    let label: String
    let text: String
    var rect: [Double]?
    var review: Bool?
    var cells: [String:String]?
    var sheet: String?
}
struct EvidenceData: Decodable {
    let changed: Bool
    let digest: String
    let pages: Int
    let rows: [EvidenceRow]
    var notes: [String]?
}

/// Reuse the original recognized fields only after verifying the bytes beneath the pointer.
/// Never run Vision a second time just to display a known source rectangle.
enum SourcePreview {
    static func snapshot(_ url:URL, expected:String) throws -> Data? {
        let limit = 48 * 1024 * 1024
        let fd = Darwin.open(url.path, O_RDONLY | O_NONBLOCK | O_NOFOLLOW | O_CLOEXEC)
        guard fd >= 0 else { throw CocoaError(.fileReadNoPermission) }
        let input = FileHandle(fileDescriptor:fd,closeOnDealloc:true)
        defer { try? input.close() }
        var info = stat()
        guard fstat(fd,&info)==0, (info.st_mode & S_IFMT)==S_IFREG, info.st_size>0,
              info.st_size<=limit,
              let bytes = try input.read(upToCount:limit+1), bytes.count==info.st_size else { return nil }
        let digest = SHA256.hash(data:bytes).map { String(format:"%02x",$0) }.joined()
        return digest == expected ? bytes : nil
    }
    static func image(_ bytes:Data, ext:String, location:String) -> NSImage? {
        if ext=="pdf" {
            let page = Int(location.split(whereSeparator:{ !$0.isNumber }).first ?? "1") ?? 1
            return PDFDocument(data:bytes)?.page(at:max(0,page-1))?
                .thumbnail(of:.init(width:1800,height:2200),for:.cropBox)
        }
        guard let source = CGImageSourceCreateWithData(bytes as CFData,nil),
              let raw = CGImageSourceCreateThumbnailAtIndex(source,0,[
                kCGImageSourceCreateThumbnailFromImageAlways:true,
                kCGImageSourceCreateThumbnailWithTransform:true,
                kCGImageSourceThumbnailMaxPixelSize:2400] as CFDictionary) else { return nil }
        return NSImage(cgImage:raw,size:.init(width:raw.width,height:raw.height))
    }
    static func detail(_ image:NSImage, at values:[Double]) -> NSImage? {
        guard values.count==4, values.allSatisfy({$0.isFinite && (0...1).contains($0)}),
              values[2]>0,values[3]>0,
              let raw=image.cgImage(forProposedRect:nil,context:nil,hints:nil) else { return nil }
        let width=CGFloat(raw.width),height=CGFloat(raw.height)
        let area = CGRect(x:width*values[0], y:height*values[1], width:width*values[2], height:height*values[3])
        let crop = area.insetBy(dx:-max(8,area.width*0.08),dy:-max(6,area.height*0.45))
            .integral.intersection(CGRect(x:0,y:0,width:width,height:height))
        guard !crop.isEmpty, let result=raw.cropping(to:crop) else { return nil }
        return NSImage(cgImage:result,size:.init(width:result.width,height:result.height))
    }
}

private struct EvidenceSheet: View {
    @ObservedObject var store: Workspace
    let target: PreviewTarget
    @Environment(\.dismiss) private var dismiss
    @State private var data: EvidenceData?
    @State private var page = 0
    @State private var query = ""
    @State private var error = ""
    @State private var loading = true
    @State private var original = ""
    @State private var newValue = ""
    @State private var reference = ""
    @State private var editing = false
    @State private var saved = ""
    @State private var previewImage: NSImage?
    @State private var imageBytes: Data?
    @State private var quickLookOnly = false
    @State private var selectedSource: SourceValue?
    private var highlight:[Double]? { selectedSource?.rect }
    private func source(_ row:EvidenceRow) -> SourceValue {
        target.info?.fields?.values.first(where:{ $0.location == row.label && $0.rect == row.rect && row.text.contains($0.value) })
            ?? SourceValue(value:String(row.text.prefix(120)),location:row.label,rect:row.rect,review:row.review)
    }
    @State private var originChatID: UUID?
    @State private var evidence: PreviewTarget?
    private var ext: String { target.url.pathExtension.lowercased() }
    private var table: Bool { ["csv","xlsx","tsv"].contains(ext) }
    private var editable: Bool {
        target.file != nil && target.turn?.state != .working && data?.changed == false &&
        ((table && ext != "tsv") || ["txt","md","py","swift","css","js","json","xml","html","ts","docx","yaml"].contains(ext))
    }
    private var root: String { target.root ?? store.chat.workspace }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                Text(target.url.shortResultName).help(target.url.lastPathComponent).font(.headline).lineLimit(1).truncationMode(.middle)
                Spacer()
                if editable {
                    Button("局部修订") { editing.toggle() }.disabled(loading)
                }
                Button("打开") { ResultFiles.open(target.url) }
                if table { Button("用 Numbers 打开") { ResultFiles.open(target.url,numbers:true) } }
                Menu {
                    Button("在访达中显示") { ResultFiles.reveal(target.url) }
                    Button("另存副本…") { ResultFiles.save(target.url) { error = $0 } }
                } label: { Image(systemName: "ellipsis.circle") }.fixedSize().accessibilityLabel("更多文件操作")
                Button("完成") { dismiss() }.keyboardShortcut(.cancelAction)
            }
            if let field = selectedSource, data?.changed != true {
                Label(field.value + "   ·   " + field.location,systemImage:"text.magnifyingglass")
                    .fontWeight(.semibold).lineLimit(2).textSelection(.enabled)
            }
            if data?.changed == true {
                Text("原文件在本轮结束后发生变化。原引用已失效，请重新附加核对。").foregroundStyle(Ink.caution)
            } else {
                HStack {
                    TextField("在全文中查找",text:$query).textFieldStyle(.roundedBorder).onSubmit { page = 0; reload() }
                    Button("查找") { page = 0; reload() }.disabled(loading)
                    if quickLookOnly || !query.isEmpty {
                        Button(quickLookOnly ? "读取全文" : "全部") {
                            query = ""; page = 0; reload()
                        }.disabled(loading)
                    }
                    if let data, data.pages > 1 {
                        Stepper("第 \(page+1) / \(data.pages) 段", value:$page,in:0...max(0,data.pages-1)).fixedSize()
                            .onChange(of:page) { _,_ in reload() }
                    }
                }
                if let image = previewImage {
                    if let highlight, let crop = SourcePreview.detail(image,at:highlight) {
                        HStack(alignment:.center,spacing:20) {
                            highlighted(image).frame(width:170)
                            VStack(alignment:.leading,spacing:8) {
                                Label("原图局部",systemImage:"viewfinder").font(.caption).foregroundStyle(Ink.secondary)
                                Image(nsImage:crop).resizable().scaledToFit().frame(maxHeight:119)
                                    .accessibilityLabel("所选行的原图放大预览")
                            }.frame(maxWidth:.infinity,alignment:.leading)
                        }.frame(maxHeight:190)
                    } else { highlighted(image) }
                }
                if quickLookOnly && !loading {
                    Text("已核对原文件。下方显示本轮提取的字段，点“读取全文”可重新识别整份资料。")
                        .font(.caption).foregroundStyle(Ink.secondary)
                }
                if editing { editor }
                if let data {
                    if table && !data.rows.isEmpty {
                        EvidenceTable(rows:data.rows, field:target.field, editable:editable,
                                      turn:target.turn, members:store.chat.group?.members ?? [],
                                      edit:pickCell, recheck:recheck, origin:openOrigin)
                    } else { contents(data) }
                }
                if loading { ProgressView("正在本机读取…").controlSize(.small) }
            }
            if !error.isEmpty { Text(error).foregroundStyle(Ink.caution).textSelection(.enabled) }
            if !saved.isEmpty { Text(saved).foregroundStyle(Ink.secondary).textSelection(.enabled) }
            Spacer(minLength: 0)
            Text("仅在本机预览  ·  " + target.url.path).font(.caption).foregroundStyle(Ink.secondary).lineLimit(1).truncationMode(.middle)
        }.padding(20)
            .frame(width:min(table ? 920 : 700,(NSScreen.main?.visibleFrame.width ?? 1024)-64),
                   height:min(table ? 590 : 550,(NSScreen.main?.visibleFrame.height ?? 800)-85))
            .sheet(item:$evidence) { EvidenceSheet(store:store,target:$0) }
            .task {
                originChatID = store.selected
                selectedSource = target.field
                if let field = target.field, !table, target.info?.ocr != true { query = field.value }
                await load(initial:true)
            }
    }

    @ViewBuilder private func contents(_ data: EvidenceData) -> some View {
        if data.rows.isEmpty && !loading { Text("未找到匹配的正文。").foregroundStyle(Ink.secondary) }
        ScrollViewReader { reader in
            ScrollView {
                LazyVStack(alignment: .leading,spacing: 9) {
                    ForEach(Array(data.rows.enumerated()),id:\.offset) { i,row in
                        VStack(alignment:.leading,spacing:5) {
                            HStack {
                                Text(row.label).font(.caption.weight(.medium)).foregroundStyle(Ink.secondary)
                                if row.review == true { Label("请比对原图",systemImage:"exclamationmark.circle").font(.caption).foregroundStyle(Ink.caution) }
                                if row.rect != nil, previewImage != nil {
                                    Button(selectedSource?.location == row.label ? "已标出" : "标出位置") {
                                        if ext == "pdf", let imageBytes {
                                            previewImage = SourcePreview.image(imageBytes,ext:ext,location:row.label)
                                        }
                                        selectedSource = source(row)
                                    }.buttonStyle(.link).font(.caption)
                                        .accessibilityLabel("标出位置 · " + row.label)
                                        .accessibilityAddTraits(selectedSource?.location == row.label ? .isSelected : [])
                                }
                                if editable && !table {
                                    Button("修订这一段") { original = row.text; newValue = row.text; editing = true }.buttonStyle(.link).font(.caption)
                                }
                            }
                            Text(verbatim:row.text).textSelection(.enabled).fixedSize(horizontal:false,vertical:true)
                        }.padding(.horizontal,7).padding(.vertical,4)
                            .frame(maxWidth:.infinity,alignment:.leading)
                            .background(selectedSource?.location == row.label ? Ink.tint : Color.clear,in:RoundedRectangle(cornerRadius:7))
                            .id(i)
                    }
                }
            }.onAppear {
                if let f = selectedSource, let i = data.rows.firstIndex(where:{ $0.label == f.location }) ?? data.rows.firstIndex(where:{ $0.text.contains(f.value) }) {
                    reader.scrollTo(i,anchor:.center)
                }
            }
        }
    }

    private var editor: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(table ? "修改一个单元格，旧版和其他单元格保持原样" : "替换一处原文，旧版保留").font(.callout)
            HStack {
                if table { TextField("单元格",text:$reference).frame(width:75) }
                TextField("唯一原文",text:$original,axis:.vertical).lineLimit(1...3)
                Image(systemName:"arrow.right")
                TextField("修订内容",text:$newValue,axis:.vertical).lineLimit(1...3)
            }
            HStack {
                Button("取消修订") { editing = false }
                Spacer()
                Button("另存新版本") { saveEdit() }.disabled(loading || original.isEmpty || original == newValue || (table && reference.isEmpty))
            }
        }.textFieldStyle(.roundedBorder)
    }
    private func pickCell(_ cell:String,_ value:String) {
        reference = cell
        original = value
        newValue = value
        editing = true
    }

    private func recheck(_ row:MaterialInfo,_ member:GroupMember?) {
        guard let turn = target.turn, store.selected == originChatID, let sources = turn.sourceFiles else { return }
        if store.stageReview([row],sources:sources,turn:turn,member:member) { dismiss() }
        else { error = store.materialNotices[store.selected] ?? "请先处理现有草稿。" }
    }

    private func openOrigin(_ row:MaterialInfo) {
        guard let turn = target.turn, let files = turn.sourceFiles, files.indices.contains(row.id-1) else { return }
        evidence = PreviewTarget(url:URL(fileURLWithPath:files[row.id-1].path),info:row,field:row.fields?["price"])
    }

    private func saveEdit() {
        guard let turn = target.turn, let file = target.file,let data else { return }
        loading = true; error = ""
        Task {
            do {
                let result = try await store.featureEngine().localReply(["op":"saveEdition","workspace":root,"path":file.path,
                        "digest":data.digest,"location":reference,"original":original,"new":newValue],as:CheckpointFile.self)
                store.recordRevision(turnID:turn.id,file:result,chatID:originChatID)
                saved = "已另存 " + result.path
                editing = false
            } catch { self.error = error.localizedDescription }
            loading = false
        }
    }
    private func reload() { Task { await load() } }
    @State private var requestID = UUID()
    private func load(initial:Bool = false) async {
        let token = UUID()
        requestID = token
        loading = true; error = ""
        defer { if requestID == token { loading = false } }
        do {
            if initial, let info=target.info, info.ocr==true, let digest=info.digest,
               let selected=target.field, selected.rect != nil, let fields=info.fields {
                let url = target.url
                let bytes = try await Task.detached(priority:.userInitiated) {
                    try SourcePreview.snapshot(url,expected:digest)
                }.value
                guard token==requestID else { return }
                guard let bytes else {
                    data=EvidenceData(changed:true,digest:"",pages:0,rows:[])
                    return
                }
                if let image = SourcePreview.image(bytes,ext:ext,location:selected.location) {
                    previewImage=image
                    if ext=="pdf" { imageBytes=bytes }
                    let labels = [("name","供应商"),("code","报价号"),("price","总价"),("tax","税费"),("days","到货天数")]
                    let rows = labels.compactMap { key,label -> EvidenceRow? in
                        guard let value = fields[key] else { return nil }
                        return EvidenceRow(label:value.location,text:label+"  "+value.value,rect:value.rect,review:value.review)
                    }
                    quickLookOnly = true
                    data = EvidenceData(changed:false,digest:digest,pages:1,rows:rows)
                    return
                }
            }
            let item = ComposerAttachment(path:target.url.path,userSelected:target.file == nil)
            let response = try await store.featureEngine().localReply(["op":"evidence","workspace":root,
                "item":item.payload(verified:target.info),"page":page,"query":query],as:EvidenceData.self)
            guard token == requestID else { return }
            quickLookOnly = false
            data = response
            if response.changed { imageBytes=nil; previewImage=nil; return }
            if ["pdf","png","jpg","jpeg","heic","heif","bmp","webp","tiff","tif"].contains(ext) {
                if !initial, !response.rows.contains(where:{ $0.label == selectedSource?.location }) {
                    selectedSource = response.rows.first.map { source($0) }
                }
                let locus = selectedSource?.location ?? response.rows.first?.label
                let url = target.url
                let bytes = try await Task.detached(priority:.userInitiated) {
                    try SourcePreview.snapshot(url,expected:response.digest)
                }.value
                guard token==requestID else { return }
                guard let bytes else {
                    data=EvidenceData(changed:true,digest:"",pages:0,rows:[])
                    imageBytes=nil; previewImage=nil
                    return
                }
                if ext=="pdf" { imageBytes=bytes }
                previewImage = SourcePreview.image(bytes,ext:ext,location:locus ?? "1")
            }
        } catch { if token == requestID { self.error = error.localizedDescription } }
    }

    private func highlighted(_ image: NSImage) -> some View {
        Image(nsImage:image).resizable().scaledToFit()
            .overlay {
                if let rect = highlight, rect.count == 4 {
                    GeometryReader { geo in
                        Rectangle().strokeBorder(Color.orange, lineWidth: 2)
                            .frame(width: max(1, geo.size.width * rect[2]+6), height: max(1, geo.size.height * rect[3]+5))
                            .offset(x:geo.size.width * rect[0]-3, y:geo.size.height * rect[1]-2)
                    }
                }
            }.frame(maxWidth:.infinity,maxHeight:190).accessibilityLabel("原图，橙色边框标出所选行")
    }
}

extension Workspace {
    @discardableResult
    func stageReview(_ rows:[MaterialInfo], sources:[ComposerAttachment], turn:Turn?, member:GroupMember?, continuing:Bool = false) -> Bool {
        guard !rows.isEmpty else { return false }
        let files:[ComposerAttachment] = rows.compactMap { item in
            guard sources.indices.contains(item.id-1) else { return nil }
            var file = sources[item.id-1]
            if file.isDirectory == true && turn == nil { file.expandFoldersForTable = chat.expandFoldersForTable }
            file.id = UUID()
            file.offset = continuing && item.remaining > 0 ? (item.offset ?? 0) + item.included : nil
            file.expectedDigest = item.digest
            file.reviewOnly = true
            return file
        }
        guard files.count == rows.count else { return false }
        let action = continuing ? "从未读位置继续核对" : "只复核"
        var text = (member.map { "@" + $0.name + " " } ?? "") + action + "这 \(files.count) 份资料。逐项列明所选条件是否满足和原文出处。只在判断条件确实缺少证据时提出补件要求，不改动已有成果。"
        if let goal = turn?.goal {
            let criteria = [goal.criteria,goal.format == .quotes && goal.taxIncluded ? "明确含税" : "",
                            goal.format == .quotes && !goal.days.isEmpty ? "\(goal.days) 天内到货" : ""].filter { !$0.isEmpty }
            if !criteria.isEmpty {
                text += "\n核对要求 " + criteria.joined(separator:"，").replacingOccurrences(of:"@",with:"").replacingOccurrences(of:"＠",with:"")
            }
        }
        return stageWork(text,files:files)
    }
}

private extension URL {
    var shortResultName:String {
        let name = lastPathComponent
        guard let range = name.range(of:#"^(报价核对|文件清单)-[0-9]{8}-[0-9]{6}-[0-9]{6}"#,options:.regularExpression) else { return name }
        let parts = name[range].split(separator:"-")
        let date = parts[1].suffix(4), time = parts[2]
        return "\(parts[0]) · \(date.prefix(2))月\(date.suffix(2))日 \(time.prefix(2)):\(time.dropFirst(2).prefix(2))" + name[range.upperBound...]
    }
}

private struct EvidenceTable: View {
    let rows:[EvidenceRow]
    let field:SourceValue?
    let editable:Bool
    let turn:Turn?
    let members:[GroupMember]
    let edit:(String,String)->Void
    let recheck:(MaterialInfo,GroupMember?)->Void
    let origin:(MaterialInfo)->Void
    private var columns:[String] {
        Set(rows.flatMap { row in
            (row.cells ?? [:]).keys.map { String($0.prefix(while:\.isLetter)) }
        }).sorted { lhs,rhs in lhs.count == rhs.count ? lhs < rhs : lhs.count < rhs.count }
    }
    private var ledger:Bool { turn?.goal?.format.localTable == true && turn?.materials != nil }
    private func index(_ row:EvidenceRow)->String {
        String((row.label.split(separator:"!").last ?? "").filter(\.isNumber))
    }
    private func source(_ row:EvidenceRow)->MaterialInfo? {
        guard ledger, let name = row.cells?["A"+index(row)] else {return nil}
        let matches = (turn?.materials ?? []).filter { $0.name == name }
        guard matches.count == 1 else { return nil }
        return matches[0]
    }
    private func width(_ column:String)->CGFloat {
        guard ledger else { return 143 }
        if turn?.goal?.format == .inventory {
            return ["A":175,"B":86,"C":65,"D":110,"E":89,"F":149,"G":320][column] ?? 100
        }
        return ["A":114,"B":65,"C":86,"D":77,"E":68,"F":66,"G":105,"H":103,"I":116][column] ?? 100
    }
    private func location(_ row:EvidenceRow,_ ref:String)->String {
        (row.sheet.map { $0 + "!" } ?? "") + ref
    }
    var body: some View {
        let keys = columns
        let sheets = Set(rows.compactMap(\.sheet)).sorted()
        VStack(alignment:.leading,spacing:6) {
            HStack(spacing:8) {
                if !sheets.isEmpty {
                    Label(sheets.joined(separator:" · "), systemImage:"tablecells").lineLimit(1)
                }
                Spacer()
                if editable { Text(ledger ? "点单元格修订，点行首复核或查看原件" : "点单元格即可另存修订版") }
            }.font(.caption).foregroundStyle(Ink.secondary)
            ScrollViewReader { reader in
                ScrollView([.horizontal,.vertical]) {
                    LazyVStack(alignment:.leading,spacing:0,pinnedViews:[.sectionHeaders]) {
                        Section {
                            ForEach(Array(rows.enumerated()),id:\.offset) { i,row in
                                HStack(spacing:0) {
                                    rowLabel(row,multiple:sheets.count > 1)
                                    ForEach(keys,id:\.self) { key in
                                        let ref = key+index(row)
                                        cell(row,key,ref).id(location(row,ref))
                                    }
                                }
                                .background(index(row)=="1" ? Ink.tint : i.isMultiple(of:2) ? Color.clear : Ink.field.opacity(0.53))
                                Divider()
                            }
                        } header: {
                            HStack(spacing:0) {
                                Text(ledger ? "复核" : "行").frame(width:ledger ? 50 : (sheets.count>1 ? 93 : 44))
                                ForEach(keys,id:\.self) { key in
                                    Text(key).frame(width:width(key)).overlay(alignment:.leading) { Divider() }
                                }
                            }.font(.system(size:11,weight:.medium,design:.monospaced)).foregroundStyle(Ink.secondary)
                                .frame(height:24).background(Ink.field)
                        }
                    }
                }.overlay(RoundedRectangle(cornerRadius:6).stroke(Ink.line))
                    .onAppear {
                        if let name = field?.location {
                            DispatchQueue.main.async { reader.scrollTo(name,anchor:.center) }
                        }
                    }
            }
        }
    }
    @ViewBuilder private func rowLabel(_ row:EvidenceRow,multiple:Bool)->some View {
        let number = index(row)
        if let item = source(row) {
            Menu {
                Button("查看原件与金额出处") { origin(item) }.disabled(item.state == "failed")
                Divider()
                Button("只复核这一份") { recheck(item,nil) }
                ForEach(members) { member in
                    Button("@"+member.name+" 复核") { recheck(item,member) }
                }
            } label: { Text(number).monospacedDigit() }
                .menuStyle(.borderlessButton).frame(width:40).frame(width:50)
                .accessibilityLabel("第 \(number) 行，复核 "+item.name)
        } else {
            Text(multiple ? (row.sheet ?? "")+" · "+number : number)
                .font(.caption).lineLimit(1).foregroundStyle(Ink.secondary)
                .frame(width:ledger ? 50 : multiple ? 93 : 44).help(row.label)
        }
    }
    private func cell(_ row:EvidenceRow,_ column:String,_ ref:String)->some View {
        let value = row.cells?[ref] ?? ""
        let label = location(row,ref)
        let hit = field?.location == label
        let header = index(row)=="1"
        let content = Text(verbatim:value).lineLimit(1).truncationMode(column=="A" ? .middle : .tail)
            .font(.system(size:12.5,weight:hit || header ? .semibold : .regular)).monospacedDigit()
            .padding(.horizontal,7).frame(width:width(column),height:34,alignment:.leading)
            .background(hit ? Ink.focus.opacity(0.38) : Color.clear)
            .overlay(alignment:.leading) { Divider() }
            .contentShape(Rectangle())
        return Group {
            if editable && !value.isEmpty {
                Button { edit(ref,value) } label: { content }
                    .buttonStyle(.plain).accessibilityLabel("修订 \(ref)  \(value)")
            } else { content.textSelection(.enabled) }
        }.help(label+"  "+value)
    }
}
