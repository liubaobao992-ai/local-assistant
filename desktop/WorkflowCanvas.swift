import SwiftUI

struct WorkflowCanvasView: View {
    @ObservedObject var store: Workspace
    @State private var selection: String?
    @State private var zoom: CGFloat?
    @State private var fit = false
    @State private var saving: Turn?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let turns = store.chat.turns
        let index = turns.firstIndex { $0.id == store.workflowTurnID } ?? turns.indices.last
        let turn = index.map { turns[$0] }
        let graph = turn?.workflow
        let selected = graph?.nodes.first { $0.id == selection }
        let map = WorkflowMap(graph: graph)
        GeometryReader { geo in
            let wide = geo.size.width >= 720
            let side: CGFloat = wide && selected != nil ? 336 : 0
            let available = CGSize(width: geo.size.width - side, height: max(0, geo.size.height - 45))
            let fitting = max(0.01, min(1, available.width / map.size.width, available.height / map.size.height))
            let scale = fit ? fitting : zoom ?? max(0.82, fitting)
            VStack(spacing: 0) {
                toolbar(turns, index: index, width: geo.size.width, scale: scale)
                    .frame(height: 44)
                Divider()
                if let turn, let graph, !graph.nodes.isEmpty {
                    ZStack(alignment: .bottomTrailing) {
                        surface(graph, map: map, scale: scale, available: available,
                                running: turn.state == .working && !store.liveState(for: store.selected).isPaused)
                            .id(turn.id)
                            .frame(width: available.width, height: available.height)
                            .padding(.trailing, side)
                            .accessibilityHidden(!wide && selected != nil)
                            .allowsHitTesting(wide || selected == nil)
                        if let selected {
                            WorkflowInspector(store: store, turn: turn, graph: graph, node: selected) {
                                selection = nil
                            }
                            .id(selected.id)
                            .frame(width: wide ? side : geo.size.width,
                                   height: wide ? available.height : min(available.height, max(280, available.height * 0.8)))
                            .background(Ink.rail.opacity(0.86))
                            .background(VisualEffectGlass(material: .sidebar, blendingMode: .withinWindow))
                            .overlay(alignment: wide ? .leading : .top) {
                                Rectangle().fill(Ink.line).frame(width: wide ? 1 : nil, height: wide ? nil : 1)
                            }
                        }
                    }
                } else {
                    emptyState(turn)
                }
            }
        }
        .background(Ink.page)
        .onChange(of: turn?.id) { _, _ in selection = nil }
        .sheet(item: $saving) { turn in
            BlueprintNameSheet(store: store, turn: turn)
        }
        .transaction { if reduceMotion { $0.disablesAnimations = true } }
    }

    private func toolbar(_ turns: [Turn], index: Int?, width: CGFloat, scale: CGFloat) -> some View {
        let turn = index.map { turns[$0] }
        let empty = turn?.workflow?.nodes.isEmpty != false
        let compact = width < 610
        let small = width < 415
        let following = store.workflowTurnID == nil || store.workflowTurnID != turn?.id
        let title = following ? "最新一轮" : "第 \((index ?? 0) + 1) 轮"
        return HStack(spacing: small ? 3 : 8) {
            Menu {
                Button("最新一轮", systemImage: following ? "checkmark" : "clock") {
                    store.workflowTurnID = nil
                }
                Divider()
                ForEach(turns.indices.reversed(), id: \.self) { i in
                    let item = turns[i]
                    let summary = String(item.question.prefix(32)).replacingOccurrences(of: "\n", with: " ")
                    Button("第 \(i + 1) 轮  \(summary)", systemImage: item.id == store.workflowTurnID ? "checkmark" : "bubble.left") {
                        store.workflowTurnID = item.id
                    }
                }
            } label: {
                HStack(spacing: 5) {
                    if !small { Image(systemName: "clock.arrow.circlepath") }
                    Text(title).fontWeight(.semibold).fixedSize()
                }
            }.menuStyle(.borderlessButton).menuIndicator(.visible).fixedSize()
                .disabled(turns.isEmpty).accessibilityLabel("选择工作流轮次").accessibilityValue(title)
            if !compact, let turn {
                Text(verbatim: turn.question).lineLimit(1).foregroundStyle(Ink.secondary)
                    .help(turn.question)
            }
            Spacer(minLength: 0)
            if !empty {
                HStack(spacing: 0) {
                    Button("缩小", systemImage: "minus") { setZoom(max(0.1, scale - 0.1)) }
                        .labelStyle(.iconOnly).frame(width: 24).disabled(scale <= 0.1).help("缩小")
                    Button("\(Int((scale * 100).rounded()))%") { setZoom(1) }
                        .monospacedDigit().frame(width: 40).help("恢复原始大小")
                        .accessibilityLabel("恢复原始大小").accessibilityValue("\(Int((scale * 100).rounded()))%")
                    Button("放大", systemImage: "plus") { setZoom(min(2, scale + 0.1)) }
                        .labelStyle(.iconOnly).frame(width: 24).disabled(scale >= 2).help("放大")
                    Button("适合窗口", systemImage: "viewfinder") {
                        withAnimation(reduceMotion ? nil : .easeOut(duration: 0.18)) { fit = true }
                    }
                        .labelStyle(.iconOnly).frame(width: 26).help("适合窗口")
                }.buttonStyle(.borderless)
                Divider().frame(height: 16)
                Button { saving = turn } label: {
                    if compact { Image(systemName: "square.and.arrow.down").frame(width: 24, height: 26) }
                    else { Label("保存为 SOP 蓝图…", systemImage: "square.and.arrow.down") }
                }
                .buttonStyle(.borderless)
                .disabled(turn?.state == .working)
                .opacity(turn?.state == .working ? 0.52 : 1)
                .help(turn?.state == .working ? "本轮结束后可保存" : "保存为 SOP 蓝图…")
                .accessibilityLabel("保存为 SOP 蓝图…")
            }
            SOPMenu(store: store, compact: compact)
        }
        .font(.system(size: 12, weight: .medium))
        .padding(.horizontal, small ? 8 : 16)
    }

    private func setZoom(_ value: CGFloat) {
        withAnimation(reduceMotion ? nil : .easeOut(duration: 0.18)) {
            fit = false
            zoom = value
        }
    }

    private func emptyState(_ turn: Turn?) -> some View {
        let working = turn?.state == .working
        return VStack(spacing: 8) {
            Image(systemName: "point.3.connected.trianglepath.dotted")
                .font(.system(size: 28)).foregroundStyle(Ink.secondary).accessibilityHidden(true)
            Text(working ? "正在等待分工" : turn == nil ? "还没有工作流" : "本轮没有工作步骤")
                .font(.headline)
            Text(working ? "收到计划或发言后，节点会自动出现。" : "在下方发送多步任务，或从上方套用 SOP 蓝图。")
                .font(.callout).foregroundStyle(Ink.secondary).multilineTextAlignment(.center)
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func surface(_ graph: WorkflowGraph, map: WorkflowMap, scale: CGFloat,
                         available: CGSize, running: Bool) -> some View {
        let focus = selection ?? graph.nodes.first(where: { $0.status == .inProgress })?.id
        return ScrollViewReader { reader in
            ScrollView([.horizontal, .vertical]) {
                ZStack(alignment: .topLeading) {
                    WorkflowLinks(map: map, running: running)
                    ForEach(graph.nodes) { node in
                        if let point = map.centers[node.id] {
                            WorkflowCard(node: node, member: store.chat.workflowMember(for: node),
                                         selected: node.id == selection, running: running) {
                                selection = node.id
                            }
                            .position(point)
                        }
                    }
                }
                .frame(width: map.size.width, height: map.size.height)
                .scaleEffect(scale, anchor: .topLeading)
                .frame(width: map.size.width * scale, height: map.size.height * scale, alignment: .topLeading)
                .frame(minWidth: available.width, minHeight: available.height)
                .id("workflow-map")
            }
            .scrollBounceBehavior(.basedOnSize, axes: [.horizontal, .vertical])
            .onChange(of: [focus, selection], initial: true) { _, _ in
                guard let focus, let point = map.centers[focus] else { return }
                // .position gives every child the diagram's full layout bounds.
                // Scroll to the node's scaled center in the diagram instead.
                func fraction(_ center: CGFloat, _ length: CGFloat, _ window: CGFloat) -> CGFloat {
                    guard length * scale > window else { return 0.5 }
                    return min(1, max(0, (center * scale - window / 2) / (length * scale - window)))
                }
                withAnimation(reduceMotion ? nil : .easeOut(duration: 0.2)) {
                    reader.scrollTo("workflow-map", anchor: UnitPoint(
                        x: fraction(point.x, map.size.width, available.width),
                        y: fraction(point.y, map.size.height, available.height)))
                }
            }
        }
    }
}

private struct BlueprintNameSheet: View {
    let store: Workspace
    let turn: Turn
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("保存为 SOP 蓝图").font(.title3.bold())
            TextField("蓝图名称", text: $name).textFieldStyle(.roundedBorder)
            if let error { Text(error).foregroundStyle(Ink.caution).font(.callout) }
            HStack {
                Spacer()
                Button("取消") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("保存") {
                    error = store.saveBlueprint(name: name, turn: turn)
                    if error == nil { dismiss() }
                }.keyboardShortcut(.defaultAction).disabled(name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }.padding(20).frame(width: 370).background(Ink.page).foregroundStyle(Ink.text)
    }
}

// Keep the diagram and its hit targets in one coordinate system. Streaming text
// never changes a card's bounds or moves the arrows anchored to its ports.
private struct WorkflowMap {
    static let card = CGSize(width: 246, height: 172)
    private static let pitch = CGSize(width: card.width + 72, height: card.height + 24)
    var centers = [String: CGPoint]()
    var size = CGSize(width: 1, height: 1)
    var links = [Link]()

    struct Link: Identifiable {
        let id: String
        let curve: Path
        let arrow: Path
        let active: Bool
        let color: Color
        let caption: CGPoint?
        let captionText: String?
    }

    init(graph: WorkflowGraph?) {
        guard let graph, !graph.nodes.isEmpty else { return }
        let layers = Dictionary(grouping: graph.nodes, by: \.layer)
        let height = CGFloat(layers.values.map(\.count).max() ?? 1) * Self.pitch.height - 24
        let right = CGFloat(layers.count - 1) * Self.pitch.width + Self.card.width
        size = CGSize(width: right + 64, height: height + 48)
        var bottom = Set<String>()
        let active = Set(graph.nodes.filter { $0.status == .inProgress }.map(\.id))
        for (column, layer) in layers.keys.sorted().enumerated() {
            guard let nodes = layers[layer] else { continue }
            if let last = nodes.last { bottom.insert(last.id) }
            let x = 32 + Self.card.width / 2 + CGFloat(column) * Self.pitch.width
            let middle = CGFloat(nodes.count - 1) / 2
            for (row, node) in nodes.enumerated() {
                centers[node.id] = CGPoint(x: x, y: size.height / 2 + (CGFloat(row) - middle) * Self.pitch.height)
            }
        }

        // The lower lanes keep rework reasons and long dependencies clear of
        // intervening cards, including when a reviewer is in a parallel branch.
        var lane = height + 24
        for edge in graph.edges {
            guard let from = centers[edge.from], let to = centers[edge.to] else { continue }
            let loop = edge.loopLabel != nil
            let isActive = active.contains(edge.to)
            let color = loop ? Ink.caution : isActive ? Ink.accent : Ink.secondary
            var curve = Path()
            var labelPosition: CGPoint?
            var end = CGPoint(x: to.x - Self.card.width / 2 - 3, y: to.y)
            var start = CGPoint(x: from.x + Self.card.width / 2 + 1, y: from.y)
            var upward = false
            if !loop && to.x - from.x == Self.pitch.width {
                let mid = (start.x + end.x) / 2
                curve.move(to: start)
                curve.addCurve(to: end, control1: CGPoint(x: mid, y: start.y), control2: CGPoint(x: mid, y: end.y))
            } else {
                lane += loop ? 34 : 20
                if bottom.contains(edge.from), bottom.contains(edge.to), from.x != to.x {
                    start = CGPoint(x: from.x, y: from.y + Self.card.height / 2 + 1)
                    end = CGPoint(x: to.x, y: to.y + Self.card.height / 2 + 3)
                    upward = true
                    let mid = CGPoint(x: (from.x + to.x) / 2, y: lane)
                    curve.move(to: start)
                    curve.addCurve(to: mid, control1: CGPoint(x: from.x, y: lane),
                                   control2: CGPoint(x: (mid.x + from.x) / 2, y: lane))
                    curve.addCurve(to: end, control1: CGPoint(x: (mid.x + to.x) / 2, y: lane),
                                   control2: CGPoint(x: to.x, y: lane))
                } else {
                    start.y += 32
                    end.y += 32
                    let bend = CGPoint(x: start.x + 18, y: lane)
                    let back = CGPoint(x: end.x - 18, y: lane)
                    curve.move(to: start)
                    curve.addCurve(to: bend, control1: CGPoint(x: start.x + 32, y: start.y),
                                   control2: CGPoint(x: start.x + 6, y: lane))
                    curve.addLine(to: back)
                    curve.addCurve(to: end, control1: CGPoint(x: end.x - 6, y: lane),
                                   control2: CGPoint(x: end.x - 32, y: end.y))
                }
                if loop {
                    labelPosition = CGPoint(x: (from.x + to.x) / 2, y: lane + 15)
                    lane += 25
                }
            }
            var arrow = Path()
            arrow.move(to: end)
            arrow.addLine(to: CGPoint(x: end.x - (upward ? 4 : 8), y: end.y + (upward ? 8 : 4)))
            arrow.addLine(to: CGPoint(x: end.x + (upward ? 4 : -8), y: end.y + (upward ? 8 : -4)))
            arrow.closeSubpath()
            let captionText = edge.loopLabel.map { label in
                edge.reason.map { label + " · " + $0 } ?? label
            }
            links.append(Link(id: edge.id, curve: curve, arrow: arrow, active: isActive, color: color,
                              caption: labelPosition, captionText: captionText))
        }
        size.height = lane + 24
    }
}

private struct WorkflowLinks: View {
    let map: WorkflowMap
    let running: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.appearsActive) private var appearsActive

    var body: some View {
        let animated = map.links.filter(\.active)
        ZStack(alignment: .topLeading) {
            Canvas { context, _ in
                for link in map.links {
                    let emphasis = link.caption != nil || link.active
                    context.stroke(link.curve, with: .color(link.color.opacity(emphasis ? 0.9 : 0.58)),
                                   lineWidth: emphasis ? 2 : 1.4)
                    context.fill(link.arrow, with: .color(link.color))
                }
            }
            if running && appearsActive && !reduceMotion && !animated.isEmpty {
                TimelineView(.animation(minimumInterval: 1.0 / 24.0)) { tick in
                    Canvas { context, _ in
                        let t = tick.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.8) / 1.8
                        for link in animated {
                            guard let p = link.curve.trimmedPath(from: 0, to: t).currentPoint else { continue }
                            let dot = CGRect(x: p.x - 3, y: p.y - 3, width: 6, height: 6)
                            context.fill(Path(ellipseIn: dot.insetBy(dx: -4, dy: -4)), with: .color(link.color.opacity(0.22)))
                            context.fill(Path(ellipseIn: dot), with: .color(link.color))
                        }
                    }
                }
            }
            ForEach(map.links) { link in
                if let point = link.caption, let caption = link.captionText {
                    Label(caption, systemImage: "arrow.uturn.backward")
                        .font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.caution)
                        .lineLimit(1).frame(width: 266).position(point)
                }
            }
        }.frame(width: map.size.width, height: map.size.height)
            .allowsHitTesting(false)
    }
}

extension Chat {
    func workflowMember(for node: WorkflowNode) -> GroupMember {
        if let id = node.memberID {
            if let member = group?.distinctPortraits.members.first(where: { $0.id == id }) { return member }
            if let member = contact?.member, member.id == id { return member }
        }
        return GroupMember(id: node.memberID ?? node.id, name: node.memberName, role: node.phaseLabel,
                           style: node.portraitIndex)
    }
}

private struct WorkflowIdentity: View {
    let node: WorkflowNode
    let member: GroupMember

    private var state: (image: String, color: Color) {
        switch node.status {
        case .pending: return ("circle", Ink.secondary)
        case .completed: return ("checkmark.circle.fill", Ink.success)
        case .inProgress: return ("waveform", Ink.text)
        case .blocked: return ("exclamationmark.triangle.fill", Ink.caution)
        }
    }

    var body: some View {
        HStack(spacing: 9) {
            MemberAvatar(member: member, size: 34)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: node.memberName).font(.system(size: 13, weight: .semibold))
                Text(node.phaseLabel).font(.system(size: 11.5, weight: .medium))
                    .foregroundStyle(StudioRoleColor.color(for: node.portraitIndex))
            }
            Spacer(minLength: 2)
            Label(node.status.label, systemImage: state.image)
                .font(.system(size: 11.5, weight: .medium)).foregroundStyle(state.color).fixedSize()
        }
    }
}

private struct WorkflowCard: View {
    let node: WorkflowNode
    let member: GroupMember
    let selected: Bool
    let running: Bool
    let select: () -> Void
    @State private var hovered = false

    private var preview: String {
        let text = node.outputPreview ?? ""
        guard node.status == .completed, text.contains("**"),
              let rendered = try? AttributedString(markdown: text,
                  options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)) else { return text }
        return String(rendered.characters)
    }

    var body: some View {
        let role = StudioRoleColor.color(for: node.portraitIndex)
        let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
        let preview = self.preview
        let active = node.status == .inProgress
        return Button(action: select) {
            VStack(alignment: .leading, spacing: 7) {
                WorkflowIdentity(node: node, member: member).lineLimit(1)
                Text(verbatim: node.title).font(.system(size: 13.5, weight: .medium))
                    .lineLimit(2).fixedSize(horizontal: false, vertical: true)
                if !preview.isEmpty {
                    Text(verbatim: preview).font(.system(size: 12)).lineLimit(2)
                        .truncationMode(active ? .head : .tail).foregroundStyle(Ink.secondary)
                } else if active && node.activeTool == nil {
                    Text(running ? "正在处理…" : "等待继续").font(.callout).foregroundStyle(Ink.secondary)
                }
                Spacer(minLength: 0)
                HStack(spacing: 7) {
                    if let tool = node.activeTool {
                        Text(toolTitles[tool] ?? tool).fontWeight(.medium).foregroundStyle(Ink.text)
                            .padding(.horizontal, 6).padding(.vertical, 2)
                            .background(role.opacity(0.19), in: Capsule())
                    }
                    Spacer(minLength: 0)
                    Label("\(node.toolCount) 次", systemImage: "wrench.and.screwdriver").fixedSize()
                    Text((node.tokens?.formatted() ?? "—") + " Token").monospacedDigit().fixedSize()
                }.lineLimit(1).font(.system(size: 11)).foregroundStyle(Ink.secondary)
            }
            .padding(14)
            .frame(width: WorkflowMap.card.width, height: WorkflowMap.card.height, alignment: .topLeading)
            .background((node.phase == "summary" ? Ink.summaryFill : Ink.received).opacity(0.88), in: shape)
            .background(.thinMaterial, in: shape)
            .studioGlow(active: active && running, cornerRadius: 14, tint: role)
            .overlay {
                shape.strokeBorder(selected ? Ink.accent : role.opacity(hovered ? 0.64 : 0.23),
                                   lineWidth: selected ? 1.65 : 0.85)
            }
            .contentShape(shape)
        }
        .buttonStyle(InteractivePressStyle(scale: 0.985))
        .onHover { hovered = $0 }
        .help(node.title)
        .accessibilityIdentifier("workflow-node-" + node.id)
        .accessibilityLabel("\(node.memberName)，\(node.phaseLabel)，\(node.title)")
        .accessibilityValue("\(node.status.label)，工具 \(node.toolCount) 次，\(node.tokens?.formatted() ?? "未统计") Token")
        .accessibilityHint("查看节点详情与介入操作")
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

private struct WorkflowInspector: View {
    @ObservedObject var store: Workspace
    let turn: Turn
    let graph: WorkflowGraph
    let node: WorkflowNode
    let close: () -> Void
    @State private var error: String?
    @State private var pending: Retry?

    private struct Retry: Identifiable {
        let id = UUID()
        let replacement: GroupMember?
        let notice: String
    }

    private var fullOutput: String {
        if turn.state == .working && node.status == .inProgress {
            let live = store.liveState(for: store.selected)
            if let member = node.memberID, let text = live.fragments[member], !text.isEmpty {
                return text
            }
            if !live.partial.isEmpty, store.chat.group == nil || store.speakingMember(for: store.selected) == node.memberID {
                return live.partial
            }
        }
        return turn.workflowOutput(for: node)
    }

    var body: some View {
        let output = fullOutput
        let ids = Set(node.toolIDs)
        let tools = turn.steps.filter { ids.contains($0.id) }
        let links = graph.edges.filter { $0.from == node.id || $0.to == node.id }
        VStack(spacing: 0) {
            HStack {
                Text("节点详情与介入舱").font(.system(size: 16, weight: .semibold)).accessibilityAddTraits(.isHeader)
                Spacer()
                Button("收起详情", systemImage: "xmark", action: close)
                    .labelStyle(.iconOnly).buttonStyle(.borderless).keyboardShortcut(.cancelAction).help("收起详情")
            }.padding(.horizontal, 16).frame(height: 42)
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    WorkflowIdentity(node: node, member: store.chat.workflowMember(for: node))
                    if let quote = turn.quote { section("引用 · " + quote.name, text: quote.text) }
                    if !turn.question.isEmpty { section("本轮提问", text: turn.question) }
                    let instruction = node.instruction
                    section("分工输入", text: instruction.isEmpty || instruction == node.title
                            ? node.title : node.title + "\n" + instruction)
                    section("发言正文", text: output.isEmpty ? "暂无发言" : output)
                    VStack(alignment: .leading, spacing: 7) {
                        heading("工具执行记录 · \(node.toolCount) 次" + (node.tokens.map { " · \($0.formatted()) Token" } ?? ""))
                        if let active = node.activeTool {
                            Label(toolTitles[active] ?? active, systemImage: "wrench.and.screwdriver")
                        }
                        ForEach(tools) { tool in
                            VStack(alignment: .leading, spacing: 4) {
                                Label(toolTitles[tool.name] ?? tool.name, systemImage: tool.ok ? "checkmark.circle" : "exclamationmark.triangle")
                                    .fontWeight(.medium).foregroundStyle(tool.ok ? Ink.text : Ink.caution)
                                    .accessibilityValue(tool.ok ? "成功" : "失败")
                                if !tool.label.isEmpty { Text(verbatim: tool.label) }
                                if !tool.detail.isEmpty {
                                    Text(verbatim: tool.detail).foregroundStyle(Ink.secondary)
                                        .font(tool.name == "run_command" ? .system(size: 12, design: .monospaced) : .callout)
                                }
                            }
                        }
                    }
                    if !links.isEmpty {
                        VStack(alignment: .leading, spacing: 7) {
                            heading("交接事项")
                            ForEach(links) { link in
                                let incoming = link.to == node.id
                                let peer = graph.nodes.first { $0.id == (incoming ? link.from : link.to) }
                                let loop = link.loopLabel != nil
                                let suffix = link.handoffLabel.map { " · " + $0 } ?? ""
                                VStack(alignment: .leading, spacing: 4) {
                                    Label((link.reason == nil ? (incoming ? "上一步 " : "下一步 ") :
                                          (incoming ? "来自 " : "交给 ")) + (peer?.memberName ?? "其他步骤")
                                          + suffix,
                                          systemImage: loop ? "arrow.uturn.backward" : incoming ? "arrow.down.left" : "arrow.up.right")
                                        .foregroundStyle(loop ? Ink.caution : Ink.text)
                                    if let reason = link.reason ?? peer?.title {
                                        Text(verbatim: reason).foregroundStyle(Ink.secondary)
                                    }
                                }
                            }
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .font(.system(size: 13)).lineSpacing(3).textSelection(.enabled)
                .padding(.horizontal, 16).padding(.vertical, 12)
            }
            if node.status == .completed || node.status == .blocked {
                Divider()
                controls.padding(12)
            }
        }
        .alert(item: $pending) { retry in
            Alert(title: Text("确认从这一步重跑？"), message: Text(verbatim: retry.notice),
                  primaryButton: .default(Text("继续")) { start(retry.replacement) },
                  secondaryButton: .cancel(Text("取消")))
        }
    }

    private func heading(_ title: String) -> some View {
        Text(title).font(.system(size: 12, weight: .semibold)).foregroundStyle(Ink.secondary)
            .accessibilityAddTraits(.isHeader)
    }

    private func section(_ title: String, text: String) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            heading(title)
            Text(verbatim: text).fixedSize(horizontal: false, vertical: true)
        }
    }

    private var controls: some View {
        let peers = store.workflowCandidates(for: node)
        return VStack(alignment: .leading, spacing: 6) {
            if let error { Text(error).font(.callout).foregroundStyle(Ink.caution).textSelection(.enabled) }
            HStack(spacing: 8) {
                Button("从这一步重跑") { rerun() }
                Menu("换一位成员重做此步…") {
                    ForEach(peers) { peer in
                        Button(peer.name + " · " + String(peer.role.prefix(24))) { rerun(peer) }
                    }
                }.disabled(peers.isEmpty).help(peers.isEmpty ? "暂无其他可用成员" : "选择负责这一步的成员")
            }.disabled(store.busyHere || store.chat.isArchivedDirect)
            if store.busyHere {
                Text("本会话任务结束后可以重跑。").font(.caption).foregroundStyle(Ink.secondary)
            }
        }
    }

    private func rerun(_ replacement: GroupMember? = nil) {
        let files = turn.sourceFiles ?? []
        let cloud = store.hasCloudMember(store.chat) || replacement.map { peer in
            if store.chat.group != nil { return store.effectiveProfile(for: store.chat, member: peer).source.cloud }
            return (peer.settings ?? AgentSettings()).effectiveProfile(defaults: store.assistantSettings, localOnly: store.chat.localOnly).source.cloud
        } == true
        guard turn.needsReviewBeforeRetry || !files.isEmpty || replacement?.agentID != nil || cloud else {
            start(replacement)
            return
        }
        let separate = replacement.map { peer in store.chat.group?.members.contains { $0.id == peer.id } != true } ?? false
        let whereToRun = separate ? "在新会话中" : ""
        let subject = String(node.title.prefix(80)) + (node.title.count > 80 ? "…" : "")
        var notice = "将由\(replacement?.name ?? node.memberName)\(whereToRun)重新处理「\(subject)」，引用上游成果并继续后续步骤。原讨论会保留。"
        if !files.isEmpty { notice += "\n将再次引用原轮次的 \(files.count) 个附件。" }
        if cloud { notice += "\n所选云端模型可能收到任务内容、上游成果和附件内容。" }
        if cloud && files.contains(where: { $0.isDirectory == true }) {
            notice += "\n本轮可按需读取文件夹内原文并发送给云端模型。"
        }
        notice += "\n重跑可能再次修改当前工作区，请先核对已有改动。\n" + store.chat.workspace
        pending = Retry(replacement: replacement, notice: notice)
    }

    private func start(_ replacement: GroupMember?) {
        error = store.rerunWorkflow(turnID: turn.id, nodeID: node.id, replacement: replacement)
        if error == nil { close() }
    }
}
