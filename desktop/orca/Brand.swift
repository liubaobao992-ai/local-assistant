import AppKit

/// The folded bird is constructed from a single silhouette, on a 1024 point canvas.
/// No source image or third party symbol is used by the icon build.
private struct Fold {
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
        shade(base, color: ink(0x002320,0.36), blur: 31, y: 18)
        wash(base,[0x36c6a6,0x0e8178,0x084343,0x042d32],from: .init(x: 241,y: 61),to:.init(x: 714,y: 961))
        ctx.saveGState()
        ctx.addPath(base)
        ctx.clip()
        ctx.addPath(base)
        ctx.setLineWidth(9)
        ctx.setStrokeColor(ink(0xe6fff5,0.20))
        ctx.strokePath()
        ctx.restoreGState()

        let bird = polygon([177,678,388,542,258,229,514,385,623,237,603,435,716,337,863,399,733,409,590,601,292,798,365,651])
        shade(bird,color:ink(0x002025,0.52),blur:31,y:26)
        fill(bird,ink(0xd7edde))
        // Distant wing, lower two tail folds, breast and neck, then the large foreground wing.
        wash(polygon([439,489,623,237,603,442,565,511]),[0xb7f2de,0x5da79f],from:.init(x:516,y:285),to:.init(x:607,y:434))
        wash(polygon([177,678,417,523,575,602]),[0xffebbb,0xf7995e,0xe17447],from:.init(x:232,y:664),to:.init(x:474,y:569))
        wash(polygon([292,798,423,534,590,601]),[0xfffbeb,0xa8cfc7],from:.init(x:386,y:725),to:.init(x:456,y:557))
        wash(polygon([388,542,716,337,590,601]),[0x83c8b9,0xf6fff5],from:.init(x:505,y:534),to:.init(x:701,y:440))
        fill(polygon([716,337,863,399,733,409,590,601]),ink(0xb4d8c8))
        fill(polygon([716,337,863,399,733,409]),ink(0xfff7e0))
        wash(polygon([258,229,594,434,388,542]),[0xfffff5,0xf0f7e4],from:.init(x:324,y:277),to:.init(x:500,y:498))
        wash(polygon([258,229,590,601,388,542]),[0xffffff,0xd7e9dc],from:.init(x:283,y:258),to:.init(x:438,y:565))
        wash(polygon([258,229,594,434,590,601]),[0xffffff,0xfffae9],from:.init(x:301,y:281),to:.init(x:496,y:550))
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
                Fold(ctx:graphics.cgContext,scale:CGFloat(n)/1024).draw()
                let name = "icon_\(size)x\(size)" + (density == 1 ? "" : "@2x") + ".png"
                try img.representation(using:.png,properties:[:])!.write(to:folder.appendingPathComponent(name))
            }
        }
    }
}
