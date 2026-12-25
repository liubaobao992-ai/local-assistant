import AppKit

/// Two framing corners and a check follow the same 36-unit grid as the main toolbar.
/// No source image or third party symbol is used by the icon build.
private struct TaskMark {
    let ctx: CGContext
    let scale: CGFloat
    private func ink(_ rgb: Int, _ opacity: CGFloat = 1) -> CGColor {
        CGColor(srgbRed: CGFloat(rgb >> 16 & 255)/255, green: CGFloat(rgb >> 8 & 255)/255,
                blue: CGFloat(rgb & 255)/255, alpha: opacity)
    }
    private func polygon(_ vertices: [Int]) -> CGPath {
        let p = CGMutablePath()
        p.move(to: CGPoint(x: vertices[0], y: vertices[1]))
        for i in stride(from: 2, to: vertices.count, by: 2) {
            p.addLine(to: CGPoint(x: vertices[i], y: vertices[i+1]))
        }
        p.closeSubpath()
        return p
    }
    private func fill(_ shape: CGPath, _ color: CGColor) {
        ctx.addPath(shape)
        ctx.setFillColor(color)
        ctx.fillPath()
    }
    private func wash(_ shape: CGPath, _ palette: [Int], from a: CGPoint, to b: CGPoint) {
        let paint = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB)!,
                               colors: palette.map { ink($0) } as CFArray, locations: nil)!
        ctx.saveGState()
        ctx.addPath(shape)
        ctx.clip()
        ctx.drawLinearGradient(paint, start: a, end: b, options: [.drawsBeforeStartLocation,.drawsAfterEndLocation])
        ctx.restoreGState()
    }
    private func shade(_ shape: CGPath, color: CGColor, blur: CGFloat, y: CGFloat) {
        ctx.saveGState()
        ctx.setShadow(offset: CGSize(width: 0, height: -y*scale), blur: blur*scale, color: color)
        fill(shape, color)
        ctx.restoreGState()
    }
    private var tile: CGPath {
        // A continuous-curvature corner with a short flat in the centre of each edge.
        let p = CGMutablePath()
        p.move(to: CGPoint(x: 512,y: 100))
        for i in 0..<4 {
            let t = CGAffineTransform(translationX: 512,y: 512).rotated(by: CGFloat(i) * .pi / 2)
            func point(_ x: Int, _ y: Int) -> CGPoint { CGPoint(x:x-512,y:y-512).applying(t) }
            p.addLine(to: point(646,100))
            p.addCurve(to: point(863,161), control1: point(770,100), control2: point(824,122))
            p.addCurve(to: point(924,378), control1: point(902,200), control2: point(924,254))
            p.addLine(to: point(924,512))
        }
        p.closeSubpath()
        return p
    }
    func draw() {
        ctx.translateBy(x: 0,y: scale*1024)
        ctx.scaleBy(x: scale,y: -scale)
        ctx.setShouldAntialias(true)
        let base = tile
        shade(base, color: ink(0x071937,0.34), blur: 31, y: 18)
        wash(base,[0x2067ce,0x164186,0x102e60],from: .init(x: 240,y: 105),to:.init(x: 712,y: 953))
        ctx.saveGState()
        ctx.addPath(base)
        ctx.clip()
        ctx.addPath(base)
        ctx.setLineWidth(9)
        ctx.setStrokeColor(ink(0xe6f1ff,0.26))
        ctx.strokePath()
        ctx.restoreGState()

        ctx.translateBy(x: 188,y: 188)
        ctx.scaleBy(x: 18, y: 18)
        let corner = CGMutablePath()
        corner.move(to: CGPoint(x: 3,y: 7))
        corner.addQuadCurve(to: CGPoint(x: 6,y: 4), control: CGPoint(x: 3,y: 4))
        for point in [CGPoint(x:22,y:4), CGPoint(x:16,y:10), CGPoint(x:9,y:10),
                      CGPoint(x:9,y:25), CGPoint(x:3,y:31)] {
            corner.addLine(to:point)
        }
        corner.closeSubpath()
        fill(corner, ink(0x8ccaff))
        var rotation = CGAffineTransform(translationX: 36,y: 36).rotated(by: .pi)
        fill(corner.copy(using:&rotation)!, ink(0xffffff))
        ctx.scaleBy(x: 0.1, y: 0.1)
        fill(polygon([100,180,135,145,168,178,290,56,325,91,168,248]), ink(0xffffff))
    }
}

@main enum Identity {
    static func main() throws {
        let folder = URL(fileURLWithPath: CommandLine.arguments[1])
        for size in [16,32,128,256,512] {
            for density in 1...2 {
                let n = size*density
                guard let img = NSBitmapImageRep(bitmapDataPlanes:nil, pixelsWide:n, pixelsHigh:n, bitsPerSample:8,
                         samplesPerPixel:4, hasAlpha:true, isPlanar:false, colorSpaceName:.deviceRGB,
                         bytesPerRow:0, bitsPerPixel:0), let graphics = NSGraphicsContext(bitmapImageRep:img) else {
                    throw CocoaError(.fileWriteUnknown)
                }
                TaskMark(ctx:graphics.cgContext,scale:CGFloat(n)/1024).draw()
                let name = "icon_\(size)x\(size)" + (density == 1 ? "" : "@2x") + ".png"
                try img.representation(using:.png,properties:[:])!.write(to:folder.appendingPathComponent(name))
            }
        }
    }
}
