import Combine
import Darwin
import Foundation

/// The UI explicitly starts this service. No chat data is stored in the helper.
@MainActor final class RemoteHub: ObservableObject {
    @Published private(set) var running = false
    @Published private(set) var status = "远程访问已关闭"
    @Published private(set) var pairingURL: String?
    @Published private(set) var addresses = [String]()
    @Published private(set) var deviceCount = 0
    var hasPairingCode: Bool { code != nil }
    var fingerprint: String { pin }
    var canRevoke: Bool { deviceCount > 0 || unreadableDeviceStore }

    var onRequest: ((String, String, [String: Any]) -> (Int, [String: Any]))?

    private let profile: URL
    private let loopback: Bool
    private var worker: RemotePipe?
    private var stopping = false
    private var restart = false
    private var epoch = 0
    private var revoking = false
    private var unreadableDeviceStore = false
    private var code: String?
    private var pin = ""
    private var port = 0

    init(supportDirectory: URL? = nil) {
        let environment = ProcessInfo.processInfo.environment
        loopback = environment["LOCAL_AGENT_REMOTE_LOOPBACK"] == "1"
        if loopback, let path = environment["LOCAL_AGENT_REMOTE_TEST_DIR"], path.hasPrefix("/"), path != "/" {
            profile = URL(fileURLWithPath: path, isDirectory: true)
        } else if let supportDirectory {
            profile = supportDirectory.appendingPathComponent("Remote", isDirectory:true)
        } else {
            profile = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
                .appendingPathComponent(Bundle.main.bundleIdentifier ?? "local.mac.LocalAgentDesktop")
                .appendingPathComponent("Remote", isDirectory: true)
        }
        // A lost phone can be revoked before the listener is brought back online.
        let devices = profile.appendingPathComponent("devices.json")
        if FileManager.default.fileExists(atPath: devices.path) {
            do {
                deviceCount = try JSONDecoder().decode([String].self, from: Data(contentsOf: devices)).count
            } catch {
                unreadableDeviceStore = true
                status = "无法读取设备授权，可先撤销全部配对"
            }
        }
    }

    func start() {
        if stopping {
            restart = true
            return
        }
        guard worker == nil else { return }
        let child = RemotePipe()
        worker = child
        epoch = 0
        status = "正在开启远程访问…"
        do {
            try child.start(profile: profile) { [weak self] event in
                self?.receive(event)
            } ended: { [weak self] in
                self?.ended()
            }
        } catch {
            worker = nil
            status = "无法启动远程服务，请检查应用安装"
        }
    }

    func stop() {
        restart = false
        guard let worker, !stopping else { return }
        stopping = true
        running = false
        clearPairing()
        status = "远程访问已关闭"
        worker.send(["op": "stop"])
    }

    func newPairing() {
        guard running, !revoking else { return }
        clearPairing()
        worker?.send(["op": "pair"])
    }

    func revokeAll() {
        guard !revoking else { return }
        clearPairing()
        revoking = true
        // Invalidate queued callbacks immediately, before the pipe write runs.
        epoch += 1
        status = "正在撤销设备授权…"
        if worker == nil {
            revokeOffline()
        } else if !stopping {
            worker?.send(["op": "revoke"])
        }
    }

    func pairingURL(for host: String) -> String? {
        guard running, let code else { return nil }
        let supplied = host.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let name = supplied.isEmpty ? addresses.first : supplied,
              Self.validHost(name) else { return nil }
        var url = URLComponents()
        url.scheme = "localagent"
        url.host = "pair"
        url.queryItems = [
            URLQueryItem(name: "host", value: name),
            URLQueryItem(name: "port", value: String(port)),
            URLQueryItem(name: "pin", value: pin),
            URLQueryItem(name: "code", value: code)
        ]
        return url.string
    }

    private func clearPairing() {
        code = nil
        pairingURL = nil
    }

    private func revokeOffline() {
        let devices = profile.appendingPathComponent("devices.json")
        defer { revoking = false }
        do {
            if FileManager.default.fileExists(atPath: devices.path) {
                try FileManager.default.removeItem(at: devices)
            }
            unreadableDeviceStore = false
            deviceCount = 0
            status = "已撤销所有设备授权"
        } catch {
            status = "设备授权撤销失败，请检查本机存储权限"
        }
    }

    private func ended() {
        worker = nil
        running = false
        clearPairing()
        if !stopping { status = "远程服务已退出，请检查端口 8766 和本机存储权限" }
        stopping = false
        if revoking { revokeOffline() }
        if restart {
            restart = false
            start()
        }
    }

    private func receive(_ event: [String: Any]) {
        guard !stopping, let kind = event["kind"] as? String else { return }
        switch kind {
        case "pairing":
            if let newPin = event["pin"] as? String, let newPort = event["port"] as? Int {
                pin = newPin
                port = newPort
                running = true
            }
            guard !revoking else { return }
            addresses = loopback ? ["127.0.0.1"] : Self.lanAddresses()
            code = event["code"] as? String
            deviceCount = event["devices"] as? Int ?? 0
            pairingURL = pairingURL(for: "")
            status = pairingURL == nil ? "请填写可连接的 Mac 地址" : "配对码 5 分钟内有效，仅限一次"
        case "paired":
            clearPairing()
            deviceCount = event["devices"] as? Int ?? deviceCount
            status = "设备已配对"
        case "expired":
            clearPairing()
            status = "配对码已过期"
        case "revoked":
            if let serverEpoch = event["epoch"] as? Int { epoch = serverEpoch }
            revoking = false
            clearPairing()
            unreadableDeviceStore = false
            deviceCount = 0
            status = "已撤销所有设备授权"
        case "request":
            guard running, !revoking, event["epoch"] as? Int == epoch,
                  let deadline = event["deadline"] as? Double, deadline > Date().timeIntervalSince1970,
                  let id = event["id"] as? String, let method = event["method"] as? String,
                  let path = event["path"] as? String, let body = event["body"] as? [String: Any] else { return }
            let (status, result) = onRequest?(method, path, body) ?? (503, ["error": "工作区尚未就绪"])
            worker?.send(["op": "response", "id": id, "status": status, "body": result])
        default:
            break
        }
    }

    private static func validHost(_ name: String) -> Bool {
        guard !name.isEmpty, name.utf8.count <= 253 else { return false }
        if name.allSatisfy({ $0.isNumber || $0 == "." }) {
            return privateIPv4(name)
        }
        return name.split(separator: ".", omittingEmptySubsequences: false).allSatisfy { label in
            (1...63).contains(label.count) && label.first != "-" && label.last != "-" &&
                label.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }
        }
    }

    private static func privateIPv4(_ name: String) -> Bool {
        var value = in_addr()
        guard inet_pton(AF_INET, name, &value) == 1 else { return false }
        let bytes = withUnsafeBytes(of: value.s_addr) { Array($0) }
        switch (bytes[0], bytes[1]) {
        case (10, _), (172, 16...31), (192, 168), (100, 64...127), (169, 254), (127, _):
            return true
        default:
            return false
        }
    }

    private static func lanAddresses() -> [String] {
        var first: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&first) == 0, let first else { return [] }
        defer { freeifaddrs(first) }
        var addresses = [String]()
        for interface in sequence(first: first, next: { $0.pointee.ifa_next }) {
            let entry = interface.pointee
            guard String(cString: entry.ifa_name).hasPrefix("en"),
                  entry.ifa_flags & UInt32(IFF_UP) != 0, let address = entry.ifa_addr,
                  address.pointee.sa_family == AF_INET else { continue }
            var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            if getnameinfo(address, socklen_t(address.pointee.sa_len), &host, socklen_t(host.count),
                           nil, 0, NI_NUMERICHOST) == 0 {
                let name = String(cString: host)
                if privateIPv4(name), !addresses.contains(name) { addresses.append(name) }
            }
        }
        return addresses
    }
}

/// JSON lines stay on per-process pipes. Writes and reads never block SwiftUI.
private final class RemotePipe {
    private let process = Process()
    private let input = Pipe()
    private let output = Pipe()
    private let writer = DispatchQueue(label: "localagent.remote.input")

    func start(profile: URL, event: @escaping @MainActor ([String: Any]) -> Void,
               ended: @escaping @MainActor () -> Void) throws {
        guard let script = Bundle.main.resourceURL?.appendingPathComponent("engine/remote_server.py"),
              FileManager.default.fileExists(atPath: script.path) else { throw CocoaError(.fileNoSuchFile) }
        process.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        process.arguments = ["-I", "-B", "-u", script.path, profile.path]
        process.standardInput = input
        process.standardOutput = output
        process.standardError = FileHandle.nullDevice
        _ = fcntl(input.fileHandleForWriting.fileDescriptor, F_SETNOSIGPIPE, 1)
        try process.run()
        DispatchQueue.global(qos: .userInitiated).async { [self] in
            let reader = output.fileHandleForReading
            var buffer = Data()
            while true {
                let chunk = reader.availableData
                if chunk.isEmpty { break }
                buffer.append(chunk)
                while let newline = buffer.firstIndex(of: 10) {
                    if let packet = try? JSONSerialization.jsonObject(with: buffer[..<newline]) as? [String: Any] {
                        DispatchQueue.main.async { event(packet) }
                    }
                    buffer.removeSubrange(...newline)
                }
            }
            process.waitUntilExit()
            writer.async { try? self.input.fileHandleForWriting.close() }
            try? reader.close()
            DispatchQueue.main.async { ended() }
        }
    }

    func send(_ message: [String: Any]) {
        writer.async { [self] in
            guard JSONSerialization.isValidJSONObject(message),
                  var line = try? JSONSerialization.data(withJSONObject: message) else { return }
            line.append(10)
            try? input.fileHandleForWriting.write(contentsOf: line)
        }
    }
}
