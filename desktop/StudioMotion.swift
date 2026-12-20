import AppKit
import SwiftUI

enum StudioSection: String, CaseIterable, Identifiable {
    case chat = "对话"
    case agents = "Agent"
    case orchestration = "多任务"
    case customizations = "定制"
    case monitor = "监控"

    var id: String { rawValue }
    var symbol: String {
        switch self {
        case .chat: return "bubble.left.and.bubble.right"
        case .orchestration: return "rectangle.split.3x1"
        case .customizations: return "sparkles.rectangle.stack"
        case .agents: return "person.2"
        case .monitor: return "chart.xyaxis.line"
        }
    }
    var helpText: String {
        switch self {
        case .chat: return "对话工作台（⌘1）"
        case .orchestration: return "多任务分工、变更与队列（⌘5），全局任务看板（⇧⌘M）"
        case .customizations: return "定制中心：Rules · Skills · Plugins · MCP（⌘2 / ⌘,）"
        case .agents: return "Agent 资料、模型与权限（⌘3 / ⇧⌘A）"
        case .monitor: return "用量图表、运行监控与远程配对（⌘4 / ⇧⌘J）"
        }
    }
}

// MARK: - Native macOS Translucent Material Layer

struct VisualEffectGlass: NSViewRepresentable {
    var material: NSVisualEffectView.Material = .hudWindow
    var blendingMode: NSVisualEffectView.BlendingMode = .behindWindow
    var emphasized: Bool = false

    func makeNSView(context: Context) -> NSVisualEffectView {
        let view = NSVisualEffectView()
        view.material = material
        view.blendingMode = blendingMode
        view.state = .active
        view.isEmphasized = emphasized
        return view
    }

    func updateNSView(_ view: NSVisualEffectView, context: Context) {
        view.material = material
        view.blendingMode = blendingMode
        view.isEmphasized = emphasized
    }
}

enum StudioRoleColor {
    static func color(for index: Int) -> Color {
        MemberPortrait.all[max(0, index) % MemberPortrait.all.count].color
    }

    static func scopeColor(_ scope: String?) -> Color {
        switch scope {
        case "workspace": return Color(red: 0.36, green: 0.84, blue: 0.68)
        case "bundled": return Color(red: 0.62, green: 0.66, blue: 0.76)
        default: return Color(red: 0.44, green: 0.74, blue: 0.98)
        }
    }
}

// MARK: - 1. press: Elastic Micro-Scale Tactile Feedback

struct InteractivePressStyle: ButtonStyle {
    var scale: CGFloat = 0.96
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && isEnabled && !reduceMotion ? scale : 1.0)
            .brightness(configuration.isPressed && isEnabled ? -0.03 : 0)
            .animation(reduceMotion ? nil : .spring(response: 0.24, dampingFraction: 0.68), value: configuration.isPressed)
    }
}

// MARK: - 2. complete: Async Real-Completion Morphing Feedback Button

enum CompletePhase: Equatable {
    case idle
    case running
    case succeeded
    case failed
}

struct AsyncCompleteButton: View {
    let title: String
    var icon: String? = nil
    var prominent: Bool = true
    var disabled: Bool = false
    let action: (@escaping (Bool) -> Void) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var phase: CompletePhase = .idle
    @State private var checkTrim: CGFloat = 0
    @State private var particleBurst: CGFloat = 0
    @State private var generation: Int = 0

    var body: some View {
        let morphed = phase == .succeeded && !reduceMotion
        Button {
            guard phase != .running, !disabled else { return }
            generation += 1
            let token = generation
            withAnimation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.78)) {
                phase = .running
                checkTrim = 0
                particleBurst = 0
            }
            action { ok in
                guard token == generation else { return }
                if ok {
                    withAnimation(reduceMotion ? nil : .spring(response: 0.38, dampingFraction: 0.76)) {
                        phase = .succeeded
                    }
                    withAnimation(reduceMotion ? nil : .easeOut(duration: 0.32).delay(0.08)) {
                        checkTrim = 1
                    }
                    withAnimation(reduceMotion ? nil : .easeOut(duration: 0.55).delay(0.05)) {
                        particleBurst = 1
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.35) {
                        guard token == generation else { return }
                        withAnimation(reduceMotion ? nil : .spring(response: 0.35, dampingFraction: 0.82)) {
                            phase = .idle
                            checkTrim = 0
                            particleBurst = 0
                        }
                    }
                } else {
                    // Never play success checkmark or particles on failure.
                    withAnimation(reduceMotion ? nil : .spring(response: 0.28, dampingFraction: 0.7)) {
                        phase = .failed
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
                        guard token == generation, phase == .failed else { return }
                        withAnimation(reduceMotion ? nil : .default) { phase = .idle }
                    }
                }
            }
        } label: {
            ZStack {
                if phase == .succeeded && !reduceMotion {
                    ForEach(0..<6, id: \.self) { idx in
                        let angle = Double(idx) * (.pi / 3)
                        Circle()
                            .fill(Color(red: 0.36, green: 0.86, blue: 0.68))
                            .frame(width: 4, height: 4)
                            .offset(x: cos(angle) * 20 * particleBurst, y: sin(angle) * 20 * particleBurst)
                            .opacity(Double(max(0, 1 - particleBurst)))
                    }
                }
                HStack(spacing: 6) {
                    if phase == .running {
                        ProgressView().controlSize(.small)
                    } else if phase == .succeeded {
                        CheckmarkShape()
                            .trim(from: 0, to: reduceMotion ? 1 : checkTrim)
                            .stroke(prominent ? Ink.onAccent : Color(red: 0.36, green: 0.86, blue: 0.68),
                                    style: StrokeStyle(lineWidth: 2.0, lineCap: .round, lineJoin: .round))
                            .frame(width: 12, height: 10)
                        if reduceMotion { Text("已完成") }
                    } else if phase == .failed {
                        Image(systemName: "exclamationmark.triangle")
                        Text(title)
                    } else {
                        if let icon { Image(systemName: icon) }
                        Text(title)
                    }
                }
                .font(.system(size: 12.5, weight: .semibold))
                .foregroundStyle(prominent ? Ink.onAccent : Ink.text)
                .padding(.horizontal, morphed ? 0 : 13)
                .frame(width: morphed ? 32 : nil, height: 30)
                .background(
                    Capsule(style: .continuous)
                        .fill(phase == .succeeded ? Color(red: 0.22, green: 0.68, blue: 0.52) :
                              phase == .failed ? Ink.caution.opacity(0.28) :
                              prominent ? Ink.accent : Ink.tint)
                )
                .overlay {
                    if !prominent {
                        Capsule(style: .continuous).strokeBorder(Ink.line, lineWidth: 0.8)
                    }
                }
            }
        }
        .buttonStyle(InteractivePressStyle())
        .disabled(disabled || phase == .running)
        .accessibilityLabel(phase == .succeeded ? "\(title)，已完成" : title)
    }
}

private struct CheckmarkShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX + rect.width * 0.12, y: rect.midY))
        path.addLine(to: CGPoint(x: rect.minX + rect.width * 0.42, y: rect.maxY - rect.height * 0.12))
        path.addLine(to: CGPoint(x: rect.maxX - rect.width * 0.08, y: rect.minY + rect.height * 0.14))
        return path
    }
}

// MARK: - 3. glow: Ambient Diffused Border Glow (pauses when inactive/hidden/reduced-motion)

struct AmbientBorderGlow: ViewModifier {
    let active: Bool
    var cornerRadius: CGFloat = 15
    var tint: Color = Color(red: 0.44, green: 0.74, blue: 0.98)
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.appearsActive) private var appearsActive

    func body(content: Content) -> some View {
        let animating = active && appearsActive && !reduceMotion
        content
            .background {
                if active {
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .fill(tint.opacity(0.09))
                        .blur(radius: 10)
                        .allowsHitTesting(false)
                }
            }
            .overlay {
                if animating {
                    TimelineView(.animation(minimumInterval: 1.0 / 24.0, paused: !animating)) { timeline in
                        let angle = Angle.degrees((timeline.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 6.0) / 6.0) * 360)
                        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                            .strokeBorder(
                                AngularGradient(
                                    colors: [tint.opacity(0.15), tint.opacity(0.75), Color(red: 0.68, green: 0.56, blue: 0.98).opacity(0.65), tint.opacity(0.15)],
                                    center: .center,
                                    angle: angle
                                ),
                                lineWidth: 1.35
                            )
                            .allowsHitTesting(false)
                    }
                } else {
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .strokeBorder(active ? tint.opacity(0.55) : Ink.line, lineWidth: active ? 1.15 : 0.8)
                        .allowsHitTesting(false)
                }
            }
    }
}

extension View {
    func studioGlow(active: Bool, cornerRadius: CGFloat = 15, tint: Color = Color(red: 0.44, green: 0.74, blue: 0.98)) -> some View {
        modifier(AmbientBorderGlow(active: active, cornerRadius: cornerRadius, tint: tint))
    }
}

// MARK: - 4. stagger: Physical Spring Stagger Stream (new items only, never replays old)

struct SpringStaggerModifier: ViewModifier {
    let index: Int
    let isNew: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var appeared = false

    func body(content: Content) -> some View {
        let settled = appeared || !isNew || reduceMotion
        content
            .opacity(settled ? 1 : 0)
            .offset(y: settled ? 0 : 16)
            .onAppear {
                guard isNew, !reduceMotion, !appeared else {
                    appeared = true
                    return
                }
                let delay = Double(min(max(index, 0), 5)) * 0.045
                withAnimation(.spring(response: 0.38, dampingFraction: 0.78).delay(delay)) {
                    appeared = true
                }
            }
    }
}

// MARK: - 5. tilt: 3D Perspective Specular Tilt Card

struct InteractiveTiltCard<Content: View>: View {
    var cornerRadius: CGFloat = 14
    var maxDegrees: Double = 7.5
    @ViewBuilder let content: () -> Content

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var unitOffset: CGPoint = .zero
    @State private var hovering = false

    var body: some View {
        GeometryReader { geo in
            let pitch = reduceMotion ? 0 : -Double(unitOffset.y) * maxDegrees
            let yaw = reduceMotion ? 0 : Double(unitOffset.x) * maxDegrees
            content()
                .frame(width: geo.size.width, height: geo.size.height)
                .overlay {
                    if hovering && !reduceMotion {
                        RadialGradient(
                            colors: [Color.white.opacity(0.14), Color.clear],
                            center: UnitPoint(x: 0.5 + unitOffset.x * 0.35, y: 0.5 + unitOffset.y * 0.35),
                            startRadius: 4,
                            endRadius: max(geo.size.width, geo.size.height) * 0.75
                        )
                        .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
                        .allowsHitTesting(false)
                    }
                }
                .rotation3DEffect(.degrees(pitch), axis: (x: 1, y: 0, z: 0), perspective: 0.65)
                .rotation3DEffect(.degrees(yaw), axis: (x: 0, y: 1, z: 0), perspective: 0.65)
                .onContinuousHover { phase in
                    switch phase {
                    case .active(let loc):
                        let nx = max(-1, min(1, ((loc.x / max(geo.size.width, 1)) - 0.5) * 2))
                        let ny = max(-1, min(1, ((loc.y / max(geo.size.height, 1)) - 0.5) * 2))
                        hovering = true
                        withAnimation(.interactiveSpring(response: 0.18, dampingFraction: 0.78)) {
                            unitOffset = CGPoint(x: nx, y: ny)
                        }
                    case .ended:
                        withAnimation(.spring(response: 0.42, dampingFraction: 0.74)) {
                            hovering = false
                            unitOffset = .zero
                        }
                    }
                }
        }
    }
}

// MARK: - 6. checklist & Rolling Odometer Digits

struct RollingNumberText: View {
    let value: Int
    var suffix: String = ""
    var font: Font = .system(size: 13, weight: .semibold, design: .monospaced)
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Text("\(value.formatted())\(suffix)")
            .font(font)
            .monospacedDigit()
            .contentTransition(reduceMotion ? .identity : .numericText(value: Double(value)))
            .animation(reduceMotion ? nil : .spring(response: 0.34, dampingFraction: 0.82), value: value)
    }
}

struct CircularProgressRing: View {
    let completed: Int
    let total: Int
    var size: CGFloat = 28
    var tint: Color = Color(red: 0.36, green: 0.84, blue: 0.68)
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var ratio: CGFloat {
        guard total > 0 else { return 0 }
        return min(1, max(0, CGFloat(completed) / CGFloat(total)))
    }

    var body: some View {
        ZStack {
            Circle()
                .stroke(Ink.line, lineWidth: 2.6)
            Circle()
                .trim(from: 0, to: ratio)
                .stroke(tint, style: StrokeStyle(lineWidth: 2.6, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(reduceMotion ? nil : .spring(response: 0.42, dampingFraction: 0.8), value: ratio)
        }
        .frame(width: size, height: size)
        .accessibilityLabel("完成进度")
        .accessibilityValue(total == 0 ? "暂无任务" : "\(completed) / \(total)")
    }
}

// MARK: - 7. chart: Magnetic Snap Cursor & Odometer Token Chart

struct UsageSeriesPoint: Identifiable, Equatable {
    let id: String
    let label: String
    let inputTokens: Int
    let outputTokens: Int
    var total: Int { inputTokens + outputTokens }
}

struct MagneticUsageChart: View {
    let points: [UsageSeriesPoint]
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var selectedIndex: Int?
    @FocusState private var chartFocused: Bool

    private var activeIndex: Int? {
        guard !points.isEmpty else { return nil }
        if let selectedIndex, points.indices.contains(selectedIndex) { return selectedIndex }
        return points.indices.last
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let idx = activeIndex {
                let point = points[idx]
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 2) {
                        RollingNumberText(value: point.total, suffix: " Token",
                                          font: .system(size: 22, weight: .semibold, design: .monospaced))
                        Text("\(point.label)  ·  输入 \(point.inputTokens.formatted())  ·  输出 \(point.outputTokens.formatted())")
                            .font(.system(size: 11.5, design: .monospaced))
                            .foregroundStyle(Ink.secondary)
                    }
                    Spacer()
                    Text("\(idx + 1) / \(points.count)")
                        .font(.system(size: 11, design: .monospaced))
                        .foregroundStyle(Ink.secondary)
                }
            }
            if points.isEmpty {
                HStack {
                    Image(systemName: "chart.xyaxis.line").foregroundStyle(Ink.secondary)
                    Text("当前时间范围内还没有可绘制的 Token 序列").font(.system(size: 12.5)).foregroundStyle(Ink.secondary)
                }
                .frame(maxWidth: .infinity, minHeight: 96)
                .background(Ink.rail.opacity(0.6), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Ink.line, lineWidth: 0.8))
            } else {
                GeometryReader { geo in
                    let w = max(geo.size.width, 1)
                    let h = max(geo.size.height, 1)
                    let peak = max(points.map(\.total).max() ?? 1, 1)
                    let stepX = points.count > 1 ? (w - 28) / CGFloat(points.count - 1) : 0
                    let coords: [CGPoint] = points.enumerated().map { index, item in
                        let x = points.count > 1 ? 14 + CGFloat(index) * stepX : w / 2
                        let y = h - 16 - (CGFloat(item.total) / CGFloat(peak)) * (h - 32)
                        return CGPoint(x: x, y: y)
                    }
                    ZStack(alignment: .topLeading) {
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .fill(Ink.rail.opacity(0.65))
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .strokeBorder(chartFocused ? Ink.focus : Ink.line, lineWidth: chartFocused ? 1.2 : 0.8)

                        // Area fill
                        if coords.count > 1 {
                            Path { path in
                                path.move(to: CGPoint(x: coords[0].x, y: h - 14))
                                for pt in coords { path.addLine(to: pt) }
                                path.addLine(to: CGPoint(x: coords.last!.x, y: h - 14))
                                path.closeSubpath()
                            }
                            .fill(
                                LinearGradient(
                                    colors: [Color(red: 0.42, green: 0.74, blue: 0.98).opacity(0.24), Color.clear],
                                    startPoint: .top, endPoint: .bottom
                                )
                            )
                        }

                        // Line series
                        Path { path in
                            guard let first = coords.first else { return }
                            path.move(to: first)
                            for pt in coords.dropFirst() { path.addLine(to: pt) }
                        }
                        .stroke(Color(red: 0.44, green: 0.76, blue: 0.98),
                                style: StrokeStyle(lineWidth: 2.0, lineCap: .round, lineJoin: .round))

                        // Magnetic cursor & dot
                        if let idx = activeIndex, coords.indices.contains(idx) {
                            let target = coords[idx]
                            Path { path in
                                path.move(to: CGPoint(x: target.x, y: 10))
                                path.addLine(to: CGPoint(x: target.x, y: h - 10))
                            }
                            .stroke(Color(red: 0.44, green: 0.76, blue: 0.98).opacity(0.45),
                                    style: StrokeStyle(lineWidth: 1, dash: [3, 3]))

                            Circle()
                                .fill(Color(red: 0.44, green: 0.76, blue: 0.98))
                                .frame(width: 9, height: 9)
                                .overlay(Circle().stroke(Ink.page, lineWidth: 2))
                                .position(target)
                                .animation(reduceMotion ? nil : .spring(response: 0.2, dampingFraction: 0.82), value: idx)
                        }
                    }
                    .contentShape(Rectangle())
                    .onContinuousHover { phase in
                        if case .active(let loc) = phase {
                            selectNearest(at: loc.x, in: coords)
                        }
                    }
                    .gesture(
                        DragGesture(minimumDistance: 0)
                            .onChanged { value in selectNearest(at: value.location.x, in: coords) }
                    )
                }
                .frame(height: 118)
                .focusable()
                .focused($chartFocused)
                .onMoveCommand { direction in
                    guard let current = activeIndex else { return }
                    if direction == .left { selectedIndex = max(0, current - 1) }
                    else if direction == .right { selectedIndex = min(points.count - 1, current + 1) }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Token 用量序列图表")
                .accessibilityValue(activeIndex.map { "\(points[$0].label)，\(points[$0].total) Token" } ?? "无数据")
            }
        }
    }

    private func selectNearest(at x: CGFloat, in coords: [CGPoint]) {
        guard !coords.isEmpty else { return }
        let nearest = coords.enumerated().min(by: { abs($0.element.x - x) < abs($1.element.x - x) })?.offset
        if nearest != selectedIndex {
            selectedIndex = nearest
        }
    }
}

// MARK: - 8. sheet: Damped Rubber-Band Inspector Drawer (hidden controls non-focusable)

enum InspectorSnap: String, CaseIterable {
    case collapsed
    case compact
    case expanded

    var width: CGFloat {
        switch self {
        case .collapsed: return 0
        case .compact: return 336
        case .expanded: return 432
        }
    }
}

struct DampedInspectorDrawer<Content: View>: View {
    @Binding var snap: InspectorSnap
    let maxAvailableWidth: CGFloat
    @ViewBuilder let content: () -> Content

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @GestureState private var dragTranslation: CGFloat = 0

    private var effectiveTargetWidth: CGFloat {
        min(snap.width, max(280, maxAvailableWidth * 0.46))
    }

    private var liveWidth: CGFloat {
        let base = snap == .collapsed ? 0 : effectiveTargetWidth
        let raw = base - dragTranslation
        let upper = min(InspectorSnap.expanded.width, max(300, maxAvailableWidth * 0.48))
        if raw < 0 {
            return max(0, raw * 0.2)
        } else if raw > upper {
            return upper + (raw - upper) * 0.2
        }
        return raw
    }

    var body: some View {
        let isHidden = snap == .collapsed && dragTranslation == 0
        HStack(spacing: 0) {
            if !isHidden {
                // Drag Handle Bar
                ZStack {
                    Rectangle().fill(Ink.line).frame(width: 0.8)
                    Capsule()
                        .fill(Ink.secondary.opacity(0.45))
                        .frame(width: 3.5, height: 34)
                }
                .frame(width: 8)
                .contentShape(Rectangle())
                .help("拖动调整右侧检查器宽度，双击切换宽窄")
                .onTapGesture(count: 2) {
                    withAnimation(reduceMotion ? nil : .spring(response: 0.36, dampingFraction: 0.82)) {
                        snap = snap == .compact ? .expanded : .compact
                    }
                }
                .gesture(
                    DragGesture(minimumDistance: 2)
                        .updating($dragTranslation) { value, state, _ in
                            state = value.translation.width
                        }
                        .onEnded { value in
                            let base = snap == .collapsed ? 0 : effectiveTargetWidth
                            let projected = base - (value.translation.width + value.predictedEndTranslation.width * 0.24)
                            let next: InspectorSnap
                            if projected < 150 {
                                next = .collapsed
                            } else if projected < 384 {
                                next = .compact
                            } else {
                                next = .expanded
                            }
                            withAnimation(reduceMotion ? nil : .spring(response: 0.36, dampingFraction: 0.82)) {
                                snap = next
                            }
                        }
                )

                content()
                    .frame(width: max(0, liveWidth))
                    .clipped()
                    .allowsHitTesting(liveWidth > 60)
                    .accessibilityHidden(liveWidth < 60)
            }
        }
        .frame(width: isHidden ? 0 : max(0, liveWidth + 8))
        .animation(reduceMotion ? nil : .spring(response: 0.36, dampingFraction: 0.84), value: snap)
    }
}

// MARK: - 9. stack: Reversible Layered Card Stack for Parallel Multi-Agent Execution

struct ParallelAgentStack: View {
    let ids: [String]
    let members: [GroupMember]
    let fragments: [String: String]
    let paused: Bool
    let replyModels: [String: ReplyModel]

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var expanded = true

    var body: some View {
        let activePeers = ids.compactMap { id in members.first(where: { $0.id == id }) }
        if !activePeers.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 8) {
                    Label("并行独立分析 · \(activePeers.count) 位成员", systemImage: "square.stack.3d.up")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(Ink.secondary)
                    Spacer()
                    if activePeers.count > 1 {
                        Button(expanded ? "叠起卡片" : "展开全部") {
                            withAnimation(reduceMotion ? nil : .spring(response: 0.42, dampingFraction: 0.8)) {
                                expanded.toggle()
                            }
                        }
                        .buttonStyle(.plain)
                        .font(.system(size: 11.5, weight: .medium))
                        .foregroundStyle(Color(red: 0.44, green: 0.76, blue: 0.98))
                    }
                }

                if expanded {
                    VStack(alignment: .leading, spacing: 10) {
                        ForEach(Array(activePeers.enumerated()), id: \.element.id) { index, peer in
                            parallelCard(peer: peer, index: index, interactive: true)
                        }
                    }
                } else {
                    ZStack(alignment: .topLeading) {
                        ForEach(Array(activePeers.enumerated().reversed()), id: \.element.id) { index, peer in
                            let isFront = index == 0
                            parallelCard(peer: peer, index: index, interactive: isFront)
                                .scaleEffect(1.0 - CGFloat(index) * 0.032, anchor: .top)
                                .offset(y: CGFloat(index) * 14)
                                .opacity(1.0 - Double(index) * 0.16)
                                .allowsHitTesting(isFront)
                                .accessibilityHidden(!isFront)
                        }
                    }
                    .padding(.bottom, CGFloat(max(0, activePeers.count - 1)) * 14)
                    .contentShape(Rectangle())
                    .onTapGesture {
                        withAnimation(reduceMotion ? nil : .spring(response: 0.42, dampingFraction: 0.8)) {
                            expanded = true
                        }
                    }
                }
            }
        }
    }

    private func parallelCard(peer: GroupMember, index: Int, interactive: Bool) -> some View {
        let text = fragments[peer.id] ?? ""
        return HStack(alignment: .top, spacing: 11) {
            MemberAvatar(member: peer, size: 36)
            VStack(alignment: .leading, spacing: 5) {
                VStack(alignment: .leading, spacing: 1) {
                    if let caption = replyModels[peer.id]?.caption { GroupModelCaption(caption: caption) }
                    HStack(spacing: 6) {
                        Text(peer.name).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                        if !paused {
                            ProgressView().controlSize(.mini)
                        }
                        Text(paused ? "已暂停" : (text.isEmpty ? "正在独立分析…" : "实时生成中"))
                            .font(.system(size: 11.5))
                            .foregroundStyle(Ink.secondary)
                    }
                }
                if !text.isEmpty {
                    Text(verbatim: text)
                        .font(.system(size: 14))
                        .lineSpacing(3.5)
                        .lineLimit(expanded ? nil : 3)
                        .textSelection(.enabled)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(13)
        .background(Ink.received, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 13, style: .continuous)
                .strokeBorder(StudioRoleColor.color(for: peer.portraitIndex).opacity(0.32), lineWidth: 0.9)
        )
    }
}
