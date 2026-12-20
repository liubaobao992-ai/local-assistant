import CoreGraphics

/// Shared in-app badge. The macOS app icon is drawn separately in Icon.swift.
enum ChatBadge {
    static func draw(in context: CGContext, bounds: CGRect, lightPlate: Bool = false, small: Bool = false) {
        let side = min(bounds.width, bounds.height)
        let ink = CGColor(srgbRed: 0.10, green: 0.10, blue: 0.10, alpha: 1)
        let paper = CGColor(srgbRed: 0.88, green: 0.88, blue: 0.88, alpha: 1)
        let plate = lightPlate ? paper : ink
        let mark = lightPlate ? ink : paper
        context.saveGState()
        defer { context.restoreGState() }
        context.translateBy(x: bounds.midX - side / 2, y: bounds.midY - side / 2)
        context.scaleBy(x: side / 64, y: side / 64)
        context.setLineCap(.round)
        context.setLineJoin(.round)

        let seal = CGMutablePath()
        seal.move(to: CGPoint(x: 16, y: 2))
        seal.addLine(to: CGPoint(x: 44, y: 2))
        seal.addQuadCurve(to: CGPoint(x: 49, y: 4), control: CGPoint(x: 47, y: 2))
        seal.addLine(to: CGPoint(x: 60, y: 15))
        seal.addQuadCurve(to: CGPoint(x: 62, y: 20), control: CGPoint(x: 62, y: 17))
        seal.addLine(to: CGPoint(x: 62, y: 48))
        seal.addQuadCurve(to: CGPoint(x: 48, y: 62), control: CGPoint(x: 62, y: 62))
        seal.addLine(to: CGPoint(x: 20, y: 62))
        seal.addQuadCurve(to: CGPoint(x: 15, y: 60), control: CGPoint(x: 17, y: 62))
        seal.addLine(to: CGPoint(x: 4, y: 49))
        seal.addQuadCurve(to: CGPoint(x: 2, y: 44), control: CGPoint(x: 2, y: 47))
        seal.addLine(to: CGPoint(x: 2, y: 16))
        seal.addQuadCurve(to: CGPoint(x: 16, y: 2), control: CGPoint(x: 2, y: 2))
        seal.closeSubpath()
        context.addPath(seal)
        context.setFillColor(plate)
        context.fillPath()

        // Leave an ink-width gap where the solid speaker overlaps the outlined reply.
        let reply = CGMutablePath()
        reply.move(to: CGPoint(x: 30, y: 27))
        reply.addLine(to: CGPoint(x: 44, y: 27))
        reply.addQuadCurve(to: CGPoint(x: 50, y: 33), control: CGPoint(x: 50, y: 27))
        reply.addLine(to: CGPoint(x: 50, y: 49))
        reply.addLine(to: CGPoint(x: 42, y: 44))
        reply.addLine(to: CGPoint(x: 32, y: 44))
        reply.addQuadCurve(to: CGPoint(x: 26, y: 38), control: CGPoint(x: 26, y: 44))
        reply.addLine(to: CGPoint(x: 26, y: 32))
        reply.addQuadCurve(to: CGPoint(x: 30, y: 27), control: CGPoint(x: 26, y: 27))
        reply.closeSubpath()
        context.addPath(reply)
        context.setStrokeColor(mark)
        context.setLineWidth(small ? 4 : 3.2)
        context.strokePath()

        let speaker = CGMutablePath()
        speaker.move(to: CGPoint(x: 20, y: 16))
        speaker.addLine(to: CGPoint(x: 35, y: 16))
        speaker.addQuadCurve(to: CGPoint(x: 41, y: 22), control: CGPoint(x: 41, y: 16))
        speaker.addLine(to: CGPoint(x: 41, y: 29))
        speaker.addQuadCurve(to: CGPoint(x: 35, y: 35), control: CGPoint(x: 41, y: 35))
        speaker.addLine(to: CGPoint(x: 23, y: 35))
        speaker.addLine(to: CGPoint(x: 14, y: 41))
        speaker.addLine(to: CGPoint(x: 14, y: 22))
        speaker.addQuadCurve(to: CGPoint(x: 20, y: 16), control: CGPoint(x: 14, y: 16))
        speaker.closeSubpath()
        context.addPath(speaker)
        context.setStrokeColor(plate)
        context.setLineWidth(small ? 6 : 4.8)
        context.strokePath()
        context.addPath(speaker)
        context.setFillColor(mark)
        context.fillPath()
        if !small {
            context.setLineWidth(2.6)
            context.move(to: CGPoint(x: 21, y: 25))
            context.addLine(to: CGPoint(x: 32, y: 25))
            context.strokePath()
        }
    }
}
