import SwiftUI
import Darwin

enum CommandPolicyMode: String, Codable, CaseIterable, Identifiable {
    case smart, workspace, strict
    var id: Self { self }

    var label: String {
        switch self {
        case .smart: return "智能分级"
        case .workspace: return "开发免审"
        case .strict: return "严格逐条"
        }
    }

    var icon: String {
        switch self {
        case .smart: return "shield.lefthalf.filled"
        case .workspace: return "bolt.shield"
        case .strict: return "lock.shield"
        }
    }

    var detail: String {
        switch self {
        case .smart: return "只读检查和安全文档自动放行，常规命令可按目录记住。"
        case .workspace: return "在智能分级基础上，自动放行本目录的测试、构建和类型检查。"
        case .strict: return "逐次确认终端命令和带文件的打开请求，暂停使用已信任前缀。"
        }
    }
}

private struct RuleFile: Codable {
    var version = 1
    var workspaces = [String: [[String]]]()
}

struct CommandRules {
    let directory: URL
    enum Change {
        case add([String]), remove([String]), clear
    }

    static func display(_ prefix: [String]) -> String {
        prefix.map { token in
            let plain = !token.isEmpty && token.allSatisfy { $0.isLetter || $0.isNumber || "_./-+:".contains($0) }
            return plain ? token : String(reflecting: token)
        }.joined(separator: " ")
    }

    private static func key(_ workspace: String) -> String {
        let path = (workspace as NSString).expandingTildeInPath
        // Foundation can abbreviate /private/tmp to /tmp. Match Python Path.resolve().
        if let resolved = realpath(path, nil) {
            defer { free(resolved) }
            return String(cString: resolved)
        }
        let url = URL(fileURLWithPath: path).standardizedFileURL
        let parent = url.deletingLastPathComponent().path
        guard !parent.isEmpty, parent != url.path else { return url.path }
        return (key(parent) as NSString).appendingPathComponent(url.lastPathComponent)
    }

    private var target: URL { directory.appendingPathComponent("command_rules.json") }

    private static func valid(_ prefix: [String]) -> Bool {
        prefix.first?.isEmpty == false && prefix.allSatisfy { !$0.utf8.contains(0) }
    }

    private func read() throws -> RuleFile {
        let file: RuleFile
        do {
            file = try JSONDecoder().decode(RuleFile.self, from: Data(contentsOf: target))
        } catch CocoaError.fileReadNoSuchFile {
            return RuleFile()
        }
        guard file.version == 1, file.workspaces.values.allSatisfy({ $0.allSatisfy(Self.valid) })
        else { throw CocoaError(.fileReadCorruptFile) }
        return file
    }

    func entries(in workspace: String) throws -> [[String]] {
        try read().workspaces[Self.key(workspace)] ?? []
    }

    func change(_ change: Change, in workspace: String) throws {
        let lock = open(directory.appendingPathComponent("command_rules.lock").path, O_CREAT | O_RDWR, 0o600)
        guard lock >= 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
        defer { close(lock) }
        guard flock(lock, LOCK_EX) == 0 else { throw POSIXError(.EIO) }
        // Keep the same lock as the Python worker until the atomic replacement is visible.
        var file = try read()
        let key = Self.key(workspace)
        var rows = file.workspaces[key] ?? []
        switch change {
        case .add(let prefix):
            guard Self.valid(prefix) else { throw CocoaError(.fileWriteInvalidFileName) }
            guard !rows.contains(prefix) else { return }
            rows.append(prefix)
        case .remove(let prefix):
            guard rows.contains(prefix) else { return }
            rows.removeAll { $0 == prefix }
        case .clear:
            guard !rows.isEmpty else { return }
            rows.removeAll()
        }
        file.workspaces[key] = rows
        let data = try JSONEncoder().encode(file)
        var template = Array(directory.appendingPathComponent(".command-rules-XXXXXX").path.utf8CString)
        let fd = mkstemp(&template)
        guard fd >= 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
        let temporary = String(cString: template)
        defer { unlink(temporary) }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        try handle.write(contentsOf: data)
        try handle.close()
        guard rename(temporary, target.path) == 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
    }
}

struct CommandPolicyControls: View {
    @ObservedObject var store: Workspace
    var compact = false
    @State private var rows = [[String]]()

    private var selection: Binding<CommandPolicyMode> {
        Binding(get: { store.commandPolicy }, set: store.setCommandPolicy)
    }

    var body: some View {
        Group {
            if compact { menu } else { settings }
        }
        .onChange(of: store.chat.workspace, initial: true) { _, _ in refresh() }
        .onChange(of: store.commandRulesRevision) { _, _ in refresh() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in refresh() }
    }

    private func refresh() { rows = store.trustedPrefixes(for: store.chat.workspace) }

    private var menu: some View {
        Menu {
            Picker("终端指令安全策略", selection: selection) {
                ForEach(CommandPolicyMode.allCases) { mode in
                    Label(mode.label, systemImage: mode.icon).tag(mode)
                }
            }.pickerStyle(.inline)
            if !rows.isEmpty {
                Section("本目录已信任（\(rows.count)）") {
                    ForEach(rows, id: \.self) { prefix in
                        Button("移除 " + CommandRules.display(prefix)) {
                            store.removeTrustedPrefix(prefix, for: store.chat.workspace)
                        }
                    }
                    Button("清空本目录免审前缀") { store.clearTrustedPrefixes(for: store.chat.workspace) }
                }
            }
            if let error = store.commandRulesError { Text(error) }
        } label: {
            Label(store.commandPolicy.label, systemImage: store.commandPolicy.icon)
        }
        .menuStyle(.borderlessButton).menuIndicator(.visible)
        .font(.system(size: 12, weight: .medium)).foregroundStyle(Ink.text)
        .fixedSize().padding(.horizontal, 9).frame(height: 26).background(Ink.tint, in: Capsule())
        .accessibilityLabel("终端指令安全策略，" + store.commandPolicy.label)
        .help(store.commandPolicy.detail + " 切换从下一轮生效。")
    }

    private var settings: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("终端指令安全策略").font(.headline)
            Picker("终端指令安全策略", selection: selection) {
                ForEach(CommandPolicyMode.allCases) { Text($0.label).tag($0) }
            }.pickerStyle(.segmented).labelsHidden()
            Text(store.commandPolicy.detail + " 切换从下一轮生效。")
                .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal: false, vertical: true)
            DisclosureGroup("本目录已信任的前缀（\(rows.count)）") {
                VStack(alignment: .leading, spacing: 7) {
                    Text(verbatim: store.chat.workspace).font(.system(.caption, design: .monospaced))
                        .foregroundStyle(Ink.secondary).lineLimit(1).truncationMode(.middle).help(store.chat.workspace)
                    if !rows.isEmpty {
                        ScrollView {
                            VStack(spacing: 6) {
                                ForEach(rows, id: \.self) { prefix in
                                    let label = CommandRules.display(prefix)
                                    HStack {
                                        Text(verbatim: label).font(.system(.caption, design: .monospaced))
                                            .lineLimit(1).truncationMode(.middle).help(label)
                                        Spacer()
                                        Button("移除") { store.removeTrustedPrefix(prefix, for: store.chat.workspace) }
                                            .accessibilityLabel("移除 " + label)
                                    }
                                }
                            }
                        }.frame(maxHeight: 120)
                        Button("清空本目录免审前缀") { store.clearTrustedPrefixes(for: store.chat.workspace) }
                    }
                }.padding(.vertical, 4)
            }
            if let error = store.commandRulesError { Text(error).font(.caption).foregroundStyle(Ink.caution) }
        }
    }
}

struct RememberCommandButton: View {
    let store: Workspace
    let approval: Approval
    var compact = false
    var compactTitle = "始终允许"

    var body: some View {
        if let prefix = approval.prefixDisplay {
            Button(compact ? compactTitle : "本工作区始终允许 " + prefix) {
                store.decide(true, for: approval.id, rememberPrefix: true)
            }
            .lineLimit(1).truncationMode(.middle)
            .accessibilityLabel("本工作区始终允许 " + prefix)
            .help("在发起请求的工作目录记住前缀 " + prefix)
        }
    }
}
