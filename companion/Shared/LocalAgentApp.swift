import SwiftUI

#if os(iOS)
@MainActor
private final class PhoneDelegate: NSObject, UIApplicationDelegate {
    // Watch messages can wake iOS without presenting a window.
    let store = AgentStore()
}
#endif

@main
struct LocalAgentApp: App {
    #if os(iOS)
    @UIApplicationDelegateAdaptor(PhoneDelegate.self) private var phone
    private var store: AgentStore { phone.store }
    #else
    @StateObject private var store = AgentStore()
    #endif

    var body: some Scene {
        WindowGroup {
            HomeView()
                .environmentObject(store)
                .tint(CompanionInk.accent)
                #if os(iOS)
                .preferredColorScheme(.dark)
                #endif
        }
    }
}

private struct RefreshKey: Hashable {
    let active: Bool
    let identity: Data?
    let chat: String?
}

private enum Panel: Identifiable {
    case pairing
    case compose
    case review(AgentState.Approval)

    var id: String {
        switch self {
        case .pairing: "pair"
        case .compose: "compose"
        case .review(let approval): approval.id
        }
    }
}

enum CompanionInk {
    static let page = Color(.sRGB, white: 20 / 255, opacity: 1)
    static let received = Color(.sRGB, white: 33 / 255, opacity: 1)
    static let sent = Color(.sRGB, white: 58 / 255, opacity: 1)
    static let accent = Color(.sRGB, white: 216 / 255, opacity: 1)
}

struct Paper: ViewModifier {
    func body(content: Content) -> some View {
        #if os(iOS)
        content
            .scrollContentBackground(.hidden)
            .background(CompanionInk.page)
        #else
        content
        #endif
    }
}

struct HomeView: View {
    @EnvironmentObject private var store: AgentStore
    @Environment(\.scenePhase) private var phase
    @State private var path: [String] = []
    @State private var panel: Panel?
    @State private var link = ""

    private var key: RefreshKey {
        RefreshKey(active: phase == .active, identity: store.pairing?.identity, chat: path.last)
    }

    var body: some View {
        NavigationStack(path: $path) {
            Group {
                if store.pairing == nil {
                    #if os(iOS)
                    PairView(link: $link)
                    #else
                    WatchPairView()
                    #endif
                } else {
                    dashboard
                }
            }
            .navigationDestination(for: String.self) { id in
                ConversationView(id: id) { panel = .review($0) }
                    .id(id)
            }
        }
        .sheet(item: $panel) { selected in
            NavigationStack {
                switch selected {
                case .pairing:
                    #if os(iOS)
                    PairView(link: $link)
                    #else
                    WatchPairView()
                    #endif
                case .compose:
                    NewChatView { chat in
                        panel = nil
                        path = [chat]
                    }
                case .review(let request):
                    ReviewView(reviewed: request)
                }
            }
        }
        .onChange(of: store.pairing) {
            panel = nil
            path.removeAll()
            link = ""
        }
        #if os(iOS)
        .onOpenURL { url in
            guard url.scheme == "localagent", !store.busy else { return }
            link = url.absoluteString
            if store.pairing != nil { panel = .pairing }
        }
        #endif
        .task(id: key) {
            guard key.active else { return }
            #if os(watchOS)
            store.sync()
            #endif
            guard store.pairing != nil else { return }
            let chat = path.last
            while !Task.isCancelled {
                await store.refresh(chat: chat)
                #if os(watchOS)
                let seconds = store.state?.running == nil ? 7 : 4
                #else
                let seconds = store.state?.running == nil ? 3 : 2
                #endif
                do { try await Task.sleep(for: .seconds(seconds)) } catch { return }
            }
        }
    }

    private var dashboard: some View {
        List {
            if let issue = store.issue {
                RetryRow(message: issue) { await store.refresh(chat: nil) }
            }
            if let snapshot = store.state {
                #if os(iOS)
                Section {
                    ModelRow(state: snapshot) { panel = .pairing }
                        .listRowBackground(Color.clear)
                }
                #endif
                ForEach(store.approvals) { request in
                    Button { panel = .review(request) } label: {
                        ReviewLabel(approval: request)
                    }
                    .accessibilityIdentifier("review")
                }
                #if os(watchOS)
                Button { panel = .compose } label: {
                    Label("新建私聊", systemImage: "square.and.pencil")
                }
                .disabled(!store.ready)
                #endif
                let active = snapshot.chats.filter { $0.id == snapshot.running || $0.isRunning }
                let idle = snapshot.chats.filter { $0.id != snapshot.running && !$0.isRunning }
                let selected = idle.filter { $0.id == snapshot.selected }
                let recent = idle.filter { $0.id != snapshot.selected }
                if !active.isEmpty { chatSection("当前任务", active) }
                if !selected.isEmpty { chatSection("Mac 当前会话", selected) }
                if !recent.isEmpty { chatSection("最近会话", recent) }
                if snapshot.chats.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("暂无会话").font(.headline)
                        Text("新建私聊，把任务发到 Mac。").font(.subheadline).foregroundStyle(.secondary)
                    }
                    .listRowBackground(Color.clear)
                }
                #if os(watchOS)
                Text(snapshot.connected ? snapshot.model : "模型离线")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                NavigationLink("今日用量") { WatchUsageView(state: snapshot) }
                #else
                UsageSection(state: snapshot)
                #endif
            } else if store.issue == nil {
                ProgressView("正在连接 Mac…")
                    .listRowBackground(Color.clear)
            }
            #if os(watchOS)
            Button("刷新") { Task { await store.refresh(chat: nil) } }
            Button("配对信息") { panel = .pairing }
            #endif
        }
        .modifier(Paper())
        .navigationTitle("本地助手")
        #if os(iOS)
        .listStyle(.insetGrouped)
        .refreshable { await store.refresh(chat: nil) }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("连接设置", systemImage: "laptopcomputer") { panel = .pairing }
                    .accessibilityIdentifier("settings")
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button("新建私聊", systemImage: "square.and.pencil") { panel = .compose }
                    .disabled(!store.ready)
                    .accessibilityIdentifier("compose")
            }
        }
        #endif
    }

    private func chatSection(_ title: String, _ chats: [AgentState.Chat]) -> some View {
        Section(title) {
            ForEach(chats) { chat in
                NavigationLink(value: chat.id) {
                    ChatRow(chat: chat)
                }
                .accessibilityIdentifier("chat-\(chat.id)")
            }
        }
    }
}

struct ChatRow: View {
    let chat: AgentState.Chat
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            #if os(iOS)
            let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) :
                AnyLayout(HStackLayout(alignment: .firstTextBaseline))
            layout {
                Text(chat.title).font(.headline).lineLimit(size.isAccessibilitySize ? nil : 2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text(chat.status).font(.caption).foregroundStyle(.secondary).layoutPriority(1)
            }
            #else
            Text(chat.title).font(.headline).lineLimit(2)
            Text(chat.status).font(.caption2).foregroundStyle(.secondary)
            #endif
            if !chat.summary.isEmpty {
                Text(chat.summary).font(.subheadline).lineLimit(2).foregroundStyle(.secondary)
            }
            #if os(iOS)
            let details = [chat.kind, chat.speaker, chat.project.isEmpty ? nil : (chat.project as NSString).lastPathComponent]
                .compactMap { $0 }.filter { !$0.isEmpty }
            Text(details.joined(separator: " · ")).font(.caption)
                .lineLimit(1).foregroundStyle(.secondary)
            #endif
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

struct RetryRow: View {
    let message: String
    let action: () async -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(message).font(.callout)
            Button("重试") { Task { await action() } }
                .buttonStyle(.bordered)
        }
    }
}

struct ReviewLabel: View {
    let approval: AgentState.Approval
    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 5) {
                Label("查看待审批操作", systemImage: "hand.raised")
                    .font(.headline)
                Text(approval.speaker + " · " + approval.question)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
        .multilineTextAlignment(.leading)
    }
}
