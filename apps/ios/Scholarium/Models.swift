import Foundation
import SwiftData

struct Paper: Codable, Identifiable, Hashable {
    let id: String
    let title: String
    let authors: [String]
    let abstract: String
    let journal: String
    let published: String?
    let doi: String?
    let pmid: String?
    let kind: String
    let openAccess: Bool
    let retracted: Bool
    let citations: Int?
    let sources: [Source]
    let access: [AccessLink]
    struct Source: Codable, Hashable { let provider: String; let id: String; let url: String; let retrievedAt: String }
    struct AccessLink: Codable, Hashable { let url: String; let kind: String; let license: String? }
}
struct SearchResponse: Codable { let papers: [Paper]; let warnings: [String] }
struct Profile: Codable, Identifiable { let id: UUID; var username: String?; var display_name: String; var bio: String; var institution: String?; var visibility: String }
struct Preferences: Codable { var interests: [String] = []; var journals: [String] = []; var behavioral = false; var history_enabled = false }
struct SavedRow: Codable { let id: UUID; let user_id: UUID; let paper_id: String; let metadata: Paper; let status: String; let tags: [String]; let note: String; let revision: Int }
struct CollectionRow: Codable, Identifiable { let id: UUID; let name: String }
struct RequestRow: Codable, Identifiable { let id: UUID; let sender: UUID; let recipient: UUID }
struct ConnectionRow: Codable, Identifiable { let id: UUID; let user_a: UUID; let user_b: UUID }
struct MessageRow: Codable, Identifiable { let id: UUID; let sender: UUID; let body: String; let paper_id: String?; let created_at: String }

@Model final class LocalPaper {
    @Attribute(.unique) var key: String
    var owner: String
    var paperID: String
    var encoded: Data
    var status: String
    var note: String
    var tags: [String]
    var dirty: Bool
    var updatedAt: Date
    var remoteRevision: Int = 0
    init(paper: Paper, owner: String) throws {
        self.key = owner + ":" + paper.id; self.owner = owner; self.paperID = paper.id
        self.encoded = try JSONEncoder().encode(paper); self.status = "to_read"
        self.note = ""; self.tags = []; self.dirty = true; self.updatedAt = Date()
    }
    var paper: Paper? { try? JSONDecoder().decode(Paper.self, from: encoded) }
}

enum AppFailure: LocalizedError {
    case message(String)
    var errorDescription: String? { if case .message(let text) = self { return text }; return nil }
}
