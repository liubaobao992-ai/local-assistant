import Foundation

struct CheckpointFile: Codable, Equatable, Identifiable {
    var path: String
    var action: String
    var bytes: Int?
    var id: String { path }
}

struct TurnCheckpoint: Codable, Equatable {
    var id: String
    var files: [CheckpointFile]
    var restoredAt: Date?
    var restoredPaths: [String]?
}

struct VerificationGateConfig: Codable, Equatable {
    var enabled = false
    var command = ""
    var autoRepair = true

    var payload: [String: Any] {
        ["enabled": enabled, "command": command, "autoRepair": autoRepair]
    }
}

struct DeliveryReport: Codable, Equatable {
    var status: String
    var command: String
    var exitCode: Int?
    var durationMs: Int
    var repairAttempts: Int
    var changedFiles: [CheckpointFile]
    var diffSummary: String?
    var outputExcerpt: String
    var reviewerVerdict: String?

    var fileBreakdown: String {
        let created = changedFiles.filter { $0.action == "created" }.count
        let modified = changedFiles.filter { $0.action == "modified" }.count
        return "新建 \(created) · 修改 \(modified)"
    }

    var activitySummary: String {
        let files = "改动 \(changedFiles.count) 个文件"
        let retries = repairAttempts > 0 ? " · 返工 \(repairAttempts) 次" : ""
        switch status {
        case "passed", "repaired":
            let tests = command.range(of: #"(?:^|[/\s])(?:pytest|unittest|(?:swift|go|npm|cargo) test)(?:\s|$)"#,
                                      options: .regularExpression) != nil
            return "交付验收通过 · " + files + (tests ? " · 测试全绿" : " · 命令通过") + retries
        case "verified_files":
            return "文件核验通过 · " + files + " · 未运行测试"
        default:
            return "交付验收未通过 · " + files + (exitCode.map { " · 退出码 \($0)" } ?? "") + retries
        }
    }
}

extension Turn {
    var deliveryMarkdown: [String] {
        guard checkpoint != nil || deliveryReport != nil else { return [] }
        var lines = [""]
        // Commands and test output may contain Markdown, including code fences.
        func literal(_ text: String) {
            lines.append("")
            lines += text.components(separatedBy: .newlines).map { "    " + $0 }
            lines.append("")
        }
        if let report = deliveryReport {
            lines += ["### 交付验收报告", "", report.activitySummary, "",
                      "- " + report.fileBreakdown, "- 验收耗时 \(report.durationMs) ms"]
            if let summary = report.diffSummary { lines.append("- Git 行数变化 " + summary) }
            if let code = report.exitCode { lines.append("- 退出码 \(code)") }
            if !report.command.isEmpty {
                lines.append("- 验收命令")
                literal(report.command)
            }
            if !report.outputExcerpt.isEmpty {
                lines.append("验收输出节选")
                literal(report.outputExcerpt)
            }
            if let verdict = report.reviewerVerdict, !verdict.isEmpty {
                lines.append("评审员复核")
                literal(verdict)
            }
        }
        if let checkpoint {
            lines += ["", "### 检查点 · 本轮改动 \(checkpoint.files.count) 个文件"]
            if let restored = checkpoint.restoredAt {
                lines.append("已回滚至提问前状态 · " + ISO8601DateFormatter().string(from: restored))
            }
        }
        let files = checkpoint?.files ?? deliveryReport?.changedFiles ?? []
        literal(files.map { file in
            let size = file.bytes.map { "  (\($0) B)" } ?? ""
            return (file.action == "created" ? "新建  " : "修改  ") + file.path + size
        }.joined(separator: "\n"))
        return lines
    }
}

struct CheckpointIssue: LocalizedError {
    let message: String
    var errorDescription: String? { message }
    init(_ message: String) { self.message = message }
}

extension Engine {
    /// Called only after the person has confirmed replacing all listed paths.
    @MainActor func restore(_ checkpoint: TurnCheckpoint, workspace: String, link: GitWorkspace?, selected: [String]? = nil, confirmations: [String:String] = [:]) async throws {
        let paths = selected ?? checkpoint.files.map(\.path).filter { !(checkpoint.restoredPaths ?? []).contains($0) }
        guard !paths.isEmpty else { throw CheckpointIssue("这些文件已撤回。") }
        var request: [String: Any] = [
            "op": "checkpoint", "action": "restore", "workspace": workspace, "id": checkpoint.id,
            "force": false, "expectedPaths": checkpoint.files.map(\.path), "selectedPaths": paths, "confirmations": confirmations
        ]
        request["gitWorkspace"] = link?.payload
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            var receipt: EngineEvent?
            var failure: String?
            do {
                try start(request: request, event: { event in
                    if event.kind == "error" { failure = event.text ?? "文件回滚失败。" }
                    if event.kind == "checkpointRestored" { receipt = event }
                }, ended: { code in
                    // Even an engine error can exit with 0. Require a matching
                    // acknowledgement for every file shown during confirmation.
                    if let conflicts = receipt?.conflicts, !conflicts.isEmpty {
                        continuation.resume(throwing: CheckpointIssue("以下文件已被改动，未执行回滚。请在成果中逐个核对后撤回。" + conflicts.joined(separator: "、")))
                        return
                    }
                    guard code == 0, failure == nil, let receipt, receipt.id == checkpoint.id,
                          receipt.conflicts?.isEmpty == true,
                          let restored = receipt.restoredPaths, restored.sorted() == paths.sorted() else {
                        continuation.resume(throwing: CheckpointIssue(failure ?? "未收到全部文件的恢复回执，请先检查工作目录。"))
                        return
                    }
                    continuation.resume()
                })
            } catch { continuation.resume(throwing: error) }
        }
    }
}
