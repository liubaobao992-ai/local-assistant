import Foundation
import SwiftUI

@MainActor
final class AgentStore: ObservableObject {
    @Published private(set) var pairing: Credentials?
    @Published private(set) var state: AgentState?
    @Published private(set) var conversation: Conversation?
    @Published private(set) var issue: String?
    @Published private(set) var detailIssue: String?
    @Published private(set) var busy = false
    @Published var syncIssue: String?
    @Published private(set) var syncStatus: String?
    @Published private var answeredIDs = Set<String>()

    private let watch = WatchLink()
    private var connection: MacConnection?
    private var refreshID = 0

    init() {
        do {
            if let saved = try SecurePairing.read() {
                pairing = saved
                connection = MacConnection(saved.endpoint)
            }
        } catch {
            syncIssue = error.localizedDescription
        }
        watch.pairingChanged = { [weak self] credentials in try self?.replacePairing(credentials) }
        watch.revoked = { [weak self] credentials, error in self?.invalidate(credentials, error: error) }
        watch.syncError = { [weak self] message in
            self?.syncIssue = message
            self?.syncStatus = nil
        }
        watch.syncStatus = { [weak self] message in self?.syncStatus = message }
        watch.start()
    }

    var approvals: [AgentState.Approval] {
        (state?.pendingApprovals ?? []).filter { !answeredIDs.contains($0.id) }
    }

    var ready: Bool { state != nil && issue == nil && !busy }

    func sync(manual: Bool = false) {
        if manual {
            syncIssue = nil
            syncStatus = nil
        }
        watch.sync(manual: manual)
    }

    func pair(_ link: Pairing) async throws {
        guard !busy else { throw CompanionError.outdated }
        busy = true
        defer { busy = false }
        let credentials = try await MacConnection.pair(link)
        try replacePairing(credentials)
    }

    func replacePairing(_ credentials: Credentials?) throws {
        guard pairing != credentials else { return }
        try SecurePairing.save(credentials)
        load(credentials)
    }

    private func invalidate(_ credentials: Credentials, error: CompanionError) {
        // A late 401 from an earlier Mac must never erase a fresh pairing.
        guard pairing == credentials else { return }
        let warning: String
        do {
            try SecurePairing.save(nil)
            warning = error.error
        } catch {
            warning = error.localizedDescription
        }
        load(nil)
        syncIssue = warning
    }

    private func load(_ credentials: Credentials?) {
        refreshID += 1
        state = nil
        conversation = nil
        issue = nil
        detailIssue = nil
        syncIssue = nil
        syncStatus = nil
        answeredIDs.removeAll()
        connection = credentials.map { MacConnection($0.endpoint) }
        pairing = credentials
        #if os(iOS)
        watch.sync()
        #endif
    }

    private func fetch<T: Decodable>(_ operation: Operation) async throws -> T {
        guard let pairing, let connection else { throw CompanionError.outdated }
        do {
            let data = try await request(operation, connection: connection, credentials: pairing)
            guard pairing == self.pairing else { throw CompanionError.outdated }
            guard let result = try? JSONDecoder().decode(T.self, from: data) else { throw CompanionError.badResponse }
            return result
        } catch let error as CompanionError where error.invalidatesPairing {
            invalidate(pairing, error: error)
            throw error
        }
    }

    private func request(_ operation: Operation, connection: MacConnection, credentials: Credentials) async throws -> Data {
        #if os(watchOS)
        if watch.reachable {
            do {
                return try await watch.relay(operation, using: credentials)
            } catch where operation.canRetryDirectly(after: error) && !Task.isCancelled {
                guard self.pairing == credentials else { throw CompanionError.outdated }
            }
        }
        #endif
        return try await connection.perform(operation, using: credentials)
    }

    func refresh(chat: String?) async {
        guard pairing != nil else { return }
        refreshID += 1
        let id = refreshID
        if conversation?.id != chat {
            conversation = nil
            detailIssue = nil
        }
        do {
            let current: AgentState = try await fetch(.state)
            guard id == refreshID, !Task.isCancelled else { return }
            if state != current { state = current }
            answeredIDs.formIntersection(current.pendingApprovals.map(\.id))
            issue = nil
        } catch {
            if id == refreshID && !Task.isCancelled { issue = error.localizedDescription }
            return
        }
        guard let chat else { return }
        do {
            let result: Conversation = try await fetch(.conversation(chat))
            guard id == refreshID, !Task.isCancelled else { return }
            guard result.id == chat else { throw CompanionError.outdated }
            if result != conversation { conversation = result }
            detailIssue = nil
        } catch {
            if id == refreshID && !Task.isCancelled { detailIssue = error.localizedDescription }
        }
    }

    private func submit(_ operation: Operation) async throws -> Receipt {
        guard ready else { throw CompanionError.outdated }
        busy = true
        defer { busy = false }
        let receipt: Receipt = try await fetch(operation)
        guard receipt.ok else { throw CompanionError.badResponse }
        return receipt
    }

    func decide(_ reviewed: AgentState.Approval, allow: Bool, rememberPrefix: Bool = false) async throws {
        guard approvals.contains(reviewed) else { throw CompanionError.outdated }
        _ = try await submit(.decision(id: reviewed.id, chat: reviewed.chat, allow: allow, rememberPrefix: rememberPrefix))
        answeredIDs.insert(reviewed.id)
    }

    func openOnMac(_ id: String) async throws {
        guard state?.canFocus == true, state?.chats.contains(where: { $0.id == id }) == true else {
            throw CompanionError.outdated
        }
        let receipt = try await submit(.focus(id))
        guard receipt.chat == id else { throw CompanionError.badResponse }
        await refresh(chat: id)
    }

    func stop(_ chat: AgentState.Chat) async throws {
        guard let turn = chat.turn, state?.isRunning(chat.id) == true,
              state?.chats.first(where: { $0.id == chat.id })?.turn == turn else {
            throw CompanionError.outdated
        }
        _ = try await submit(.stop(chat: chat.id, turn: turn))
        await refresh(chat: chat.id)
    }

    func send(_ message: MessageRequest) async throws -> String {
        let receipt = try await submit(.message(message))
        guard let chat = receipt.chat, UUID(uuidString: chat) != nil,
              message.chat == nil || message.chat == chat else { throw CompanionError.badResponse }
        return chat
    }
}
