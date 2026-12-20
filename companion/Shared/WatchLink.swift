import Foundation
import WatchConnectivity

// Only these operations cross the paired-device channel. The phone chooses the
// endpoint and credentials itself, and rejects requests for an older pairing.
private enum LinkRequest: Codable {
    case pairing
    case perform(identity: Data, operation: Operation)
    case more(identity: Data, transfer: UUID)
}

private enum LinkResponse: Codable {
    case pairing(Credentials?)
    case chunk(Data, next: UUID?)
    case failure(CompanionError)
}

@MainActor
final class WatchLink: NSObject, WCSessionDelegate {
    private var session: WCSession?
    var pairingChanged: ((Credentials?) throws -> Void)?
    var revoked: ((Credentials, CompanionError) -> Void)?
    var syncError: ((String) -> Void)?
    var syncStatus: ((String) -> Void)?

    func start() {
        guard WCSession.isSupported() else { return }
        let active = WCSession.default
        session = active
        active.delegate = self
        active.activate()
    }

    nonisolated func session(
        _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState,
        error: Error?
    ) {
        guard activationState == .activated else { return }
        Task { @MainActor in self.sync() }
    }

    #if os(iOS)
    private var pending: [UUID: (data: Data, expires: Date)] = [:]
    private var syncedRevision: Data?

    nonisolated func sessionDidBecomeInactive(_ session: WCSession) {}
    nonisolated func sessionDidDeactivate(_ session: WCSession) { session.activate() }
    nonisolated func sessionWatchStateDidChange(_ session: WCSession) {
        Task { @MainActor in self.sync() }
    }

    func sync(manual: Bool = false) {
        // Keep in-flight chunked transfers across routine re-syncs; drop them only
        // when the pairing identity actually changes.
        let revision = (try? SecurePairing.read())?.identity ?? Data()
        if revision != syncedRevision {
            pending.removeAll()
            syncedRevision = revision
        }
        guard let session, session.activationState == .activated, session.isPaired else {
            if manual { syncError?("未连接已配对的 Apple Watch。") }
            return
        }
        guard session.isWatchAppInstalled else {
            if manual { syncError?("请先在 Apple Watch 上安装本地助手。") }
            return
        }
        do {
            // Application context is durable. Send a revision only. The actual
            // token is requested using a live message and saved in Keychain.
            let revision = try SecurePairing.read()?.identity ?? Data()
            try session.updateApplicationContext(["revision": revision, "updated": Date()])
            if manual { syncStatus?("已请求同步，请在手表上打开本地助手。") }
        } catch {
            syncError?("手表同步待重试，请在手表上打开本地助手。")
        }
    }

    nonisolated func session(
        _ session: WCSession, didReceiveMessageData messageData: Data,
        replyHandler: @escaping (Data) -> Void
    ) {
        Task { @MainActor in
            let response: LinkResponse
            do {
                let request = try PropertyListDecoder().decode(LinkRequest.self, from: messageData)
                response = try await self.answer(request)
            } catch {
                response = .failure(error as? CompanionError ?? .badResponse)
            }
            replyHandler((try? PropertyListEncoder().encode(response)) ?? Data())
        }
    }

    private func answer(_ request: LinkRequest) async throws -> LinkResponse {
        let paired = try SecurePairing.read()
        pending = pending.filter { $0.value.expires > Date() }
        switch request {
        case .pairing:
            return .pairing(paired)
        case .perform(let identity, let operation):
            guard let paired, paired.identity == identity else { throw CompanionError.pairingMismatch }
            let connection = MacConnection(paired.endpoint)
            do {
                let data = try await connection.perform(operation, using: paired)
                // A write the Mac already applied must not be reported as failed (and
                // wipe the watch's pairing) just because the phone re-paired meanwhile.
                if operation.isReadOnly, try SecurePairing.read() != paired { throw CompanionError.pairingMismatch }
                return chunk(data)
            } catch let error as CompanionError where error.reason == .revoked {
                revoked?(paired, error)
                throw error
            }
        case .more(let identity, let transfer):
            guard paired?.identity == identity else { throw CompanionError.pairingMismatch }
            guard let part = pending.removeValue(forKey: transfer) else { throw CompanionError.outdated }
            return chunk(part.data)
        }
    }

    // A long transcript or approval must never be truncated to fit a WC message.
    private func chunk(_ data: Data) -> LinkResponse {
        let size = 40 * 1024
        guard data.count > size else { return .chunk(data, next: nil) }
        let next = UUID()
        if pending.count >= 4, let oldest = pending.min(by: { $0.value.expires < $1.value.expires }) {
            pending.removeValue(forKey: oldest.key)
        }
        pending[next] = (data.dropFirst(size), Date().addingTimeInterval(60))
        return .chunk(data.prefix(size), next: next)
    }
    #else
    private var syncing = false
    private var lastRevision: Data?

    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        if session.isReachable { Task { @MainActor in self.sync() } }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        Task { @MainActor in self.sync() }
    }

    var reachable: Bool {
        session?.activationState == .activated && session?.isReachable == true
    }

    func sync(manual: Bool = false) {
        guard let session, session.activationState == .activated, !syncing else {
            if manual { syncStatus?("正在连接 iPhone…") }
            return
        }
        syncing = true
        Task {
            defer { syncing = false }
            do {
                if let revision = session.receivedApplicationContext["revision"] as? Data, lastRevision != revision {
                    if revision != (try SecurePairing.read()?.identity ?? Data()) {
                        try pairingChanged?(nil)
                    }
                    // Only remember the revision once the wipe succeeded (e.g. not while locked).
                    lastRevision = revision
                }
                guard reachable else {
                    if manual { syncError?(CompanionError.watchUnavailable.error) }
                    return
                }
                guard case .pairing(let credentials) = try await exchange(.pairing) else {
                    throw CompanionError.badResponse
                }
                try pairingChanged?(credentials)
                if manual { syncStatus?(credentials == nil ? "请先在 iPhone 上配对。" : "已同步。") }
            } catch {
                syncError?(error.localizedDescription)
            }
        }
    }

    func relay(_ operation: Operation, using credentials: Credentials) async throws -> Data {
        var request = LinkRequest.perform(identity: credentials.identity, operation: operation)
        var data = Data()
        while true {
            try Task.checkCancellation()
            let response = try await exchange(request)
            guard case .chunk(let part, let next) = response else { throw CompanionError.badResponse }
            data.append(part)
            guard let next else { return data }
            request = .more(identity: credentials.identity, transfer: next)
        }
    }

    private func exchange(_ request: LinkRequest) async throws -> LinkResponse {
        guard let session, reachable else { throw CompanionError.watchNotSent }
        let data = try PropertyListEncoder().encode(request)
        let reply: Data = try await withCheckedThrowingContinuation { continuation in
            session.sendMessageData(data) { response in
                continuation.resume(returning: response)
            } errorHandler: { error in
                switch (error as? WCError)?.code {
                case .notReachable:
                    continuation.resume(throwing: CompanionError.watchNotSent)
                case .messageReplyTimedOut, .transferTimedOut, .deliveryFailed:
                    continuation.resume(throwing: CompanionError.watchUnavailable)
                default:
                    continuation.resume(throwing: CompanionError.badResponse)
                }
            }
        }
        let result = try PropertyListDecoder().decode(LinkResponse.self, from: reply)
        if case .failure(let error) = result { throw error }
        return result
    }
    #endif
}
