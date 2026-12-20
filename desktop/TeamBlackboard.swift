import SwiftUI

struct BlackboardItem: Codable, Identifiable, Equatable {
    var id: String
    var kind: String
    var from: String
    var to: String
    var title: String
    var detail: String?
    var status: String
    var resolution: String?

    var kindLabel: String {
        switch kind {
        case "requirement": return "需求"
        case "issue": return "监督问题"
        case "help": return "互助"
        default: return "协作"
        }
    }

    var isClosed: Bool {
        switch kind {
        case "requirement": return status == "fulfilled" || status == "verified"
        case "issue": return status == "verified"
        case "help": return status == "answered"
        default: return false
        }
    }

    var statusLabel: String {
        switch status {
        case "improved": return "已改进，待复核"
        case "reopened": return "复核未通过"
        case "fulfilled" where isClosed: return "已落实"
        case "verified" where isClosed: return "已闭环"
        case "answered" where isClosed: return "已回应"
        default:
            if kind == "help" { return "待回应" }
            if kind == "requirement" { return "待落实" }
            return "待改进"
        }
    }
}

struct TeamBlackboard: Codable, Equatable {
    var items: [BlackboardItem]

    var summary: String { counts(compact: false) }

    fileprivate func counts(compact: Bool) -> String {
        let needs = items.filter { $0.kind == "requirement" }
        let issues = items.filter { $0.kind == "issue" }
        let help = items.filter { $0.kind == "help" }.count
        let fulfilled = "\(needs.filter(\.isClosed).count)/\(needs.count)"
        let verified = "\(issues.filter(\.isClosed).count)/\(issues.count)"
        if compact { return "需求 \(fulfilled) · 监督 \(verified) · 互助 \(help) 次" }
        return "需求 \(fulfilled) 已落实 · 监督问题 \(verified) 已闭环 · 互助 \(help) 次"
    }
}

struct TeamBlackboardCard: View {
    let board: TeamBlackboard
    let members: [GroupMember]
    @State private var expanded = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 13, style: .continuous)
        VStack(alignment: .leading, spacing: 11) {
            header
            if expanded {
                ForEach(board.items) { item in
                    Divider()
                    row(item)
                }
            }
        }
        .padding(.horizontal, 13).padding(.vertical, 11)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(Ink.text)
        .background {
            if !reduceTransparency {
                VisualEffectGlass(material: .hudWindow, blendingMode: .withinWindow)
                    .clipShape(shape).allowsHitTesting(false)
            }
            shape.fill(Ink.received.opacity(reduceTransparency ? 1 : 0.8))
        }
        .overlay { shape.strokeBorder(Ink.line, lineWidth: 0.85).allowsHitTesting(false) }
        .accessibilityElement(children: .contain)
        .transaction { if reduceMotion { $0.disablesAnimations = true } }
    }

    private var header: some View {
        let summary = board.summary
        let heading = Label("团队协作黑板", systemImage: "list.bullet.rectangle")
            .font(.system(size: 13, weight: .semibold)).fixedSize()
        let stats = ViewThatFits(in: .horizontal) {
            Text(verbatim: summary).fixedSize()
            Text(verbatim: board.counts(compact: true))
        }
            .font(.system(size: 11.5, weight: .medium)).monospacedDigit()
            .foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 9).padding(.vertical, 4)
            .background(Ink.tint.opacity(0.8), in: RoundedRectangle(cornerRadius: 11, style: .continuous))
        let chevron = Image(systemName: expanded ? "chevron.up" : "chevron.down")
            .font(.system(size: 11, weight: .semibold)).foregroundStyle(Ink.secondary)
        return Button {
            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.18)) { expanded.toggle() }
        } label: {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) {
                    heading
                    stats.fixedSize()
                    Spacer(minLength: 0)
                    chevron
                }
                VStack(alignment: .leading, spacing: 6) {
                    HStack { heading; Spacer(minLength: 0); chevron }
                    stats
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("团队协作黑板，" + summary)
        .accessibilityValue(expanded ? "已展开" : "已折叠")
        .help(expanded ? "收起团队协作黑板" : "查看需求、监督问题和互助记录")
    }

    private func row(_ item: BlackboardItem) -> some View {
        let tone = item.isClosed ? Ink.success : Ink.caution
        let tags = HStack(spacing: 7) {
            Text(item.kindLabel + " " + item.id)
                .font(.system(size: 11.5, weight: .medium)).foregroundStyle(Ink.secondary)
            Label(item.statusLabel, systemImage: item.isClosed ? "checkmark.circle.fill" : "clock")
                .font(.system(size: 11.5, weight: .semibold)).foregroundStyle(tone)
                .padding(.horizontal, 7).padding(.vertical, 3)
                .background(tone.opacity(0.10), in: Capsule())
        }.fixedSize()
        let participants = HStack(spacing: 6) {
            participant(item.from)
            Image(systemName: "arrow.right").font(.system(size: 11)).foregroundStyle(Ink.secondary)
            participant(item.to)
        }
        return VStack(alignment: .leading, spacing: 6) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { participants.fixedSize(); Spacer(minLength: 0); tags }
                VStack(alignment: .leading, spacing: 5) { participants; tags }
            }
            Text(verbatim: item.title).font(.system(size: 13.5, weight: .semibold))
                .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
            if let detail = item.detail, !detail.isEmpty, detail != item.title {
                Text(verbatim: detail).font(.system(size: 13)).lineSpacing(2)
                    .foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
                    .textSelection(.enabled)
            }
            if let resolution = item.resolution, !resolution.isEmpty {
                Text("\(Text(item.isClosed ? "解决说明  " : "处理进展  ").fontWeight(.semibold))\(Text(verbatim: resolution))")
                    .font(.system(size: 12.5)).lineSpacing(2).foregroundStyle(Ink.secondary)
                    .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func participant(_ key: String) -> some View {
        let name = GroupMember.peerName(key, in: members) ?? "未知成员"
        return HStack(spacing: 5) {
            if let member = members.first(where: { $0.name == name }) {
                MemberAvatar(member: member, size: 22).accessibilityHidden(true)
            }
            Text(verbatim: name).font(.system(size: 12, weight: .medium))
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}
