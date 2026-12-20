import SwiftUI

/// Event times keep the throw in sync across transcript updates and scrolling.
/// A quick reply waits at the receiving portrait until the first catch finishes.
struct LetterFlight: View {
    let sender: GroupMember
    let recipient: GroupMember
    let sentAt: Date?
    let repliedAt: Date?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let duration: TimeInterval = 1.04
    private var returnStart: Date? {
        guard let sentAt, let repliedAt else { return repliedAt }
        return max(repliedAt, sentAt.addingTimeInterval(Self.duration))
    }

    var body: some View {
        let now = Date()
        let finish = (returnStart ?? sentAt)?.addingTimeInterval(Self.duration)
        Group {
            if !reduceMotion, let finish, finish > now {
                // A finite schedule stops requesting frames, even if the card stays visible.
                let first = max(now, finish.addingTimeInterval(-2 * Self.duration))
                // TimelineView can coalesce the final tick with the previous display refresh.
                let ticks = Array(stride(from: first, to: finish, by: 1.0 / 60)) + [finish, finish.addingTimeInterval(1.0 / 30)]
                TimelineView(.explicit(ticks)) { frame in scene(at: frame.date) }
                    .id(finish)
            } else {
                scene(at: .distantFuture)
            }
        }
        .frame(width: 164, height: 56)
        .transaction { $0.animation = nil }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func scene(at date: Date) -> some View {
        let returning = returnStart.map { date >= $0 } ?? false
        let start = returning ? returnStart : sentAt
        let time = start.map { date.timeIntervalSince($0) } ?? Self.duration
        func progress(_ onset: Double, _ duration: Double) -> Double {
            min(1, max(0, (time - onset) / duration))
        }
        let windup = sin(.pi * progress(0, 0.16))
        let launch = sin(.pi * progress(0.10, 0.26))
        let flight = progress(0.16, 0.64)
        let reach = sin(.pi * progress(0.60, 0.20))
        let impact = sin(.pi * progress(0.80, 0.24))
        let direction = returning ? -1.0 : 1.0
        let x = 64 * flight - 32 - 5 * windup + 2 * impact
        let y = 2 - 64 * flight * (1 - flight) + 4 * windup + 3 * impact
        let tilt = 10 * windup - 21 * sin(2 * .pi * flight) + 9 * impact

        return ZStack {
            if returning && time < 0.16 {
                trail(1).opacity(1 - progress(0, 0.16))
            }
            trail(flight).scaleEffect(x: direction, y: 1)
            MemberAvatar(member: returning ? recipient : sender, size: 36)
                .rotationEffect(.degrees(direction * (11 * launch - 12 * windup)))
                .offset(x: direction * (-62 + 3 * launch - 1.5 * windup),
                        y: 2 + 2 * windup - 2.5 * launch)
            MemberAvatar(member: returning ? sender : recipient, size: 36)
                .rotationEffect(.degrees(direction * (9 * impact - 6 * reach)))
                .offset(x: direction * (62 - 2 * reach + 1.5 * impact),
                        y: 2 - 1.5 * reach + 2 * impact)
            envelope
                .scaleEffect(x: 1, y: 1 - 0.085 * sin(.pi * flight))
                .rotationEffect(.degrees(direction * tilt))
                .offset(x: direction * x, y: y)
        }
    }

    /// Draw the first 70% of the letter's parabola, leaving room for the seal.
    private func trail(_ flight: Double) -> some View {
        Canvas { context, _ in
            var arc = Path()
            arc.move(to: CGPoint(x: 50, y: 30))
            arc.addQuadCurve(to: CGPoint(x: 94.8, y: 16.56), control: CGPoint(x: 72.4, y: 7.6))
            let ink = GraphicsContext.Shading.color(Ink.secondary)
            context.stroke(arc.trimmedPath(from: 0, to: flight), with: ink,
                           style: StrokeStyle(lineWidth: 1.6, lineCap: .round, dash: [2, 4]))
            if flight > 0.85 {
                context.opacity = (flight - 0.85) / 0.15
                var tip = Path()
                tip.move(to: CGPoint(x: 91.5, y: 10))
                tip.addLine(to: CGPoint(x: 94.8, y: 16.56))
                tip.addLine(to: CGPoint(x: 88, y: 19))
                context.stroke(tip, with: ink, style: StrokeStyle(lineWidth: 1.7, lineCap: .round, lineJoin: .round))
            }
        }
    }

    private var envelope: some View {
        Canvas { context, _ in
            let paper = Path(roundedRect: CGRect(x: 0.6, y: 0.6, width: 24.8, height: 16.8), cornerRadius: 2.3)
            let crease = GraphicsContext.Shading.color(Color(red: 0.49, green: 0.34, blue: 0.22))
            context.fill(paper, with: .color(Color(red: 1, green: 0.91, blue: 0.74)))
            var folds = Path()
            folds.move(to: CGPoint(x: 1.5, y: 16.5))
            folds.addLine(to: CGPoint(x: 13, y: 7))
            folds.addLine(to: CGPoint(x: 24.5, y: 16.5))
            context.stroke(folds, with: crease, lineWidth: 0.85)
            var flap = Path()
            flap.move(to: CGPoint(x: 1, y: 1.6))
            flap.addLine(to: CGPoint(x: 13, y: 11))
            flap.addLine(to: CGPoint(x: 25, y: 1.6))
            context.fill(flap, with: .color(Color(red: 1, green: 0.98, blue: 0.91)))
            context.stroke(flap, with: crease, lineWidth: 1.1)
            context.stroke(paper, with: crease, lineWidth: 1.1)
            let wax = Path(ellipseIn: CGRect(x: 10, y: 7, width: 6, height: 6))
            context.fill(wax, with: .color(Color(red: 0.81, green: 0.23, blue: 0.20)))
            context.stroke(wax, with: .color(Color(red: 0.57, green: 0.13, blue: 0.08)), lineWidth: 0.7)
        }
        .frame(width: 26, height: 18)
        .shadow(color: .black.opacity(0.19), radius: 1.5, y: 1.5)
    }
}
