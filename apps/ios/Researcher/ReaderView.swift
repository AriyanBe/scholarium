import SwiftUI
import SwiftData
import PDFKit
import UniformTypeIdentifiers
import CryptoKit
import SafariServices

struct BrowserView: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> SFSafariViewController { SFSafariViewController(url: url) }
    func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
}
struct ReaderView: View {
    let paper: Paper
    @Environment(AppStore.self) private var store
    @Environment(\.modelContext) private var context
    @State private var browser: URL?
    @State private var importing = false
    @State private var pdfURL: URL?
    @State private var routes: [Paper.AccessLink] = []
    @State private var notice = ""
    @State private var collectionSheet = false
    @State private var zoteroWriteToken = UUID().uuidString.replacingOccurrences(of: "-", with: "")
    var body: some View { ScrollView { VStack(alignment: .leading, spacing: 22) {
        Text(paper.kind == "preprint" ? "PREPRINT · NOT PEER REVIEWED" : paper.journal.uppercased()).font(.caption).foregroundStyle(.secondary)
        Text(paper.title).font(.system(.largeTitle, design: .serif))
        Text(paper.authors.joined(separator: ", ")).font(.subheadline).foregroundStyle(.secondary)
        Text(paper.published ?? "Publication date unavailable").font(.caption)
        if paper.retracted { Label("This record is flagged as retracted. Read the original notice before relying on it.", systemImage: "exclamationmark.triangle").foregroundStyle(.red) }
        Divider()
        Text("Abstract").font(.system(.title2, design: .serif))
        Text(paper.abstract.isEmpty ? "The provider did not supply an abstract." : paper.abstract).textSelection(.enabled)
        Text("This is the available abstract, not the full paper.").font(.caption).foregroundStyle(.secondary)
        if let doi = paper.doi { Text("DOI: " + doi).font(.caption).textSelection(.enabled) }
        Divider()
        Text("Read the original").font(.system(.title2, design: .serif))
        ForEach(Array(routes.enumerated()), id: \.offset) { _, route in
            if let url = URL(string: route.url), url.scheme == "https" { Button { browser = url } label: { Label(route.kind == "open-access" ? "Open-access route" : "Publisher or source", systemImage: "safari") }.frame(minHeight: 44) }
        }
        Text("Access depends on the destination and your permissions. Researcher does not bypass publisher restrictions.").font(.caption).foregroundStyle(.secondary)
        NavigationLink("Institutional access", destination: InstitutionsView())
        Button("Import an authorized PDF for offline reading") { importing = true }.frame(minHeight: 44)
        Text("Import only a document you are permitted to retain. It stays on this device.").font(.caption).foregroundStyle(.secondary)
        if let pdfURL { NavigationLink("Read saved PDF") { PDFReader(url: pdfURL, paperID: paper.id) } }
        Divider()
        ForEach(paper.sources, id: \.url) { source in if let url = URL(string: source.url), url.scheme == "https" { Link("Source: " + source.provider, destination: url) } }
        Link("NCBI disclaimer and copyright", destination: URL(string: "https://www.ncbi.nlm.nih.gov/About/disclaimer.html")!)
        if !notice.isEmpty { Text(notice).font(.caption).accessibilityAddTraits(.updatesFrequently) }
    }.padding(24).frame(maxWidth: 760).frame(maxWidth: .infinity) }.navigationTitle("Read").navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItemGroup(placement: .topBarTrailing) {
            Button { do { try store.save(paper, context: context); notice = "Saved to your library."; Task { await store.sync(context) } } catch { notice = error.localizedDescription } } label: { Label("Save paper", systemImage: "bookmark") }
            Menu { Button("Add to collection") { collectionSheet = true }; Button("Save reference to Zotero") { Task { do { struct Save: Encodable { let paper: Paper; let writeToken: String }; let data = try await store.request("/v1/zotero/items", method: "POST", body: JSONEncoder().encode(Save(paper: paper, writeToken: zoteroWriteToken))); let result = try JSONSerialization.jsonObject(with: data) as? [String: Any]; notice = result?["duplicate"] as? Bool == true ? "This DOI is already in your Zotero library." : "Zotero confirmed that your reference was saved." } catch { notice = error.localizedDescription } } }; ShareLink("Export RIS", item: Citation.ris(paper)); ShareLink("Export BibTeX", item: Citation.bibtex(paper)); if let doi = paper.doi { ShareLink("Share DOI", item: "https://doi.org/" + doi) } } label: { Label("More actions", systemImage: "ellipsis.circle") }
        } }
        .sheet(isPresented: Binding(get: { browser != nil }, set: { if !$0 { browser = nil } })) { if let browser { BrowserView(url: browser) } }
        .sheet(isPresented: $collectionSheet) { CollectionPicker(paper: paper) }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.pdf]) { result in
            do { let url = try result.get(); guard url.startAccessingSecurityScopedResource() else { throw AppFailure.message("Cannot access this file.") }; defer { url.stopAccessingSecurityScopedResource() }
                let destination = try PDFStorage.url(owner: store.owner, paperID: paper.id)
                let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
                guard size <= 100_000_000, PDFDocument(url: url) != nil else { throw AppFailure.message("Select a valid PDF smaller than 100 MB.") }
                // Atomic replacement preserves the old copy if reading fails.
                try Data(contentsOf: url).write(to: destination, options: [.atomic, .completeFileProtection])
                pdfURL = destination; notice = "PDF stored on this device."
            } catch { notice = error.localizedDescription }
        }
        .task {
            routes = paper.access
            if let local = try? PDFStorage.url(owner: store.owner, paperID: paper.id), FileManager.default.fileExists(atPath: local.path) { pdfURL = local }
            if let doi = paper.doi {
                do { var parts = URLComponents(); parts.queryItems = [URLQueryItem(name: "doi", value: doi)]; let data = try await store.request("/v1/access?" + (parts.percentEncodedQuery ?? ""), authenticated: false)
                    struct Resolution: Decodable { let routes: [Paper.AccessLink]; let warnings: [String] }
                    let resolution = try JSONDecoder().decode(Resolution.self, from: data); routes = resolution.routes; notice = resolution.warnings.joined(separator: ". ")
                } catch { notice = error.localizedDescription }
            }
        }
}
enum PDFStorage {
    static func url(owner: String, paperID: String) throws -> URL {
        let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("PDFs", isDirectory: true).appendingPathComponent(owner, isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        var directory = root; var values = URLResourceValues(); values.isExcludedFromBackup = true; try directory.setResourceValues(values)
        let digest = SHA256.hash(data: Data(paperID.utf8)).map { String(format: "%02x", $0) }.joined()
        return root.appendingPathComponent(digest + ".pdf")
    }
}
struct PDFCanvas: UIViewRepresentable {
    let view: PDFView
    func makeUIView(context: Context) -> PDFView { view.autoScales = true; view.displayMode = .singlePageContinuous; return view }
    func updateUIView(_ uiView: PDFView, context: Context) {}
}
struct PDFReader: View {
    let url: URL
    let paperID: String
    @Environment(AppStore.self) private var store
    @State private var view = PDFView()
    @State private var query = ""
    @State private var notice = ""
    @State private var note = ""
    @State private var addingNote = false
    var body: some View { VStack(spacing: 0) {
        PDFCanvas(view: view)
        if !notice.isEmpty { Text(notice).font(.caption).padding(8) }
    }.navigationTitle("PDF").navigationBarTitleDisplayMode(.inline)
        .searchable(text: $query, prompt: "Find in document")
        .onSubmit(of: .search) { if let selection = view.document?.findString(query, withOptions: .caseInsensitive).first { view.setCurrentSelection(selection, animate: true); view.go(to: selection) } else { notice = "No matching text found." } }
        .toolbar { ToolbarItemGroup(placement: .bottomBar) {
            Button { view.goToPreviousPage(nil) } label: { Label("Previous page", systemImage: "chevron.left") }
            Button { annotate(.highlight) } label: { Label("Highlight selection", systemImage: "highlighter") }
            Button { annotate(.underline) } label: { Label("Underline selection", systemImage: "underline") }
            Button { addingNote = true } label: { Label("Add note", systemImage: "note.text") }
            Button { saveProgress(); notice = "Page bookmarked on this device." } label: { Label("Bookmark page", systemImage: "bookmark") }
            Button { view.goToNextPage(nil) } label: { Label("Next page", systemImage: "chevron.right") }
        } }
        .alert("Page note", isPresented: $addingNote) { TextField("Note", text: $note); Button("Save") { if let page = view.currentPage { let annotation = PDFAnnotation(bounds: CGRect(x: 20, y: 20, width: 28, height: 28), forType: .text, withProperties: nil); annotation.contents = note; page.addAnnotation(annotation); persist(); note = "" } }; Button("Cancel", role: .cancel) {} }
        .onAppear { view.document = PDFDocument(url: url); let index = UserDefaults.standard.integer(forKey: progressKey); if let page = view.document?.page(at: index) { view.go(to: page) } }
        .onDisappear { persist(); saveProgress() }
    private var progressKey: String { "reading." + store.owner + "." + paperID }
    private func annotate(_ subtype: PDFAnnotationSubtype) {
        guard let selection = view.currentSelection else { notice = "Select text first."; return }
        for line in selection.selectionsByLine() { for page in line.pages { let annotation = PDFAnnotation(bounds: line.bounds(for: page), forType: subtype, withProperties: nil); annotation.color = .systemYellow.withAlphaComponent(0.4); page.addAnnotation(annotation) } }
        persist(); view.clearSelection()
    }
    private func persist() { guard let data = view.document?.dataRepresentation() else { return }; do { try data.write(to: url, options: [.atomic, .completeFileProtection]); notice = "Annotations saved on this device." } catch { notice = "Could not save annotations: " + error.localizedDescription } }
    private func saveProgress() { if let page = view.currentPage, let document = view.document { UserDefaults.standard.set(document.index(for: page), forKey: progressKey) } }
}
enum Citation {
    static func clean(_ text: String) -> String { ResearcherText.citationField(text) }
    static func ris(_ p: Paper) -> String { (["TY  - JOUR", "TI  - " + clean(p.title)] + p.authors.map { "AU  - " + clean($0) } + ["JO  - " + clean(p.journal), "PY  - " + String((p.published ?? "").prefix(4)), "DO  - " + (p.doi ?? ""), "ER  -"]).joined(separator: "\n") }
    static func bibtex(_ p: Paper) -> String { "@article{researcher,\n title={\(clean(p.title))},\n author={\(p.authors.map(clean).joined(separator: " and "))},\n journal={\(clean(p.journal))},\n doi={\(clean(p.doi ?? ""))}\n}" }
}
