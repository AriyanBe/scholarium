import Foundation
import Security
import CryptoKit
import Observation
import SwiftData
import Network

enum Configuration {
    static func value(_ name: String) -> String { Bundle.main.object(forInfoDictionaryKey: name) as? String ?? "" }
    static var ready: Bool { ["API_URL", "SUPABASE_URL", "SUPABASE_ANON_KEY"].allSatisfy { !value($0).isEmpty && !value($0).contains("$(") } }
    static func url(_ key: String, _ path: String) throws -> URL {
        guard let url = URL(string: value(key) + path), url.scheme == "https" else { throw AppFailure.message("Configure a secure \(key) in Config.xcconfig.") }; return url
    }
}
enum Keychain {
    // Installed clients share this service name across the display-name change.
    private static let service = "Researcher"
    static func save(_ data: Data, account: String) throws {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        SecItemDelete(query as CFDictionary)
        var item = query; item[kSecValueData as String] = data; item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { throw AppFailure.message("Could not securely store the session.") }
    }
    static func read(_ account: String) -> Data? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account, kSecReturnData as String: true]
        var result: CFTypeRef?; guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess else { return nil }; return result as? Data
    }
    static func remove(_ account: String) { SecItemDelete([kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account] as CFDictionary) }
}
struct Session: Codable {
    let access_token: String; let refresh_token: String; let expires_in: Double; let user: User
    struct User: Codable { let id: UUID; let email: String? }
}
@MainActor @Observable final class AppStore {
    var session: Session?
    var error: String?
    var offline = false
    var syncing = false
    private var expiry = Date.distantPast
    private let monitor = NWPathMonitor()
    init() {
        if let data = Keychain.read("session"), let stored = try? JSONDecoder().decode(Session.self, from: data) { session = stored }
        monitor.pathUpdateHandler = { [weak self] path in Task { @MainActor in self?.offline = path.status != .satisfied } }
        monitor.start(queue: DispatchQueue(label: "scholarium.connectivity"))
    }
    var owner: String { session?.user.id.uuidString.lowercased() ?? "" }
    private func install(_ value: Session) throws { try Keychain.save(JSONEncoder().encode(value), account: "session"); session = value; expiry = Date().addingTimeInterval(value.expires_in - 60) }
    func signIn(email: String, password: String) async throws {
        let data = try await auth(path: "/token?grant_type=password", body: ["email": email, "password": password]); try install(JSONDecoder().decode(Session.self, from: data))
    }
    func signUp(email: String, password: String) async throws {
        _ = try await auth(path: "/signup", body: ["email": email, "password": password])
    }
    func apple(token: String, nonce: String) async throws {
        let data = try await auth(path: "/token?grant_type=id_token", body: ["provider": "apple", "id_token": token, "nonce": nonce]); try install(JSONDecoder().decode(Session.self, from: data))
    }
    func reset(email: String) async throws { _ = try await auth(path: "/recover", body: ["email": email]) }
    private func auth(path: String, body: [String: String]) async throws -> Data {
        var request = URLRequest(url: try Configuration.url("SUPABASE_URL", "/auth/v1" + path)); request.httpMethod = "POST"
        request.setValue(Configuration.value("SUPABASE_ANON_KEY"), forHTTPHeaderField: "apikey"); request.setValue("application/json", forHTTPHeaderField: "Content-Type"); request.httpBody = try JSONEncoder().encode(body)
        return try await transport(request)
    }
    private var refreshTask: Task<Session, Error>?
    func accessToken() async throws -> String {
        guard let current = session else { throw AppFailure.message("Sign in to continue.") }
        if Date() < expiry { return current.access_token }
        if let refreshTask { return try await refreshTask.value.access_token }
        let task = Task { let data = try await self.auth(path: "/token?grant_type=refresh_token", body: ["refresh_token": current.refresh_token]); return try JSONDecoder().decode(Session.self, from: data) }
        refreshTask = task
        defer { refreshTask = nil }
        let updated = try await task.value; try install(updated); return updated.access_token
    }
    func request(_ path: String, method: String = "GET", body: Data? = nil, database: Bool = false, authenticated: Bool = true) async throws -> Data {
        let url = try Configuration.url(database ? "SUPABASE_URL" : "API_URL", (database ? "/rest/v1/" : "") + path)
        var request = URLRequest(url: url); request.httpMethod = method; request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if authenticated { request.setValue("Bearer " + (try await accessToken()), forHTTPHeaderField: "Authorization") }
        if database { request.setValue(Configuration.value("SUPABASE_ANON_KEY"), forHTTPHeaderField: "apikey"); request.setValue("resolution=merge-duplicates,return=representation", forHTTPHeaderField: "Prefer") }
        return try await transport(request)
    }
    func transport(_ request: URLRequest) async throws -> Data {
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            let payload = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            throw AppFailure.message(payload?["error_description"] as? String ?? payload?["msg"] as? String ?? payload?["error"] as? String ?? payload?["message"] as? String ?? "The service could not complete this request.")
        }; return data
    }
    func search(_ query: String, recent: Bool = false, open: Bool = false) async throws -> SearchResponse {
        var parts = URLComponents(); parts.queryItems = [URLQueryItem(name: "q", value: query)]
        if recent { parts.queryItems?.append(URLQueryItem(name: "yearFrom", value: String(Calendar.current.component(.year, from: Date()) - 2))) }
        if open { parts.queryItems?.append(URLQueryItem(name: "openAccess", value: "true")) }
        return try JSONDecoder().decode(SearchResponse.self, from: await request("/v1/search?" + (parts.percentEncodedQuery ?? ""), authenticated: false))
    }
    func save(_ paper: Paper, context: ModelContext) throws {
        let key = owner + ":" + paper.id
        if try context.fetch(FetchDescriptor<LocalPaper>(predicate: #Predicate { $0.key == key })).isEmpty { context.insert(try LocalPaper(paper: paper, owner: owner)); try context.save() }
    }
    func sync(_ context: ModelContext) async {
        guard !offline, !syncing, session != nil else { return }; syncing = true; defer { syncing = false }
        do {
            let user = owner
            let records = try context.fetch(FetchDescriptor<LocalPaper>(predicate: #Predicate { $0.owner == user }))
            for row in records where row.dirty {
                guard let paper = row.paper else { continue }
                let snapshotDate = row.updatedAt
                struct SavePayload: Encodable { let paper: Paper; let expected_revision: Int; let reading_status: String; let tags: [String]; let note: String }
                let payload = SavePayload(paper: paper, expected_revision: row.remoteRevision, reading_status: row.status, tags: row.tags, note: row.note)
                let response = try await request("rpc/save_library_item", method: "POST", body: JSONEncoder().encode(payload), database: true)
                let decoder = JSONDecoder()
                let updated: SavedRow
                if let single = try? decoder.decode(SavedRow.self, from: response) { updated = single }
                else if let first = try decoder.decode([SavedRow].self, from: response).first { updated = first }
                else { throw AppFailure.message("The server did not confirm the library save.") }
                row.remoteRevision = updated.revision
                if row.updatedAt == snapshotDate { row.dirty = false }
            }
            let data = try await request("saved_papers?select=*&order=created_at.desc", database: true)
            for remote in try JSONDecoder().decode([SavedRow].self, from: data) {
                if let local = records.first(where: { $0.paperID == remote.paper_id }) {
                    if !local.dirty { local.encoded = try JSONEncoder().encode(remote.metadata); local.status = remote.status; local.tags = remote.tags; local.note = remote.note; local.remoteRevision = remote.revision }
                } else {
                    let local = try LocalPaper(paper: remote.metadata, owner: user); local.status = remote.status; local.tags = remote.tags; local.note = remote.note; local.remoteRevision = remote.revision; local.dirty = false; context.insert(local)
                }
            }; try context.save()
        } catch { self.error = error.localizedDescription }
    }
    func signOut() async {
        if let token = try? await accessToken(), let url = try? Configuration.url("SUPABASE_URL", "/auth/v1/logout") { var r = URLRequest(url: url); r.httpMethod = "POST"; r.setValue("Bearer " + token, forHTTPHeaderField: "Authorization"); r.setValue(Configuration.value("SUPABASE_ANON_KEY"), forHTTPHeaderField: "apikey"); _ = try? await transport(r) }
        Keychain.remove("session"); session = nil; expiry = .distantPast
    }
    func deleteAccount(context: ModelContext) async throws {
        let user = owner
        _ = try await request("/v1/account", method: "DELETE", body: JSONSerialization.data(withJSONObject: ["confirmation": "DELETE", "username": "scholar-" + user.lowercased().replacingOccurrences(of: "-", with: "")]))
        let rows = try context.fetch(FetchDescriptor<LocalPaper>(predicate: #Predicate { $0.owner == user }))
        for row in rows { context.delete(row) }
        try context.save()
        let support = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: false)
        let folder = support.appendingPathComponent("PDFs", isDirectory: true).appendingPathComponent(user, isDirectory: true)
        if UUID(uuidString: user) != nil && FileManager.default.fileExists(atPath: folder.path) { try FileManager.default.removeItem(at: folder) }
        UserDefaults.standard.removeObject(forKey: "onboarded." + user)
        for key in UserDefaults.standard.dictionaryRepresentation().keys where key.hasPrefix("reading." + user + ".") { UserDefaults.standard.removeObject(forKey: key) }
        Keychain.remove("session"); session = nil; expiry = .distantPast
    }
}
