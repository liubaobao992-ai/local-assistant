import SwiftUI

struct PairView: View {
    @EnvironmentObject private var store: AgentStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var scheme
    @Binding var link: String
    @State private var failure: String?
    @State private var forgetting = false

    private var invitation: Pairing? { try? Pairing(link: link) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                if let paired = store.pairing {
                    VStack(alignment: .leading, spacing: 8) {
                        Label(paired.endpoint.host, systemImage: "laptopcomputer").font(.title2.bold())
                        Text("证书指纹").font(.caption).foregroundStyle(.secondary)
                        Text(paired.endpoint.pin).font(.footnote.monospaced()).textSelection(.enabled)
                    }
                    Button("同步到 Apple Watch") { store.sync(manual: true) }
                        .buttonStyle(.bordered).controlSize(.large)
                    if let status = store.syncStatus { Text(status).font(.footnote).foregroundStyle(.secondary) }
                    if let issue = store.syncIssue { Text(issue).font(.footnote).foregroundStyle(.red) }
                    Divider()
                } else {
                    Canvas { context, size in
                        context.withCGContext { cg in
                            ChatBadge.draw(in: cg, bounds: CGRect(origin: .zero, size: size), lightPlate: scheme == .dark)
                        }
                    }
                    .frame(width: 72, height: 72)
                    .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 10) {
                    Text(store.pairing == nil ? "连接你的 Mac" : "重新配对")
                        .font(.title.bold())
                    Text("在 Mac 的「任务面板」中选「远程」，开启连接。用 iPhone 相机扫码，或在这里粘贴配对链接。")
                        .font(.body).foregroundStyle(.secondary)
                }
                VStack(alignment: .leading, spacing: 12) {
                    SecureField("粘贴配对链接", text: $link)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .textContentType(.none)
                        .keyboardType(.URL)
                        .padding(14)
                        .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14))
                        .overlay(RoundedRectangle(cornerRadius: 14).stroke(.quaternary))
                        .accessibilityIdentifier("pair-link")
                        .disabled(store.busy)
                    if let invitation {
                        Text("将连接到 \(invitation.endpoint.host):\(String(invitation.endpoint.port))")
                            .font(.subheadline.weight(.medium))
                        Text("证书指纹  \(invitation.endpoint.pin)")
                            .font(.caption.monospaced()).foregroundStyle(.secondary)
                    } else if !link.isEmpty {
                        Text(CompanionError.invalidLink.error).font(.callout)
                    }
                    if let issue = failure ?? (store.pairing == nil ? store.syncIssue : nil) {
                        Text(issue).font(.callout).foregroundStyle(.red)
                    }
                    Button {
                        guard let invitation else { return }
                        failure = nil
                        Task {
                            do { try await store.pair(invitation) }
                            catch { failure = error.localizedDescription }
                        }
                    } label: {
                        Group {
                            if store.busy { ProgressView() }
                            else { Text(store.pairing == nil ? "连接 Mac" : "更换连接").fontWeight(.semibold) }
                        }
                        .frame(maxWidth: .infinity, minHeight: 28)
                    }
                    .buttonStyle(.borderedProminent).controlSize(.large)
                    .tint(CompanionInk.accent)
                    .foregroundStyle(.black)
                    .disabled(invitation == nil || store.busy)
                    .accessibilityIdentifier("pair-confirm")
                    Text("链接在 5 分钟内有效，只能使用一次。已配对的 Apple Watch 可通过 iPhone 获取连接。")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if store.pairing != nil {
                    Button("移除配对", role: .destructive) { forgetting = true }
                        .disabled(store.busy).frame(minHeight: 44)
                        .confirmationDialog("移除此设备的配对？", isPresented: $forgetting) {
                            Button("移除配对", role: .destructive) {
                                do { try store.replacePairing(nil) }
                                catch { failure = error.localizedDescription }
                            }
                        } message: {
                            Text("手表将在下次同步时移除配对。要立即撤销所有设备的访问权限，请在 Mac 上撤销授权。")
                        }
                }
            }
            .frame(maxWidth: 520, alignment: .leading)
            .padding(24)
        }
        .modifier(Paper())
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(store.pairing == nil ? "本地助手" : "连接设置")
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: link) { failure = nil }
        .interactiveDismissDisabled(store.busy)
        .toolbar {
            if store.pairing != nil {
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { link = ""; dismiss() }.disabled(store.busy)
                }
            }
        }
        .onDisappear { link = "" }
    }
}

struct ModelRow: View {
    let state: AgentState
    let open: () -> Void
    @EnvironmentObject private var store: AgentStore

    var body: some View {
        Button(action: open) {
            HStack(alignment: .center, spacing: 12) {
                Canvas { context, size in
                    context.withCGContext { cg in
                        ChatBadge.draw(in: cg, bounds: CGRect(origin: .zero, size: size))
                    }
                }.frame(width: 42, height: 42)
                VStack(alignment: .leading, spacing: 4) {
                    Text(state.model).font(.headline).lineLimit(2)
                    Text(store.issue != nil ? "连接已中断" : state.connected ? "Mac 已连接 · 模型在线" : "Mac 已连接 · 模型离线")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
            .multilineTextAlignment(.leading)
        }
        .buttonStyle(.plain)
    }
}

struct UsageSection: View {
    let state: AgentState
    var body: some View {
        Section("今日用量") {
            VStack(alignment: .leading, spacing: 6) {
                Text("本地模型").font(.headline)
                if state.usage.measurable ?? (state.usage.calls > 0) {
                    Text("输入 \(state.usage.input) · 输出 \(state.usage.output) Token")
                    Text("\(state.usage.calls) 次推理" + (state.usage.partial == true ? " · 部分推理未返回用量" : ""))
                        .font(.caption).foregroundStyle(.secondary)
                } else {
                    Text("暂无用量数据")
                }
            }
            .font(.subheadline)
            ForEach(state.providers ?? []) { provider in
                VStack(alignment: .leading, spacing: 6) {
                    Text(provider.name).font(.headline)
                    if provider.hasUsage == true, let input = provider.inputTokens, let output = provider.outputTokens {
                        Text("输入 \(input) · 输出 \(output) Token")
                        if let sessions = provider.sessions { Text("\(sessions) 段会话").foregroundStyle(.secondary) }
                    }
                    if let status = provider.statusLabel, !status.isEmpty,
                       provider.hasUsage != true || provider.partial == true { Text(status).foregroundStyle(.secondary) }
                    if let quota = provider.quotaLabel, !quota.isEmpty { Text(quota).foregroundStyle(.secondary) }
                }
                .font(.subheadline)
            }
        }
    }
}
