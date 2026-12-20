import Foundation

struct GitRepository: Codable, Equatable {
    let repository: String
    let commonDir: String
    let base: String
    let branch: String
}

struct GitWorkspace: Codable, Equatable {
    let repository: String
    let commonDir: String
    var base: String
    let branch: String
    let path: String
    let gitDir: String
    var repositoryBranch: String?

    var payload: [String: String] {
        var fields = ["repository": repository, "commonDir": commonDir, "base": base, "branch": branch,
                      "path": path, "gitDir": gitDir]
        fields["repositoryBranch"] = repositoryBranch
        return fields
    }
}

struct GitChangedFile: Codable, Identifiable {
    let path: String
    let status: String
    var id: String { path }
    var label: String {
        switch status {
        case "A", "?": return "新增"
        case "D": return "删除"
        case "T": return "类型变化"
        default: return "修改"
        }
    }
}

struct GitStats: Codable {
    let changedFiles: Int
    let addedLines: Int
    let removedLines: Int
    let commits: Int
    let files: [GitChangedFile]
    let tree: String?
}

struct GitMergeCheck: Decodable {
    let canApply: Bool
    let reason: String
    let changedFiles: Int
    let fastForward: Bool
    let snapshot: String
    let tree: String?
    let targetBranch: String?
}

struct GitMergeResult: Decodable {
    let commitHash: String
    let changedFiles: Int
    let cleanedPaths: [String]?
    let warnings: [String]?
}

struct GitDiffLine: Codable, Equatable {
    let kind: String
    let text: String
    let old: Int?
    let new: Int?
    let digest: String?
    let clipped: Bool?

    var location: String {
        if kind == "remove", let old { return "原文件第 \(old) 行" }
        if let new { return "现文件第 \(new) 行" }
        return ""
    }
}

struct GitDiffPage: Decodable {
    let lines: [GitDiffLine]
    let nextOffset: Int?
}

struct GitSummary: Decodable {
    let count: Int
    let latest: String
    let changed: Int
}

struct GitRemovalResult: Decodable {
    let branchRemoved: Bool
    let warning: String?
}

struct GitReviewDraft: Codable, Equatable {
    let file: String
    let line: GitDiffLine
    var comment: String

    var baseline: String?
    var branch: String?
    var gitDir: String?

    func belongs(to link: GitWorkspace) -> Bool {
        (branch == nil || branch == link.branch) && (gitDir == nil || gitDir == link.gitDir)
    }

    func recordingOrigin(_ link: GitWorkspace) -> Self {
        var copy = self
        copy.baseline = baseline ?? link.base
        copy.branch = branch ?? link.branch
        copy.gitDir = gitDir ?? link.gitDir
        return copy
    }

    static func batchPrompt(_ drafts: [Self], branch: String) -> String {
        let entries = drafts.enumerated().map { index, item in
            "第 \(index + 1) 条\n" + item.entry
        }
        return (["代码审阅反馈 · 分支 \(branch) · 共 \(drafts.count) 条"] + entries).joined(separator: "\n\n")
    }

    func prompt(branch: String) -> String {
        "代码审阅反馈\n分支 \(branch)\n" + entry
    }

    private var entry: String {
        let side = line.kind == "remove" ? "删除" : line.kind == "add" ? "新增" : "上下文"
        let clip = line.clipped == true ? "（长行节选）" : ""
        return """
        文件 \(file) · \(line.location) · \(side)
        引用代码\(clip)
        \(line.text)

        我的反馈
        \(comment.trimmingCharacters(in: .whitespacesAndNewlines))
        """
    }
}

struct GitIssue: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

struct GitRequest: Encodable {
    let op: String
    var source: String?
    var info: GitRepository?
    var storage: String?
    var names: [String]?
    var links: [GitWorkspace]?
    var link: GitWorkspace?
    var file: String?
    var offset: Int?
    var anchor: GitDiffLine?
    var message: String?
    var deleteUnmergedBranch: Bool?
    var reviews: [GitReviewDraft]?
    var commitMessage: String?
    var expectedSnapshot: String?
    var cleanupLosers: [GitWorkspace]?
}

private struct GitResponse<T: Decodable>: Decodable {
    let value: T?
    let error: String?
}

struct GitService {
    let script: URL?
    init(script: URL? = Bundle.main.resourceURL?.appendingPathComponent("engine/git_workspace.py")) {
        self.script = script
    }

    func request<T: Decodable>(_ type: T.Type, _ request: GitRequest) async throws -> T {
        guard let script, FileManager.default.fileExists(atPath: script.path) else {
            throw GitIssue("应用包缺少 Git 工作区组件，请重新构建本地助手。")
        }
        let input = try JSONEncoder().encode(request)
        return try await Task.detached(priority: .userInitiated) {
            let process = Process(), stdin = Pipe(), stdout = Pipe()
            process.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
            process.arguments = ["-I", "-B", script.path]
            process.standardInput = stdin
            process.standardOutput = stdout
            process.standardError = FileHandle.standardError
            try process.run()
            _ = fcntl(stdin.fileHandleForWriting.fileDescriptor, F_SETNOSIGPIPE, 1)
            do {
                try stdin.fileHandleForWriting.write(contentsOf: input)
                try stdin.fileHandleForWriting.close()
            } catch {
                try? stdin.fileHandleForWriting.close()
                throw error
            }
            let data = try stdout.fileHandleForReading.readToEnd() ?? Data()
            process.waitUntilExit()
            guard process.terminationStatus == 0,
                  let response = try? JSONDecoder().decode(GitResponse<T>.self, from: data) else {
                throw GitIssue("Git 组件没有返回可用结果，请重试。")
            }
            if let error = response.error { throw GitIssue(error) }
            guard let value = response.value else { throw GitIssue("Git 组件未返回结果。") }
            return value
        }.value
    }
}
