import AppKit
import Combine
import Foundation

struct ProviderUsage: Identifiable, Sendable {
    let id: String
    let name: String
    let inputTokens: Int
    let outputTokens: Int
    let sessions: Int
    let partial: Bool
    let statusLabel: String
    fileprivate let quota: ReportedQuota?

    var hasUsage: Bool { sessions > 0 }
    var quotaLabel: String { quotaLabel(at: Date()) }
    func quotaLabel(at now: Date) -> String { quota?.label(at: now) ?? "额度未知" }

    // Keep the phone/watch payload independent of log formats and local identifiers.
    var json: [String: Any] {
        ["id": id, "name": name, "inputTokens": inputTokens, "outputTokens": outputTokens,
         "sessions": sessions, "hasUsage": hasUsage, "partial": partial,
         "statusLabel": statusLabel, "quotaLabel": quotaLabel]
    }
}

@MainActor final class ProviderUsageStore: ObservableObject {
    @Published private(set) var enabled = false
    @Published private(set) var isRefreshing = false
    @Published private(set) var results: [ProviderUsage] = []
    @Published private(set) var updatedAt: Date?

    private let home: URL?
    private let refreshInterval: Duration
    private var reader: ProviderUsageReader?
    private var scan: Task<Void, Never>?
    private var expiry: Task<Void, Never>?
    private var polling: Task<Void, Never>?

    init(home: URL? = nil, refreshInterval: Duration = .seconds(60)) {
        self.home = home
        self.refreshInterval = refreshInterval
    }

    var jsonSummary: [[String: Any]] {
        guard enabled, let updatedAt, Calendar.current.isDateInToday(updatedAt) else { return [] }
        return results.map(\.json)
    }

    func start() {
        guard !enabled else { return }
        reader = ProviderUsageReader(home: home)
        enabled = true
        refresh()
        polling = Task { [weak self, refreshInterval] in
            while !Task.isCancelled {
                do { try await Task.sleep(for: refreshInterval) }
                catch { return }
                guard let self, self.enabled else { return }
                self.refresh()
            }
        }
    }

    func refresh() {
        guard enabled, let reader, !isRefreshing else { return }
        isRefreshing = true
        scan = Task { [weak self] in
            let now = Date()
            let readings = await reader.read(now: now)
            guard !Task.isCancelled, let self else { return }
            self.updatedAt = now
            self.results = readings
            self.isRefreshing = false
            self.scheduleExpiry(now: now)
        }
    }

    func stop() {
        polling?.cancel()
        polling = nil
        scan?.cancel()
        expiry?.cancel()
        reader = nil
        enabled = false
        results = []
        updatedAt = nil
        isRefreshing = false
    }

    private func scheduleExpiry(now: Date) {
        expiry?.cancel()
        guard let midnight = Calendar.current.dateInterval(of: .day, for: now)?.end else { return }
        let changes = results.flatMap { $0.quota?.expirations ?? [] }
        expiry = Task { [weak self] in
            for change in Set(changes.filter { $0 > now && $0 < midnight } + [midnight]).sorted() {
                do { try await Task.sleep(for: .seconds(max(0, change.timeIntervalSinceNow))) }
                catch { return }
                guard let self, !Task.isCancelled else { return }
                if change == midnight {
                    self.updatedAt = nil
                    self.results = []
                } else {
                    self.objectWillChange.send()
                }
            }
        }
    }

    private var agentHUDURL: URL? {
        NSWorkspace.shared.urlForApplication(withBundleIdentifier: "app.agenthud.mac")
    }
    var agentHUDInstalled: Bool { agentHUDURL != nil }

    @discardableResult func openAgentHUD() -> Bool {
        guard let url = agentHUDURL else { return false }
        return NSWorkspace.shared.open(url)
    }
}

// Decode a fixed set of usage fields. Message bodies, tool results, credentials
// and account metadata are outside the model and never become application state.
private struct LogEntry: Decodable {
    let type: String
    let timestamp: String?
    let ordinal: Int?
    let payload: Payload?
    let sessionId: String?
    let requestId: String?
    let message: Message?

    struct Payload: Decodable {
        let type: String?
        let id: String?
        let timestamp: String?
        let forkedFromId: String?
        let parentThreadId: String?
        let subagentHistoryStartOrdinal: Int?
        let info: Info?
        let rateLimits: Limits?
    }
    struct Info: Decodable {
        let totalTokenUsage: Counters?
        let lastTokenUsage: Counters?
    }
    struct Message: Decodable {
        let id: String?
        let usage: Counters?
    }
    struct Limits: Decodable {
        let limitId: String?
        let primary: Window?
        let secondary: Window?
    }
    struct Window: Decodable {
        let usedPercent: Double
        let windowMinutes: Int?
        let resetsAt: Int?
    }
    struct Counters: Decodable {
        let inputTokens: Int
        let outputTokens: Int
        let cacheCreationInputTokens: Int?
        let cacheReadInputTokens: Int?

        func tokens(includingClaudeCache: Bool = false) -> Tokens? {
            let written = cacheCreationInputTokens ?? 0
            let read = cacheReadInputTokens ?? 0
            // Reject invalid counters before any addition, including across files.
            guard [inputTokens, outputTokens, written, read].allSatisfy({ (0...1_000_000_000_000).contains($0) }) else { return nil }
            return Tokens(input: inputTokens, output: outputTokens,
                          cacheWrite: includingClaudeCache ? written : 0, cacheRead: includingClaudeCache ? read : 0)
        }
    }
}

private struct ReportedQuota: Sendable {
    static let freshness: TimeInterval = 30 * 60
    let at: Date
    let windows: [LogEntry.Window]
    var expirations: [Date] {
        [at.addingTimeInterval(Self.freshness)] + windows.compactMap { $0.resetsAt.map { Date(timeIntervalSince1970: Double($0)) } }
    }

    func label(at now: Date) -> String? {
        guard (0..<Self.freshness).contains(now.timeIntervalSince(at)) else { return nil }
        let labels = windows.compactMap { window -> String? in
            guard let minutes = window.windowMinutes, (1...525_600).contains(minutes),
                  (0...10_000).contains(window.usedPercent), let seconds = window.resetsAt else { return nil }
            let reset = Date(timeIntervalSince1970: Double(seconds))
            guard reset > now, reset.timeIntervalSince(at) <= Double(minutes * 60 + 60) else { return nil }
            let duration: String
            if minutes.isMultiple(of: 1440) { duration = "\(minutes / 1440)天" }
            else if minutes.isMultiple(of: 60) { duration = "\(minutes / 60)小时" }
            else { duration = "\(minutes)分钟" }
            let formatter = DateFormatter()
            formatter.dateFormat = Calendar.current.isDate(reset, inSameDayAs: now) ? "HH:mm" : "M/d HH:mm"
            let percent = window.usedPercent.formatted(.number.precision(.fractionLength(0...1)))
            return "\(duration)已用 \(percent)% · \(formatter.string(from: reset)) 重置"
        }
        return labels.isEmpty ? nil : labels.joined(separator: " ｜ ")
    }
}

private struct Tokens {
    var input = 0
    var output = 0
    var cacheWrite = 0
    var cacheRead = 0
    var totalInput: Int { input + cacheWrite + cacheRead }
    var any: Bool { totalInput > 0 || output > 0 }

    mutating func add(_ value: Tokens) {
        input += value.input
        output += value.output
        cacheWrite += value.cacheWrite
        cacheRead += value.cacheRead
    }

    mutating func mergeMax(_ value: Tokens) {
        // Claude may report cache counters and final output on different
        // blocks of the same response. Merge each counter before summing.
        input = max(input, value.input)
        output = max(output, value.output)
        cacheWrite = max(cacheWrite, value.cacheWrite)
        cacheRead = max(cacheRead, value.cacheRead)
    }

    func since(_ previous: Tokens) -> Tokens {
        Tokens(input: max(0, input - previous.input), output: max(0, output - previous.output),
               cacheWrite: max(0, cacheWrite - previous.cacheWrite), cacheRead: max(0, cacheRead - previous.cacheRead))
    }
}

private struct ClaudeCall {
    let session: String
    var beforeToday = Tokens()
    var today = Tokens()

    mutating func merge(_ other: ClaudeCall) {
        beforeToday.mergeMax(other.beforeToday)
        today.mergeMax(other.today)
    }
}

private struct FileUsage {
    var session: String
    var partial = false
    var quota: ReportedQuota?
    var codex = Tokens()
    var calls: [String: ClaudeCall] = [:]
}

private struct CodexCursor {
    var previous: Tokens?
    var needsBaseline: Bool
    var lastOnlyAt: Date?
    var sessionStart: Date?
    var inheritedThrough: Int?
    var forked = false

    mutating func record(_ payload: LogEntry.Payload, ordinal: Int?, at: Date, today: Date, into file: inout FileUsage) {
        // Advance the baseline for pre-midnight and inherited records too. Codex
        // repeats the last response on rate-only events with an unchanged total.
        let inherited = ordinal.map { $0 <= (inheritedThrough ?? -1) } ?? false
        let sinceStart = sessionStart.map { at.timeIntervalSince($0) }
        let replay = forked && inheritedThrough == nil && (sinceStart ?? 2) < 2
        let owned = !inherited && !replay && (sinceStart ?? 0) >= 0
        if owned, let limits = payload.rateLimits, limits.limitId == nil || limits.limitId == "codex",
           at >= (file.quota?.at ?? .distantPast) {
            file.quota = ReportedQuota(at: at, windows: [limits.primary, limits.secondary].compactMap { $0 })
        }
        guard let info = payload.info else { return }
        let last = info.lastTokenUsage?.tokens()
        let delta: Tokens
        if let total = info.totalTokenUsage?.tokens() {
            if needsBaseline {
                // A tail read may start at a repeated lifetime total. Only
                // subsequent advances are reliably attributable to this day.
                delta = Tokens()
                needsBaseline = false
            } else if let previous, total.input >= previous.input, total.output >= previous.output {
                delta = total.since(previous)
            } else {
                delta = last ?? total
            }
            previous = total
        } else if info.totalTokenUsage == nil, let last {
            guard at != lastOnlyAt else { return }
            lastOnlyAt = at
            if previous == nil && !needsBaseline { previous = Tokens() }
            previous?.add(last)
            delta = last
        } else {
            file.partial = true
            return
        }
        if replay && delta.any && (sinceStart ?? 0) >= 0 { file.partial = true }
        if owned && at >= today { file.codex.add(delta) }
    }
}

// A reader lives only for one opt-in. All filesystem work stays on this actor.
actor ProviderUsageReader {
    private struct FileKey: Hashable {
        let url: URL
        let modified: Date
        let size: Int
    }

    private let home: URL?
    private let fileBudget: Int
    private let byteBudget: Int
    private var cache: [FileKey: FileUsage] = [:]
    private var cachedDay: Date?
    private let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }()
    private let fractional: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions.insert(.withFractionalSeconds)
        return formatter
    }()
    private let whole = ISO8601DateFormatter()

    init(home: URL? = nil, fileBudget: Int = 192, byteBudget: Int = 64 * 1024 * 1024) {
        self.home = home
        self.fileBudget = fileBudget
        self.byteBudget = byteBudget
    }

    func read(now: Date) -> [ProviderUsage] {
        guard !Task.isCancelled else { return [] }
        let today = Calendar.current.startOfDay(for: now)
        if cachedDay != today { cache.removeAll() }
        cachedDay = today
        var current: [FileKey: FileUsage] = [:]
        let readings = [true, false].map { codex in
            readProvider(codex: codex, today: today, now: now, current: &current)
        }
        cache = current
        return readings
    }

    private func readProvider(codex: Bool, today: Date, now: Date, current: inout [FileKey: FileUsage]) -> ProviderUsage {
        let manager = FileManager.default
        let folder = (home ?? manager.homeDirectoryForCurrentUser).appendingPathComponent(codex ? ".codex" : ".claude")
        let root = folder.appendingPathComponent(codex ? "sessions" : "projects")
        let keys: [URLResourceKey] = [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey, .contentModificationDateKey]
        let resourceKeys = Set(keys)
        let cutoff = codex ? min(today, now.addingTimeInterval(-ReportedQuota.freshness)) : today
        var files: [FileKey] = []
        var partial = false
        var sessions = Set<String>()
        var total = Tokens()
        var quota: ReportedQuota?
        var calls: [String: ClaudeCall] = [:]
        var status = "今日暂无用量记录"
        func result() -> ProviderUsage {
            ProviderUsage(id: codex ? "codex" : "claude", name: codex ? "Codex" : "Claude Code",
                          inputTokens: total.totalInput, outputTokens: total.output, sessions: sessions.count,
                          partial: partial, statusLabel: status, quota: quota)
        }
        do {
            for url in [folder, root] {
                if try url.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink == true {
                    status = "未读取链接目录"
                    partial = true
                    return result()
                }
            }
        } catch {
            partial = (error as NSError).code != NSFileReadNoSuchFileError
            status = partial ? "本地记录不可读" : "未找到本地记录"
            return result()
        }
        guard let entries = manager.enumerator(at: root, includingPropertiesForKeys: keys,
            options: [.skipsHiddenFiles, .skipsPackageDescendants], errorHandler: { _, _ in partial = true; return true }) else {
            status = "本地记录不可读"
            partial = true
            return result()
        }
        // Sessions can continue in a directory named for an earlier day.
        for (index, entry) in entries.enumerated() {
            if Task.isCancelled { return result() }
            if index >= 24_000 { partial = true; break }
            guard let url = entry as? URL, url.pathExtension == "jsonl",
                  !codex || url.lastPathComponent.hasPrefix("rollout-") else { continue }
            guard let values = try? url.resourceValues(forKeys: resourceKeys) else { partial = true; continue }
            guard values.isRegularFile == true, values.isSymbolicLink != true,
                  let modified = values.contentModificationDate, modified >= cutoff,
                  let size = values.fileSize, size > 0 else { continue }
            files.append(FileKey(url: url, modified: modified, size: size))
        }
        var remaining = byteBudget
        for (index, key) in files.sorted(by: { $0.modified > $1.modified }).enumerated() {
            if Task.isCancelled { return result() }
            guard index < fileBudget, remaining > 0 else { partial = true; break }
            let bytes = min(key.size, remaining, 16 * 1024 * 1024)
            remaining -= bytes
            let file: FileUsage
            if let cached = cache[key], bytes == key.size {
                file = cached
            } else {
                do { file = try parse(key, bytes: bytes, codex: codex, today: today, now: now) }
                catch { partial = true; continue }
            }
            if !file.partial { current[key] = file }
            partial = partial || file.partial
            if let report = file.quota, report.at > (quota?.at ?? .distantPast) { quota = report }
            if file.codex.any && sessions.insert(file.session).inserted { total.add(file.codex) }
            calls.merge(file.calls) { first, other in
                var merged = first
                merged.merge(other)
                return merged
            }
        }
        for call in calls.values {
            let tokens = call.today.since(call.beforeToday)
            if tokens.any {
                total.add(tokens)
                sessions.insert(call.session)
            }
        }
        if partial { status = sessions.isEmpty ? "今日记录不完整" : "今日部分记录" }
        else if !sessions.isEmpty { status = "今日用量" }
        return result()
    }

    private func timestamp(_ value: String?) -> Date? {
        guard let value else { return nil }
        return fractional.date(from: value) ?? whole.date(from: value)
    }

    private func parse(_ key: FileKey, bytes: Int, codex: Bool, today: Date, now: Date) throws -> FileUsage {
        let descriptor = open(key.url.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
        guard descriptor >= 0 else { throw CocoaError(.fileReadUnknown) }
        let file = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        defer { try? file.close() }
        let offset = key.size - bytes
        try file.seek(toOffset: UInt64(offset))
        let data = try file.read(upToCount: bytes) ?? Data()
        var output = FileUsage(session: key.url.deletingPathExtension().lastPathComponent,
                               partial: offset > 0 || data.count != bytes)
        var cursor = CodexCursor(needsBaseline: offset > 0)
        let marker = Data((codex ? "\"token_count\"" : "\"usage\"").utf8)
        let meta = Data("\"session_meta\"".utf8)
        var start = data.startIndex
        while start < data.endIndex {
            try Task.checkCancellation()
            let end = data[start...].firstIndex(of: 10) ?? data.endIndex
            let line = data[start..<end]
            defer { start = end + 1 }
            if offset > 0 && start == data.startIndex { continue }
            if line.isEmpty { continue }
            guard line.range(of: marker) != nil || (codex && line.range(of: meta) != nil) else {
                if !line.contains(123) || !line.contains(125) { output.partial = true }
                continue
            }
            guard line.count <= 2 * 1024 * 1024, let entry = try? decoder.decode(LogEntry.self, from: line) else {
                output.partial = true
                continue
            }
            if codex, entry.type == "session_meta", let payload = entry.payload, cursor.sessionStart == nil {
                cursor.sessionStart = timestamp(payload.timestamp) ?? timestamp(entry.timestamp)
                cursor.inheritedThrough = payload.subagentHistoryStartOrdinal
                cursor.forked = payload.forkedFromId != nil || payload.parentThreadId != nil
                if let id = payload.id, !id.isEmpty { output.session = id }
                continue
            }
            if codex {
                guard entry.type == "event_msg", let payload = entry.payload, payload.type == "token_count" else { continue }
                guard let at = timestamp(entry.timestamp), at <= now else { output.partial = true; continue }
                cursor.record(payload, ordinal: entry.ordinal, at: at, today: today, into: &output)
            } else {
                guard entry.type == "assistant", let message = entry.message, let usage = message.usage else { continue }
                guard let at = timestamp(entry.timestamp), at <= now, let tokens = usage.tokens(includingClaudeCache: true),
                      let id = message.id ?? entry.requestId, !id.isEmpty, id.utf8.count <= 512 else {
                    output.partial = true
                    continue
                }
                let session = entry.sessionId ?? output.session
                var call = output.calls[id] ?? ClaudeCall(session: session)
                if at < today { call.beforeToday.mergeMax(tokens) }
                else { call.today.mergeMax(tokens) }
                output.calls[id] = call
            }
        }
        return output
    }
}
