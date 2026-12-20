// From the repository root, compile this file with desktop/ProviderUsage.swift using swiftc -parse-as-library.
import Foundation

@main struct ProviderUsageTests {
    typealias Row = [String: Any]

    static func stamp(_ date: Date) -> String {
        date.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
    }

    static func token(_ date: Date, _ total: [Int]?, _ last: [Int]? = nil, ordinal: Int? = nil, limits: Row? = nil) -> Row {
        func counts(_ pair: [Int]) -> Row {
            ["input_tokens": pair[0], "output_tokens": pair[1], "cached_input_tokens": pair[0] / 2,
             "reasoning_output_tokens": pair[1] / 2, "total_tokens": pair[0] + pair[1]]
        }
        var info: Row = [:]
        if let total { info["total_token_usage"] = counts(total) }
        if let last { info["last_token_usage"] = counts(last) }
        var payload: Row = ["type": "token_count"]
        if !info.isEmpty { payload["info"] = info }
        if let limits { payload["rate_limits"] = limits }
        var event: Row = ["type": "event_msg", "timestamp": stamp(date), "payload": payload]
        if let ordinal { event["ordinal"] = ordinal }
        return event
    }

    static func assistant(_ date: Date, _ session: String, _ id: String, _ input: Int, _ output: Int, cache: [Int] = [0, 0]) -> Row {
        let usage: Row = ["input_tokens": input, "output_tokens": output,
                          "cache_creation_input_tokens": cache[0], "cache_read_input_tokens": cache[1]]
        let message: Row = ["id": id, "content": "private-text", "usage": usage]
        return ["type": "assistant", "timestamp": stamp(date), "sessionId": session, "message": message,
                "requestId": "request-" + id, "cwd": "/Users/private-user/private-project"]
    }

    static func write(_ url: URL, _ rows: [Row], modified: Date, extra: String = "") throws {
        let manager = FileManager.default
        try manager.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        var data = Data()
        for row in rows {
            data.append(try JSONSerialization.data(withJSONObject: row))
            data.append(10)
        }
        data.append(Data(extra.utf8))
        try data.write(to: url, options: .atomic)
        try manager.setAttributes([.modificationDate: modified], ofItemAtPath: url.path)
    }

    @MainActor static func main() async throws {
        let manager = FileManager.default
        let home = manager.temporaryDirectory.appendingPathComponent("local-agent-usage-" + UUID().uuidString)
        try manager.createDirectory(at: home, withIntermediateDirectories: true)
        defer { try? manager.removeItem(at: home) }
        let now = Date()
        let day = Calendar.current.startOfDay(for: now)
        let noon = day.addingTimeInterval(12 * 3600)
        func at(_ seconds: Double) -> Date { day.addingTimeInterval(seconds) }
        let codex = home.appendingPathComponent(".codex/sessions/2020/01/01")
        let claude = home.appendingPathComponent(".claude/projects/private-project")
        let reader = ProviderUsageReader(home: home)
        let missing = await reader.read(now: noon)
        precondition(missing.count == 2 && missing.allSatisfy { !$0.hasUsage && !$0.partial && $0.quotaLabel == "额度未知" })

        let earlier = codex.appendingPathComponent("rollout-old.jsonl")
        try write(earlier, [
            token(at(-30), [100, 10], [100, 10]),
            token(at(1), [100, 10], [100, 10]),
            token(at(2), [150, 17], [50, 7]),
            token(at(3), [150, 17], [50, 7]),
            token(at(4), [210, 26], [60, 9])
        ], modified: noon)
        try write(codex.appendingPathComponent("rollout-reset.jsonl"), [
            token(at(10), [500, 50], [20, 4]),
            token(at(11), [12, 3], [12, 3]),
            token(at(12), [12, 3], [12, 3])
        ], modified: noon)
        try write(codex.appendingPathComponent("rollout-turns.jsonl"), [
            token(at(15), nil, [7, 1]), token(at(15), nil, [7, 1]), token(at(16), nil, [7, 1])
        ], modified: noon)
        let metadata: Row = ["id": "child", "parent_thread_id": "parent", "subagent_history_start_ordinal": 3]
        try write(codex.appendingPathComponent("rollout-fork.jsonl"), [
            ["type": "session_meta", "timestamp": stamp(at(1)), "payload": metadata],
            token(at(2), [500, 100], ordinal: 2), token(at(20), [530, 125], ordinal: 4)
        ], modified: noon)
        try write(codex.appendingPathComponent("rollout-older.jsonl"), [token(at(-120), [900, 901])], modified: at(-100))
        let final = assistant(at(13), "private-session", "private-message", 10, 19, cache: [3, 5])
        try write(claude.appendingPathComponent("session.jsonl"), [
            assistant(at(-4), "private-session", "old", 80, 6),
            assistant(at(2), "private-session", "old", 80, 18),
            assistant(at(10), "private-session", "private-message", 10, 2, cache: [3, 5]),
            final,
            assistant(at(14), "private-session", "streamed", 0, 1, cache: [8, 12]),
            assistant(at(15), "private-session", "streamed", 4, 6),
            ["type": "user", "message": ["usage": ["input_tokens": 800, "output_tokens": 300]]]
        ], modified: noon)
        try write(claude.appendingPathComponent("subagents/agent-copy.jsonl"), [
            final, assistant(at(15), "child-session", "other", 4, 3)
        ], modified: noon)
        let snapshot = await reader.read(now: noon)
        let c = snapshot[0], a = snapshot[1]
        precondition(c.id == "codex" && c.inputTokens == 186 && c.outputTokens == 50 && c.sessions == 4 && !c.partial, "\(c.json)")
        precondition(a.id == "claude" && a.inputTokens == 46 && a.outputTokens == 40 && a.sessions == 2 && !a.partial, "\(a.json)")
        let json = try JSONSerialization.data(withJSONObject: snapshot.map(\.json))
        let text = String(decoding: json, as: UTF8.self)
        precondition(!text.contains("private-") && !text.contains("child") && !text.contains("/Users/"))
        let cached = await reader.read(now: noon)
        precondition(cached[0].inputTokens == c.inputTokens && cached[1].outputTokens == a.outputTokens)
        try write(earlier, [token(at(24), [20, 4])], modified: noon, extra: "invalid\n{\"type\":\"token_count\"\n")
        let changed = await reader.read(now: noon)
        precondition(changed[0].partial && changed[0].inputTokens == 96 && changed[0].outputTokens == 38)
        let limited = await ProviderUsageReader(home: home, fileBudget: 1, byteBudget: 128).read(now: noon)
        precondition(limited.allSatisfy(\.partial))
        let nextDay = await reader.read(now: at(36 * 3600))
        precondition(nextDay.allSatisfy { !$0.hasUsage && !$0.partial })

        let tailHome = home.appendingPathComponent("tail")
        let tailURL = tailHome.appendingPathComponent(".codex/sessions/rollout-large.jsonl")
        try write(tailURL, [
            ["type": "response_item", "payload": ["text": String(repeating: "x", count: 4096)]],
            token(at(30), [5000, 600]), token(at(31), [5000, 600]), token(at(32), [5020, 603])
        ], modified: noon)
        let tail = await ProviderUsageReader(home: tailHome, byteBudget: 1024).read(now: noon)[0]
        precondition(tail.partial && tail.sessions == 1 && tail.inputTokens == 20 && tail.outputTokens == 3)
        let link = tailHome.appendingPathComponent(".claude/projects/link.jsonl")
        try manager.createDirectory(at: link.deletingLastPathComponent(), withIntermediateDirectories: true)
        try manager.createSymbolicLink(at: link, withDestinationURL: claude.appendingPathComponent("session.jsonl"))
        let linked = await ProviderUsageReader(home: tailHome).read(now: noon)[1]
        precondition(!linked.hasUsage)

        let safeHome = home.appendingPathComponent("quota-only")
        let quotaFile = safeHome.appendingPathComponent(".codex/sessions/rollout-rate.jsonl")
        let quotaReader = ProviderUsageReader(home: safeHome)
        func window(_ minutes: Int, _ percent: Double, _ offset: Double) -> Row {
            ["window_minutes": minutes, "used_percent": percent, "resets_at": Int(now.addingTimeInterval(offset).timeIntervalSince1970)]
        }
        let limits: Row = ["primary": window(300, 42.4, 600), "secondary": window(10_080, 77, 86_400),
                           "limit_id": "codex", "account": "private-account"]
        let recent: Row = ["primary": ["window_minutes": 300, "used_percent": 9, "resets_at": Int(at(300).timeIntervalSince1970)]]
        try write(quotaFile, [token(at(-120), [400, 500], limits: recent)], modified: at(-120))
        let midnight = await quotaReader.read(now: at(120))[0]
        precondition(!midnight.hasUsage && midnight.quotaLabel(at: at(120)).contains("9%"))
        precondition(midnight.quotaLabel(at: at(310)) == "额度未知")
        let latest = max(day, now.addingTimeInterval(-5))
        try write(quotaFile, [token(latest, nil, limits: limits)], modified: now)
        let rateOnly = await quotaReader.read(now: now)[0]
        precondition(!rateOnly.hasUsage && rateOnly.quotaLabel.contains("42") && rateOnly.quotaLabel.contains("7天"))
        try write(quotaFile, [token(latest, nil, limits: ["primary": window(300, 99, -1)])], modified: now)
        let expired = await quotaReader.read(now: now)[0]
        precondition(expired.quotaLabel == "额度未知")
        try write(quotaFile, [token(now.addingTimeInterval(-3600), nil, limits: limits)], modified: now)
        let stale = await quotaReader.read(now: now)[0]
        precondition(stale.quotaLabel == "额度未知")
        try write(quotaFile, [token(latest, [11, 22], limits: limits)], modified: now)
        let store = ProviderUsageStore(home: safeHome, refreshInterval: .milliseconds(100))
        store.refresh()
        precondition(!store.enabled && !store.isRefreshing && store.results.isEmpty && store.jsonSummary.isEmpty)
        store.start()
        store.stop()
        await Task.yield()
        precondition(store.results.isEmpty && store.updatedAt == nil)
        store.start()
        while store.isRefreshing { try await Task.sleep(for: .milliseconds(5)) }
        precondition(store.jsonSummary.count == 2 && store.results[0].inputTokens == 11)
        let payload = try JSONSerialization.data(withJSONObject: store.jsonSummary)
        precondition(!String(decoding: payload, as: UTF8.self).contains("private-"))
        try write(quotaFile, [token(latest, [112, 22], limits: limits)], modified: Date())
        for _ in 0..<60 {
            if store.results.first?.inputTokens == 112 { break }
            try await Task.sleep(for: .milliseconds(20))
        }
        precondition(store.results.first?.inputTokens == 112)
        store.stop()
        try await Task.sleep(for: .milliseconds(180))
        precondition(!store.enabled && store.jsonSummary.isEmpty && store.results.isEmpty && store.updatedAt == nil)
        print("Provider usage fixture checks passed")
    }
}
