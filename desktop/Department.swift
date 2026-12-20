import SwiftUI

extension AgentSettings {
    var departmentName: String {
        (department ?? "").trimmingCharacters(in:.whitespacesAndNewlines).precomposedStringWithCanonicalMapping
    }

    var departmentIssue: String? {
        if departmentName.count > 28 || departmentName.rangeOfCharacter(from:.controlCharacters) != nil {
            return "部门名称请用 1 至 28 个字符，也可以留空。"
        }
        return nil
    }

    func inDepartment(_ name: String) -> Bool {
        !name.isEmpty && departmentName.caseInsensitiveCompare(name) == .orderedSame
    }

    func normalizingDepartment() -> Self {
        var result = self
        result.department = departmentName.isEmpty ? nil : departmentName
        if departmentName.isEmpty || departmentOnly != true { result.departmentOnly = nil }
        return result
    }
}

// This identity comes from the local contact database, never the model's name or instructions.
// Do not persist a sender key on its settings. Shared settings travel between conversations.
func agentPayload(_ settings: AgentSettings?, actor: String) -> [String:Any] {
    var payload = settings?.payload ?? [:]
    payload["mcpActor"] = actor
    return payload
}

extension GroupDefinition {
    func payload(in groupID: UUID) -> [String:Any] {
        var request = payload
        request["members"] = members.map { member -> [String:Any] in
            var profile = member.payload
            profile["settings"] = agentPayload(member.settings, actor:member.personalAgentKey ?? groupID.uuidString + "/" + member.id)
            return profile
        }
        return request
    }
}

extension Workspace {
    var agentDirectory: [PrivateRecipient] {
        var seen = Set<String>()
        return PrivateRecipient.directory(chats:chats,current:chat,agents:personalAgents,includeAssistant:!defaultAgentRemoved)
            .filter { seen.insert($0.remoteID).inserted && !$0.remoteID.hasPrefix("/") }
    }
    func department(of agent: PrivateRecipient) -> String {
        settings(for:agent.id)?.departmentName ?? ""
    }
    func agentCaption(_ agent: PrivateRecipient) -> String {
        let team = department(of:agent)
        let source = agent.contact == nil ? "默认助手" : agent.source
        return team.isEmpty ? (agent.contact == nil ? "默认模型 · 通用私聊" : source) : team + " · " + source
    }
    var departments: [String] {
        var seen = Set<String>()
        return agentDirectory.map { department(of:$0) }.filter {
            !$0.isEmpty && seen.insert($0.lowercased()).inserted
        }.sorted { $0.localizedStandardCompare($1) == .orderedAscending }
    }
}

struct DepartmentField: View {
    @ObservedObject var store: Workspace
    @Binding var name: String
    var body: some View {
        HStack(spacing:8) {
            Label("部门",systemImage:"building.2").fontWeight(.medium).fixedSize()
            TextField("输入或选择部门，可留空",text:$name)
                .textFieldStyle(.roundedBorder).accessibilityLabel("所属部门")
            if !store.departments.isEmpty || !name.isEmpty {
                Menu {
                    ForEach(store.departments,id:\.self) { item in
                        Button { name = item } label: {
                            if item == name { Label(item,systemImage:"checkmark") }
                            else { Text(verbatim:item) }
                        }
                    }
                    if !name.isEmpty {
                        Divider()
                        Button("移出部门") { name = "" }
                    }
                } label: { Image(systemName:"chevron.down") }
                    .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
                    .frame(width:24,height:24).accessibilityLabel("选择已有部门").help("选择已有部门或移出部门")
            }
        }
    }
}

struct DepartmentPane: View {
    @ObservedObject var store: Workspace
    let agent: PrivateRecipient
    @Binding var settings: AgentSettings
    private var department: String { settings.departmentName }
    private var colleagues: [PrivateRecipient] {
        store.agentDirectory.filter { candidate in
            candidate.remoteID != agent.remoteID &&
                store.settings(for:candidate.id)?.inDepartment(department) == true
        }
    }
    var body: some View {
        VStack(alignment:.leading,spacing:8) {
            DepartmentField(store:store,name:Binding(get:{ settings.department ?? "" },set:{ text in
                settings.department = text.isEmpty ? nil : text
                if text.isEmpty { settings.departmentOnly = nil }
            }))
            if !department.isEmpty {
                let list = colleagues
                HStack {
                    Toggle("自动求助仅限同部门",isOn:Binding(get:{settings.departmentOnly == true},
                        set:{ settings.departmentOnly = $0 ? true : nil })).toggleStyle(.checkbox)
                        .accessibilityLabel("自动求助仅限同部门")
                    Spacer()
                    if !list.isEmpty {
                        Menu("同部门 · \(list.count) 人") {
                            if let group = store.departmentDiscussion(for:agent), store.department(of:agent) == department {
                                Button("组建部门群聊…") {
                                    store.studioSection = .chat
                                    store.bringChatWindowForward?()
                                    DispatchQueue.main.async {
                                        store.groupEditor = GroupEditorRequest(chatID:nil,group:group)
                                    }
                                }.disabled(store.agentDrafts[agent.id] != nil || store.groupEditor != nil || store.teamPanel != nil)
                                Divider()
                            }
                            ForEach(list) { peer in
                                Button("私聊 " + peer.name + (peer.source.isEmpty ? "" : " · " + peer.source)) { store.openAgent(peer) }
                            }
                        }.fixedSize().accessibilityLabel("同部门成员")
                    }
                }
                let note = list.isEmpty
                    ? "还没有同部门成员。给另一位 Agent 选择「\(department)」后即可协作。"
                    : list.map(\.name).joined(separator:"、") + " · 私聊时可请同事接力，不共享聊天记录。"
                Text(verbatim:note).font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
                if settings.departmentOnly == true {
                    Text("仅限制自动求助、分工和会诊。你仍可手动传信，也可在群中与其他部门讨论。")
                        .font(.caption).foregroundStyle(Ink.secondary).fixedSize(horizontal:false,vertical:true)
                }
            } else {
                Text("设置后，私聊优先请同部门成员帮忙。").font(.caption).foregroundStyle(Ink.secondary)
            }
        }
    }
}
