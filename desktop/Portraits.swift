import SwiftUI
import ImageIO
import UniformTypeIdentifiers

/// A profile, a private conversation and several groups can reference the same
/// picture. Keep one copy per archive, covered by its atomic write and 0600 mode.
/// Only objects included in the workspace's storage projection contribute data.
private final class PortraitTable {
    static let key = CodingUserInfoKey(rawValue: "localAgent.portraits")!
    var png = [String: String]()
    var loaded = [UUID: MemberPhoto]()
}

struct PortraitArchive: Codable {
    private enum Keys: CodingKey { case portraits }
    private let archive: Archive
    private init(_ archive: Archive) { self.archive = archive }

    static func encode(_ archive: Archive) throws -> Data {
        let encoder = JSONEncoder()
        encoder.userInfo[PortraitTable.key] = PortraitTable()
        return try encoder.encode(PortraitArchive(archive))
    }
    static func decode(_ data: Data) throws -> Archive {
        let decoder = JSONDecoder()
        decoder.userInfo[PortraitTable.key] = PortraitTable()
        return try decoder.decode(PortraitArchive.self, from: data).archive
    }

    func encode(to encoder: Encoder) throws {
        try archive.encode(to: encoder)
        if let table = encoder.userInfo[PortraitTable.key] as? PortraitTable, !table.png.isEmpty {
            var fields = encoder.container(keyedBy: Keys.self)
            try fields.encode(table.png, forKey: .portraits)
        }
    }
    init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: Keys.self)
        if let table = decoder.userInfo[PortraitTable.key] as? PortraitTable, fields.contains(.portraits) {
            table.png = (try? fields.decode([String: String].self, forKey: .portraits)) ?? [:]
        }
        archive = try Archive(from: decoder)
    }
}

/// Only the cropped, metadata-free circle is retained. The original URL, full
/// image and drag state never enter any member, engine payload or archive.
struct MemberPhoto: Codable, Equatable {
    static let side = 256
    let id: UUID
    let image: CGImage?
    private let png: String?
    static func == (lhs: Self, rhs: Self) -> Bool { lhs.id == rhs.id }

    fileprivate init(cropped: CGImage) throws {
        let data = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)
        else { throw PortraitIssue.invalid }
        CGImageDestinationAddImage(destination, cropped, nil)
        guard CGImageDestinationFinalize(destination) else { throw PortraitIssue.invalid }
        id = UUID()
        image = cropped
        png = (data as Data).base64EncodedString()
    }
    func encode(to encoder: Encoder) throws {
        if let table = encoder.userInfo[PortraitTable.key] as? PortraitTable, let png {
            table.png[id.uuidString] = png
        }
        var value = encoder.singleValueContainer()
        try value.encode(id)
    }
    init(from decoder: Decoder) throws {
        let key = (try? decoder.singleValueContainer().decode(UUID.self)) ?? UUID()
        let table = decoder.userInfo[PortraitTable.key] as? PortraitTable
        if let cached = table?.loaded[key] { self = cached; return }
        id = key
        if let encoded = table?.png[key.uuidString], encoded.utf8.count <= 512_000,
           let data = Data(base64Encoded: encoded),
           let source = CGImageSourceCreateWithData(data as CFData, nil),
           CGImageSourceGetType(source) as String? == UTType.png.identifier,
           let dimensions = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
           dimensions[kCGImagePropertyPixelWidth] as? Int == Self.side,
           dimensions[kCGImagePropertyPixelHeight] as? Int == Self.side,
           let decoded = CGImageSourceCreateImageAtIndex(source, 0, nil),
           CGImageSourceGetStatusAtIndex(source, 0) == .statusComplete {
            image = decoded
            png = encoded
        } else {
            // A missing or damaged thumbnail must not block conversation recovery.
            image = nil
            png = nil
        }
        table?.loaded[key] = self
    }
}

enum PortraitIssue: LocalizedError {
    case invalid, tooLarge
    var errorDescription: String? {
        switch self {
        case .invalid: return "无法读取这张图片。请重新选择 PNG、JPEG 或 HEIC 图片。"
        case .tooLarge: return "图片过大。请选择 32 MB、1 亿像素以内的图片。"
        }
    }
}

struct PortraitSource {
    let image: CGImage
    static let types: [UTType] = [.png, .jpeg, .heic, .heif]

    static func read(_ url: URL) throws -> Self {
        guard url.isFileURL else { throw PortraitIssue.invalid }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let info = try url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
        guard info.isRegularFile == true, let size = info.fileSize else { throw PortraitIssue.invalid }
        guard size <= 32 * 1024 * 1024 else { throw PortraitIssue.tooLarge }
        guard let source = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
              let type = CGImageSourceGetType(source) as String?, types.contains(where: { $0.identifier == type }),
              let dimensions = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = dimensions[kCGImagePropertyPixelWidth] as? Int, width > 0,
              let height = dimensions[kCGImagePropertyPixelHeight] as? Int, height > 0 else { throw PortraitIssue.invalid }
        guard width <= 32_768, height <= 32_768, width * height <= 100_000_000 else { throw PortraitIssue.tooLarge }
        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true,
                                         kCGImageSourceCreateThumbnailWithTransform: true,
                                         kCGImageSourceThumbnailMaxPixelSize: 2_048,
                                         kCGImageSourceShouldCacheImmediately: true]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              CGImageSourceGetStatusAtIndex(source, 0) == .statusComplete else { throw PortraitIssue.invalid }
        return Self(image: image)
    }
}

struct PortraitCrop {
    var zoom: CGFloat = 1
    var position = CGSize.zero

    // Unit square in SwiftUI coordinates (positive Y goes down). Use the same
    // clamped transform for the live preview, directional keys and saved pixels.
    func frame(for image: CGImage, side: CGFloat) -> CGRect {
        let scale = side * max(1, min(zoom, 4)) / CGFloat(min(image.width, image.height))
        let width = CGFloat(image.width) * scale, height = CGFloat(image.height) * scale
        return CGRect(x: (side - width) * (1 - max(-1, min(1, position.width))) / 2,
                      y: (side - height) * (1 - max(-1, min(1, position.height))) / 2,
                      width: width, height: height)
    }
    func moved(by delta: CGSize, image: CGImage, side: CGFloat) -> Self {
        let rect = frame(for: image, side: side)
        func offset(_ origin: CGFloat, _ movement: CGFloat, _ overflow: CGFloat) -> CGFloat {
            overflow < 0.01 ? 0 : max(-1, min(1, origin + 2 * movement / overflow))
        }
        return Self(zoom: zoom, position: CGSize(
            width: offset(position.width, delta.width, rect.width - side),
            height: offset(position.height, delta.height, rect.height - side)))
    }
    func render(_ image: CGImage) throws -> MemberPhoto {
        let side = MemberPhoto.side
        guard let canvas = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0,
                                     space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                     bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { throw PortraitIssue.invalid }
        canvas.addEllipse(in: CGRect(x: 0, y: 0, width: side, height: side))
        canvas.clip()
        canvas.interpolationQuality = .high
        var rect = frame(for: image, side: CGFloat(side))
        rect.origin.y = CGFloat(side) - rect.maxY
        canvas.draw(image, in: rect)
        guard let cropped = canvas.makeImage() else { throw PortraitIssue.invalid }
        return try MemberPhoto(cropped: cropped)
    }
}

struct MemberPortrait {
    let name: String
    let symbol: String?
    let color: Color

    private init(_ name: String, _ symbol: String?, _ rgb: UInt32) {
        self.name = name
        self.symbol = symbol
        self.color = Color(.sRGB, red: Double(rgb >> 16) / 255, green: Double((rgb >> 8) & 255) / 255,
                           blue: Double(rgb & 255) / 255, opacity: 1)
    }

    // Positions are stored in conversation archives. Append new choices at the end.
    static let all = [
        Self("电台", nil, 0xE5B15E), Self("扳手", "wrench.and.screwdriver.fill", 0x82C3EA),
        Self("猫头鹰", nil, 0xB6A0EE), Self("水母", nil, 0x7BD3BB), Self("小猫", nil, 0xEC9CA9),
        Self("山峰", "mountain.2.fill", 0xB3BFDA), Self("纸飞机", "paperplane.fill", 0xF2C48F),
        Self("灯泡", "lightbulb.fill", 0xEBCB69), Self("帆船", "sailboat.fill", 0x82C8CA),
        Self("火焰", "flame.fill", 0xF09C85), Self("相机", "camera.fill", 0xA6B0DC),
        Self("叶片", "leaf.fill", 0xB9CC89), Self("月牙", "moon.stars.fill", 0xC1ACE0),
        Self("音符", "music.note", 0xD7AAC2), Self("指南针", "location.north.fill", 0x95BFAC),
        Self("小鱼", "fish.fill", 0xE8AF95)
    ]
}

private struct PortraitCropSheet: View {
    let url: URL
    let use: (MemberPhoto) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var source: PortraitSource?
    @State private var issue: String?
    @State private var crop = PortraitCrop()
    @GestureState private var drag = CGSize.zero
    private let size: CGFloat = 200

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("裁剪头像").font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
            if let image = source?.image {
                preview(image)
                HStack {
                    Image(systemName: "minus.magnifyingglass").accessibilityHidden(true)
                    Slider(value: $crop.zoom, in: 1...4).accessibilityLabel("缩放头像")
                        .accessibilityValue("\(Int(crop.zoom * 100))%")
                    Image(systemName: "plus.magnifyingglass").accessibilityHidden(true)
                    Button("重置") { crop = PortraitCrop() }
                }
                Text("拖动图片或用方向键调整位置，滑动缩放。")
                    .font(.callout).foregroundStyle(Ink.secondary)
            } else if issue == nil {
                ProgressView("正在读取图片…").frame(maxWidth: .infinity, minHeight: 120)
            }
            if let issue { Text(issue).foregroundStyle(Ink.caution).fixedSize(horizontal: false, vertical: true) }
            HStack {
                Spacer()
                Button("取消") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("使用头像") {
                    guard let image = source?.image else { return }
                    do {
                        use(try crop.render(image))
                        dismiss()
                    } catch { issue = "暂时无法裁剪图片。请换一张图片重试。" }
                }.keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent).disabled(source == nil)
            }
        }.padding(22).frame(width: 368).background(Ink.page).foregroundStyle(Ink.text).tint(Ink.accent)
        .task {
            do {
                let image = try await Task.detached(priority: .userInitiated) { [url] in
                    try PortraitSource.read(url)
                }.value
                if !Task.isCancelled { source = image }
            } catch {
                issue = (error as? PortraitIssue)?.errorDescription ?? "无法打开这张图片。请检查文件是否可用，或换一张图片。"
            }
        }
    }

    private func preview(_ image: CGImage) -> some View {
        let rect = crop.moved(by: drag, image: image, side: size).frame(for: image, side: size)
        return Image(decorative: image, scale: 1).resizable().interpolation(.high)
            .frame(width: rect.width, height: rect.height).offset(x: rect.minX, y: rect.minY)
            .frame(width: size, height: size, alignment: .topLeading).background(Ink.field)
            .clipShape(Circle()).overlay { Circle().strokeBorder(Ink.secondary, lineWidth: 1) }
            .contentShape(Circle())
            .gesture(DragGesture(minimumDistance: 1, coordinateSpace: .global)
                .updating($drag) { value, drag, _ in drag = value.translation }
                .onEnded { crop = crop.moved(by: $0.translation, image: image, side: size) })
            .focusable()
            .onMoveCommand { direction in
                let delta: CGSize
                switch direction {
                case .left: delta = CGSize(width: -5, height: 0)
                case .right: delta = CGSize(width: 5, height: 0)
                case .up: delta = CGSize(width: 0, height: -5)
                case .down: delta = CGSize(width: 0, height: 5)
                @unknown default: return
                }
                crop = crop.moved(by: delta, image: image, side: size)
            }
            .accessibilityElement(children: .ignore).accessibilityLabel("圆形头像预览")
            .accessibilityHint("使用方向键移动图片")
            .frame(maxWidth: .infinity)
    }
}

struct MemberPortraitPicker: View {
    @Binding var style: Int
    @Binding var photo: MemberPhoto?
    var occupied = Set<Int>()
    var compact = false
    private struct Selection: Identifiable { let id = UUID(); let url: URL }
    @State private var choosing = false
    @State private var selection: Selection?
    @State private var openError = false
    private var selected: Int { max(0, style) % MemberPortrait.all.count }
    private var custom: Bool { photo?.image != nil }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 16) {
                MemberAvatar(member: GroupMember(id: "", name: "", role: "", style: selected, photo: photo),
                             size: compact ? 48 : 64)
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 12) {
                        Button { openError = false; choosing = true } label: {
                            Label("上传图片…", systemImage: "photo")
                        }.accessibilityIdentifier("portrait-upload")
                        Button("恢复默认") { photo = nil; openError = false }
                            .buttonStyle(.plain).foregroundStyle(Ink.secondary).disabled(photo == nil)
                            .help("恢复为「" + MemberPortrait.all[selected].name + "」")
                    }
                    Text(openError ? "无法打开图片，请重新选择。" : photo != nil && !custom
                         ? "原头像不可用，已显示默认头像。" : custom
                         ? "自定义头像仅保存在这台 Mac 上。" : "从 Mac 选择图片，裁剪后预览。")
                        .font(.callout).foregroundStyle(openError || (photo != nil && !custom) ? Ink.caution : Ink.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }.padding(.bottom, compact ? 2 : 8)
            HStack {
                Text("默认头像").fontWeight(.medium)
                Spacer()
                Text(MemberPortrait.all[selected].name).font(.callout).foregroundStyle(Ink.secondary)
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 8), spacing: 6) {
                ForEach(MemberPortrait.all.indices, id: \.self) { index in
                    let name = MemberPortrait.all[index].name
                    let taken = occupied.contains(index) && index != selected
                    let active = index == selected && !custom
                    Button { style = index; photo = nil; openError = false } label: {
                        MemberAvatar(member: GroupMember(id: "", name: "", role: "", style: index), size: 34)
                            .padding(4).overlay { if active { Circle().strokeBorder(Ink.text, lineWidth: 1.5) } }
                            .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
                    }.buttonStyle(.plain).disabled(taken).opacity(taken ? 0.4 : 1)
                        .accessibilityLabel("头像 · " + name)
                        .accessibilityAddTraits(active ? .isSelected : [])
                        .help(name + (taken ? " · 群内已使用" : ""))
                }
            }
        }
        .fileImporter(isPresented: $choosing, allowedContentTypes: PortraitSource.types) { result in
            switch result {
            case .success(let url): selection = Selection(url: url)
            case .failure(let error): openError = (error as? CocoaError)?.code != .userCancelled
            }
        }
        .sheet(item: $selection) { item in
            PortraitCropSheet(url: item.url) { photo = $0 }
        }
    }
}

/// Local draft for both the group editor and the standalone member editor.
struct MemberPortraitSheet: View {
    @State var member: GroupMember
    let occupied: Set<Int>
    let confirm: String
    let save: (GroupMember) -> String?
    @State private var issue: String?
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("更换\(member.name)的头像").font(.title2.weight(.semibold)).lineLimit(1)
                .accessibilityAddTraits(.isHeader)
            MemberPortraitPicker(style: $member.style, photo: $member.photo, occupied: occupied)
            if let issue { Text(issue).foregroundStyle(Ink.caution).fixedSize(horizontal: false, vertical: true) }
            HStack {
                Spacer()
                Button("取消") { dismiss() }.keyboardShortcut(.cancelAction)
                Button(confirm) {
                    if let error = save(member) { issue = error } else { dismiss() }
                }.keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
            }
        }.padding(22).frame(width: 444).background(Ink.page).foregroundStyle(Ink.text).tint(Ink.accent)
    }
}

/// Original member portraits, drawn on the same 64-point grid at every size.
struct MemberAvatar: View {
    let member: GroupMember
    var size: CGFloat = 32

    private struct Palette {
        let background: Color
        let body: Color
        let ink: Color
        let paper: Color
        init(_ background: UInt32, _ body: UInt32, _ ink: UInt32, _ paper: UInt32) {
            func rgb(_ n: UInt32) -> Color {
                Color(.sRGB, red: Double((n >> 16) & 255) / 255, green: Double((n >> 8) & 255) / 255,
                      blue: Double(n & 255) / 255, opacity: 1)
            }
            self.background = rgb(background)
            self.body = rgb(body)
            self.ink = rgb(ink)
            self.paper = rgb(paper)
        }
    }
    private static let palettes = [
        Palette(0x1E202B, 0xD9A95B, 0x151720, 0xF5EFE2), // Host: Obsidian + Warm Amber
        Palette(0x1A2230, 0x6BB5E8, 0x131924, 0xEDF5FC), // Engineer: Obsidian + Ice Cyan
        Palette(0x221E2E, 0xA98DF0, 0x171422, 0xF3EFFC), // Reviewer: Obsidian + Soft Violet
        Palette(0x192726, 0x60CBA8, 0x121D1C, 0xEAF8F3), // Designer: Obsidian + Mint Emerald
        Palette(0x291E24, 0xE68895, 0x1D1419, 0xFCF0F2)  // Assistant: Obsidian + Coral Rose
    ]

    var body: some View {
        let portrait = MemberPortrait.all[member.portraitIndex]
        ZStack {
            if let image = member.photo?.image {
                Image(decorative: image, scale: 1).resizable().interpolation(.high)
            } else if let symbol = portrait.symbol {
                Circle().fill(portrait.color)
                Image(systemName: symbol).resizable().scaledToFit().symbolRenderingMode(.monochrome)
                    .foregroundStyle(Color(white: 0.13)).frame(width: size * 0.60, height: size * 0.60)
            } else { illustration }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay { Circle().strokeBorder(portrait.color.opacity(0.64), lineWidth: size >= 44 ? 1.5 : 1) }
        .accessibilityHidden(true)
    }

    private var illustration: some View {
        Canvas { context, canvas in
            let slot = member.portraitIndex
            let p = Self.palettes[slot]
            var ctx = context
            ctx.scaleBy(x: canvas.width / 64, y: canvas.height / 64)
            let outline = StrokeStyle(lineWidth: 1.7, lineCap: .round, lineJoin: .round)
            func fill(_ path: Path, _ color: Color, edged: Bool = false) {
                ctx.fill(path, with: .color(color))
                if edged { ctx.stroke(path, with: .color(p.ink), style: outline) }
            }
            func oval(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ color: Color, _ edged: Bool = false) {
                fill(Path(ellipseIn: CGRect(x: x, y: y, width: w, height: h)), color, edged: edged)
            }
            func box(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ radius: CGFloat, _ color: Color, _ edged: Bool = false) {
                fill(Path(roundedRect: CGRect(x: x, y: y, width: w, height: h),
                          cornerSize: CGSize(width: radius, height: radius)), color, edged: edged)
            }
            func curve(_ start: CGPoint, _ control: CGPoint, _ end: CGPoint) {
                var line = Path()
                line.move(to: start)
                line.addQuadCurve(to: end, control: control)
                ctx.stroke(line, with: .color(p.ink), style: outline)
            }
            func shape(_ draw: (inout Path) -> Void, _ color: Color) {
                var path = Path()
                draw(&path)
                path.closeSubpath()
                fill(path, color, edged: true)
            }
            func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
            box(0, 0, 64, 64, 0, p.background)
            oval(12, 46, 40, 38, p.body, true)
            switch slot {
            case 0:
                // Radio host with a leaf antenna and inset faceplate.
                curve(pt(32, 20), pt(33, 14), pt(39, 10))
                shape({ path in
                    path.move(to: pt(35, 15)); path.addQuadCurve(to: pt(44, 7), control: pt(33, 6))
                    path.addQuadCurve(to: pt(35, 15), control: pt(45, 14))
                }, p.body)
                box(9, 27, 8, 13, 4, p.body, true)
                box(47, 27, 8, 13, 4, p.body, true)
                box(13, 18, 38, 29, 11, p.paper, true)
                box(22, 28, 4, 7, 2, p.ink)
                box(38, 28, 4, 7, 2, p.ink)
                curve(pt(28, 37), pt(32, 41), pt(36, 37))
                box(27, 52, 10, 3, 1.5, p.paper)
            case 2:
                // A small owl with two oversized lenses.
                shape({ path in
                    path.move(to: pt(11, 16)); path.addQuadCurve(to: pt(25, 20), control: pt(20, 17))
                    path.addQuadCurve(to: pt(39, 20), control: pt(32, 17))
                    path.addLine(to: pt(52, 14)); path.addLine(to: pt(51, 34))
                    path.addQuadCurve(to: pt(33, 49), control: pt(51, 47))
                    path.addQuadCurve(to: pt(13, 36), control: pt(16, 50))
                }, p.body)
                oval(14, 23, 18, 17, p.paper, true)
                oval(32, 23, 18, 17, p.paper, true)
                oval(23, 28, 5, 7, p.ink)
                oval(37, 28, 5, 7, p.ink)
                shape({ path in
                    path.move(to: pt(29, 36)); path.addLine(to: pt(36, 36)); path.addLine(to: pt(32, 41))
                }, p.paper)
                curve(pt(25, 53), pt(28, 57), pt(31, 53))
                curve(pt(33, 53), pt(36, 57), pt(39, 53))
            case 3:
                // A jellyfish with a scalloped silhouette.
                shape({ path in
                    path.move(to: pt(10, 41)); path.addQuadCurve(to: pt(32, 15), control: pt(11, 15))
                    path.addQuadCurve(to: pt(53, 41), control: pt(52, 15))
                    path.addQuadCurve(to: pt(44, 45), control: pt(53, 50))
                    path.addQuadCurve(to: pt(33, 46), control: pt(39, 53))
                    path.addQuadCurve(to: pt(22, 45), control: pt(28, 53))
                    path.addQuadCurve(to: pt(10, 41), control: pt(12, 52))
                }, p.body)
                curve(pt(21, 32), pt(24, 27), pt(27, 32))
                curve(pt(37, 32), pt(40, 27), pt(43, 32))
                oval(29, 35, 6, 4, p.ink)
                oval(25, 19, 6, 3, p.paper)
            default:
                // A cat with one folded ear and whiskers.
                shape({ path in
                    path.move(to: pt(13, 34)); path.addLine(to: pt(15, 13)); path.addLine(to: pt(27, 20))
                    path.addQuadCurve(to: pt(38, 20), control: pt(33, 18)); path.addLine(to: pt(49, 13))
                    path.addLine(to: pt(52, 34)); path.addQuadCurve(to: pt(32, 49), control: pt(54, 49))
                    path.addQuadCurve(to: pt(13, 34), control: pt(11, 49))
                }, p.body)
                oval(20, 28, 5, 7, p.ink); oval(38, 28, 5, 7, p.ink)
                oval(29, 35, 6, 4, p.paper, true)
                curve(pt(11, 34), pt(16, 35), pt(19, 36)); curve(pt(46, 36), pt(51, 35), pt(55, 34))
            }
        }
    }
}

/// Small group picture built from the same portraits shown beside messages.
struct GroupPicture: View {
    let members: [GroupMember]
    var size: CGFloat = 38
    var rim: Color = Ink.page
    var body: some View {
        let people = Array(members.prefix(3))
        let side = people.count > 1 ? size * 0.65 : size
        ZStack {
            if people.isEmpty {
                Image(systemName: "person.2").foregroundStyle(Ink.secondary).font(.system(size: size * 0.54))
            }
            ForEach(Array(people.enumerated()), id: \.element.id) { index, member in
                let center = position(index, count: people.count)
                MemberAvatar(member: member, size: side)
                    .background { Circle().fill(rim).padding(-size * 0.035) }
                    .position(x: size * center.x, y: size * center.y)
            }
        }.frame(width: size, height: size).accessibilityHidden(true)
    }

    private func position(_ i: Int, count: Int) -> CGPoint {
        if count == 1 { return CGPoint(x: 0.5, y: 0.5) }
        if count == 2 { return i == 0 ? CGPoint(x: 0.33, y: 0.38) : CGPoint(x: 0.67, y: 0.62) }
        return [CGPoint(x: 0.51, y: 0.31), CGPoint(x: 0.31, y: 0.67), CGPoint(x: 0.72, y: 0.67)][i]
    }
}
