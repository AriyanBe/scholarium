import SwiftUI

struct ConnectionsView: View {
    @Environment(AppStore.self) private var store
    @State private var query = ""
    @State private var profiles: [Profile] = []
    @State private var requests: [RequestRow] = []
    @State private var connections: [ConnectionRow] = []
    @State private var notice = ""
    var body: some View { NavigationStack { List {
        Section { Text("A quiet space for research conversations. Both people must accept a connection before sharing.").font(.subheadline).foregroundStyle(.secondary) }
        Section("Requests") { ForEach(requests) { request in HStack { Text("Researcher " + request.sender.uuidString.prefix(8)); Spacer(); Button("Accept") { Task { do { _ = try await store.request("rpc/accept_connection", method: "POST", body: JSONSerialization.data(withJSONObject: ["request_id": request.id.uuidString]), database: true); await load() } catch { notice = error.localizedDescription } } } } } }
        Section("Your connections") { ForEach(connections) { connection in let other = connection.user_a.uuidString.lowercased() == store.owner ? connection.user_b : connection.user_a; NavigationLink("Researcher " + other.uuidString.prefix(8)) { ConversationView(connection: connection, recipient: other) } } }
        Section("Discoverable profiles") { ForEach(profiles.filter { $0.id.uuidString.lowercased() != store.owner }) { profile in VStack(alignment: .leading) { Text(profile.display_name.isEmpty ? "Researcher" : profile.display_name).font(.headline); Text(profile.bio).font(.caption); Button("Request connection") { Task { do { _ = try await store.request("connection_requests", method: "POST", body: JSONSerialization.data(withJSONObject: ["sender": store.owner, "recipient": profile.id.uuidString]), database: true); notice = "Request sent." } catch { notice = error.localizedDescription } } } } } }
        if !notice.isEmpty { Text(notice).font(.caption) }
    }.navigationTitle("Connections").searchable(text: $query, prompt: "Search name").onSubmit(of: .search) { Task { await search() } }.task { await load() }.refreshable { await load() } } }
    private func load() async { do { requests = try JSONDecoder().decode([RequestRow].self, from: await store.request("connection_requests?recipient=eq." + store.owner, database: true)); connections = try JSONDecoder().decode([ConnectionRow].self, from: await store.request("connections?select=*", database: true)) } catch { notice = error.localizedDescription } }
    private func search() async { do { var parts = URLComponents(); parts.queryItems = [URLQueryItem(name: "display_name", value: "ilike.*" + query.replacingOccurrences(of: "*", with: "") + "*"), URLQueryItem(name: "limit", value: "30")]; profiles = try JSONDecoder().decode([Profile].self, from: await store.request("profiles?" + (parts.percentEncodedQuery ?? ""), database: true)) } catch { notice = error.localizedDescription } }
}
struct ConversationView: View {
    let connection: ConnectionRow
    let recipient: UUID
    @Environment(AppStore.self) private var store
    @State private var messages: [MessageRow] = []
    @State private var bodyText = ""
    @State private var paperLink = ""
    @State private var notice = ""
    var body: some View { List {
        ForEach(messages) { message in VStack(alignment: .leading, spacing: 8) { Text(message.sender.uuidString.lowercased() == store.owner ? "You" : "Connection").font(.caption).foregroundStyle(.secondary); Text(message.body); if let link = message.paper_id, let url = URL(string: link), url.scheme == "https" { Link("Open shared source", destination: url) } } }
        Section("Share a thought") { TextField("Message", text: $bodyText, axis: .vertical); TextField("Optional HTTPS DOI or source link", text: $paperLink).textInputAutocapitalization(.never).keyboardType(.URL); Button("Send") { Task { do { guard bodyText.count <= 4000 else { throw AppFailure.message("Keep messages under 4,000 characters.") }; var payload: [String: Any] = ["recipient": recipient.uuidString, "body": bodyText]; if !paperLink.isEmpty { guard let url = URL(string: paperLink), url.scheme == "https" else { throw AppFailure.message("Use an HTTPS source link.") }; payload["paper_id"] = paperLink }; _ = try await store.request("rpc/send_message", method: "POST", body: JSONSerialization.data(withJSONObject: payload), database: true); bodyText = ""; paperLink = ""; await load() } catch { notice = error.localizedDescription } } }.disabled(bodyText.isEmpty && paperLink.isEmpty) }
        Text("Recipients use their own access permissions. PDFs are never forwarded.").font(.caption)
        Text(notice).font(.caption)
    }.navigationTitle("Conversation").toolbar { Menu("Safety") { Button("Block connection", role: .destructive) { Task { do { _ = try await store.request("blocks?on_conflict=user_id,blocked_id", method: "POST", body: JSONSerialization.data(withJSONObject: ["blocked_id": recipient.uuidString]), database: true); messages = []; notice = "Connection blocked." } catch { notice = error.localizedDescription } } }; Button("Report abuse") { Task { do { _ = try await store.request("reports", method: "POST", body: JSONSerialization.data(withJSONObject: ["reported_id": recipient.uuidString, "reason": "User reported conversation for review"]), database: true); notice = "Report recorded. Moderation operations must be configured by the deployment operator." } catch { notice = error.localizedDescription } } } } }.task { await load() }.refreshable { await load() } }
    private func load() async { do { struct Conversation: Decodable { let id: UUID }; let conversations = try JSONDecoder().decode([Conversation].self, from: await store.request("conversations?connection_id=eq." + connection.id.uuidString, database: true)); guard let id = conversations.first?.id else { messages = []; return }; messages = try JSONDecoder().decode([MessageRow].self, from: await store.request("messages?conversation_id=eq." + id.uuidString + "&order=created_at.asc&limit=100", database: true)) } catch { notice = error.localizedDescription } }
}
