import SwiftUI

struct SearchView: View {
    @Environment(AppStore.self) private var store
    @State private var query = ""
    @State private var papers: [Paper] = []
    @State private var warnings: [String] = []
    @State private var recent = false
    @State private var open = false
    @State private var busy = false
    @State private var searched = false
    var body: some View { NavigationStack {
        List {
            Section { Toggle("Last two years", isOn: $recent); Toggle("Provider-reported open access", isOn: $open) }
            if busy { ProgressView("Searching scientific sources…") }
            ForEach(warnings, id: \.self) { Text($0).font(.caption).foregroundStyle(.secondary) }
            ForEach(papers) { paper in NavigationLink { ReaderView(paper: paper) } label: { PaperRow(paper: paper) } }
            if papers.isEmpty && !busy { ContentUnavailableView(searched ? "No results" : "Follow a question", systemImage: "magnifyingglass", description: Text(searched ? "Try a broader query or remove a filter." : "Search by title, author, DOI, PMID, or topic.")) }
        }.navigationTitle("Search").searchable(text: $query, prompt: "Tetrahymena comparative genomics")
            .onSubmit(of: .search) { Task { await search() } }
            .toolbar { Button("Search") { Task { await search() } }.disabled(busy || query.trimmingCharacters(in: .whitespaces).isEmpty) }
    } }
    private func search() async { busy = true; defer { busy = false }; searched = true; do { let result = try await store.search(query, recent: recent, open: open); papers = result.papers; warnings = result.warnings } catch { warnings = [error.localizedDescription] } }
}
struct DiscoverView: View {
    @Environment(AppStore.self) private var store
    @State private var papers: [Paper] = []
    @State private var warnings: [String] = []
    @State private var busy = false
    @State private var filter = "For You"
    private var displayed: [Paper] {
        switch filter { case "Preprints": return papers.filter { $0.kind == "preprint" }; case "Reviews": return papers.filter { $0.kind == "review" }; case "Latest": return papers.sorted { ($0.published ?? "") > ($1.published ?? "") }; default: return papers }
    }
    var body: some View { NavigationStack { List {
        Section { Text("Your daily perspective.").font(.system(.title2, design: .serif)); ScrollView(.horizontal) { HStack { ForEach(["For You", "Latest", "Reviews", "Preprints"], id: \.self) { value in Button(value) { filter = value }.buttonStyle(.bordered).tint(value == filter ? .accentColor : .secondary) } } }.scrollIndicators(.hidden) }
        if busy { ProgressView("Finding your next read…") }
        ForEach(warnings, id: \.self) { Text($0).font(.caption) }
        ForEach(displayed) { paper in NavigationLink { ReaderView(paper: paper) } label: { PaperRow(paper: paper) } }
        if !busy && displayed.isEmpty { ContentUnavailableView("Start with your interests", systemImage: "sparkles", description: Text("Choose interests and journals in Profile, then refresh. Results always come from scientific sources.")) }
    }.navigationTitle("Discover").task { await load() }.refreshable { await load() } } }
    private func load() async { busy = true; defer { busy = false }; do { let data = try await store.request("/v1/feed"); let response = try JSONDecoder().decode(SearchResponse.self, from: data); papers = response.papers; warnings = response.warnings } catch { warnings = [error.localizedDescription] } }
}
