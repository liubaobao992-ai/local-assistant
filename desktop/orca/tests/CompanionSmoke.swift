// Run against the synthetic project with LOCAL_AGENT_REMOTE_LOOPBACK=1.
// The pairing image arrives on stdin. Credentials never enter the Keychain.
import Foundation
import CoreImage

@main struct CompanionSmoke {
    enum Check: Error { case pairing, thread, duplicate, unexpectedAccess, timeout }

    static func main() async {
        do { try await check() }
        catch { print("FAILED", error.localizedDescription); exit(1) }
    }

    static func check() async throws {
        let data = FileHandle.standardInput.readDataToEndOfFile()
        guard let code = CIImage(data:data),
              let detector = CIDetector(ofType:CIDetectorTypeQRCode,context:nil,options:[CIDetectorAccuracy:CIDetectorAccuracyHigh]),
              let link = (detector.features(in:code).first as? CIQRCodeFeature)?.messageString else { throw Check.pairing }
        let pairing = try Pairing(link:link)
        guard pairing.endpoint.host == "127.0.0.1" else { throw Check.pairing }
        let auth = try await MacConnection.pair(pairing)
        let client = MacConnection(auth.endpoint)
        do {
            _ = try await MacConnection.pair(pairing)
            throw Check.duplicate
        } catch is CompanionError { print("One-time pairing verified") }
        func get<T: Decodable>(_ op:Operation, _ type:T.Type) async throws -> T {
            let response = try await client.perform(op,using:auth)
            return try JSONDecoder().decode(type,from:response)
        }
        let state = try await get(.state,AgentState.self)
        guard state.chats.count == 1, let chat = state.selected, state.chats[0].id == chat,
              state.defaultAgentAvailable == false, state.pendingApprovals.isEmpty else { throw Check.thread }
        let before = try await get(.conversation(chat),Conversation.self)
        guard !before.messages.isEmpty, !before.title.contains("Orca: you were just created.") else { throw Check.thread }
        do {
            _ = try await get(.conversation(UUID().uuidString),Conversation.self)
            throw Check.unexpectedAccess
        } catch is CompanionError { print("Other chats excluded") }
        let question = "只回答 13 加 5 的结果，只输出数字。"
        let operation = Operation.message(MessageRequest(chat:chat,text:question,requestID:UUID()))
        let first = try await get(operation,Receipt.self)
        let repeatSend = try await get(operation,Receipt.self)
        guard first.ok, repeatSend.ok, first.chat==chat, repeatSend.chat==chat else {throw Check.duplicate}
        for _ in 0..<180 {
            try await Task.sleep(nanoseconds:500_000_000)
            let live = try await get(.state,AgentState.self)
            if !live.isRunning(chat) {
                let after = try await get(.conversation(chat),Conversation.self)
                guard after.messages.count == before.messages.count+2,
                      after.messages.dropLast().last?.text.hasSuffix(question)==true, after.messages.last?.text.contains("18")==true else {throw Check.thread}
                print("Model round trip and retry deduplication verified")
                if CommandLine.arguments.contains("--check-revocation") {
                    for _ in 0..<90 {
                        try await Task.sleep(nanoseconds:500_000_000)
                        do {_ = try await get(.state,AgentState.self)}
                        catch let error as CompanionError where error.reason == .revoked {
                            print("Revocation verified")
                            return
                        }
                    }
                    throw Check.timeout
                }
                return
            }
        }
        throw Check.timeout
    }
}
