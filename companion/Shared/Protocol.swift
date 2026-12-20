import CryptoKit
import Foundation

struct AgentState: Decodable, Equatable {
    let model: String
    let connected: Bool
    let running: String?
    let selected: String?
    let canFocus: Bool?
    let chats: [Chat]
    let usage: Usage
    let approval: Approval?
    let approvals: [Approval]?
    let providers: [Provider]?
    let recipients: [Recipient]?
    let assistant: Recipient?
    let defaultAgentAvailable: Bool?

    var pendingApprovals: [Approval] { approvals ?? approval.map { [$0] } ?? [] }
    var privateRecipients: [Recipient] {
        var people = recipients ?? []
        if defaultAgentAvailable != false && !people.contains(where: { $0.id == "assistant" }) {
            people.insert(assistant ?? .assistant, at: 0)
        }
        return people
    }

    func isRunning(_ id: String?) -> Bool {
        guard let id else { return false }
        return running == id || chats.first(where: { $0.id == id })?.isRunning == true
    }

    struct Recipient: Decodable, Hashable, Identifiable {
        let id: String
        let name: String
        let source: String
        let role: String
        let chat: String?
        var sessionCount: String? = nil
        var availability: String? = nil
        // Older Macs used the latest chat UUID as the recipient ID.
        var canStartNewSession: Bool { chat != id || UUID(uuidString: id) == nil }

        static let assistant = Self(id: "assistant", name: "本地助手", source: "",
                                    role: "使用 Mac 当前工作目录", chat: nil)
    }

    struct Usage: Decodable, Equatable {
        let input: Int
        let output: Int
        let calls: Int
        let measurable: Bool?
        let partial: Bool?
    }

    struct Provider: Decodable, Equatable, Identifiable {
        let id: String
        let name: String
        let inputTokens: Int?
        let outputTokens: Int?
        let sessions: Int?
        let hasUsage: Bool?
        let partial: Bool?
        let statusLabel: String?
        let quotaLabel: String?
    }

    struct Chat: Decodable, Equatable, Identifiable {
        let id: String
        let title: String
        let kind: String
        let project: String
        let state: String
        let speaker: String?
        let summary: String
        let tokens: Int?
        let turn: String?
        let activity: String?
        let readOnlyReason: String?
        let canSend: Bool?
        var isRunning: Bool { turn != nil || state == "working" || state == "waiting" }

        var status: String {
            if let activity, !activity.isEmpty { return activity }
            return switch state {
            case "working": "运行中"
            case "waiting": "待审批"
            case "complete": "已完成"
            case "failed": "失败"
            case "stopped": "已停止"
            default: "空闲"
            }
        }
    }

    struct Approval: Decodable, Equatable, Identifiable {
        let id: String
        let chat: String
        let speaker: String
        let command: String
        let question: String
        var prefix: String? = nil
    }
}

struct Conversation: Decodable, Equatable, Identifiable {
    let id: String
    let title: String
    let messages: [Message]

    struct Message: Decodable, Equatable {
        let speaker: String
        let text: String
        let kind: String
    }
}

struct CompanionError: Error, LocalizedError, Codable {
    enum Reason: String, Codable {
        // notSent: the request provably never left this device, so any operation
        // (including writes) may safely be retried over another route.
        case transport, notSent, revoked, pairingMismatch, other
    }

    let error: String
    let reason: Reason
    var errorDescription: String? { error }
    var invalidatesPairing: Bool { reason == .revoked || reason == .pairingMismatch }

    init(_ message: String, reason: Reason = .other) {
        error = message
        self.reason = reason
    }
    static let invalidLink = CompanionError("配对链接无效，请从 Mac 重新复制完整链接。")
    static let outdated = CompanionError("配对或任务已变更，请刷新后重试。")
    static let unavailable = CompanionError("无法连接 Mac，请检查网络及 Mac 上的远程访问。", reason: .transport)
    static let badResponse = CompanionError("Mac 返回的数据无法识别，请检查两端版本。")
    static let watchUnavailable = CompanionError("请打开已配对的 iPhone 上的本地助手，再试一次。", reason: .transport)
    static let watchNotSent = CompanionError("请打开已配对的 iPhone 上的本地助手，再试一次。", reason: .notSent)
    static let revoked = CompanionError("Mac 已取消授权，请重新配对。", reason: .revoked)
    static let pairingMismatch = CompanionError("iPhone 的配对已更改，请从 iPhone 重新同步。", reason: .pairingMismatch)
}

struct Endpoint: Codable, Equatable {
    let host: String
    let port: Int
    let pin: String

    func url(path: String) throws -> URL {
        var parts = URLComponents()
        parts.scheme = "https"
        parts.host = host
        parts.port = port
        parts.path = path
        guard let url = parts.url, url.user == nil, url.password == nil,
              url.host?.lowercased() == host.trimmingCharacters(in: CharacterSet(charactersIn: "[]")).lowercased(),
              url.port == port, url.path == path else { throw CompanionError.invalidLink }
        return url
    }
}

struct Pairing {
    let endpoint: Endpoint
    let code: String

    init(link: String) throws {
        let value = link.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let parts = URLComponents(string: value), parts.scheme == "localagent",
              parts.host == "pair", parts.user == nil, parts.password == nil, parts.port == nil,
              parts.path.isEmpty, parts.fragment == nil, let items = parts.queryItems,
              items.count == 4 else { throw CompanionError.invalidLink }
        func field(_ name: String) -> String? {
            items.first { $0.name == name }?.value
        }
        guard var host = field("host"), (1...253).contains(host.utf8.count),
              host.utf8.allSatisfy({ "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-:[]".utf8.contains($0) }),
              let port = field("port").flatMap(Int.init), (1...65535).contains(port),
              let pin = field("pin"), pin.utf8.count == 64,
              pin.utf8.allSatisfy({ "0123456789abcdef".utf8.contains($0) }),
              let code = field("code"), (1...512).contains(code.utf8.count),
              code.utf8.allSatisfy({ "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-".utf8.contains($0) })
        else { throw CompanionError.invalidLink }
        if host.contains(":"), !host.hasPrefix("[") { host = "[\(host)]" }
        endpoint = Endpoint(host: host, port: port, pin: pin)
        _ = try endpoint.url(path: "/v1/pair")
        self.code = code
    }
}

struct Credentials: Codable, Equatable {
    let endpoint: Endpoint
    let token: String

    // A watch may still be showing the previous Mac while a new pairing arrives.
    var identity: Data { Data(SHA256.hash(data: Data((endpoint.pin + token).utf8))) }
}

struct MessageRequest: Codable, Equatable {
    let chat: String?
    let text: String
    let requestID: UUID
    var recipient: String? = nil
    var newSession: Bool? = nil
}

enum Operation: Codable {
    case state
    case conversation(String)
    case focus(String)
    case message(MessageRequest)
    case decision(id: String, chat: String, allow: Bool, rememberPrefix: Bool = false)
    case stop(chat: String, turn: String)

    var isReadOnly: Bool {
        switch self {
        case .state, .conversation: true
        default: false
        }
    }

    func canRetryDirectly(after error: Error) -> Bool {
        let reason = (error as? CompanionError)?.reason
        return reason == .notSent || (isReadOnly && reason == .transport)
    }

    func request() throws -> (path: String, body: Data?) {
        switch self {
        case .state:
            return ("/v1/state", nil)
        case .conversation(let id):
            guard UUID(uuidString: id) != nil else { throw CompanionError.badResponse }
            return ("/v1/chats/\(id)", nil)
        case .focus(let id):
            guard UUID(uuidString: id) != nil else { throw CompanionError.badResponse }
            return ("/v1/focus", try JSONEncoder().encode(["chat": id]))
        case .message(let message):
            return ("/v1/message", try JSONEncoder().encode(message))
        case .decision(let id, let chat, let allow, let rememberPrefix):
            var fields: [String: Any] = ["id": id, "chat": chat, "allow": allow]
            if rememberPrefix { fields["rememberPrefix"] = true }
            return ("/v1/decision", try JSONSerialization.data(withJSONObject: fields))
        case .stop(let chat, let turn):
            return ("/v1/stop", try JSONEncoder().encode(["chat": chat, "turn": turn]))
        }
    }
}

struct Receipt: Decodable {
    let ok: Bool
    let chat: String?
}
