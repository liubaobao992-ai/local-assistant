import Foundation

struct EngineEvent: Decodable {
    let kind: String
    var text: String?
    var models: [String]?
    var efforts: [String:[String]]?
    var id: String?
    var prefix: [String]?
    var command: String?
    var name: String?
    var label: String?
    var ok: Bool?
    var code: String?
    var detail: String?
    var member: String?
    var replyModel: ReplyModel?
    var target: String?
    var localOnly: Bool?
    var readOnly: Bool?
    var readScope: String?
    var voluntary: Bool?
    var to: String?
    var inputTokens: Int?
    var outputTokens: Int?
    var phase: String?
    var entries: [ExtensionEntry]?
    var plan: [WorkPlanStep]?
    var blackboard: TeamBlackboard?
    var stepID: String?
    var phases: [String]?
    var assignments: [String:String]?
    var sopSteps: [SOPStep]?
    var files: [CheckpointFile]?
    var restoredPaths: [String]?
    var conflicts: [String]?
    var report: DeliveryReport?
    var materials: [MaterialInfo]?
    var tasks: [TeamTaskSnapshot]?
    var from: String?
    var fromName: String?
    var toName: String?
    var question: String?
    var answer: String?
    var messageKind: String?
    var replyTo: String?
    var lookupContext: String?
    var mode: String?
    var error: String?

    init(kind: String, text: String? = nil) {
        self.kind = kind
        self.text = text
    }

    enum SquadEvent {
        case start(SquadConsultation)
        case reply(id: String, opinion: SquadOpinion)
        case done(id: String, text: String, success: Bool)
    }

    var squadEvent: SquadEvent? {
        guard let id, !id.isEmpty else { return nil }
        switch kind {
        case "squadStart":
            guard let name, !name.isEmpty, let detail, let phase else { return nil }
            return .start(SquadConsultation(id: id, squadTitle: name, mode: phase, goal: detail))
        case "squadReply":
            guard let member, !member.isEmpty, let text, !text.isEmpty, let phase,
                  ["thesis", "critique", "research", "consensus", "peer"].contains(phase) else { return nil }
            return .reply(id: id, opinion: SquadOpinion(memberName: member, role: label ?? "",
                         portraitIndex: Int(code ?? "") ?? 0, phase: phase, text: text))
        case "squadDone":
            guard let ok else { return nil }
            let content = text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return .done(id: id, text: content, success: ok && !content.isEmpty)
        default: return nil
        }
    }

    private enum CodingKeys: String, CodingKey {
        case kind, text, models, efforts, id, prefix, command, name, label, ok, detail, member, replyModel, target, localOnly
        case inputTokens, outputTokens, phase, entries, code, plan, stepID, sopSteps, phases, assignments
        case files, conflicts, report, materials, blackboard, readOnly, readScope, voluntary, to
        case tasks, from, fromName = "from_name", toName = "to_name", question, answer
        case messageKind = "message_kind", replyTo = "reply_to", mode, error, lookupContext
    }

    private struct Lossy<T: Decodable>: Decodable {
        let value: T?
        init(from decoder: Decoder) throws { value = try? T(from: decoder) }
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        kind = try c.decode(String.self, forKey: .kind)
        text = try? c.decodeIfPresent(String.self, forKey: .text)
        if (kind == "answer" || kind == "reply"),
           let key = try? c.decode(String.self, forKey: .lookupContext),
           key.range(of: #"^q[1-3]\.[a-f0-9]{64}\.(choose|[a-f0-9]{64})$"#,
                     options: .regularExpression) != nil, key.utf8.count <= 132 {
            lookupContext = key
        }
        models = try? c.decodeIfPresent([String].self, forKey: .models)
        efforts = try? c.decodeIfPresent([String:[String]].self, forKey: .efforts)
        id = try? c.decodeIfPresent(String.self, forKey: .id)
        if let tokens = try? c.decode([String].self, forKey: .prefix), tokens.first?.isEmpty == false,
           tokens.allSatisfy({ !$0.utf8.contains(0) }) { prefix = tokens }
        command = try? c.decodeIfPresent(String.self, forKey: .command)
        name = try? c.decodeIfPresent(String.self, forKey: .name)
        label = try? c.decodeIfPresent(String.self, forKey: .label)
        ok = try? c.decodeIfPresent(Bool.self, forKey: .ok)
        code = try? c.decodeIfPresent(String.self, forKey: .code)
        detail = try? c.decodeIfPresent(String.self, forKey: .detail)
        member = try? c.decodeIfPresent(String.self, forKey: .member)
        replyModel = try? c.decodeIfPresent(ReplyModel.self, forKey: .replyModel)
        target = try? c.decodeIfPresent(String.self, forKey: .target)
        localOnly = try? c.decodeIfPresent(Bool.self, forKey: .localOnly)
        readOnly = try? c.decodeIfPresent(Bool.self, forKey: .readOnly)
        readScope = try? c.decodeIfPresent(String.self, forKey: .readScope)
        voluntary = try? c.decodeIfPresent(Bool.self, forKey: .voluntary)
        to = try? c.decodeIfPresent(String.self, forKey: .to)
        inputTokens = try? c.decodeIfPresent(Int.self, forKey: .inputTokens)
        outputTokens = try? c.decodeIfPresent(Int.self, forKey: .outputTokens)
        phase = try? c.decodeIfPresent(String.self, forKey: .phase)
        if kind == "blackboard" {
            blackboard = try c.decode(TeamBlackboard.self, forKey: .blackboard)
        }
        phases = try c.decodeIfPresent([String].self, forKey: .phases)
        assignments = try c.decodeIfPresent([String:String].self, forKey: .assignments)
        stepID = try c.decodeIfPresent(String.self, forKey: .stepID)
        sopSteps = try c.decodeIfPresent([SOPStep].self, forKey: .sopSteps)
        if kind == "materials" || (kind == "resultInfo" && c.contains(.materials)) {
            materials = try c.decode([MaterialInfo].self, forKey: .materials)
        }
        tasks = try? c.decodeIfPresent([TeamTaskSnapshot].self, forKey: .tasks)
        from = try? c.decodeIfPresent(String.self, forKey: .from)
        fromName = try? c.decodeIfPresent(String.self, forKey: .fromName)
        toName = try? c.decodeIfPresent(String.self, forKey: .toName)
        question = try? c.decodeIfPresent(String.self, forKey: .question)
        answer = try? c.decodeIfPresent(String.self, forKey: .answer)
        messageKind = try? c.decodeIfPresent(String.self, forKey: .messageKind)
        replyTo = try? c.decodeIfPresent(String.self, forKey: .replyTo)
        mode = try? c.decodeIfPresent(String.self, forKey: .mode)
        error = try? c.decodeIfPresent(String.self, forKey: .error)
        if kind == "checkpointRestored" {
            restoredPaths = try c.decode([String].self, forKey: .files)
            conflicts = try c.decode([String].self, forKey: .conflicts)
        } else if kind == "checkpoint" {
            files = try c.decode([CheckpointFile].self, forKey: .files)
        } else if kind == "delivery" {
            report = try c.decode(DeliveryReport.self, forKey: .report)
        }
        // One malformed registry item must not drop the whole list.
        if let items = try? c.decodeIfPresent([Lossy<ExtensionEntry>].self, forKey: .entries) {
            entries = items.compactMap(\.value)
        }
        if let items = try? c.decodeIfPresent([Lossy<WorkPlanStep>].self, forKey: .plan) {
            plan = items.compactMap(\.value)
        }
    }
}

/// Each running turn owns its worker and its command-approval pipe.
final class Engine {
    static var bundledScript: URL? { Bundle.main.resourceURL?.appendingPathComponent("engine/bridge.py") }
    private let script: URL?
    private let process = Process()
    private let input = Pipe()
    private let output = Pipe()
    private let inputQueue = DispatchQueue(label: "localagent.engine.input")

    private let supportDirectory: URL?
    init(script: URL? = Engine.bundledScript, supportDirectory: URL? = nil) {
        self.script = script
        self.supportDirectory = supportDirectory
    }

    func start(request: [String: Any], event: @escaping (EngineEvent) -> Void,
               ended: @escaping (Int32) -> Void) throws {
        guard let engine = script,
              FileManager.default.fileExists(atPath: engine.path) else {
            throw CocoaError(.fileNoSuchFile)
        }
        process.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        process.arguments = ["-I", "-B", "-u", engine.path]
        var environment = ProcessInfo.processInfo.environment
        let support = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                  appropriateFor: nil, create: true)
        environment["LOCAL_AGENT_SUPPORT_DIR"] = supportDirectory?.path ?? environment["LOCAL_AGENT_SUPPORT_DIR"] ?? support.appendingPathComponent(Bundle.main.bundleIdentifier ?? "local.mac.LocalAgentDesktop").path
        environment.removeValue(forKey: "LOCAL_AGENT_MEMORY_WORKSPACE")
        if request["memoryOnly"] as? Bool == true, request["op"] as? String == "run",
           let path = request["workspace"] as? String {
            environment["LOCAL_AGENT_MEMORY_WORKSPACE"] = Chat.canonicalDirectory(path)
        }
        process.environment = environment
        process.standardInput = input
        process.standardOutput = output
        process.standardError = request["memoryOnly"] as? Bool == true ? FileHandle.nullDevice : FileHandle.standardError
        let data = try Self.line(request)
        _ = fcntl(input.fileHandleForWriting.fileDescriptor, F_SETNOSIGPIPE, 1)
        try process.run()
        write(data)
        DispatchQueue.global(qos: .userInitiated).async { [self] in
            var buffer = Data()
            let reader = output.fileHandleForReading
            while true {
                let chunk = reader.availableData
                if chunk.isEmpty { break }
                buffer.append(chunk)
                while let newline = buffer.firstIndex(of: 10) {
                    let line = buffer[..<newline]
                    if let message = try? JSONDecoder().decode(EngineEvent.self, from: line) {
                        DispatchQueue.main.async { event(message) }
                    }
                    buffer.removeSubrange(...newline)
                }
            }
            process.waitUntilExit()
            let code = process.terminationStatus
            inputQueue.async { try? self.input.fileHandleForWriting.close() }
            try? reader.close()
            DispatchQueue.main.async { ended(code) }
        }
    }

    private static func line(_ message: [String: Any]) throws -> Data {
        var data = try JSONSerialization.data(withJSONObject: message)
        data.append(10)
        return data
    }

    private func write(_ data: Data) {
        inputQueue.async { [self] in
            try? input.fileHandleForWriting.write(contentsOf: data)
        }
    }

    func control(_ action: GroupCommand, note: GroupNote? = nil) {
        var message: [String: Any] = ["op": "control", "action": action.rawValue]
        if let note {
            message["id"] = note.id.uuidString
            message["text"] = note.text
            message["replyTo"] = note.quote?.payload
        }
        if let data = try? Self.line(message) { write(data) }
    }

    func decide(_ id: String, allow: Bool, message: String? = nil, chatDirectory: [String: Any]? = nil,
                native: [String: Any]? = nil, rememberPrefix: Bool = false) {
        var reply: [String: Any] = ["op": "decision", "id": id, "allow": allow]
        reply["message"] = message
        reply["chatDirectory"] = chatDirectory
        if allow && rememberPrefix { reply["rememberPrefix"] = true }
        reply["native"] = native
        if let data = try? Self.line(reply) { write(data) }
    }

    func cancel() {
        guard process.isRunning else { return }
        process.terminate()
        // Escalate if the worker hangs in cleanup (e.g. waiting on an MCP child);
        // otherwise stdout never closes and the turn stays "running" forever.
        let process = self.process
        DispatchQueue.global().asyncAfter(deadline: .now() + 3) {
            if process.isRunning { kill(process.processIdentifier, SIGKILL) }
        }
    }
}
