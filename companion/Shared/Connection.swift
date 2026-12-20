import CryptoKit
import Foundation
import Security

enum SecurePairing {
    private static var query: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "local.qwen.agent.companion",
            kSecAttrAccount as String: "paired-mac"
        ]
    }

    static func read() throws -> Credentials? {
        var lookup = query
        lookup[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(lookup as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else {
            throw CompanionError("无法读取钥匙串，请解锁设备后重试。")
        }
        return try JSONDecoder().decode(Credentials.self, from: data)
    }

    static func save(_ credentials: Credentials?) throws {
        guard let credentials else {
            let status = SecItemDelete(query as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else {
                throw CompanionError("无法清除配对，请解锁设备后重试。")
            }
            return
        }
        let values: [String: Any] = [
            kSecValueData as String: try JSONEncoder().encode(credentials),
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        var status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query.merging(values) { _, new in new } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw CompanionError("无法保存配对，请解锁设备后重试。") }
    }
}

private final class PinnedSession: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    let endpoint: Endpoint

    init(_ endpoint: Endpoint) { self.endpoint = endpoint }

    func urlSession(
        _ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
        completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
    ) {
        let space = challenge.protectionSpace
        let host = endpoint.host.trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
        guard space.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              space.host.caseInsensitiveCompare(host) == .orderedSame, space.port == endpoint.port,
              let trust = space.serverTrust,
              let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate],
              let leaf = chain.first else {
            completionHandler(.cancelAuthenticationChallenge, nil)
            return
        }
        let digest = SHA256.hash(data: SecCertificateCopyData(leaf) as Data)
        let pin = digest.map { String(format: "%02x", $0) }.joined()
        guard pin == endpoint.pin else {
            completionHandler(.cancelAuthenticationChallenge, nil)
            return
        }
        completionHandler(.useCredential, URLCredential(trust: trust))
    }

    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

final class MacConnection {
    private let endpoint: Endpoint
    private let session: URLSession

    init(_ endpoint: Endpoint) {
        self.endpoint = endpoint
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 12
        config.timeoutIntervalForResource = 22
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        config.urlCache = nil
        session = URLSession(configuration: config, delegate: PinnedSession(endpoint), delegateQueue: nil)
    }

    deinit { session.invalidateAndCancel() }

    static func pair(_ pairing: Pairing) async throws -> Credentials {
        let body = try JSONEncoder().encode(["code": pairing.code])
        let client = MacConnection(pairing.endpoint)
        let data = try await client.send(path: "/v1/pair", body: body, token: nil)
        struct PairResponse: Decodable { let token: String }
        let response = try JSONDecoder().decode(PairResponse.self, from: data)
        guard !response.token.isEmpty, response.token.utf8.allSatisfy({ (33...126).contains($0) }) else {
            throw CompanionError.badResponse
        }
        return Credentials(endpoint: pairing.endpoint, token: response.token)
    }

    func perform(_ operation: Operation, using credentials: Credentials) async throws -> Data {
        guard credentials.endpoint == endpoint else { throw CompanionError.outdated }
        let (path, body) = try operation.request()
        return try await send(path: path, body: body, token: credentials.token)
    }

    private func send(path: String, body: Data?, token: String?) async throws -> Data {
        var request = URLRequest(url: try endpoint.url(path: path))
        request.httpMethod = body == nil ? "GET" : "POST"
        request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        do {
            let (data, response) = try await session.data(for: request)
            guard let response = response as? HTTPURLResponse else { throw CompanionError.badResponse }
            switch response.statusCode {
            case 200..<300: return data
            case 300..<400: throw CompanionError("Mac 请求了地址跳转，已拒绝连接。")
            case 401 where token != nil: throw CompanionError.revoked
            default:
                struct Failure: Decodable { let error: String }
                let failure = try? JSONDecoder().decode(Failure.self, from: data)
                throw CompanionError(failure?.error ?? "Mac 返回错误 \(response.statusCode)，请刷新后重试。")
            }
        } catch let error as URLError {
            if Task.isCancelled { throw CancellationError() }
            switch error.code {
            case .cancelled, .userCancelledAuthentication, .serverCertificateUntrusted,
                 .serverCertificateHasBadDate, .secureConnectionFailed, .serverCertificateHasUnknownRoot:
                throw CompanionError("无法核对 Mac 证书，请从可信的 Mac 重新获取配对链接。")
            case .timedOut, .cannotFindHost, .cannotConnectToHost, .networkConnectionLost,
                 .dnsLookupFailed, .notConnectedToInternet, .dataNotAllowed, .internationalRoamingOff:
                throw CompanionError.unavailable
            default: throw CompanionError.badResponse
            }
        }
    }
}
