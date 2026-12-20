import AppKit
import ImageIO
import UniformTypeIdentifiers
@testable import LocalAgentDesktop

@main struct PortraitTests {
    // An asymmetric source makes vertical flips and wrong drag signs visible.
    private static func fixtures(at folder: URL) throws -> (MemberPhoto, MemberPhoto) {
        let canvas = CGContext(data: nil, width: 160, height: 320, bitsPerComponent: 8, bytesPerRow: 0,
                               space: CGColorSpace(name: CGColorSpace.sRGB)!,
                               bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        canvas.setFillColor(red: 0, green: 0, blue: 1, alpha: 1)
        canvas.fill(CGRect(x: 0, y: 0, width: 160, height: 160))
        canvas.setFillColor(red: 1, green: 0, blue: 0, alpha: 1)
        canvas.fill(CGRect(x: 0, y: 160, width: 160, height: 160))
        let image = canvas.makeImage()!
        var photos = [MemberPhoto]()
        for type in [UTType.png, .jpeg] {
            let url = folder.appendingPathComponent("PRIVATE-INPUT." + type.preferredFilenameExtension!)
            let writer = CGImageDestinationCreateWithURL(url as CFURL, type.identifier as CFString, 1, nil)!
            CGImageDestinationAddImage(writer, image, nil)
            precondition(CGImageDestinationFinalize(writer))
            let source = try PortraitSource.read(url).image
            try FileManager.default.removeItem(at: url)
            let dy: CGFloat = type == .png ? 500 : -500
            let crop = PortraitCrop().moved(by: CGSize(width: 500, height: dy), image: source, side: 200)
            precondition(crop.position.width == 0 && abs(crop.position.height) == 1)
            let photo = try crop.render(source)
            let bitmap = NSBitmapImageRep(cgImage: photo.image!)
            precondition(bitmap.pixelsWide == 256 && bitmap.pixelsHigh == 256)
            precondition(bitmap.colorAt(x: 0, y: 0)!.alphaComponent == 0)
            let center = bitmap.colorAt(x: 128, y: 128)!.usingColorSpace(.sRGB)!
            precondition(type == .png ? center.redComponent > 0.95 : center.blueComponent > 0.95)
            photos.append(photo)
        }
        for zoom in [0.5, 1, 2, 4, 10] as [CGFloat] {
            let crop = PortraitCrop(zoom: zoom).moved(by: CGSize(width: 700, height: -500), image: image, side: 200)
            let frame = crop.frame(for: image, side: 200)
            precondition(frame.contains(CGRect(x: 0, y: 0, width: 200, height: 200)) && frame.width <= 800)
        }
        let bad = folder.appendingPathComponent("damaged.png")
        try Data("not an image".utf8).write(to: bad)
        do { _ = try PortraitSource.read(bad); preconditionFailure("invalid image accepted") }
        catch PortraitIssue.invalid {}
        return (photos[0], photos[1])
    }

    @MainActor static func main() throws {
        let files = FileManager.default
        let directory = files.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try files.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? files.removeItem(at: directory) }
        setenv("LOCAL_AGENT_SUPPORT_DIR", directory.path, 1)
        let (red, blue) = try fixtures(at: directory)
        let old = Chat(workspace: directory.path, group: .standard)
        let archive = directory.appendingPathComponent("conversations.json")
        let legacy = try JSONEncoder().encode(Archive(selected: old.id, chats: [old]))
        try legacy.write(to: archive)
        let store = Workspace(supportDirectory: directory, engineScript: nil)
        precondition(store.chat.id == old.id && store.chat.group!.members.allSatisfy { $0.photo == nil })
        precondition(MemberPortrait.all.count >= 16)
        var agent = PersonalAgent(name: "头像测试", role: "检查群聊", style: 3, photo: red)
        let unchanged = try Data(contentsOf: archive)
        precondition(unchanged == legacy) // Opening and cancelling an unsaved draft has no file side effects.
        precondition(store.savePersonalAgent(agent) == nil)
        store.openPrivateChat(contact: agent.contact)
        let direct = store.selected
        var group = GroupDefinition.standard
        group.members[0].photo = blue
        group.members.append(agent.member)
        precondition(store.saveGroup(group, editing: old.id) == nil)
        group.members[0].photo = nil
        precondition(store.saveGroup(group, editing: nil) == nil)
        let second = store.selected
        let letter = LetterParty(agent)
        precondition(letter.avatar.photo == red)
        let data = try Data(contentsOf: archive)
        let saved = try JSONSerialization.jsonObject(with: data) as! [String: Any]
        let table = saved["portraits"] as! [String: String]
        precondition(table.count == 2 && table[red.id.uuidString] != nil)
        precondition(!String(decoding: data, as: UTF8.self).contains("PRIVATE-INPUT"))
        let attributes = try files.attributesOfItem(atPath: archive.path)
        precondition((attributes[.posixPermissions] as! NSNumber).intValue == 0o600)
        let fresh = Workspace(supportDirectory: directory, engineScript: nil)
        precondition(fresh.storageError.isEmpty && fresh.personalAgents.first?.photo?.image != nil)
        let firstGroup = fresh.chats.first { $0.id == old.id }!
        let secondGroup = fresh.chats.first { $0.id == second }!
        precondition(firstGroup.group?.members.first?.photo == blue && secondGroup.group?.members.first?.photo == nil)
        let host = WorkflowGraph.planning(firstGroup.group!).nodes[0]
        precondition(firstGroup.workflowMember(for: host).photo == blue && secondGroup.workflowMember(for: host).photo == nil)
        let opinion = SquadOpinion(memberName: "主持人", role: "", portraitIndex: 0, phase: "peer", text: "收到")
        let reply = EngineEvent.SquadEvent.reply(id: "sample", opinion: opinion)
        var event = EngineEvent(kind: "squadReply")
        event.target = old.id.uuidString + "/host"
        guard case let .reply(_, received) = reply.withPortrait(for: event, chats: fresh.chats, agents: fresh.personalAgents)
        else { preconditionFailure() }
        precondition(received.photo == blue)
        let origin = fresh.chats.first { $0.id == direct }!
        let directoryPayload = ChatGroupDirectory(origin: origin, chats: fresh.chats, agents: fresh.personalAgents)
            .delegationPayload(defaults: nil)!
        for request in [group.payload, agent.member.payload, directoryPayload, fresh.activityState()] {
            let payload = try JSONSerialization.data(withJSONObject: request)
            let text = String(decoding: payload, as: UTF8.self)
            precondition(!text.contains(red.id.uuidString) && !text.contains(blue.id.uuidString) && !text.contains("iVBORw0KGgo"))
        }
        var broken = saved
        broken["portraits"] = [red.id.uuidString: "not-base64"]
        let recovered = try PortraitArchive.decode(JSONSerialization.data(withJSONObject: broken))
        precondition(recovered.personalAgents?.first?.photo?.image == nil && recovered.personalAgents?.first?.style == 3)
        agent.photo = nil
        precondition(fresh.savePersonalAgent(agent) == nil)
        let restored = Workspace(supportDirectory: directory, engineScript: nil)
        precondition(restored.chats.first { $0.id == direct }?.contact?.member.photo == nil)
        for chat in restored.chats.filter({ $0.group != nil }) {
            let member = chat.group!.members.first { $0.agentID == agent.id }!
            precondition(member.photo == nil && member.portraitIndex == 3)
        }
        let after = try Data(contentsOf: archive)
        precondition(!String(decoding: after, as: UTF8.self).contains(red.id.uuidString))
        var transient = Chat(workspace: directory.path, privateSession: true)
        transient.turns = [Turn(question: "仅临时会话", replies: [GroupReply(member: letter.avatar, text: "回答", summary: false)])]
        let projected = try PortraitArchive.encode(Archive(selected: transient.id, chats: [transient.forStorage]))
        precondition(!String(decoding: projected, as: UTF8.self).contains("portraits"))
        print("PASS portrait imports, crop geometry, local archive isolation, group identities, restore and fallback")
    }
}
