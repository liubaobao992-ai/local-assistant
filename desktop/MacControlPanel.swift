import SwiftUI
import AppKit

struct MacControlPanel: View {
    @ObservedObject var store: Workspace
    var embedded: Bool = true
    @State private var trusted = MacControl.authorized
    @State private var testing = false
    @State private var result = ""
    @State private var verifiedFile: URL?
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Label("电脑控制", systemImage: "desktopcomputer").font(.title2.bold()).foregroundStyle(Ink.text)
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 6) {
                    Label(trusted ? "辅助功能已允许" : "辅助功能待授权",
                          systemImage: trusted ? "checkmark.circle.fill" : "lock")
                        .font(.headline).accessibilityLabel(trusted ? "辅助功能已允许" : "辅助功能待授权")
                    Text(trusted ? "Agent 可以查看指定应用的控件、输入文字和操作菜单。" : "在系统设置中，打开「本地助手」旁的开关。")
                        .font(.callout).foregroundStyle(Ink.secondary)
                }
                Spacer(minLength: 10)
                Button("打开系统设置…", action: openMacAccessibilitySettings)
            }
            HStack(spacing: 14) {
                Button("刷新状态") { trusted = MacControl.authorized }.buttonStyle(.link)
                Button("在 Finder 中显示本地助手") { NSWorkspace.shared.activateFileViewerSelecting([Bundle.main.bundleURL]) }
                    .buttonStyle(.link)
            }
            ShortcutPanel(service:store.handoff)
            ForEach(store.runningChats) { chat in
                if let run = store.runs[chat.id], run.arenaSession == nil {
                    let grants = run.macReadGrants.union(run.macEditGrants)
                    HStack {
                        Text(chat.title).lineLimit(1)
                        Spacer()
                        Button(run.live.isPaused ? "继续" : "暂停并收回授权") { store.pauseWork(!run.live.isPaused, chatID:chat.id) }
                        Button("停止") { store.stop(chatID:chat.id) }
                    }
                    ForEach(Array(grants),id:\.self) { grant in
                        HStack {
                            Text(grant.app).font(.caption).lineLimit(1)
                            Text(run.macEditGrants.contains(grant) ? "编辑" : "读取").font(.caption)
                            Spacer()
                            Button("撤销本轮授权") { store.revokeControl(grant,chatID:chat.id) }.buttonStyle(.link)
                        }
                    }
                }
            }
            Divider()
            if let group = store.chat.group {
                Toggle("允许「" + group.title + "」的执行成员使用工作区工具",
                       isOn: Binding(get: { store.chat.group?.workspaceTools == true }, set: { on in
                           if (store.chat.group?.workspaceTools == true) != on { store.toggleGroupTools() }
                       })).disabled(store.busyHere)
            }
            VStack(alignment: .leading, spacing: 5) {
                Text("实测文本编辑").font(.headline)
                Text("创建一份临时文稿，输入测试文字，保存后重新读取文件核对。")
                    .font(.callout).foregroundStyle(Ink.secondary)
            }
            HStack {
                Button(testing ? "正在验证…" : "运行实测") { Task { await testDocument() } }
                    .buttonStyle(.borderedProminent).disabled(!trusted || testing)
                if testing { ProgressView().controlSize(.small) }
                if let verifiedFile {
                    Button("查看测试文稿") { NSWorkspace.shared.activateFileViewerSelecting([verifiedFile]) }.buttonStyle(.link)
                }
            }
            if !result.isEmpty { Text(result).font(.callout).foregroundStyle(Ink.text).textSelection(.enabled) }
        }
        .padding(22).frame(maxWidth: embedded ? .infinity : 460, alignment: .leading).background(Ink.page).foregroundStyle(Ink.text)
        .onAppear { trusted = MacControl.authorized }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in trusted = MacControl.authorized }
    }

    @MainActor private func testDocument() async {
        guard !testing else { return }
        trusted = MacControl.authorized
        guard trusted else { result = MacControl.permissionError; return }
        testing = true; result = ""; verifiedFile = nil
        defer { testing = false; trusted = MacControl.authorized }
        do {
            let file = try await MacDocumentCheck.perform()
            verifiedFile = file
            result = "验证通过。已在文本编辑输入文字、保存，并从文件读回相同内容。"
        } catch { result = error.localizedDescription }
    }
}

enum MacDocumentCheck {
    struct Failure: LocalizedError {
        let reason: String
        var errorDescription: String? { reason }
        init(_ text: String) { reason = text }
    }
    @MainActor static func perform() async throws -> URL {
        let app = "com.apple.TextEdit"
        guard MacControl.authorized else { throw Failure(MacControl.permissionError) }
        guard let editor = NSWorkspace.shared.urlForApplication(withBundleIdentifier: app) else { throw Failure("找不到文本编辑。") }
        let suffix = String(UUID().uuidString.prefix(8))
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("电脑控制测试-" + suffix + ".txt")
        let initial = "临时文稿 " + suffix, final = "本地助手已完成输入和保存 " + suffix
        try Data(initial.utf8).write(to: file, options: .withoutOverwriting)
        _ = try await NSWorkspace.shared.open([file], withApplicationAt: editor, configuration: NSWorkspace.OpenConfiguration())
        func call(_ request: MacUIRequest) async throws -> [String: Any] {
            let output: [String: Any] = await withCheckedContinuation { continuation in
                MacControl.queue.async { continuation.resume(returning: MacControl.response(request)) }
            }
            if let error = output["error"] as? String { throw Failure(error) }
            return output
        }
        func observe(_ expected: String) async throws -> (String,String) {
            for _ in 0..<22 {
                let view: [String: Any] = await withCheckedContinuation { continuation in
                    MacControl.queue.async {
                        continuation.resume(returning: MacControl.response(MacUIRequest(app: app, action: "inspect", expectedTitle: suffix)))
                    }
                }
                if let error = view["error"] as? String, view["code"] as? String != "stale_window" { throw Failure(error) }
                if (view["window"] as? String)?.contains(suffix) == true,
                   let windowID = view["windowID"] as? String, let rows = view["elements"] as? [[String:Any]],
                   let area = rows.first(where: { $0["role"] as? String == kAXTextAreaRole && $0["value"] as? String == expected }),
                   let id = area["id"] as? String { return (windowID,id) }
                try await Task.sleep(nanoseconds: 120_000_000)
            }
            throw Failure("未找到刚创建的测试文稿，请将该文稿置于文本编辑最前方后重试。")
        }
        let (window, field) = try await observe(initial)
        _ = try await call(MacUIRequest(app: app, action: "set_text", element: field, text: final, windowID: window))
        let (verified, _) = try await observe(final)
        _ = try await call(MacUIRequest(app: app, action: "key", key: "cmd+s", windowID: verified))
        for _ in 0..<30 {
            if let saved = try? String(contentsOf: file, encoding: .utf8),
               saved.trimmingCharacters(in: .newlines) == final { return file }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        throw Failure("窗口中的文字已修改，文件保存结果尚未核实。")
    }
}
