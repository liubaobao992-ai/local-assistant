import Foundation

@main
struct TransportChecks {
    static func main() throws {
        let denied = [CompanionError.revoked, .pairingMismatch, .badResponse, .outdated]
        for original in denied {
            let wire = try PropertyListEncoder().encode(original)
            let error = try PropertyListDecoder().decode(CompanionError.self, from: wire)
            precondition(!Operation.state.canRetryDirectly(after: error))
            precondition(!Operation.conversation("test").canRetryDirectly(after: error))
        }
        precondition(CompanionError.revoked.invalidatesPairing)
        precondition(CompanionError.pairingMismatch.invalidatesPairing)
        precondition(!CompanionError.unavailable.invalidatesPairing)
        precondition(Operation.state.canRetryDirectly(after: CompanionError.watchUnavailable))
        let decision = Operation.decision(id: "a", chat: "b", allow: false)
        precondition(!decision.canRetryDirectly(after: CompanionError.watchUnavailable))
        let notSent = try PropertyListDecoder().decode(
            CompanionError.self, from: PropertyListEncoder().encode(CompanionError.watchNotSent))
        precondition(decision.canRetryDirectly(after: notSent))
        precondition(Operation.state.canRetryDirectly(after: notSent))
        precondition(!notSent.invalidatesPairing)
        let rememberReq = try Operation.decision(id: "a", chat: "b", allow: true, rememberPrefix: true).request()
        let rememberFields = try JSONSerialization.jsonObject(with: rememberReq.body!) as? [String: Any]
        precondition(rememberFields?["rememberPrefix"] as? Bool == true)
        let plainReq = try Operation.decision(id: "a", chat: "b", allow: true).request()
        let plainFields = try JSONSerialization.jsonObject(with: plainReq.body!) as? [String: Any]
        precondition(plainFields?["rememberPrefix"] == nil)
        let focusID = UUID().uuidString
        let focus = Operation.focus(focusID)
        let focusRequest = try focus.request()
        precondition(focusRequest.path == "/v1/focus")
        let selected = try JSONDecoder().decode([String: String].self, from: focusRequest.body!)
        precondition(selected == ["chat": focusID] && !focus.isReadOnly)
        precondition((try? Operation.focus("not-an-id").request()) == nil)
        let request = MessageRequest(chat: nil, text: "new", requestID: UUID())
        precondition(!Operation.message(request).canRetryDirectly(after: CompanionError.unavailable))
        let body = try JSONEncoder().encode(request)
        let fields = try JSONSerialization.jsonObject(with: body) as? [String: Any]
        precondition(fields?["chat"] == nil)
        precondition(fields?["recipient"] == nil)
        precondition(fields?["newSession"] == nil)
        let dm = MessageRequest(chat: nil, text: "确认", requestID: UUID(), recipient: "group/member")
        let memberBody = try JSONDecoder().decode(MessageRequest.self, from: Operation.message(dm).request().1!)
        precondition(memberBody == dm)
        let fresh = MessageRequest(chat: nil, text: "并行", requestID: UUID(), recipient: "agent/member", newSession: true)
        let wire = try PropertyListEncoder().encode(Operation.message(fresh))
        let relayed = try PropertyListDecoder().decode(Operation.self, from: wire).request()
        let freshFields = try JSONSerialization.jsonObject(with: relayed.body!) as! [String: Any]
        precondition(relayed.path == "/v1/message" && freshFields["chat"] == nil)
        precondition(freshFields["newSession"] as? Bool == true && freshFields["recipient"] as? String == fresh.recipient)
        precondition(freshFields["requestID"] as? String == fresh.requestID.uuidString)
        let snapshot = """
        {"model":"test","connected":true,"running":"A","chats":[
          {"id":"B","title":"B","kind":"私聊","project":"","summary":"","state":"waiting","turn":"t"},
          {"id":"C","title":"C","kind":"私聊","project":"","summary":"","state":"idle"}],
         "usage":{"input":0,"output":0,"calls":0},"approval":{"id":"p","chat":"B","speaker":"B","command":"cmd","question":"q"}}
        """
        let state = try JSONDecoder().decode(AgentState.self, from: Data(snapshot.utf8))
        precondition(state.isRunning("A") && state.isRunning("B") && !state.isRunning("C") && !state.isRunning(nil))
        precondition(state.pendingApprovals.first?.chat == "B")
        print("Companion message encoding, Watch relay, per-chat activity and legacy transport checks passed")
        let pin = String(repeating: "a", count: 64)
        let link = "localagent://pair?host=127.0.0.1&port=8388&pin=\(pin)&code=example"
        let pairing = try Pairing(link: link)
        let target = try pairing.endpoint.url(path: "/v1/state")
        precondition(target.absoluteString == "https://127.0.0.1:8388/v1/state")
        for invalid in [link + "&host=example.com", link + "#suffix",
                        link.replacingOccurrences(of: "127.0.0.1", with: "a@evil"),
                        link.replacingOccurrences(of: pin, with: "1234")] {
            precondition((try? Pairing(link: invalid)) == nil)
        }
    }
}
