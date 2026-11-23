import SwiftUI
import SwiftData

@main struct ScholariumApp: App {
    @State private var store = AppStore()
    var body: some Scene {
        WindowGroup { RootView().environment(store).tint(Color.accentColor) }
            .modelContainer(for: LocalPaper.self)
    }
}
struct RootView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.modelContext) private var context
    @Environment(\.scenePhase) private var phase
    @State private var onboarding = false
    var body: some View {
        @Bindable var store = store
        Group {
            if store.session == nil { AuthView() }
            else { TabView {
                DiscoverView().tabItem { Label("Discover", systemImage: "sparkle.magnifyingglass") }
                SearchView().tabItem { Label("Search", systemImage: "magnifyingglass") }
                LibraryView().tabItem { Label("Library", systemImage: "books.vertical") }
                ConnectionsView().tabItem { Label("Connections", systemImage: "person.2") }
                ProfileView().tabItem { Label("Profile", systemImage: "person.crop.circle") }
            }.safeAreaInset(edge: .top) { if store.offline { Text("Offline · Saved papers remain available").font(.caption).padding(8).frame(maxWidth: .infinity).background(.regularMaterial) } }
                .task { await store.sync(context) }
                .task(id: store.owner) { if !store.owner.isEmpty { onboarding = !UserDefaults.standard.bool(forKey: "onboarded." + store.owner) } }
                .sheet(isPresented: $onboarding) { OnboardingView { UserDefaults.standard.set(true, forKey: "onboarded." + store.owner); onboarding = false }.interactiveDismissDisabled() }
            }
        }
        .onChange(of: store.offline) { _, offline in if !offline { Task { await store.sync(context) } } }
        .onChange(of: phase) { _, phase in if phase == .active { Task { await store.sync(context) } } }
        .alert("Unable to complete", isPresented: Binding(get: { store.error != nil }, set: { if !$0 { store.error = nil } })) { Button("OK") { store.error = nil } } message: { Text(store.error ?? "") }
    }
}

struct PaperRow: View {
    let paper: Paper
    var body: some View { VStack(alignment: .leading, spacing: 10) {
        Text(paper.journal.uppercased()).font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
        Text(paper.title).font(.system(.title3, design: .serif)).foregroundStyle(.primary)
        Text(paper.authors.prefix(3).joined(separator: ", ")).font(.caption).foregroundStyle(.secondary).lineLimit(2)
        Text(paper.abstract).font(.subheadline).foregroundStyle(.secondary).lineLimit(3)
        HStack { Text(paper.published ?? "Date unavailable"); if paper.kind == "preprint" { Text("Preprint · not peer reviewed") }; if paper.openAccess { Image(systemName: "lock.open").accessibilityLabel("Provider reports open access") } }.font(.caption2)
        if paper.retracted { Label("Retraction reported — inspect the source", systemImage: "exclamationmark.triangle").font(.caption).foregroundStyle(.red) }
    }.padding(.vertical, 12).accessibilityElement(children: .combine) }
}
