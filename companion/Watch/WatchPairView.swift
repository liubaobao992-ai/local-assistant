import SwiftUI

struct WatchPairView: View {
    @EnvironmentObject private var store: AgentStore

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                if let credentials = store.pairing {
                    Label(credentials.endpoint.host, systemImage: "laptopcomputer")
                        .font(.headline)
                } else {
                    Text("在 iPhone 上打开本地助手，连接你的 Mac。")
                }
                if let issue = store.syncIssue {
                    Text(issue).font(.footnote).foregroundStyle(.secondary)
                }
                if let status = store.syncStatus { Text(status).font(.footnote).foregroundStyle(.secondary) }
                Button("从 iPhone 同步") { store.sync(manual: true) }
            }
            .padding(.horizontal, 4)
        }
        .navigationTitle("配对")
    }
}

struct WatchUsageView: View {
    let state: AgentState

    var body: some View {
        List {
            Section("本地模型") {
                if state.usage.measurable ?? (state.usage.calls > 0) {
                    Text("输入 \(state.usage.input)\n输出 \(state.usage.output)")
                    if state.usage.partial == true { Text("部分推理未返回用量").font(.footnote) }
                } else {
                    Text("暂无用量数据")
                }
            }
            ForEach(state.providers ?? []) { provider in
                Section(provider.name) {
                    if provider.hasUsage == true, let input = provider.inputTokens, let output = provider.outputTokens {
                        Text("输入 \(input)\n输出 \(output)")
                    }
                    if let status = provider.statusLabel, provider.hasUsage != true || provider.partial == true {
                        Text(status).font(.footnote)
                    }
                    if let quota = provider.quotaLabel { Text(quota).font(.footnote) }
                }
            }
        }
        .navigationTitle("今日用量")
    }
}
