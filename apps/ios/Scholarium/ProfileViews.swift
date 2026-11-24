import SwiftUI

struct ProfileView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.modelContext) private var context
    @State private var name = ""
    @State private var bio = ""
    @State private var visibility = "private"
    @State private var interests = ""
    @State private var journals = ""
    @State private var behavioral = false
    @State private var notice = ""
    @State private var deleting = false
    @State private var deletionWord = ""
    @State private var typedUsername = ""
    @State private var customUsername: String?
    private var username: String { customUsername ?? ("scholar-" + store.owner.lowercased().replacingOccurrences(of: "-", with: "")) }
    private let suggestions = ["Genomics", "Neuroscience", "Medicine", "Evolutionary Biology", "Bioinformatics", "Physics", "Chemistry", "Mathematics"]
    var body: some View { NavigationStack { Form {
        Section("Personal profile") { Text(username); TextField("Display name", text: $name); TextField("Biography", text: $bio, axis: .vertical); Picker("Visibility", selection: $visibility) { Text("Private").tag("private"); Text("Connections").tag("connections"); Text("Discoverable").tag("discoverable") } }
        Section("Your research interests") { TextField("Topics, separated by commas", text: $interests, axis: .vertical); ScrollView(.horizontal) { HStack { ForEach(suggestions, id: \.self) { topic in Button(topic) { interests += (interests.isEmpty ? "" : ", ") + topic }.buttonStyle(.bordered) } } }; Text("Add any custom topic. Preferences can be changed at any time.").font(.caption) }
        Section("Journals to follow") { TextField("Nature Genetics, eLife, …", text: $journals, axis: .vertical); NavigationLink("Find journals in Crossref") { JournalView() }; Text("Following a journal does not subscribe you to paid content.").font(.caption) }
        Section("Privacy") { Toggle("Allow behavioral personalization", isOn: $behavioral); Text("Initial recommendations use your explicit interests, journal preferences, and publication dates. Behavioral recommendations are not yet enabled.").font(.caption); Button("Reset preferences") { interests = ""; journals = ""; behavioral = false } }
        Button("Save profile and preferences") { Task { await save() } }
        Section("Connected services") { NavigationLink("Zotero") { ZoteroView() }; NavigationLink("Institutional access") { InstitutionsView() }; Text("Mendeley and ORCID linking are not available in this build.").font(.caption).foregroundStyle(.secondary) }
        Section("Account") { Text(store.session?.user.email ?? "Apple account"); if let url = URL(string: Configuration.value("ACCOUNT_URL")), url.scheme == "https" { Link("Export data or recover your account", destination: url) }; Button("Sign out") { Task { await store.signOut() } }; Button("Delete account", role: .destructive) { deletionWord = ""; typedUsername = ""; deleting = true } }
        if !notice.isEmpty { Text(notice).font(.caption) }
    }.navigationTitle("Profile").task { await load() }
        .alert("Permanently delete your account?", isPresented: $deleting) { TextField("Type DELETE", text: $deletionWord); TextField("Type your username", text: $typedUsername).textInputAutocapitalization(.never); Button("Cancel", role: .cancel) {}; Button("Delete my account", role: .destructive) { Task { do { try await store.deleteAccount(context: context, username: typedUsername) } catch { notice = error.localizedDescription } } }.disabled(deletionWord != "DELETE" || typedUsername != username) } message: { Text("Username: \(username). This removes your server data and this device's cached library and PDFs. Sign in again first. References already saved to Zotero are not deleted.") }
    } }
    private func load() async { do {
        let profiles = try JSONDecoder().decode([Profile].self, from: await store.request("profiles?id=eq." + store.owner, database: true)); if let p = profiles.first { customUsername = p.username; name = p.display_name; bio = p.bio; visibility = p.visibility }
        let prefs = try JSONDecoder().decode([Preferences].self, from: await store.request("user_preferences?user_id=eq." + store.owner, database: true)); if let p = prefs.first { interests = p.interests.joined(separator: ", "); journals = p.journals.joined(separator: ", "); behavioral = p.behavioral }
    } catch { notice = error.localizedDescription } }
    private func save() async { do {
        _ = try await store.request("profiles?id=eq." + store.owner, method: "PATCH", body: JSONSerialization.data(withJSONObject: ["display_name": name, "bio": bio, "visibility": visibility]), database: true)
        let split: (String) -> [String] = { $0.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty } }
        _ = try await store.request("user_preferences?user_id=eq." + store.owner, method: "PATCH", body: JSONEncoder().encode(Preferences(interests: split(interests), journals: split(journals), behavioral: behavioral)), database: true); notice = "Preferences saved. Pull to refresh Discover."
    } catch { notice = error.localizedDescription } }
}
struct InstitutionsView: View {
    @Environment(AppStore.self) private var store
    @State private var institutions: [Institution] = []
    @State private var notice = ""
    struct Institution: Decodable, Identifiable { let id: UUID; let name: String; let access_url: String; let method: String }
    var body: some View { List { Section { Text("Your personal account stays with you. Library access is provided by your institution; Scholarium never asks for your university password.") }; ForEach(institutions) { institution in if let url = URL(string: institution.access_url), url.scheme == "https" { Link(institution.name + " · " + institution.method, destination: url) } }; if institutions.isEmpty { ContentUnavailableView("No approved institutions configured", systemImage: "building.columns", description: Text("Institutional agreements and approved authentication routes must be configured before linking is available.")) }; Text(notice).font(.caption) }.navigationTitle("Institutions").task { do { institutions = try JSONDecoder().decode([Institution].self, from: await store.request("institutions?select=id,name,access_url,method&enabled=eq.true", database: true)) } catch { notice = error.localizedDescription } } }
}
struct ZoteroView: View {
    @Environment(AppStore.self) private var store
    @State private var key = ""
    @State private var notice = ""
    @State private var collections: [ZoteroCollection] = []
    struct ZoteroCollection: Decodable, Identifiable { let key: String; let data: Fields; var id: String { key }; struct Fields: Decodable { let name: String } }
    var body: some View { Form { Section("Connect your own library") {
        Text("Create a Zotero API key with personal library read/write access. This build does not request access to group libraries or files.")
        Link("Manage Zotero keys", destination: URL(string: "https://www.zotero.org/settings/keys")!)
        SecureField("Zotero API key", text: $key).textInputAutocapitalization(.never).autocorrectionDisabled()
        Button("Connect") { Task { do { _ = try await store.request("/v1/zotero/connect", method: "POST", body: JSONSerialization.data(withJSONObject: ["apiKey": key])); key = ""; notice = "Connected to your Zotero library."; await load() } catch { notice = error.localizedDescription } } }
    }; Section("Collections") { Button("Refresh collections") { Task { await load() } }; ForEach(collections) { Text($0.data.name) } }; Section { Button("Disconnect", role: .destructive) { Task { do { _ = try await store.request("/v1/zotero", method: "DELETE"); collections = []; notice = "Disconnected. Your Zotero library is unchanged." } catch { notice = error.localizedDescription } } } }; Text(notice).font(.caption) }.navigationTitle("Zotero") }
    private func load() async { do { collections = try JSONDecoder().decode([ZoteroCollection].self, from: await store.request("/v1/zotero/collections")) } catch { notice = error.localizedDescription } }
}
