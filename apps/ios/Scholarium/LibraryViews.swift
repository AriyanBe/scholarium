import SwiftUI
import SwiftData

struct LibraryView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.modelContext) private var context
    @Query(sort: \LocalPaper.updatedAt, order: .reverse) private var saved: [LocalPaper]
    @State private var query = ""
    @State private var filter = "all"
    private var visible: [LocalPaper] { saved.filter { $0.owner == store.owner && (filter == "all" || $0.status == filter) && (query.isEmpty || ($0.paper?.title ?? "").localizedCaseInsensitiveContains(query) || $0.note.localizedCaseInsensitiveContains(query) || $0.tags.contains(where: { $0.localizedCaseInsensitiveContains(query) })) } }
    var body: some View { NavigationStack { List {
        Picker("Reading status", selection: $filter) { Text("All").tag("all"); Text("To read").tag("to_read"); Text("Reading").tag("reading"); Text("Finished").tag("finished"); Text("Archived").tag("archived") }
        NavigationLink("Collections") { CollectionsView() }
        if visible.isEmpty { ContentUnavailableView("Your personal library", systemImage: "books.vertical", description: Text("Save a paper to keep its metadata available offline.")) }
        ForEach(visible) { item in if let paper = item.paper { NavigationLink { LibraryDetail(item: item, paper: paper) } label: { VStack(alignment: .leading) { PaperRow(paper: paper); if item.dirty { Text("Waiting to sync").font(.caption).foregroundStyle(.secondary) } } }.swipeActions { Button("Finished") { item.status = "finished"; item.dirty = true; try? context.save(); Task { await store.sync(context) } }.tint(.green) } } }
    }.navigationTitle("Library").searchable(text: $query).refreshable { await store.sync(context) } } }
}
struct LibraryDetail: View {
    @Bindable var item: LocalPaper
    let paper: Paper
    @Environment(AppStore.self) private var store
    @Environment(\.modelContext) private var context
    @State private var tags = ""
    var body: some View { Form {
        NavigationLink { ReaderView(paper: paper) } label: { PaperRow(paper: paper) }
        Picker("Status", selection: $item.status) { Text("To read").tag("to_read"); Text("Reading").tag("reading"); Text("Finished").tag("finished"); Text("Archived").tag("archived") }
        Section("Notes") { TextEditor(text: $item.note).frame(minHeight: 180).accessibilityLabel("Private notes") }
        Section("Tags, separated by commas") { TextField("genomics, review", text: $tags) }
        Button("Save changes") { item.tags = tags.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }; item.dirty = true; item.updatedAt = Date(); do { try context.save(); Task { await store.sync(context) } } catch { store.error = error.localizedDescription } }
        if item.dirty { NavigationLink("Review server version / resolve a sync conflict") { LibraryConflictView(item: item) } }
    }.navigationTitle("Library item").onAppear { tags = item.tags.joined(separator: ", ") }
        .onChange(of: item.note) { _, _ in item.dirty = true; item.updatedAt = Date() }
        .onChange(of: item.status) { _, _ in item.dirty = true; item.updatedAt = Date() }
    }
}
struct LibraryConflictView: View {
    @Bindable var item: LocalPaper
    @Environment(AppStore.self) private var store
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var remote: SavedRow?
    @State private var notice = ""
    @State private var confirmReplace = false
    var body: some View { Form {
        Section("Your device version") { Text(item.note.isEmpty ? "No note" : item.note); Text(item.status) }
        if let remote { Section("Server version") { Text(remote.note.isEmpty ? "No note" : remote.note); Text(remote.status); Text("Revision \(remote.revision)").font(.caption) }
            Button("Keep my device version and sync") { item.remoteRevision = remote.revision; item.dirty = true; item.updatedAt = Date(); Task { await store.sync(context); if !item.dirty { dismiss() } } }
            Button("Replace device version with server version", role: .destructive) { confirmReplace = true }
        }
        Text(notice).font(.caption)
    }.navigationTitle("Resolve conflict").task { do { var parts = URLComponents(); parts.queryItems = [URLQueryItem(name: "paper_id", value: "eq." + item.paperID)]; remote = try JSONDecoder().decode([SavedRow].self, from: await store.request("saved_papers?" + (parts.percentEncodedQuery ?? ""), database: true)).first; if remote == nil { notice = "No server version exists yet. Return to Library and pull to sync." } } catch { notice = error.localizedDescription } }
        .confirmationDialog("Replace your device edits?", isPresented: $confirmReplace) { Button("Use server version", role: .destructive) { if let remote { do { item.encoded = try JSONEncoder().encode(remote.metadata); item.note = remote.note; item.tags = remote.tags; item.status = remote.status; item.remoteRevision = remote.revision; item.dirty = false; try context.save(); dismiss() } catch { notice = error.localizedDescription } } } }
    }
}
struct CollectionsView: View {
    @Environment(AppStore.self) private var store
    @State private var collections: [CollectionRow] = []
    @State private var name = ""
    var body: some View { List { Section("New collection") { TextField("Collection name", text: $name); Button("Create") { Task { do { _ = try await store.request("collections", method: "POST", body: JSONSerialization.data(withJSONObject: ["name": name]), database: true); name = ""; await load() } catch { store.error = error.localizedDescription } } }.disabled(name.trimmingCharacters(in: .whitespaces).isEmpty) }; ForEach(collections) { row in NavigationLink(row.name) { CollectionContents(collection: row) } } }.navigationTitle("Collections").task { await load() } }
    private func load() async { do { collections = try JSONDecoder().decode([CollectionRow].self, from: await store.request("collections?select=id,name&order=name", database: true)) } catch { store.error = error.localizedDescription } }
}
struct CollectionContents: View {
    let collection: CollectionRow
    @Environment(AppStore.self) private var store
    @State private var papers: [Paper] = []
    var body: some View { List { ForEach(papers) { paper in NavigationLink { ReaderView(paper: paper) } label: { PaperRow(paper: paper) } }; if papers.isEmpty { Text("No papers in this collection yet.") } }.navigationTitle(collection.name).task { do { struct Item: Decodable { let saved_papers: SavedRow }; let data = try await store.request("collection_items?select=saved_papers(*)&collection_id=eq." + collection.id.uuidString, database: true); papers = try JSONDecoder().decode([Item].self, from: data).map { $0.saved_papers.metadata } } catch { store.error = error.localizedDescription } } }
}
struct CollectionPicker: View {
    let paper: Paper
    @Environment(AppStore.self) private var store
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var collections: [CollectionRow] = []
    var body: some View { NavigationStack { List { NavigationLink("Create a collection") { CollectionsView() }; ForEach(collections) { collection in Button(collection.name) { Task { do {
        try store.save(paper, context: context); await store.sync(context)
        var parts = URLComponents(); parts.queryItems = [URLQueryItem(name: "paper_id", value: "eq." + paper.id), URLQueryItem(name: "select", value: "id")]
        struct ID: Decodable { let id: UUID }; let ids = try JSONDecoder().decode([ID].self, from: await store.request("saved_papers?" + (parts.percentEncodedQuery ?? ""), database: true)); guard let id = ids.first?.id else { throw AppFailure.message("Sync this paper before adding it to a collection.") }
        _ = try await store.request("collection_items?on_conflict=collection_id,saved_paper_id", method: "POST", body: JSONSerialization.data(withJSONObject: ["collection_id": collection.id.uuidString, "saved_paper_id": id.uuidString]), database: true); dismiss()
    } catch { store.error = error.localizedDescription } } } } }.navigationTitle("Add to collection").toolbar { Button("Done") { dismiss() } }.task { do { collections = try JSONDecoder().decode([CollectionRow].self, from: await store.request("collections?select=id,name", database: true)) } catch { store.error = error.localizedDescription } } } }
}
