import SwiftUI
import UniformTypeIdentifiers

// Only a drag from this running workspace can launch a job. No prompt, path or
// command crosses the pasteboard, and plain text from another app is ignored.
private struct MissionDrag: Codable, Transferable {
    let id: UUID
    let session: UUID
    let revision: Date
    static var transferRepresentation: some TransferRepresentation {
        CodableRepresentation(contentType: UTType(exportedAs: "local.mac.LocalAgentDesktop.mission"))
    }
}

private extension MissionStage {
    var icon: String {
        switch self {
        case .backlog: return "tray"
        case .inProgress: return "play.circle"
        case .review: return "checklist"
        case .shipped: return "checkmark.seal"
        }
    }
    var tint: Color {
        switch self {
        case .backlog: return Ink.secondary
        case .inProgress: return StudioRoleColor.color(for: 1)
        case .review: return Ink.caution
        case .shipped: return Ink.success
        }
    }
    var shortTitle: String {
        switch self {
        case .backlog: return "待办"
        case .review: return "待验收"
        default: return title
        }
    }
    var empty: String {
        switch self {
        case .backlog: return "新建任务，或从提问菜单加入看板"
        case .inProgress: return "拖入待办，由本地助手执行"
        case .review: return "执行结束或需要审批时会出现在这里"
        case .shipped: return "将待验收任务拖到这里签收"
        }
    }
}

private struct MissionSlot: Identifiable {
    let target: MissionTarget
    let name: String
    var icon: String? = nil
    var member: GroupMember? = nil
    var group: GroupDefinition? = nil
    var id: MissionTarget { target }
}

@MainActor private extension Workspace {
    func missionSlots(in path: String) -> [MissionSlot] {
        var slots = [MissionSlot]()
        let suffix = assistantSettings?.source.cloud == true ? " · 云端" : ""
        if !defaultAgentRemoved { slots.append(MissionSlot(target: .assistant, name: "本地助手" + suffix)) }
        for agent in personalAgents {
            let cloud = (agent.member.settings ?? AgentSettings()).resolved(using: assistantSettings).source.cloud
            slots.append(MissionSlot(target: .agent(agent.id), name: agent.name + (cloud ? " · 云端" : ""), member: agent.member))
        }
        let project = Chat.canonicalDirectory(path)
        for room in chats where room.group != nil && room.projectKey == project {
            if let group = room.group {
                let name = group.title + (hasCloudMember(room) ? " · 含云端" : "") + (group.workspaceTools == true ? "" : " · 讨论")
                slots.append(MissionSlot(target: .group(room.id), name: name, group: group))
            }
        }
        slots.append(MissionSlot(target: .standardGroup, name: "新建协作群" + suffix, icon: "person.3"))
        slots.append(MissionSlot(target: .worktree, name: "隔离分支" + suffix, icon: "arrow.triangle.branch"))
        slots.append(MissionSlot(target: .arena([]), name: "赛马竞技", icon: "flag.checkered"))
        return slots
    }
}

struct MissionControlBoard: View {
    @ObservedObject var store: Workspace
    @State private var project: String?
    @State private var includeLive = true
    @State private var editor: MissionCard?
    @State private var race: MissionCard?
    @State private var hoveredSlot: MissionTarget?
    @State private var hoveredColumn: MissionStage?
    @State private var jumpTo: MissionStage?
    @State private var signing = Set<UUID>()
    @State private var failure = ""
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var path: String { project ?? store.chat.projectDirectory }
    private var projects: [String] {
        Set(store.chats.map(\.projectDirectory) + store.missions.map(\.workspace) + [path]).sorted()
    }

    var body: some View {
        let rows = store.missionRows(project: project, includeLive: includeLive)
        let columns = Dictionary(grouping: rows) { signing.contains($0.id) ? .review : $0.stage }
        return GeometryReader { geo in
            VStack(alignment: .leading, spacing: 13) {
                header(columns, compact: geo.size.width < 860)
                if !failure.isEmpty || !store.missionNotice.isEmpty || !store.storageError.isEmpty {
                    notice
                }
                if let card = editor {
                    MissionEditor(store: store, card: card, projects: projects) { saved in
                        editor = nil
                        if let saved, project != nil { project = saved.workspace }
                    }.id(card.id)
                } else if let card = race {
                    MissionRace(store: store, card: card) { target in
                        race = nil
                        if let target { dispatch(card, target) }
                    }.id(card.id)
                } else {
                    dock
                    lanes(columns)
                }
            }.padding(.horizontal, 20).padding(.vertical, 16)
                .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
        }
    }

    private func header(_ columns: [MissionStage: [MissionRow]], compact: Bool) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 14) {
                Text("母舰任务看板").font(.system(size: 20, weight: .semibold))
                    .accessibilityAddTraits(.isHeader).fixedSize()
                if !compact { counts(columns) }
                Spacer(minLength: 0)
                Toggle("同步实时会话", isOn: $includeLive).toggleStyle(.switch).controlSize(.small)
                    .font(.callout).fixedSize().help("同时显示其他运行中、待审批、验收失败、赛马和近 7 天验收通过的会话")
                projectMenu
                Button {
                    store.missionNotice = ""
                    failure = ""
                    editor = MissionCard(title: "", prompt: "", workspace: path, localOnly: store.chat.localOnly)
                } label: { Label("新建任务", systemImage: "plus").missionPrimary() }
                .buttonStyle(InteractivePressStyle()).disabled(editor != nil || race != nil)
            }
            if compact { counts(columns) }
        }
    }

    private func counts(_ columns: [MissionStage: [MissionRow]]) -> some View {
        HStack(spacing: 6) {
            ForEach(MissionStage.allCases, id: \.self) { stage in
                Button {
                    jumpTo = stage
                } label: {
                    HStack(spacing: 5) {
                        Circle().fill(stage.tint).frame(width: 6, height: 6)
                        Text(stage.shortTitle)
                        Text("\(columns[stage]?.count ?? 0)").fontWeight(.semibold).monospacedDigit()
                    }.font(.caption).padding(.horizontal, 8).frame(height: 23).background(Ink.field, in: Capsule())
                }.buttonStyle(.plain).help("定位到" + stage.title)
                    .disabled(editor != nil || race != nil)
            }
        }.fixedSize()
    }

    private var projectMenu: some View {
        Menu {
            Picker("项目", selection: $project) {
                Text("全部项目").tag(String?.none)
                ForEach(projects, id: \.self) { directory in
                    Text(verbatim: (directory as NSString).abbreviatingWithTildeInPath).tag(Optional(directory))
                }
            }
        } label: {
            HStack(spacing: 5) {
                Image(systemName: "folder")
                Text(project.map { ($0 as NSString).lastPathComponent } ?? "全部项目")
                    .lineLimit(1).truncationMode(.middle)
                Image(systemName: "chevron.down").font(.caption)
            }.font(.callout).padding(.horizontal, 10).frame(height: 29).background(Ink.field, in: Capsule())
        }.menuStyle(.borderlessButton).menuIndicator(.hidden).frame(maxWidth: 144)
            .accessibilityLabel("筛选项目").help(project ?? "全部项目")
    }

    private var notice: some View {
        HStack {
            let error = failure.isEmpty ? store.storageError : failure
            Label(error.isEmpty ? store.missionNotice : error, systemImage: error.isEmpty ? "info.circle" : "exclamationmark.triangle")
                .font(.callout).foregroundStyle(error.isEmpty ? Ink.secondary : Ink.caution)
                .textSelection(.enabled).lineLimit(3)
            Spacer()
            if store.storageError.isEmpty || !failure.isEmpty {
                Button { failure = ""; store.missionNotice = "" } label: { Image(systemName: "xmark") }
                    .buttonStyle(.plain).accessibilityLabel("关闭提示")
            }
        }
    }

    private var dock: some View {
        HStack(spacing: 12) {
            Label("拖入派发", systemImage: "hand.draw").font(.callout).foregroundStyle(Ink.secondary)
                .fixedSize().help("群组来自 " + path + "。卡片的派发菜单始终按卡片项目列出群组。")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(store.missionSlots(in: path)) { slot in
                        dockTarget(slot)
                    }
                }.padding(.vertical, 3)
            }
        }
    }

    private func dockTarget(_ slot: MissionSlot) -> some View {
        let targeted = hoveredSlot == slot.target
        return HStack(spacing: 6) {
            if let member = slot.member { MemberAvatar(member: member, size: 22) }
            else if let group = slot.group { GroupPicture(members: group.distinctPortraits.members, size: 23) }
            else if let icon = slot.icon { Image(systemName: icon).foregroundStyle(Ink.secondary) }
            else { BrandMark(size: 19) }
            Text(verbatim: slot.name).lineLimit(1).font(.system(size: 12, weight: .medium))
        }.padding(.horizontal, 11).frame(height: 34).background(targeted ? Ink.tint : Ink.rail, in: Capsule())
            .overlay(Capsule().strokeBorder(targeted ? Ink.accent : Ink.line, lineWidth: targeted ? 1.5 : 0.8))
            .contentShape(Capsule()).accessibilityElement(children: .combine)
            .help("拖入待办任务 · " + slot.name + (slot.group == nil ? "" : " · " + path))
            .dropDestination(for: MissionDrag.self) { items, _ in
                guard let card = dragged(items), card.stage == .backlog else { return false }
                dispatch(card, slot.target)
                return true
            } isTargeted: { over in
                if over { hoveredSlot = slot.target } else if hoveredSlot == slot.target { hoveredSlot = nil }
            }
    }

    private func lanes(_ columns: [MissionStage: [MissionRow]]) -> some View {
        GeometryReader { geo in
            let width = max(246, floor((geo.size.width - 36) / 4))
            ScrollViewReader { reader in
                ScrollView(.horizontal) {
                    HStack(alignment: .top, spacing: 12) {
                        ForEach(MissionStage.allCases, id: \.self) { stage in
                            lane(stage, rows: columns[stage] ?? []).frame(width: width, height: geo.size.height).id(stage)
                        }
                    }
                }.onChange(of: jumpTo) { _, stage in
                    guard let stage else { return }
                    withAnimation(reduceMotion ? nil : .easeOut(duration: 0.2)) {
                        reader.scrollTo(stage, anchor: .center)
                    }
                    jumpTo = nil
                }
            }
        }
    }

    private func lane(_ stage: MissionStage, rows: [MissionRow]) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 7) {
                Image(systemName: stage.icon).foregroundStyle(stage.tint)
                Text(stage.title).font(.system(size: 14, weight: .semibold)).accessibilityAddTraits(.isHeader)
                Spacer()
                Text("\(rows.count)").font(.callout).monospacedDigit().foregroundStyle(Ink.secondary)
            }.padding(.horizontal, 5).frame(height: 24)
            Rectangle().fill(Ink.line).frame(height: 1)
            ScrollView {
                LazyVStack(spacing: 10) {
                    ForEach(rows) { row in
                        tile(row)
                    }
                    if rows.isEmpty {
                        Text(stage.empty).font(.callout).foregroundStyle(Ink.secondary)
                            .multilineTextAlignment(.center).lineSpacing(3)
                            .frame(maxWidth: .infinity).padding(.horizontal, 20).padding(.vertical, 30)
                    }
                }.padding(.horizontal, 2).padding(.vertical, 2)
            }
        }
        .frame(maxHeight: .infinity, alignment: .top).contentShape(Rectangle())
        .overlay {
            if hoveredColumn == stage {
                RoundedRectangle(cornerRadius: 12).strokeBorder(Ink.accent, style: StrokeStyle(lineWidth: 1.4, dash: [5]))
                    .allowsHitTesting(false)
            }
        }
        .dropDestination(for: MissionDrag.self) { items, _ in
            guard let card = dragged(items), card.stage != stage,
                  let row = rowsForDrop(card) else { return false }
            switch (card.stage, stage) {
            case (.backlog, .inProgress): dispatch(card, .assistant)
            case (.review, .shipped): accept(row) { _ in }
            case (.review, .backlog), (.shipped, .backlog): remove(row, requeue: true)
            default:
                failure = "执行和审批状态由会话同步。请先完成审批，或将已结束的任务拖回待办。"
                return false
            }
            return true
        } isTargeted: { over in
            if over { hoveredColumn = stage } else if hoveredColumn == stage { hoveredColumn = nil }
        }
    }

    private func dragged(_ items: [MissionDrag]) -> MissionCard? {
        guard items.count == 1, let item = items.first, item.session == store.missionDragSession,
              !signing.contains(item.id), !store.dispatchingMissions.contains(item.id) else { return nil }
        return store.missions.first { $0.id == item.id && $0.updatedAt == item.revision }
    }

    private func rowsForDrop(_ card: MissionCard) -> MissionRow? {
        store.missionRows(includeLive: false).first { $0.id == card.id && !$0.working && $0.approvals.isEmpty }
    }

    @ViewBuilder private func tile(_ row: MissionRow) -> some View {
        let card = row.card
        let locked = store.dispatchingMissions.contains(card.id)
        let tile = MissionTile(store: store, row: row, signing: signing.contains(row.id),
                               edit: { editor = card }, dispatch: { dispatch(card, $0) },
                               accept: { done in accept(row, done: done) },
                               remove: { remove(row, requeue: $0) })
        if row.live || locked || row.working || !row.approvals.isEmpty { tile }
        else {
            tile.draggable(MissionDrag(id: card.id, session: store.missionDragSession, revision: card.updatedAt)) {
                Text(card.title).padding(12).background(Ink.field, in: RoundedRectangle(cornerRadius: 12))
            }
        }
    }

    private func dispatch(_ card: MissionCard, _ target: MissionTarget) {
        failure = ""
        store.missionNotice = ""
        if case .arena(let ids) = target, ids.isEmpty {
            guard card.blueprintID == nil else { failure = "赛马不支持 SOP 蓝图，请移除蓝图或改用隔离分支。"; return }
            race = card
            return
        }
        Task {
            do { try await store.dispatchMission(card.id, to: target) }
            catch { failure = error.localizedDescription }
        }
    }

    private func accept(_ row: MissionRow, done: @escaping (Bool) -> Void) {
        guard signing.insert(row.id).inserted else { done(false); return }
        Task {
            defer { signing.remove(row.id) }
            do {
                try await store.acceptMission(row.id)
                done(true)
                if !reduceMotion { try? await Task.sleep(for: .milliseconds(850)) }
            } catch {
                failure = error.localizedDescription
                done(false)
            }
        }
    }

    private func remove(_ row: MissionRow, requeue: Bool) {
        do { try store.removeMission(row, requeue: requeue) }
        catch { failure = error.localizedDescription }
    }
}

private extension View {
    func missionPrimary() -> some View {
        font(.system(size: 12.5, weight: .semibold)).padding(.horizontal, 13).frame(height: 30)
            .foregroundStyle(Ink.onAccent).background(Ink.accent, in: Capsule()).fixedSize()
    }

    func missionBadge(_ tint: Color = Ink.secondary) -> some View {
        font(.system(size: 11, weight: .medium)).lineLimit(1).foregroundStyle(tint)
            .padding(.horizontal, 8).frame(height: 22).background(tint.opacity(0.11), in: Capsule())
    }
}

private struct MissionEditor: View {
    @ObservedObject var store: Workspace
    @State var card: MissionCard
    let projects: [String]
    let close: (MissionCard?) -> Void
    @State private var error = ""
    @FocusState private var focused: Bool

    private var existing: Bool { store.missions.contains { $0.id == card.id } }
    private var blueprints: [SOPBlueprint] { SOPBlueprint.presets + store.blueprints }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text(existing ? "编辑待办" : "新建待办").font(.headline)
                    Spacer()
                    Text("\(card.title.count)/80 字").foregroundStyle(card.title.count > 80 ? Ink.caution : Ink.secondary)
                }
                TextField("任务标题", text: $card.title).textFieldStyle(.plain).focused($focused)
                    .padding(10).background(Ink.field, in: RoundedRectangle(cornerRadius: 8))
                HStack {
                    Text("详细需求与验收标准")
                    Spacer()
                    Text("\(card.prompt.count)/8000 字").foregroundStyle(card.prompt.count > 8000 ? Ink.caution : Ink.secondary)
                }
                TextEditor(text: $card.prompt).font(.body).scrollContentBackground(.hidden)
                    .frame(minHeight: 98, idealHeight: 126).padding(8).background(Ink.field, in: RoundedRectangle(cornerRadius: 8))
                    .accessibilityLabel("详细需求与验收标准")
                HStack {
                    Menu("项目目录") {
                        ForEach(projects, id: \.self) { folder in
                            Button((folder as NSString).abbreviatingWithTildeInPath) { card.workspace = folder }
                        }
                    }.fixedSize()
                    Text(verbatim: card.workspace).font(.system(.callout, design: .monospaced))
                        .lineLimit(1).truncationMode(.middle).help(card.workspace).textSelection(.enabled)
                    Spacer()
                    Button("选择文件夹…") {
                        let panel = NSOpenPanel()
                        panel.canChooseDirectories = true
                        panel.canChooseFiles = false
                        panel.allowsMultipleSelection = false
                        panel.directoryURL = URL(fileURLWithPath: card.workspace)
                        panel.begin { result in
                            if result == .OK, let url = panel.url { card.workspace = url.path }
                        }
                    }
                }
                Picker("SOP 工作流蓝图", selection: $card.blueprintID) {
                    Text("不挂载").tag(UUID?.none)
                    ForEach(blueprints) { item in Text(item.name).tag(Optional(item.id)) }
                    if let id = card.blueprintID, !blueprints.contains(where: { $0.id == id }) {
                        Text("原蓝图已移除").tag(Optional(id))
                    }
                }
                HStack(spacing: 20) {
                    Toggle("自动闭环测试门禁", isOn: $card.verificationEnabled)
                    Toggle("仅限本机模型", isOn: Binding(get: { card.localOnly == true }, set: { card.localOnly = $0 }))
                }.toggleStyle(.switch).controlSize(.small)
                if card.verificationEnabled {
                    TextField("自定义验收命令，留空自动探测", text: Binding(
                        get: { card.verificationCommand ?? "" }, set: { card.verificationCommand = $0 }))
                        .font(.system(.body, design: .monospaced)).textFieldStyle(.roundedBorder)
                    Text("请只在可信项目开启。产生改动后按门禁规则运行测试，失败时最多自动修复一次。")
                        .font(.callout).foregroundStyle(Ink.secondary)
                }
                HStack {
                    if !error.isEmpty { Text(verbatim: error).foregroundStyle(Ink.caution).textSelection(.enabled) }
                    Spacer()
                    Button("取消") { close(nil) }.keyboardShortcut(.cancelAction)
                    Button {
                        do { try store.storeMission(card); close(card) }
                        catch { self.error = error.localizedDescription }
                    } label: { Text(existing ? "保存修改" : "加入待办").missionPrimary() }
                    .buttonStyle(InteractivePressStyle()).keyboardShortcut(.return, modifiers: [.command])
                }
            }
            .monospacedDigit().padding(20).missionGlass().frame(maxWidth: 760)
                .frame(maxWidth: .infinity, alignment: .top)
        }.onAppear { focused = true }
    }
}

private struct MissionRace: View {
    @ObservedObject var store: Workspace
    let card: MissionCard
    let close: (MissionTarget?) -> Void
    @State private var selected = Set<String>()

    var body: some View {
        let candidates = store.arenaCandidates(in: card.workspace)
        let ids = candidates.map(\.remoteID).filter { selected.contains($0) }
        let judge = store.missionJudge(in: card.workspace, excluding: ids)
        return ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("赛马竞技 · " + card.title).font(.headline)
                Text(verbatim: card.workspace).font(.system(.callout, design: .monospaced)).textSelection(.enabled)
                Text(verbatim: card.prompt).lineLimit(5).foregroundStyle(Ink.secondary).textSelection(.enabled)
                Divider()
                Text(candidates.count < 2 ? "可用选手不足两位，请先在「Agent」创建 Agent。" : "选择 2 至 3 位选手，各自在独立工作树执行。")
                ForEach(candidates) { candidate in
                    let key = candidate.remoteID
                    let cloud = store.arenaSettings(candidate).source.cloud
                    Toggle(isOn: Binding(get: { selected.contains(key) }, set: { enabled in
                        if enabled { selected.insert(key) } else { selected.remove(key) }
                    })) {
                        HStack {
                            if let member = candidate.contact?.member { MemberAvatar(member: member, size: 28) }
                            else { BrandMark(size: 24) }
                            Text(candidate.name)
                            Spacer()
                            Text(store.arenaModelLabel(candidate)).foregroundStyle(cloud ? Ink.caution : Ink.secondary)
                        }
                    }.disabled((ids.count == 3 && !selected.contains(key)) || (cloud && card.localOnly == true))
                }
                Divider()
                HStack {
                    Text(judge.map { "本机裁判 · " + $0.name } ?? "无空闲本机裁判，赛后手动对比")
                        .font(.callout).foregroundStyle(Ink.secondary)
                    Spacer()
                    Button("取消") { close(nil) }.keyboardShortcut(.cancelAction)
                    Button { close(.arena(ids)) } label: { Text("开始赛马").missionPrimary() }
                        .buttonStyle(InteractivePressStyle()).disabled(!(2...3).contains(ids.count))
                        .opacity(ids.count < 2 ? 0.5 : 1)
                }
            }.padding(20).missionGlass().frame(maxWidth: 700).frame(maxWidth: .infinity)
        }
    }
}

private extension View {
    func missionGlass(border: Color = Ink.line) -> some View {
        background {
            let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
            VisualEffectGlass(material: .hudWindow, blendingMode: .withinWindow).clipShape(shape)
            shape.fill(Ink.received.opacity(0.84))
            shape.strokeBorder(border, lineWidth: 0.85)
        }
    }
}

private struct MissionTile: View {
    @ObservedObject var store: Workspace
    let row: MissionRow
    let signing: Bool
    let edit: () -> Void
    let dispatch: (MissionTarget) -> Void
    let accept: (@escaping (Bool) -> Void) -> Void
    let remove: (Bool) -> Void

    private var card: MissionCard { row.card }
    private var stage: MissionStage { signing ? .review : row.stage }
    private var busy: Bool { store.dispatchingMissions.contains(card.id) }
    private var report: DeliveryReport? { row.turn?.deliveryReport ?? row.turn?.arena?.winner?.deliveryReport }
    private var branch: String? {
        if let winner = row.turn?.arena?.winnerChatID {
            return store.chats.first(where: { $0.id == winner })?.gitWorkspace?.branch
        }
        return row.chat?.gitWorkspace?.branch
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 5) {
                Label((card.workspace as NSString).lastPathComponent, systemImage: "folder")
                    .missionBadge().truncationMode(.middle).help(card.workspace)
                Spacer(minLength: 0)
                if card.localOnly == true { Image(systemName: "lock").help("仅限本机模型").accessibilityLabel("仅限本机模型") }
                if row.live { Text("实时").font(.caption).foregroundStyle(Ink.secondary) }
                if stage == .backlog {
                    Button(action: edit) { Image(systemName: "pencil").frame(width: 25, height: 22) }
                        .buttonStyle(.plain).accessibilityLabel("编辑任务").help("编辑任务").disabled(busy)
                }
            }
            Text(verbatim: card.title).font(.system(size: 15, weight: .semibold)).lineLimit(3)
                .fixedSize(horizontal: false, vertical: true).help(card.title)
            if let label = card.dispatchLabel {
                Text(verbatim: label).missionBadge().truncationMode(.middle).help(label)
            }
            switch stage {
            case .backlog: backlog
            case .inProgress: progress
            case .review:
                if !row.approvals.isEmpty { approvals }
                else { review }
            case .shipped: shipped
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(13)
        .missionGlass(border: row.approvals.isEmpty ? Ink.line : Ink.caution)
        .accessibilityElement(children: .contain)
    }

    private var backlog: some View {
        Group {
            Text(verbatim: card.prompt).font(.callout).foregroundStyle(Ink.secondary)
                .lineSpacing(2).lineLimit(4).fixedSize(horizontal: false, vertical: true)
            if card.verificationEnabled {
                Label("自动验收", systemImage: "checkmark.shield").missionBadge()
                    .help(card.verificationCommand ?? "自动探测项目测试")
            }
            if let id = card.blueprintID {
                let name = (store.blueprints + SOPBlueprint.presets).first { $0.id == id }?.shortName
                Label("SOP · " + (name ?? "蓝图已移除"), systemImage: "point.3.connected.trianglepath.dotted")
                    .missionBadge(name == nil ? Ink.caution : Ink.secondary)
            }
            HStack {
                if busy { ProgressView().controlSize(.small); Text("正在派发…").font(.callout) }
                else {
                    Menu {
                        ForEach(store.missionSlots(in: card.workspace)) { slot in
                            Button(slot.name) {
                                dispatch(slot.target)
                            }
                        }
                    } label: {
                        HStack { Text("派发执行"); Image(systemName: "chevron.down").font(.caption) }.missionPrimary()
                    }.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
                    Spacer()
                    Button("移除") { remove(false) }.buttonStyle(.link)
                }
            }
        }
    }

    @ViewBuilder private var progress: some View {
        if let chat = row.chat, let turn = row.turn {
            let run = store.runs[chat.id]
            let roster = chat.group?.distinctPortraits.members ?? []
            let speakers = roster.filter { $0.id == run?.speaking || run?.live.concurrent.contains($0.id) == true }
            HStack(spacing: 7) {
                HStack(spacing: -5) {
                    if !speakers.isEmpty { ForEach(speakers) { MemberAvatar(member: $0, size: 24) } }
                    else if let contact = chat.contact { MemberAvatar(member: contact.member, size: 24) }
                    else if let group = chat.group { GroupPicture(members: group.distinctPortraits.members, size: 26) }
                    else { BrandMark(size: 22) }
                }
                let activity = run?.activeTool.map { toolTitles[$0] ?? $0 } ?? store.activityStatus(for: chat.id)
                Text(activity).font(.callout).lineLimit(2).help(activity)
                Spacer(minLength: 0)
                if let date = turn.startedAt { Text(date, style: .timer).monospacedDigit().font(.caption).fixedSize() }
            }
            if let plan = turn.plan, !plan.isEmpty {
                let done = plan.filter { $0.status == .completed }.count
                milestone(done, plan.count, plan.first { $0.status == .inProgress }?.title ??
                            (done == plan.count ? "步骤已完成" : "等待下一步"))
            } else if let battle = turn.arena {
                milestone(battle.finishedCount, battle.contenders.count, "选手完赛")
            }
            HStack {
                Button("查看对话") { store.openMission(row) }
                if turn.workflow != nil || turn.plan?.isEmpty == false {
                    Button("拓扑图") { store.openMission(row, workflow: true) }
                }
                Spacer()
                Button("停止") { store.stop(chatID: chat.id) }.disabled(store.isStopping(chat.id))
            }.buttonStyle(.link)
        }
    }

    private func milestone(_ done: Int, _ total: Int, _ title: String) -> some View {
        HStack(spacing: 7) {
            CircularProgressRing(completed: done, total: total, size: 23)
            Text("\(done)/\(total)").monospacedDigit()
            Text(verbatim: title).lineLimit(2).foregroundStyle(Ink.secondary).help(title)
        }.font(.callout)
    }

    private var approvals: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(row.approvals, id: \.id) { approval in
                Label(approval.speaker + " " + approval.action, systemImage: approval.icon)
                    .font(.callout.weight(.semibold)).foregroundStyle(Ink.caution)
                if let owner = store.chats.first(where: { $0.id == approval.chatID }) {
                    Text(verbatim: owner.turns.last?.outputRoot ?? owner.workspace)
                        .font(.system(.caption, design: .monospaced)).textSelection(.enabled)
                }
                ScrollView {
                    Text(verbatim: approval.command)
                        .font(approval.icon == "terminal" ? .system(.callout, design: .monospaced) : .callout)
                        .textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
                }.frame(maxHeight: 145)
                HStack {
                    Button {
                        store.decide(true, for: approval.id)
                    } label: { Text(approval.allowTitle).missionPrimary() }
                    .buttonStyle(InteractivePressStyle())
                    Button("拒绝") { store.decide(false, for: approval.id) }
                }
                if let prefix = approval.prefixDisplay {
                    Text(verbatim: prefix).font(.system(.caption, design: .monospaced)).textSelection(.enabled)
                    RememberCommandButton(store: store, approval: approval, compact: true, compactTitle: "记住命令前缀")
                }
            }
            Button("查看会话") { store.openMission(row) }.buttonStyle(.link)
        }
    }

    @ViewBuilder private var evidence: some View {
        if let battle = row.turn?.arena {
            Label("完赛 \(battle.finishedCount)/\(battle.contenders.count)", systemImage: "flag.checkered").font(.callout)
            if let winner = battle.winner {
                Label("已合入 · " + winner.name, systemImage: "checkmark.seal").missionBadge(Ink.success)
                if let stats = winner.stats {
                    Text("\(battle.mergedFiles ?? stats.changedFiles) 个文件 · +\(stats.addedLines) −\(stats.removedLines)")
                        .monospacedDigit().font(.callout).help("增删行数按赛后统计")
                }
            } else {
                if let pick = battle.recommended {
                    Label("裁判推荐 · " + pick.name, systemImage: "rosette").missionBadge(Ink.success)
                }
                Button("前往竞技场一键合入") { store.openMission(row) }.buttonStyle(.link)
            }
        }
        if let report {
            let passed = report.status == "passed" || report.status == "repaired"
            let verified = report.status == "verified_files"
            let label = report.status == "repaired" ? "自愈通过" : passed ? "测试全绿" : verified ? "仅核验文件" : "验收未通过"
            Label(label, systemImage: passed ? "checkmark.seal" : verified ? "doc.text.magnifyingglass" : "exclamationmark.triangle")
                .missionBadge(passed ? Ink.success : verified ? Ink.secondary : Ink.caution)
            if row.turn?.arena == nil {
                Text("\(report.changedFiles.count) 个文件" + (report.diffSummary.map { " · " + $0 } ?? ""))
                    .monospacedDigit().font(.callout)
            }
        } else if let files = row.turn?.checkpoint?.files {
            Text("改动 \(files.count) 个文件").font(.callout)
        }
        if row.turn?.checkpoint?.restoredAt != nil { Text("已回滚").missionBadge(Ink.caution) }
        if let branch {
            Text(verbatim: branch).font(.system(.caption, design: .monospaced)).textSelection(.enabled)
        }
        if let sha = row.turn?.arena?.commitHash ?? row.turn?.reviewCommit {
            Text(verbatim: sha).font(.system(.callout, design: .monospaced)).textSelection(.enabled)
        }
    }

    private var review: some View {
        Group {
            if let turn = row.turn {
                if turn.state == .failed { Text("执行失败").missionBadge(Ink.caution) }
                if turn.state == .stopped { Text("已停止").missionBadge() }
                evidence
                if turn.arena == nil {
                    let summary = turn.replies?.last?.text ?? turn.answer
                    if !summary.isEmpty {
                        Text(verbatim: summary).font(.callout).lineLimit(3).foregroundStyle(Ink.secondary)
                    }
                }
                if row.chat?.gitWorkspace != nil {
                    Button("审阅分支改动") { store.openMission(row, review: true) }.buttonStyle(.link)
                }
                if !row.live {
                    AsyncCompleteButton(title: "确认验收交付", disabled: signing, action: accept)
                        .help("手动签收任务。此操作不会运行测试或合入分支。")
                }
            } else { Text("原会话已移除，可打回待办重新派发。").foregroundStyle(Ink.secondary) }
            HStack {
                if !row.live { Button("打回待办") { remove(true) }.disabled(signing) }
                Spacer()
                if row.turn != nil { Button("查看会话") { store.openMission(row) } }
                if row.live { Button("归档移除") { remove(false) } }
            }.buttonStyle(.link)
        }
    }

    private var shipped: some View {
        Group {
            evidence
            Text(card.updatedAt.formatted(date: .abbreviated, time: .shortened)).font(.caption).foregroundStyle(Ink.secondary)
            let usage = row.usage
            Text(usage.reported == 0 ? "用量未回传" : (usage.reported < usage.calls ? "≥ " : "") + usage.total.formatted() + " Token")
                .font(usage.reported == 0 ? .caption : .system(.callout, design: .monospaced))
            HStack {
                if row.turn != nil { Button("查看复盘") { store.openMission(row) } }
                if !row.live { Button("重新排期") { remove(true) } }
                Spacer(minLength: 0)
                Button("归档移除") { remove(false) }.help("从看板移除，保留对话和所有文件")
            }.buttonStyle(.link).font(.callout)
        }
    }
}
