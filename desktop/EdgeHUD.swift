import AppKit
import Combine
import QuartzCore
import SwiftUI

enum HUDMode: String, CaseIterable {
    case automatic = "有任务时显示"
    case always = "始终显示"
    case hidden = "关闭浮窗"

    static var saved: Self { Self(rawValue: UserDefaults.standard.string(forKey: "activityHUDMode") ?? "") ?? .automatic }
    func isVisible(running: Bool, recent: Bool) -> Bool {
        self == .always || (self == .automatic && (running || recent))
    }
}

enum HUDPlacement: String, CaseIterable {
    case right = "屏幕右侧"
    case top = "顶部居中"
    case left = "屏幕左侧"
    static var saved: Self { Self(rawValue: UserDefaults.standard.string(forKey: "activityHUDPlacement") ?? "") ?? .right }

    func frame(size: CGSize, in work: CGRect) -> CGRect {
        let margin: CGFloat = 10
        let w = min(size.width, work.width - 2 * margin)
        let h = min(size.height, work.height - 2 * margin)
        let x = switch self {
        case .right: work.maxX - w - margin
        case .left: work.minX + margin
        case .top: work.midX - w / 2
        }
        return CGRect(x: x.rounded(), y: (work.maxY - h - margin).rounded(), width: w, height: h)
    }
}

struct HUDSettings: View {
    @ObservedObject var store: Workspace
    var body: some View {
        Picker("屏幕边缘浮窗", selection: $store.hudMode) {
            ForEach(HUDMode.allCases, id: \.self) { Text($0.rawValue).tag($0) }
        }.pickerStyle(.inline)
        Divider()
        Picker("停靠位置", selection: $store.hudPlacement) {
            ForEach(HUDPlacement.allCases, id: \.self) { Text($0.rawValue).tag($0) }
        }.pickerStyle(.inline).disabled(store.hudMode == .hidden)
    }
}

/// The panel observes the same workspace and approval IDs as the chat. Hovering never activates the app.
@MainActor final class EdgeHUDController {
    private let panel = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel],
                                backing: .buffered, defer: false)
    private let store: Workspace
    private let showPanel: () -> Void
    private var observations = Set<AnyCancellable>()
    private var lastRunning: UUID?
    private var recent: UUID?
    private var expiry: DispatchWorkItem?
    private var dismiss: DispatchWorkItem?
    private var expanded = false
    private var locked = false
    private var renderQueued = false
    private var display: NSScreen?

    init(store: Workspace, showPanel: @escaping () -> Void) {
        self.store = store
        self.showPanel = showPanel
        panel.title = "任务浮窗"
        panel.isOpaque = false
        panel.appearance = NSAppearance(named: .darkAqua)
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.level = .floating
        panel.acceptsMouseMovedEvents = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        panel.isMovable = false
        store.objectWillChange.sink { [weak self] _ in self?.scheduleRefresh() }.store(in: &observations)
        NotificationCenter.default.publisher(for: NSApplication.didChangeScreenParametersNotification)
            .sink { [weak self] _ in self?.display = nil; self?.scheduleRefresh() }.store(in: &observations)
        refresh()
    }


    private func scheduleRefresh() {
        guard !renderQueued else { return }
        renderQueued = true
        DispatchQueue.main.async { [weak self] in
            self?.renderQueued = false
            self?.refresh()
        }
    }

    private func hover(_ inside: Bool) {
        dismiss?.cancel()
        if inside {
            if !expanded { expanded = true; scheduleRefresh() }
        } else if !locked {
            let action = DispatchWorkItem { [weak self] in
                self?.expanded = false
                self?.scheduleRefresh()
            }
            dismiss = action
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35, execute: action)
        }
    }

    private func refresh() {
        if lastRunning != store.running {
            expiry?.cancel()
            recent = nil
            if let finished = lastRunning, store.running == nil {
                recent = finished
                let action = DispatchWorkItem { [weak self] in
                    self?.recent = nil
                    self?.scheduleRefresh()
                }
                expiry = action
                DispatchQueue.main.asyncAfter(deadline: .now() + 8, execute: action)
            }
            lastRunning = store.running
        }
        guard store.hudMode.isVisible(running: store.running != nil, recent: recent != nil || expanded),
              let screen = display ?? NSScreen.main ?? NSScreen.screens.first else {
            if panel.isVisible { panel.orderOut(nil) }
            expanded = false
            locked = false
            display = nil
            return
        }
        display = screen
        let room = store.activeChat ?? store.chats.first { $0.id == recent } ?? store.chat
        let view = EdgeHUD(store: store, room: room, expanded: expanded, locked: locked,
                           hover: { [weak self] in self?.hover($0) },
                           toggle: { [weak self] in
                               guard let self else { return }
                               dismiss?.cancel()
                               locked.toggle()
                               expanded = locked
                               scheduleRefresh()
                           }, showPanel: showPanel)
        let host: NSHostingView<EdgeHUD>
        if let current = panel.contentView as? NSHostingView<EdgeHUD> {
            host = current
            host.rootView = view
        } else {
            host = NSHostingView(rootView: view)
            host.sizingOptions = []
            panel.contentView = host
        }
        let size = host.fittingSize
        let frame = store.hudPlacement.frame(size: size, in: screen.visibleFrame)
        if panel.frame != frame {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? 0 : 0.28
                ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.2, 0.9, 0.25, 1.0)
                panel.animator().setFrame(frame, display: true)
            }
        }
        if !panel.isVisible { panel.orderFrontRegardless() }
    }
}

private struct EdgeHUD: View {
    @ObservedObject var store: Workspace
    let room: Chat
    let expanded: Bool
    let locked: Bool
    let hover: (Bool) -> Void
    let toggle: () -> Void
    let showPanel: () -> Void

    private var active: Bool { store.isRunning(room.id) }
    private var pending: Approval? { store.approval(for: room.id) }
    private var member: GroupMember? {
        if active, let speakingID = store.speakingMember(for: room.id),
           let person = room.group?.members.first(where: { $0.id == speakingID }) { return person }
        return room.contact?.member
    }
    private var status: String {
        if active {
            let base = store.activityStatus(for: room.id)
            let extra = max(0, store.runs.count - 1)
            return extra > 0 ? "\(base) (+\(extra))" : base
        }
        switch room.turns.last?.state {
        case .complete: return "已完成"
        case .failed: return "执行失败"
        case .stopped: return "已停止"
        default: return store.activityStatus
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: toggle) {
                HStack(spacing: 8) {
                    if let member { MemberAvatar(member: member, size: 25) }
                    else if let group = room.group { GroupPicture(members: group.distinctPortraits.members, size: 26) }
                    else { BrandMark(size: 23) }
                    Text(member?.name ?? room.recipient).font(.system(size: 12, weight: .semibold)).lineLimit(1)
                    Spacer(minLength: 2)
                    if pending != nil { Image(systemName: "hand.raised.fill").foregroundStyle(Ink.caution) }
                    Text(status).font(.system(size: 12, weight: .medium)).lineLimit(1)
                        .foregroundStyle(pending != nil ? Ink.caution : Ink.secondary)
                    if active, let date = room.turns.last?.startedAt, expanded {
                        Text(date, style: .timer).font(.caption).monospacedDigit().fixedSize()
                    }
                    Image(systemName: locked ? "pin.fill" : "chevron.down")
                        .font(.caption2).foregroundStyle(Ink.secondary)
                }.padding(.horizontal, 12).frame(height: 42).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel(locked ? "收起浮窗" : "固定展开任务详情")
            if expanded {
                Divider()
                VStack(alignment: .leading, spacing: 9) {
                    HStack {
                        Label(room.projectName, systemImage: "folder").lineLimit(1)
                        Spacer()
                        Text(room.kind.rawValue + " · " + room.recipient).lineLimit(1)
                    }.font(.caption).foregroundStyle(Ink.secondary)
                    if let turn = room.turns.last {
                        Text(verbatim: active ? turn.question : room.activitySummary).font(.callout)
                            .lineLimit(3).fixedSize(horizontal: false, vertical: true)
                        if let pending {
                            Text(pending.action)
                                .font(.callout.weight(.semibold)).foregroundStyle(Ink.caution)
                            ScrollView {
                                Text(verbatim: pending.command).font(.system(.callout, design: .monospaced))
                                    .textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
                            }.frame(maxHeight: 106).padding(9).background(Ink.rail, in: RoundedRectangle(cornerRadius: 8))
                            HStack {
                                Button("查看会话") { store.revealChat(room.id) }.buttonStyle(.link)
                                Spacer()
                                if pending.macRequest?.routineEdit == true {
                                    Button("本轮允许编辑") { store.decide(true, for: pending.id, allowEditingForTurn: true) }
                                }
                                RememberCommandButton(store: store, approval: pending, compact: true)
                                Button("拒绝") { store.decide(false, for: pending.id) }
                                Button(pending.allowTitle) { store.decide(true, for: pending.id) }.buttonStyle(.borderedProminent)
                            }.id(pending.id)
                        } else {
                            if let plan = turn.plan, !plan.isEmpty {
                                let done = plan.filter { $0.status == .completed }.count
                                let active = plan.first { $0.status == .inProgress }?.title ?? "工作规划已更新"
                                Label("规划 \(done)/\(plan.count) · \(active)", systemImage: "checklist")
                                    .font(.caption).foregroundStyle(Ink.secondary).lineLimit(1)
                            }
                            ForEach(turn.steps.suffix(3)) { step in
                                Label((toolTitles[step.name] ?? step.name) + " · " + step.label,
                                      systemImage: step.ok ? "checkmark.circle" : "exclamationmark.circle")
                                    .font(.caption).foregroundStyle(Ink.secondary).lineLimit(1)
                            }
                            if let handoff = turn.replies?.last?.handoff {
                                Label(handoff.title + " · " + handoff.task,
                                      systemImage: handoff.phase == "revision" ? "arrow.uturn.backward" : "arrow.turn.up.right")
                                    .font(.caption).lineLimit(2)
                            }
                        }
                    }
                    if pending == nil {
                        HStack {
                            Button("查看会话") { store.revealChat(room.id) }.buttonStyle(.link)
                            Spacer()
                            if let usage = room.turns.last?.usage, usage.reported > 0 {
                                Text(usage.total.formatted() + " Token").font(.caption.monospacedDigit()).foregroundStyle(Ink.secondary)
                            }
                            if active {
                                Button("停止任务") {
                                    store.stop(chatID: room.id)
                                }.disabled(store.isStopping(room.id))
                            }
                        }
                    }
                    Divider()
                    HStack {
                        Button("任务面板", action: showPanel).buttonStyle(.link)
                        Spacer()
                        Menu("浮窗设置") { HUDSettings(store: store) }.menuStyle(.borderlessButton).fixedSize()
                    }.font(.caption)
                }.padding(13)
            }
        }
        .frame(width: expanded ? 348 : 226)
        .fixedSize(horizontal: true, vertical: true)
        .background {
            let radius: CGFloat = expanded ? 16 : 21
            VisualEffectGlass(material: .hudWindow, blendingMode: .behindWindow)
                .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            RoundedRectangle(cornerRadius: radius, style: .continuous)
                .fill(Ink.page.opacity(0.78))
        }
        .studioGlow(active: active || pending != nil, cornerRadius: expanded ? 16 : 21,
                    tint: pending != nil ? Ink.caution : Color(red: 0.44, green: 0.76, blue: 0.98))
        .shadow(color: .black.opacity(0.32), radius: expanded ? 16 : 10, y: expanded ? 8 : 4)
        .foregroundStyle(Ink.text).tint(Ink.accent).onHover(perform: hover)
        .animation(.spring(response: 0.34, dampingFraction: 0.82), value: expanded)
    }
}
