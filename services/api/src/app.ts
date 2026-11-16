import Fastify, { type FastifyRequest } from "fastify";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import cors from "@fastify/cors";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { adapters } from "../../../packages/source-adapters/src/index.js";
import {
  deduplicate,
  rank,
  paperSchema,
  normalizeDOI,
  citation,
  type SourceAdapter,
  type SearchOptions,
} from "../../../packages/shared-types/src/index.js";
import { json } from "../../../packages/source-adapters/src/http.js";
import { seal, unseal, httpsURL } from "./security.js";
import { Zotero } from "./zotero.js";
import { MetadataCache } from "./cache.js";
import {
  fullText,
  scienceNews,
} from "../../../packages/source-adapters/src/reader.js";
import type {
  FullText,
  Follow,
} from "../../../packages/shared-types/src/web.js";
const searchSchema = z.object({
  q: z.string().trim().min(1).max(500),
  yearFrom: z.coerce.number().int().min(1600).max(2100).optional(),
  openAccess: z.enum(["true", "false"]).optional(),
});
const fail = (message: string, statusCode: number) =>
  Object.assign(new Error(message), { statusCode });
export async function buildApp(sources: SourceAdapter[] = adapters) {
  const cache = new MetadataCache<
    Awaited<ReturnType<SourceAdapter["search"]>>
  >();
  const articleCache = new MetadataCache<FullText>(3600000, 30);
  const newsCache = new MetadataCache<Awaited<ReturnType<typeof scienceNews>>>(
    900000,
    1,
  );
  const app = Fastify({
    logger: {
      redact: [
        "req.headers.authorization",
        "req.headers.cookie",
        "body.apiKey",
        "body.password",
      ],
      serializers: {
        req: (req) => ({
          method: req.method,
          url: String(req.url).split("?")[0],
        }),
      },
    },
    bodyLimit: 256000,
    trustProxy: false,
  });
  await app.register(helmet);
  await app.register(rateLimit, { max: 60, timeWindow: "1 minute" });
  await app.register(cors, {
    origin: process.env.WEB_ORIGIN || false,
    methods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });
  app.setErrorHandler((e, _req, reply) => {
    const error = e as Error & { statusCode?: number };
    if (e instanceof z.ZodError)
      return reply.code(400).send({
        error: "Invalid request",
        issues: e.issues.map((i) => ({ path: i.path, message: i.message })),
      });
    return reply.code(error.statusCode ?? 500).send({
      error:
        error.statusCode && error.statusCode < 500
          ? error.message
          : "Service unavailable; please retry",
    });
  });
  function client(token: string) {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY)
      throw fail("Authentication is not configured", 503);
    return createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_ANON_KEY,
      {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
  }
  function admin() {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)
      throw fail("Server configuration unavailable", 503);
    return createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }
  async function auth(req: FastifyRequest) {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw fail("Sign in required", 401);
    const db = client(token);
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) throw fail("Session expired", 401);
    return { db, user: data.user, token };
  }
  async function search(o: SearchOptions) {
    const settled = await Promise.allSettled(
      sources.map((s) =>
        cache.get(s.name + JSON.stringify(o), () => s.search(o)),
      ),
    );
    const warnings: string[] = [];
    const records = settled.flatMap((v, i) => {
      if (v.status === "fulfilled") return v.value.papers;
      warnings.push(`${sources[i]!.name} is unavailable`);
      return [];
    });
    let papers = deduplicate(records);
    if (o.openAccess) papers = papers.filter((p) => p.openAccess);
    if (o.yearFrom)
      papers = papers.filter(
        (p) => p.published && Number(p.published.slice(0, 4)) >= o.yearFrom!,
      );
    return { papers, warnings };
  }
  app.get("/health", async () => ({ status: "ok", version: "0.1.0" }));
  app.get("/v1/fulltext", async (req) => {
    const { doi: raw } = z
      .object({ doi: z.string().max(300) })
      .parse(req.query);
    const doi = normalizeDOI(raw);
    if (!doi || doi.includes('"')) throw fail("Invalid DOI", 400);
    return articleCache.get(doi, () => fullText(doi));
  });
  app.get("/v1/news", async () => ({
    ...(await newsCache.get("official", scienceNews)),
    attribution:
      "Official agency news; headlines and links only. News is not peer-reviewed research.",
  }));
  app.get("/v1/directory", async (req) => {
    const q = z
      .object({
        kind: z.enum(["author", "journal"]),
        q: z.string().trim().min(2).max(200),
      })
      .parse(req.query);
    const url = new URL(
      "https://api.openalex.org/" +
        (q.kind === "author" ? "authors" : "sources"),
    );
    url.searchParams.set("search", q.q);
    url.searchParams.set("per-page", "20");
    if (q.kind === "journal") url.searchParams.set("filter", "type:journal");
    if (process.env.OPENALEX_API_KEY)
      url.searchParams.set("api_key", process.env.OPENALEX_API_KEY);
    const data = await json(url);
    return {
      items: data.results.map((r: any) => ({
        id: r.id.split("/").pop(),
        name: r.display_name,
        detail:
          q.kind === "author"
            ? (r.last_known_institutions ?? [])
                .map((i: any) => i.display_name)
                .join(", ")
            : (r.issn ?? []).join(", "),
        url: r.orcid ?? r.homepage_url ?? r.id,
      })),
    };
  });
  app.get("/v1/paper", async (req) => {
    const { ref } = z.object({ ref: z.string().max(400) }).parse(req.query);
    const doi = normalizeDOI(ref.replace(/^doi:/, ""));
    const pmid = /^pmid:\d+$/.test(ref) ? ref.slice(5) : null;
    const result = await search({ query: doi ?? pmid ?? ref, limit: 10 });
    const paper = result.papers.find((p) =>
      doi ? p.doi === doi : pmid ? p.pmid === pmid : p.id === ref,
    );
    if (!paper)
      throw fail(
        "Paper not found in the available sources. Reopen it from search or your library.",
        404,
      );
    return { paper };
  });
  app.get("/v1/journals", async (req) => {
    const { q } = z
      .object({ q: z.string().trim().min(2).max(200) })
      .parse(req.query);
    const url = new URL("https://api.crossref.org/journals");
    url.searchParams.set("query", q);
    url.searchParams.set("rows", "20");
    if (process.env.CONTACT_EMAIL)
      url.searchParams.set("mailto", process.env.CONTACT_EMAIL);
    const data = await json(url);
    return {
      journals: data.message.items.map((j: any) => ({
        title: j.title,
        publisher: j.publisher ?? null,
        issn: j.ISSN ?? [],
        url: j.ISSN?.[0]
          ? `https://portal.issn.org/resource/ISSN/${j.ISSN[0]}`
          : null,
      })),
      source: "Crossref",
    };
  });
  app.get("/v1/search", async (req) => {
    const q = searchSchema.parse(req.query);
    return search({
      query: q.q,
      yearFrom: q.yearFrom,
      openAccess: q.openAccess === "true",
      limit: 15,
    });
  });
  app.get("/v1/feed", async (req) => {
    const { db, user } = await auth(req);
    const { data, error } = await db
      .from("user_preferences")
      .select("*")
      .eq("user_id", user.id)
      .single();
    if (error) throw fail("Preferences unavailable", 503);
    const interests: string[] = data.interests;
    const result = await search({
      query: interests.slice(0, 3).join(" OR ") || "science",
      limit: 15,
    });
    const { data: followRows, error: followError } = await db
      .from("research_follows")
      .select("*");
    if (followError)
      result.warnings.push(
        "Following is unavailable; apply the web application migration.",
      );
    const follows = (followRows ?? []) as Follow[];
    const openalex = sources.find((s) => s.name === "openalex");
    if (openalex && follows.length) {
      const queries = [
        {
          authorIds: follows
            .filter((f) => f.kind === "author")
            .map((f) => f.provider_id),
        },
        {
          sourceIds: follows
            .filter((f) => f.kind === "journal")
            .map((f) => f.provider_id),
        },
      ].filter((q) => (q.authorIds ?? q.sourceIds ?? []).length);
      for (const q of queries) {
        try {
          const page = await openalex.search({ query: "", limit: 20, ...q });
          result.papers = deduplicate([...result.papers, ...page.papers]);
        } catch {
          result.warnings.push(
            "Publications from a followed source could not be retrieved.",
          );
        }
      }
    }
    return {
      ...result,
      papers: rank(result.papers, {
        interests,
        journals: [
          ...data.journals,
          ...follows.filter((f) => f.kind === "journal").map((f) => f.label),
        ],
        behavioral: data.behavioral,
      }),
    };
  });
  app.get("/v1/access", async (req) => {
    const q = z.object({ doi: z.string() }).parse(req.query);
    const doi = normalizeDOI(q.doi);
    if (!doi) throw fail("Invalid DOI", 400);
    const routes: { url: string; kind: string; license: string | null }[] = [
      { url: `https://doi.org/${doi}`, kind: "publisher", license: null },
    ];
    const warnings: string[] = [];
    if (process.env.UNPAYWALL_EMAIL) {
      try {
        const u = new URL(
          `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}`,
        );
        u.searchParams.set("email", process.env.UNPAYWALL_EMAIL);
        const x = await json(u);
        for (const loc of x.oa_locations ?? []) {
          const url = httpsURL(loc.url_for_pdf || loc.url);
          if (url)
            routes.unshift({
              url,
              kind: "open-access",
              license: loc.license ?? null,
            });
        }
      } catch {
        warnings.push("Open-access lookup unavailable");
      }
    } else warnings.push("Unpaywall is not configured");
    return { routes, warnings, accessConfirmed: false };
  });
  app.get("/v1/citation", async (req, reply) => {
    const q = z
      .object({ doi: z.string(), format: z.enum(["ris", "bibtex"]) })
      .parse(req.query);
    const doi = normalizeDOI(q.doi);
    if (!doi) throw fail("Invalid DOI", 400);
    const result = await search({ query: doi, limit: 5 });
    const p = result.papers.find((p) => p.doi === doi);
    if (!p) throw fail("Citation metadata unavailable", 404);
    return reply.type("text/plain; charset=utf-8").send(citation(p, q.format));
  });
  app.post("/v1/zotero/connect", async (req) => {
    const { user } = await auth(req);
    const { apiKey } = z
      .object({ apiKey: z.string().min(16).max(256) })
      .parse(req.body);
    const identity = await new Zotero(apiKey).identity();
    if (
      !identity.userID ||
      !identity.access?.user?.library ||
      !identity.access?.user?.write
    )
      throw fail("A personal library key with write access is required", 400);
    const ciphertext = seal(
      apiKey,
      user.id,
      process.env.INTEGRATION_ENCRYPTION_KEY ?? "",
    );
    const { error } = await admin()
      .from("external_integrations")
      .upsert(
        {
          user_id: user.id,
          provider: "zotero",
          external_user_id: String(identity.userID),
          ciphertext,
        },
        { onConflict: "user_id,provider" },
      );
    if (error) throw fail("Could not store connection", 503);
    return { connected: true, userID: identity.userID };
  });
  async function zotero(req: FastifyRequest) {
    const { user } = await auth(req);
    const { data, error } = await admin()
      .from("external_integrations")
      .select("*")
      .eq("user_id", user.id)
      .eq("provider", "zotero")
      .single();
    if (error || !data) throw fail("Connect Zotero first", 409);
    return new Zotero(
      unseal(
        data.ciphertext,
        user.id,
        process.env.INTEGRATION_ENCRYPTION_KEY ?? "",
      ),
      data.external_user_id,
    );
  }
  app.get("/v1/zotero/collections", async (req) =>
    (await zotero(req)).collections(),
  );
  app.post("/v1/zotero/collections", async (req) => {
    const body = z
      .object({
        name: z.string().trim().min(1).max(200),
        writeToken: z.string().regex(/^[a-zA-Z0-9]{32}$/),
      })
      .parse(req.body);
    return (await zotero(req)).createCollection(body.name, body.writeToken);
  });
  app.post("/v1/zotero/items", async (req) => {
    const body = z
      .object({
        paper: paperSchema,
        collectionKey: z
          .string()
          .regex(/^[A-Z0-9]{8}$/)
          .optional(),
        writeToken: z.string().regex(/^[a-zA-Z0-9]{32}$/),
      })
      .parse(req.body);
    return (await zotero(req)).create(
      body.paper,
      body.writeToken,
      body.collectionKey,
    );
  });
  app.delete("/v1/zotero", async (req) => {
    const { user } = await auth(req);
    const { error } = await admin()
      .from("external_integrations")
      .delete()
      .eq("user_id", user.id)
      .eq("provider", "zotero");
    if (error) throw fail("Disconnect failed", 503);
    return { disconnected: true };
  });
  app.get("/v1/account/export", async (req) => {
    const { db, user } = await auth(req);
    const tables = [
      "profiles",
      "user_preferences",
      "saved_papers",
      "collections",
      "collection_items",
      "annotations",
      "reading_progress",
      "saved_searches",
      "journal_follows",
      "author_follows",
      "blocks",
      "reports",
      "notifications",
      "institutional_connections",
      "research_follows",
    ];
    const result: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      account: { id: user.id, email: user.email, createdAt: user.created_at },
    };
    for (const table of tables) {
      const rows: unknown[] = [];
      for (let start = 0; ; start += 500) {
        const { data, error } = await db
          .from(table)
          .select("*")
          .eq(table === "profiles" ? "id" : "user_id", user.id)
          .range(start, start + 499);
        if (error) throw fail("Export failed; no partial export issued", 503);
        rows.push(...data);
        if (data.length < 500) break;
      }
      result[table] = rows;
    }
    // Export only the requester's relationship records and authored messages;
    // never use a service-role read that could collect someone else's private notes.
    for (const table of [
      "connection_requests",
      "connections",
      "messages",
      "shared_items",
    ]) {
      const rows: unknown[] = [];
      for (let start = 0; ; start += 500) {
        let query = db.from(table).select("*");
        if (table === "connection_requests")
          query = query.or(`sender.eq.${user.id},recipient.eq.${user.id}`);
        else if (table === "connections")
          query = query.or(`user_a.eq.${user.id},user_b.eq.${user.id}`);
        else query = query.eq("sender", user.id);
        const { data, error } = await query
          .order("id")
          .range(start, start + 499);
        if (error) throw fail("Export failed; no partial export issued", 503);
        rows.push(...data);
        if (data.length < 500) break;
      }
      result[table] = rows;
    }
    return result;
  });
  app.delete("/v1/account", async (req) => {
    const { user, token } = await auth(req);
    z.object({ confirmation: z.literal("DELETE") }).parse(req.body);
    const claims = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString(),
    );
    if (
      !user.last_sign_in_at ||
      Date.now() - Date.parse(user.last_sign_in_at) > 5 * 60 * 1000 ||
      !claims.iat
    )
      throw fail("Sign in again before deleting your account", 403);
    const { error } = await admin().auth.admin.deleteUser(user.id);
    if (error) throw fail("Account deletion failed", 503);
    return { deleted: true };
  });
  return app;
}
