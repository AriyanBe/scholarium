import {
  normalizeDOI,
  type Paper,
} from "../../../packages/shared-types/src/index.js";
import {
  ProviderHTTPError,
  request,
} from "../../../packages/source-adapters/src/http.js";

const activeReferences = new Map<string, Promise<unknown>>();
const origin = "https://api.zotero.org";

export class Zotero {
  constructor(
    private key: string,
    private userId?: string,
  ) {}

  private library(path: string) {
    if (!this.userId || !/^\d{1,20}$/.test(this.userId))
      throw Error("Invalid Zotero library identity");
    return new URL(`/users/${this.userId}/${path}`, origin);
  }

  private send(url: URL, options: RequestInit = {}) {
    return request(url, {
      ...options,
      redirect: "error",
      headers: {
        "Zotero-API-Key": this.key,
        "Zotero-API-Version": "3",
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  }

  async identity() {
    return (await this.send(new URL("/keys/current", origin))).json();
  }

  async collections() {
    return (await this.send(this.library("collections?limit=100"))).json();
  }

  async createCollection(name: string, writeToken: string) {
    const response = await this.send(this.library("collections"), {
      method: "POST",
      headers: { "Zotero-Write-Token": writeToken },
      body: JSON.stringify([{ name, parentCollection: false }]),
    });
    const result = await response.json();
    if (Object.keys(result.failed ?? {}).length)
      throw new Error("Zotero rejected the collection");
    return result;
  }

  async create(paper: Paper, writeToken: string, collectionKey?: string) {
    const doi = normalizeDOI(paper.doi);
    if (!doi) return this.save(paper, null, writeToken, collectionKey);
    // Serialize matching references across requests in this API process.
    const key = this.userId + ":" + doi;
    const previous = activeReferences.get(key);
    const current = Promise.resolve(previous)
      .catch(() => {})
      .then(() => this.save(paper, doi, writeToken, collectionKey));
    activeReferences.set(key, current);
    try {
      return await current;
    } finally {
      if (activeReferences.get(key) === current) activeReferences.delete(key);
    }
  }

  private async save(
    paper: Paper,
    doi: string | null,
    writeToken: string,
    collectionKey?: string,
  ) {
    if (doi) {
      const url = this.library("items");
      url.searchParams.set("q", doi);
      url.searchParams.set("qmode", "everything");
      url.searchParams.set("limit", "100");
      const existing = await (await this.send(url)).json();
      const match = existing.find(
        (item: any) => normalizeDOI(item.data?.DOI) === doi,
      );
      if (match) {
        const collections: string[] = match.data?.collections ?? [];
        if (!collectionKey || collections.includes(collectionKey))
          return {
            existing: match,
            duplicate: true,
            alreadyInCollection: true,
          };
        await this.update(match.key, match.version, {
          collections: [...collections, collectionKey],
        });
        return { existing: match, duplicate: true, addedToCollection: true };
      }
    }

    const response = await this.send(this.library("items"), {
      method: "POST",
      headers: { "Zotero-Write-Token": writeToken },
      body: JSON.stringify([
        {
          itemType: "journalArticle",
          title: paper.title,
          creators: paper.authors.map((name) => ({
            creatorType: "author",
            name,
          })),
          abstractNote: paper.abstract,
          publicationTitle: paper.journal,
          date: paper.published ?? "",
          DOI: doi ?? "",
          url: paper.sources[0]?.url ?? "",
          tags: [],
          collections: collectionKey ? [collectionKey] : [],
        },
      ]),
    });
    const body = await response.json();
    if (Object.keys(body.failed ?? {}).length)
      throw new Error(
        "Zotero rejected the reference; check write permission and collection",
      );
    return body;
  }

  private async update(
    itemKey: string,
    version: number,
    changes: Record<string, unknown>,
  ) {
    if (!/^[A-Z0-9]{8}$/.test(itemKey) || !Number.isSafeInteger(version))
      throw Error("Invalid Zotero item version");
    return this.send(this.library("items/" + itemKey), {
      method: "PATCH",
      headers: { "If-Unmodified-Since-Version": String(version) },
      body: JSON.stringify(changes),
    }).catch((error) => {
      if (error instanceof ProviderHTTPError && error.status === 412)
        throw Object.assign(
          new Error(
            "Zotero reference changed elsewhere. Retry to load its current version.",
          ),
          { statusCode: 409 },
        );
      throw error;
    });
  }
}
