import SwiftUI

struct JournalView: View {
    @Environment(AppStore.self) private var store
    @State private var query = ""
    @State private var journals: [Journal] = []
    @State private var preferences = Preferences()
    @State private var notice = ""
    struct Journal: Decodable, Identifiable { let title: String; let publisher: String?; let issn: [String]; let url: String?; var id: String { issn.first ?? title } }
    struct Results: Decodable { let journals: [Journal] }
    var body: some View { List {
        Text("Journal metadata from Crossref. Following organizes your feed; it does not buy access.").font(.caption).foregroundStyle(.secondary)
        ForEach(journals) { journal in VStack(alignment: .leading, spacing: 10) {
            Text(journal.title).font(.system(.title3, design: .serif)); Text([journal.publisher, journal.issn.joined(separator: ", ")].compactMap { $0 }.joined(separator: " · ")).font(.caption)
            Button(preferences.journals.contains(journal.title) ? "Unfollow" : "Follow") { Task { do {
                if preferences.journals.contains(journal.title) { preferences.journals.removeAll { $0 == journal.title } } else { preferences.journals.append(journal.title) }
                _ = try await store.request("user_preferences?user_id=eq." + store.owner, method: "PATCH", body: JSONEncoder().encode(preferences), database: true); notice = "Journal preferences saved."
            } catch { notice = error.localizedDescription } } }
            if let link = journal.url, let url = URL(string: link) { Link("ISSN record", destination: url) }
        }.padding(.vertical, 8) }
        Text(notice).font(.caption)
    }.navigationTitle("Find journals").searchable(text: $query, prompt: "Nature Genetics")
        .onSubmit(of: .search) { Task { do { var parts = URLComponents(); parts.queryItems = [URLQueryItem(name: "q", value: query)]; journals = try JSONDecoder().decode(Results.self, from: await store.request("/v1/journals?" + (parts.percentEncodedQuery ?? ""), authenticated: false)).journals } catch { notice = error.localizedDescription } } }
        .task { do { preferences = try JSONDecoder().decode([Preferences].self, from: await store.request("user_preferences?user_id=eq." + store.owner, database: true)).first ?? Preferences() } catch { notice = error.localizedDescription } }
    }
}
