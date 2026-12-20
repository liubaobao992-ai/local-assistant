import AppKit

/// Icon artwork lives on a 1024 × 1024 canvas, with the origin at the top left.
private struct AppIcon {
    let context: CGContext
    let pixels: Int
    private static let space = CGColorSpace(name: CGColorSpace.sRGB)!

    private func color(_ rgb: Int, _ alpha: CGFloat = 1) -> CGColor {
        CGColor(srgbRed: CGFloat((rgb >> 16) & 255) / 255,
                green: CGFloat((rgb >> 8) & 255) / 255,
                blue: CGFloat(rgb & 255) / 255, alpha: alpha)
    }

    private func fill(_ path: CGPath, _ ink: CGColor) {
        context.addPath(path)
        context.setFillColor(ink)
        context.fillPath()
    }

    private func clip(_ path: CGPath, draw: () -> Void) {
        context.saveGState()
        context.addPath(path)
        context.clip()
        draw()
        context.restoreGState()
    }

    private func gradient(_ path: CGPath, _ from: CGPoint, _ to: CGPoint,
                          _ colors: [CGColor], at stops: [CGFloat]? = nil) {
        let paint = CGGradient(colorsSpace: Self.space, colors: colors as CFArray, locations: stops)!
        clip(path) {
            context.drawLinearGradient(paint, start: from, end: to,
                                       options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        }
    }

    private func shadow(_ path: CGPath) {
        // Core Graphics shadows use device units, independent of the canvas transform.
        let scale = CGFloat(pixels) / 1024
        context.saveGState()
        context.setShadow(offset: CGSize(width: 0, height: -18 * scale),
                          blur: 28 * scale, color: color(0x000410, 0.26))
        fill(path, color(0x080a0e))
        context.restoreGState()
    }

    private func tile() -> CGPath {
        let shape = CGMutablePath()
        shape.move(to: CGPoint(x: 512, y: 100))
        // Continuous corners, leaving space for the shadow beyond the plate.
        for i in 0..<4 {
            let rotation = CGAffineTransform(translationX: 512, y: 512)
                .rotated(by: .pi / 2 * CGFloat(i)).translatedBy(x: -512, y: -512)
            shape.addLine(to: .init(x: 624, y: 100), transform: rotation)
            shape.addCurve(to: .init(x: 804, y: 124),
                           control1: .init(x: 720, y: 100), control2: .init(x: 764, y: 104), transform: rotation)
            shape.addCurve(to: .init(x: 900, y: 220),
                           control1: .init(x: 846, y: 144), control2: .init(x: 880, y: 178), transform: rotation)
            shape.addCurve(to: .init(x: 924, y: 400),
                           control1: .init(x: 920, y: 260), control2: .init(x: 924, y: 304), transform: rotation)
        }
        shape.closeSubpath()
        return shape
    }

    func draw() {
        let scale = CGFloat(pixels) / 1024
        context.translateBy(x: 0, y: CGFloat(pixels))
        context.scaleBy(x: scale, y: -scale)
        let background = tile()
        shadow(background)
        clip(background) {
            artwork(background)
            if pixels >= 64 {
                let edge = background.copy(strokingWithWidth: 8, lineCap: .round, lineJoin: .round, miterLimit: 2)
                gradient(edge, .init(x: 450, y: 100), .init(x: 565, y: 924),
                         [color(0xffffff, 0.48), color(0xffffff, 0.025), color(0x111521, 0.25)])
            }
        }
    }

    private func artwork(_ tile: CGPath) {
        gradient(tile, .init(x: 455, y: 95), .init(x: 578, y: 924),
                 [color(0x36373b), color(0x17181a), color(0x08090b)], at: [0, 0.58, 1])

        let moon = CGPath(ellipseIn: .init(x: 152, y: 146, width: 720, height: 720), transform: nil)
        gradient(moon, .init(x: 303, y: 204), .init(x: 737, y: 802),
                 [color(0x858a9b), color(0xffffff), color(0xe6ecfa), color(0x95a9d0), color(0x526792)],
                 at: [0, 0.2, 0.4, 0.68, 1])

        whale()
        waves()
    }

    private func whale() {
        context.saveGState()
        defer { context.restoreGState() }
        context.translateBy(x: 28, y: 38)
        context.scaleBy(x: 0.94, y: 0.94)

        // The fluke is out of frame. The dorsal fin and head form a single rising line.
        let body = CGMutablePath()
        body.move(to: .init(x: 26, y: 911))
        body.addCurve(to: .init(x: 307, y: 501), control1: .init(x: 162, y: 862), control2: .init(x: 217, y: 643))
        body.addCurve(to: .init(x: 251, y: 291), control1: .init(x: 336, y: 455), control2: .init(x: 275, y: 355))
        body.addCurve(to: .init(x: 265, y: 273), control1: .init(x: 245, y: 275), control2: .init(x: 250, y: 270))
        body.addCurve(to: .init(x: 449, y: 373), control1: .init(x: 334, y: 284), control2: .init(x: 399, y: 312))
        body.addCurve(to: .init(x: 830, y: 342), control1: .init(x: 584, y: 276), control2: .init(x: 771, y: 279))
        body.addCurve(to: .init(x: 865, y: 419), control1: .init(x: 851, y: 365), control2: .init(x: 866, y: 394))
        body.addCurve(to: .init(x: 579, y: 589), control1: .init(x: 835, y: 505), control2: .init(x: 683, y: 563))
        body.addCurve(to: .init(x: 283, y: 982), control1: .init(x: 381, y: 657), control2: .init(x: 369, y: 893))
        body.addLine(to: .init(x: 24, y: 991))
        body.closeSubpath()
        gradient(body, .init(x: 478, y: 320), .init(x: 599, y: 610),
                 [color(0x353e52), color(0x10131a), color(0x08090b)], at: [0, 0.31, 1])

        let belly = CGMutablePath()
        belly.move(to: .init(x: 865, y: 419))
        belly.addCurve(to: .init(x: 550, y: 564), control1: .init(x: 764, y: 541), control2: .init(x: 656, y: 527))
        belly.addCurve(to: .init(x: 216, y: 959), control1: .init(x: 358, y: 625), control2: .init(x: 350, y: 825))
        belly.addLine(to: .init(x: 290, y: 990))
        belly.addCurve(to: .init(x: 825, y: 491), control1: .init(x: 472, y: 631), control2: .init(x: 706, y: 615))
        belly.addCurve(to: .init(x: 865, y: 419), control1: .init(x: 847, y: 468), control2: .init(x: 864, y: 445))
        belly.closeSubpath()
        gradient(belly, .init(x: 707, y: 523), .init(x: 423, y: 783),
                 [color(0xffffff), color(0xf1f2f6), color(0x8b90a0)])

        let blaze = CGMutablePath()
        blaze.move(to: .init(x: 492, y: 481))
        blaze.addCurve(to: .init(x: 637, y: 390), control1: .init(x: 501, y: 439), control2: .init(x: 589, y: 384))
        blaze.addCurve(to: .init(x: 653, y: 438), control1: .init(x: 678, y: 393), control2: .init(x: 675, y: 421))
        blaze.addCurve(to: .init(x: 492, y: 481), control1: .init(x: 588, y: 496), control2: .init(x: 483, y: 530))
        fill(blaze, color(0xffffff))

        let flipper = CGMutablePath()
        flipper.move(to: .init(x: 444, y: 559))
        flipper.addCurve(to: .init(x: 704, y: 679), control1: .init(x: 544, y: 468), control2: .init(x: 592, y: 655))
        flipper.addCurve(to: .init(x: 690, y: 745), control1: .init(x: 748, y: 692), control2: .init(x: 750, y: 729))
        flipper.addCurve(to: .init(x: 444, y: 559), control1: .init(x: 566, y: 777), control2: .init(x: 486, y: 682))
        gradient(flipper, .init(x: 555, y: 584), .init(x: 540, y: 757),
                 [color(0x0b0d11), color(0x2f3952)])
    }

    private func waves() {
        let sea = CGMutablePath()
        sea.move(to: .init(x: 61, y: 662))
        sea.addCurve(to: .init(x: 984, y: 713), control1: .init(x: 443, y: 626), control2: .init(x: 486, y: 1007))
        sea.addLine(to: .init(x: 990, y: 966))
        sea.addLine(to: .init(x: 58, y: 960))
        sea.closeSubpath()
        gradient(sea, .init(x: 640, y: 800), .init(x: 544, y: 967), [color(0x65789d), color(0x191d28)])

        let crest = CGMutablePath()
        crest.move(to: .init(x: 56, y: 787))
        crest.addCurve(to: .init(x: 981, y: 612), control1: .init(x: 387, y: 994), control2: .init(x: 713, y: 910))
        crest.addLine(to: .init(x: 980, y: 970))
        crest.addLine(to: .init(x: 56, y: 975))
        crest.closeSubpath()
        gradient(crest, .init(x: 908, y: 690), .init(x: 940, y: 963), [color(0xffffff), color(0x7198df)])
    }
}

@main struct IconRenderer {
    static func main() throws {
        let folder = URL(fileURLWithPath: CommandLine.arguments[1])
        for size in [16, 32, 128, 256, 512] {
            for scale in [1, 2] {
                let pixels = size * scale
                let image = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
                                             bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                             colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
                let context = NSGraphicsContext(bitmapImageRep: image)!.cgContext
                AppIcon(context: context, pixels: pixels).draw()
                let name = "icon_\(size)x\(size)" + (scale == 2 ? "@2x" : "") + ".png"
                try image.representation(using: .png, properties: [:])!.write(to: folder.appendingPathComponent(name))
            }
        }
    }
}
