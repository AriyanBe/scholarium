import type { Paper } from "../../../packages/shared-types/src/index.js";
import { request } from "../../../packages/source-adapters/src/http.js";
export class Zotero {
  constructor(
    private key: string,
    private userId?: string,
  ) {}
  async identity() {
    return (
      await request(new URL("https://api.zotero.org/keys/current"), {
        headers: this.headers(),
      })
    ).json();
  }
  private headers() {
    return {
      "Zotero-API-Key": this.key,
      "Zotero-API-Version": "3",
      "Content-Type": "application/json",
    };
  }
  async collections() {
    return (
      await request(
        new URL(
          `https://api.zotero.org/users/${this.userId}/collections?limit=100`,
        ),
        { headers: this.headers() },
      )
    ).json();
  }
  async createCollection(name: string, writeToken: string) {
    const response = await request(
      new URL(`https://api.zotero.org/users/${this.userId}/collections`),
      {
        method: "POST",
        headers: { ...this.headers(), "Zotero-Write-Token": writeToken },
        body: JSON.stringify([{ name, parentCollection: false }]),
      },
    );
    const result = await response.json();
    if (Object.keys(result.failed ?? {}).length)
      throw new Error("Zotero rejected the collection");
    return result;
  }
  async create(p: Paper, writeToken: string, collectionKey?: string) {
    if (p.doi) {
      const url = new URL(`https://api.zotero.org/users/${this.userId}/items`);
      url.searchParams.set("q", p.doi);
      url.searchParams.set("qmode", "everything");
      url.searchParams.set("limit", "100");
      const existing = await (
        await request(url, { headers: this.headers() })
      ).json();
      const match = existing.find(
        (item: any) =>
          String(item.data?.DOI ?? "").toLowerCase() === p.doi?.toLowerCase(),
      );
      if (match) return { existing: match, duplicate: true };
    }
    const data = {
      itemType: "journalArticle",
      title: p.title,
      creators: p.authors.map((name) => ({ creatorType: "author", name })),
      abstractNote: p.abstract,
      publicationTitle: p.journal,
      date: p.published ?? "",
      DOI: p.doi ?? "",
      url: p.sources[0]?.url ?? "",
      tags: [],
      collections: collectionKey ? [collectionKey] : [],
    };
    const res = await request(
      new URL(`https://api.zotero.org/users/${this.userId}/items`),
      {
        method: "POST",
        headers: { ...this.headers(), "Zotero-Write-Token": writeToken },
        body: JSON.stringify([data]),
      },
    );
    const body = await res.json();
    if (Object.keys(body.failed ?? {}).length)
      throw new Error(
        "Zotero rejected the reference; check write permission and collection",
      );
    return body;
  }
  async update(
    itemKey: string,
    version: number,
    changes: Record<string, unknown>,
  ) {
    // A stale version gets HTTP 412; never silently retry by overwriting newer data.
    return request(
      new URL(`https://api.zotero.org/users/${this.userId}/items/${itemKey}`),
      {
        method: "PATCH",
        headers: {
          ...this.headers(),
          "If-Unmodified-Since-Version": String(version),
        },
        body: JSON.stringify(changes),
      },
    );
  }
}
