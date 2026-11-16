import SwiftUI

struct OnboardingView: View {
    @Environment(AppStore.self) private var store
    let complete: () -> Void
    @State private var step = 0
    @State private var selected: Set<String> = []
    @State private var custom = ""
    @State private var journals: Set<String> = []
    @State private var notice = ""
    private let topics = ["Molecular Biology", "Genomics", "Evolutionary Biology", "Neuroscience", "Medicine", "Immunology", "Biochemistry", "Bioinformatics", "Computational Biology", "Genetics", "Physics", "Chemistry", "Mathematics", "Psychology", "Computer Science", "Engineering"]
    private let journalNames = ["Nature", "Science", "Cell", "Nature Genetics", "Nature Neuroscience", "Nature Medicine", "PNAS", "eLife", "The Lancet", "NEJM", "Genome Biology", "PLOS Biology", "Nucleic Acids Research"]
    var body: some View { NavigationStack { List {
        Section { Text("A home for your curiosity.").font(.system(.largeTitle, design: .serif)); Text("Step \(step + 1) of 4 · You can change every choice later.").font(.caption).foregroundStyle(.secondary) }
        if step == 0 {
            Section("Choose your interests") { ForEach(topics, id: \.self) { topic in Button { if selected.contains(topic) { selected.remove(topic) } else { selected.insert(topic) } } label: { HStack { Text(topic); Spacer(); if selected.contains(topic) { Image(systemName: "checkmark").accessibilityLabel("Selected") } } } }
            Section("Add a custom interest") { TextField("Your research question or field", text: $custom); Button("Add interest") { if !custom.trimmingCharacters(in: .whitespaces).isEmpty { selected.insert(custom.trimmingCharacters(in: .whitespaces)); custom = "" } }; Text(selected.sorted().joined(separator: ", ")).font(.caption) }
        } else if step == 1 {
            Section("Follow journals") { ForEach(journalNames, id: \.self) { title in Button { if journals.contains(title) { journals.remove(title) } else { journals.insert(title) } } label: { HStack { Text(title); Spacer(); if journals.contains(title) { Image(systemName: "checkmark").accessibilityLabel("Selected") } } } }; Text("Following does not purchase access. Find additional journals in Profile.").font(.caption)
        } else if step == 2 {
            Section("Your institution, optionally") { Text("Keep your personal account as your institution changes. Use only university-approved access routes."); NavigationLink("Explore configured institutions") { InstitutionsView() } }
        } else {
            Section("Bring your library") { Text("Optionally connect your Zotero library with a scoped API key."); NavigationLink("Connect Zotero") { ZoteroView() } }
            Section { Text("Your feed uses selected interests, journal preferences, and recency. Behavioral personalization starts off.") }
        }
        if !notice.isEmpty { Text(notice).font(.caption) }
        Button(step == 3 ? "Open my research feed" : "Continue") { if step < 3 { step += 1 } else { Task { do { let preferences = Preferences(interests: selected.sorted(), journals: journals.sorted()); _ = try await store.request("user_preferences?user_id=eq." + store.owner, method: "PATCH", body: JSONEncoder().encode(preferences), database: true); complete() } catch { notice = error.localizedDescription } } } }
        if step > 0 { Button("Back") { step -= 1 } }
        Button("Set up later") { complete() }
    }.navigationTitle("Make it yours") } }
}
