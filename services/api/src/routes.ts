import { profileOrcid } from "../../../packages/shared-types/src/orcid.js";
import { isAvatarId, type AvatarId } from "../../../packages/shared-types/src/avatars.js";
import { pdfSourceHeader, legacyPdfSourceHeader } from "../../../packages/shared-types/src/pdf.js";
import { supabasePublicConfig, supabaseSecretKey } from "./config.js";
import { ApiRouter, type ApiRequest } from "./transport.js";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  adapters,
  openAlexWorks,
} from "../../../packages/source-adapters/src/index.js";
import {
  deduplicate,
  rank,
  paperSchema,
  normalizeDOI,
  citation,
  type Paper,
  type SourceAdapter,
  type SearchOptions,
} from "../../../packages/shared-types/src/index.js";
import { json } from "../../../packages/source-adapters/src/http.js";
import { seal, unseal } from "./security.js";
import {
  accessDOI,
  discoverPDFs,
  retrievePDF,
  type PDFDiscovery,
} from "./pdf.js";
import { Zotero } from "./zotero.js";
import { registerLibraryBackup } from "./library-backup.js";
import { MetadataCache } from "./cache.js";
import { within } from "../../../packages/shared-types/src/deadline.js";
import {
  accountUsername,
  onboardingInput, usernameInput,
  onboardingStatus,
} from "../../../packages/shared-types/src/onboarding.js";
import { registerDiscovery } from "./discovery.js";
import { registerIntelligence } from "./intelligence.js";
import { registerWorkspace } from "./workspace.js";
import {
  bibliographyInput,
  citationImportInput,
  formatBibliography,
  parseCitations,
} from "./citations.js";
import { paperResources } from "../../../packages/source-adapters/src/resources.js";
import { lookupPublicationNotices } from "../../../packages/source-adapters/src/publication-status.js";
import {
  fullText,
  scienceNews,
} from "../../../packages/source-adapters/src/reader.js";
import type {
  FullText,
  Follow,
} from "../../../packages/shared-types/src/web.js";
import { canonicalPaperId } from "../../../packages/shared-types/src/web.js";
const searchSchema = z.object({
  q: z.string().trim().min(1).max(500),
  yearFrom: z.coerce.number().int().min(1600).max(2100).optional(),
  openAccess: z.enum(["true", "false"]).optional(),
});
const fail = (message: string, statusCode: number) =>
  Object.assign(new Error(message), { statusCode });
class AuthDependencyError extends Error {
  readonly statusCode = 503;
  constructor(
    readonly code:
      "AUTH_UNAVAILABLE" | "PROFILE_SCHEMA_UNAVAILABLE" | "PROFILE_UNAVAILABLE",
    message: string,
  ) {
    super(message);
  }
}
export async function createApi(sources: SourceAdapter[] = adapters) {
  const cache = new MetadataCache<
    Awaited<ReturnType<SourceAdapter["search"]>>
  >();
  const articleCache = new MetadataCache<FullText>(3600000, 30, article => !article.partial);
  const resourceCache = new MetadataCache<
    Awaited<ReturnType<typeof paperResources>>
  >(300000, 100);
  const publicationCache = new MetadataCache<
    Awaited<ReturnType<typeof lookupPublicationNotices>>
  >(900000, 200);
  const accessCache = new MetadataCache<PDFDiscovery>(60_000, 100);
  let activePDFs = 0;
  const newsCache = new MetadataCache<Awaited<ReturnType<typeof scienceNews>>>(
    900000,
    1,
  );
  const app = new ApiRouter();
  app.setErrorHandler((e, _req, reply) => {
    const error = e as Error & { statusCode?: number };
    if (e instanceof AuthDependencyError)
      return reply
        .header("Cache-Control", "private, no-store")
        .code(503)
        .send({ error: e.message, code: e.code });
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
    if (
      !process.env.SUPABASE_URL ||
      !(process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY)
    )
      throw new AuthDependencyError(
        "AUTH_UNAVAILABLE",
        "Authentication setup is incomplete. Contact support, or check the API Supabase configuration if you run Scholarium.",
      );
    return createClient(process.env.SUPABASE_URL, supabasePublicConfig().key, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  function admin() {
    if (
      !process.env.SUPABASE_URL ||
      !(
        process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
      )
    )
      throw fail("Server configuration unavailable", 503);
    return createClient(process.env.SUPABASE_URL, supabaseSecretKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  async function identity(req: ApiRequest) {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw fail("Sign in required", 401);
    const db = client(token);
    const { data, error } = await db.auth.getUser(token);
    if (
      error &&
      (error.name === "AuthRetryableFetchError" ||
        error.status === 429 ||
        (error.status ?? 0) >= 500)
    )
      throw new AuthDependencyError(
        "AUTH_UNAVAILABLE",
        "The sign-in service is temporarily unavailable. Retry in a moment.",
      );
    if (error || !data.user) throw fail("Session expired", 401);
    return { db, user: data.user, token };
  }
  async function readOnboarding(
    db: ReturnType<typeof client>,
    req: ApiRequest,
  ) {
    const { data, error } = await db.rpc("profile_onboarding_status");
    const status = onboardingStatus.safeParse(data);
    if (error || !status.success) {
      const missingSchema =
        error?.code === "PGRST202" || error?.code === "42883";
      req.log.warn(
        {
          reason: missingSchema
            ? "missing_onboarding_rpc"
            : "profile_status_failed",
        },
        "Profile status check failed",
      );
      if (missingSchema)
        throw new AuthDependencyError(
          "PROFILE_SCHEMA_UNAVAILABLE",
          "The profile database setup is incomplete. Contact support, or verify the onboarding migration if you run Scholarium.",
        );
      throw new AuthDependencyError(
        "PROFILE_UNAVAILABLE",
        "The profile service is temporarily unavailable. Retry in a moment.",
      );
    }
    return status.data;
  }
  async function auth(req: ApiRequest) {
    const session = await identity(req);
    if (!(await readOnboarding(session.db, req)).complete)
      throw fail("Complete your Scholarium profile first.", 403);
    return session;
  }
  app.get("/v1/onboarding", async (req, reply) => {
    const { db, user } = await identity(req);
    reply.header("Cache-Control", "private, no-store");
    const status = await readOnboarding(db, req);
    if (status.complete) return status;
    const { data, error } = await db.from("profiles").select("position").eq("id", user.id).maybeSingle();
    if (error) throw fail("Profile unavailable",503);
    return { ...status, position: data?.position ?? null };
  });
  app.post("/v1/onboarding", async (req, reply) => {
    const { db, user } = await identity(req);
    const input = onboardingInput.parse(req.body);
    if (input.position !== undefined) {
      const saved = await db.from("profiles").update({position: input.position}).eq("id",user.id).select("id").single();
      if (saved.error) throw fail("Could not save position",503);
    }
    const { error } = await db.rpc("complete_profile_onboarding", {
      name_input: input.displayName,
      interests_input: input.interests,
      acknowledged: input.acknowledged,
    });
    if (error) {
      if (error.code === "22023")
        throw fail("Check your profile details and try again.", 400);
      throw fail("Your profile could not be saved. Please retry.", 503);
    }
    reply.header("Cache-Control", "private, no-store");
    return readOnboarding(db, req);
  });
  app.get("/v1/profile-identity", {config:{rateLimit:{max:30,timeWindow:"1 minute"}}}, async (req, reply) => {
    const {db} = await auth(req);
    const {id} = z.object({id:z.uuid()}).parse(req.query);
    reply.header("Cache-Control","private, no-store");
    // Resolve Auth metadata only after the caller's RLS-scoped profile lookup succeeds.
    const visible = await db.from("profiles").select("id,orcid").eq("id",id).maybeSingle();
    if (visible.error) throw fail("Profile unavailable",503);
    if (!visible.data) throw fail("Profile unavailable",404);
    const {data,error} = await admin().auth.admin.getUserById(id);
    if (error || !data.user) throw fail("Identity unavailable",503);
    const avatar: unknown = data.user.app_metadata?.scientist_avatar;
    return {avatar:isAvatarId(avatar) ? avatar : null, orcid:profileOrcid(data.user,visible.data.orcid)};
  });
  app.post("/v1/account/avatar", async (req) => {
    const { user } = await auth(req);
    const { avatar } = z.object({ avatar: z.custom<AvatarId>(isAvatarId).nullable() }).strict().parse(req.body);
    const { error } = await admin().auth.admin.updateUserById(user.id, {
      app_metadata: { scientist_avatar: avatar },
    });
    if (error) throw fail("Could not save avatar", 503);
    return { avatar };
  });
  app.post("/v1/account/username/check", {config:{rateLimit:{max:10,timeWindow:"1 minute"}}}, async req => {
    const {user} = await auth(req);
    const {username} = z.object({username:usernameInput}).strict().parse(req.body);
    const result = await admin().from("profiles").select("id").ilike("username",username.replaceAll("_","\\_")).neq("id",user.id).limit(1);
    if(result.error) throw fail("Username availability is unavailable.",503);
    return {available:result.data.length===0};
  });
  app.post("/v1/account/username", {config:{rateLimit:{max:10,timeWindow:"1 minute"}}}, async req => {
    const {user,db} = await auth(req);
    const {username} = z.object({username:usernameInput}).strict().parse(req.body);
    const {data,error} = await db.from("profiles").update({username}).eq("id",user.id).select("username").single();
    if(error?.code==="23505") throw fail("That username is already taken.",409);
    if(error) throw fail("Username changes are unavailable.",503);
    return {username:data.username};
  });
  registerLibraryBackup(app, auth);
  registerWorkspace(app, auth);
  app.post(
    "/v1/citation-preview",
    { config: { rateLimit: { max: 12, timeWindow: "1 minute" } } },
    async (req) => {
      await auth(req);
      const input = citationImportInput.parse(req.body);
      try {
        return parseCitations(input);
      } catch (error) {
        throw fail(
          input.format === "manual" && error instanceof Error
            ? error.message
            : "Unable to parse the file. Use BibTeX without macros or RIS, with up to 100 references.",
          400,
        );
      }
    },
  );
  app.post(
    "/v1/bibliography",
    { config: { rateLimit: { max: 12, timeWindow: "1 minute" } } },
    async (req) => {
      await auth(req);
      return { text: formatBibliography(bibliographyInput.parse(req.body)) };
    },
  );
  async function search(o: SearchOptions, budget?: number) {
    const settled = await Promise.allSettled(
      sources.map((s) => {
        const found = cache.get(s.name + JSON.stringify(o), () => s.search(o));
        return budget ? within(found, budget, "Provider timed out") : found;
      }),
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
  registerDiscovery(app, auth, search);
  app.get("/health", async () => ({ status: "ok", version: "0.1.0" }));
  app.get("/v1/fulltext", async (req, reply) => {
    const { doi: raw } = z
      .object({ doi: z.string().max(300) })
      .parse(req.query);
    const doi = normalizeDOI(raw);
    if (!doi || doi.includes('"')) throw fail("Invalid DOI", 400);
    try {
      return await articleCache.get(doi, () => fullText(doi));
    } catch {
      return reply.code(503).send({ error: "Full-text provider temporarily unavailable. Please try again shortly." });
    }
  });
  app.get("/v1/paper-resources", async (req) => {
    const { doi: raw } = z
      .object({ doi: z.string().max(300) })
      .parse(req.query);
    const doi = normalizeDOI(raw);
    if (!doi || /[\u0000-\u001f\u007f]/.test(doi))
      throw fail("Invalid DOI", 400);
    return resourceCache.get(doi, () => paperResources(doi));
  });
  app.get(
    "/v1/publication-status",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req) => {
      const { doi: raw } = z
        .object({ doi: z.string().max(300) })
        .parse(req.query);
      const doi = normalizeDOI(raw);
      if (!doi) throw fail("Invalid DOI", 400);
      return {
        notices: await publicationCache.get(doi, () =>
          lookupPublicationNotices(doi),
        ),
      };
    },
  );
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
  async function resolvePaper(ref: string) {
    const work = /^(?:https:\/\/openalex\.org\/)?(W\d{1,20})$/i
      .exec(ref)?.[1]
      ?.toUpperCase();
    if (work) {
      const result = await cache.get("work:" + work, async () => {
        const { works } = await openAlexWorks({
          query: "",
          workIds: [work],
          limit: 1,
        });
        return { papers: works.map(({ paper }) => paper) };
      });
      const found = result.papers.find(
        (paper) => paper.id === "https://openalex.org/" + work,
      );
      if (found) return found;
      throw fail("OpenAlex work unavailable.", 404);
    }
    let doi = normalizeDOI(ref.replace(/^doi:/, ""));
    let pmid = /^pmid:\d+$/.test(ref) ? ref.slice(5) : null;
    if (/^pmcid:PMC\d{1,12}$/i.test(ref)) {
      const pmcid = ref.slice(6).toUpperCase();
      const url = new URL(
        "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
      );
      url.search = new URLSearchParams({
        query: "PMCID:" + pmcid,
        format: "json",
        pageSize: "5",
      }).toString();
      const data = await json(url);
      const record = data.resultList?.result?.find(
        (item: { pmcid?: string }) => item.pmcid === pmcid,
      );
      doi = normalizeDOI(record?.doi);
      pmid = /^\d{1,12}$/.test(record?.pmid ?? "") ? record.pmid : null;
      if (!doi && !pmid)
        throw fail(
          "No matching DOI or PMID for this PMCID in Europe PMC.",
          404,
        );
    }
    const result = await search({
      query: doi ?? (pmid ? pmid + "[uid]" : ref),
      limit: 10,
    });
    const paper = result.papers.find((p) =>
      doi ? p.doi === doi : pmid ? p.pmid === pmid : p.id === ref,
    );
    if (!paper)
      throw fail(
        "Paper not found in the available sources. Reopen it from search or your library.",
        404,
      );
    return paper;
  }
  app.get("/v1/paper", async (req) => {
    const { ref } = z.object({ ref: z.string().max(400) }).parse(req.query);
    return { paper: await resolvePaper(ref) };
  });
  registerIntelligence(app, auth, resolvePaper, (doi) =>
    articleCache.get(doi, () => fullText(doi)),
  );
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
    const { page, category } = z
      .object({ category: z.enum(["for-you", "latest", "reviews", "preprints"]).default("for-you"), page: z.coerce.number().int().min(1).max(5).default(1) })
      .parse(req.query);
    if (category !== "for-you") {
      const today = new Date().toISOString().slice(0,10);
      const since = new Date(Date.parse(today) - 365 * 86_400_000).toISOString().slice(0, 10);
      const kind = category === "reviews" ? "review" : category === "preprints" ? "preprint" : undefined;
      const providers = sources.filter(source => ["openalex","pubmed"].includes(source.name));
      const results = await Promise.allSettled(providers.map(source => {
        const options: SearchOptions = {
          query: source.name === "pubmed" ? (kind ? kind + "[Publication Type]" : "all[sb]") : "",
          publishedFrom: since, publishedTo: today, articleKind: kind, sort: "publication_date:desc", limit: 100,
        };
        return within(cache.get(source.name + JSON.stringify(options), () => source.search(options)), 7000, "Provider timed out");
      }));
      const warnings = results.flatMap((r,i) => r.status === "rejected" ? [providers[i]!.name + " is unavailable"] : []);
      if (!providers.length || warnings.length === providers.length) throw fail("Publication providers unavailable",503);
      const papers = deduplicate(results.flatMap(r => r.status === "fulfilled" ? r.value.papers : []))
        .filter(p => !p.retracted && p.published && p.published <= today && (!kind || p.kind === kind))
        .sort((a,b) => b.published!.localeCompare(a.published!) || a.id.localeCompare(b.id));
      const end = page * 20;
      return { papers: papers.slice(end - 20, end), warnings, nextPage: page < 5 && papers.length > end ? page + 1 : null };
    }
    const [{ data, error }, { data: followRows, error: followError }] =
      await Promise.all([
        db
          .from("user_preferences")
          .select("interests,journals")
          .eq("user_id", user.id)
          .single(),
        db
          .from("research_follows")
          .select("kind,provider_id")
          .eq("user_id", user.id)
          .order("id")
          .limit(100),
      ]);
    if (error) throw fail("Preferences unavailable", 503);
    const interests: string[] = data.interests;
    const query = interests
      .slice(0, 3)
      .map((item) => item.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim())
      .filter(Boolean)
      .join(" OR ");
    const result = query
      ? await search({ query, limit: 60 }, 7000)
      : { papers: [], warnings: [] };
    if (followError)
      result.warnings.push("Your followed sources could not be loaded.");
    const follows = (followRows ?? []) as Pick<
      Follow,
      "kind" | "provider_id"
    >[];
    const openalex = sources.find((s) => s.name === "openalex");
    const aliases = (paper: Paper) => [
      canonicalPaperId(paper),
      paper.id,
      ...(paper.pmid ? [`pmid:${paper.pmid}`, `pubmed:${paper.pmid}`] : []),
      ...paper.sources
        .filter((source) => source.provider === "openalex")
        .map((source) => source.id),
    ];
    const followedPapers = {
      author: new Set<string>(),
      journal: new Set<string>(),
    };
    if (openalex && follows.length) {
      for (const kind of ["author", "journal"] as const) {
        const ids = [
          ...new Set(
            follows
              .filter(
                (follow) =>
                  follow.kind === kind &&
                  (kind === "author"
                    ? /^A\d+$/.test(follow.provider_id)
                    : /^S\d+$/.test(follow.provider_id)),
              )
              .map((follow) => follow.provider_id),
          ),
        ]
          .sort()
          .slice(0, 30);
        if (!ids.length) continue;
        const options = {
          query: "",
          limit: 60,
          ...(kind === "author" ? { authorIds: ids } : { sourceIds: ids }),
        };
        const followed = await within(cache
          .get(openalex.name + JSON.stringify(options), () =>
            openalex.search(options),
          ), 2200, "Followed source timed out")
          .catch(() => null);
        if (!followed) {
          result.warnings.push(
            `Publications from followed ${kind === "author" ? "authors" : "journals"} could not be retrieved.`,
          );
          continue;
        }
        for (const paper of followed.papers)
          for (const alias of aliases(paper)) followedPapers[kind].add(alias);
        result.papers = deduplicate([...result.papers, ...followed.papers]);
      }
    }
    const ranked = rank(
      result.papers.filter((paper) => !paper.retracted),
      {
        interests,
        journals: data.journals,
        behavioral: false,
        followed: (paper) => {
          const ids = aliases(paper);
          return {
            author: ids.some((id) => followedPapers.author.has(id)),
            journal: ids.some((id) => followedPapers.journal.has(id)),
          };
        },
      },
    ).flatMap(({ personalized, ...paper }) => (personalized ? [paper] : []));
    const candidates = [...new Set(ranked.flatMap(aliases))].filter((id) =>
      /^[a-z0-9_:/.-]+$/i.test(id),
    );
    const saved = candidates.length
      ? await db
          .from("saved_papers")
          .select("paper_id")
          .eq("user_id", user.id)
          .in("paper_id", candidates)
      : null;
    if (saved?.error)
      result.warnings.push("Saved publications could not be filtered out.");
    const savedIds = new Set(saved?.data?.map((row) => row.paper_id) ?? []);
    const recommendations = ranked.filter(
      (paper) => !aliases(paper).some((id) => savedIds.has(id)),
    );
    const end = page * 20;
    return {
      warnings: result.warnings,
      papers: recommendations.slice(end - 20, end),
      nextPage: page < 5 && recommendations.length > end ? page + 1 : null,
    };
  });
  function requestedDOI(req: ApiRequest) {
    const q = z.strictObject({ doi: z.string().max(300) }).parse(req.query);
    const doi = accessDOI(q.doi);
    if (!doi) throw fail("Invalid DOI", 400);
    return doi;
  }
  const locate = (doi: string) => accessCache.get(doi, () => discoverPDFs(doi));
  app.get("/v1/access", async (req) => locate(requestedDOI(req)));
  app.get(
    "/v1/pdf",
    {
      exposeHeadRoute: false,
      config: { rateLimit: { max: 12, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const doi = requestedDOI(req);
      await auth(req);
      if (activePDFs >= 2)
        return reply
          .header("Retry-After", "5")
          .code(429)
          .send({ error: "PDF reader is busy. Try again shortly." });
      activePDFs++;
      const controller = new AbortController();
      const release = () => {
        reply.raw.off("finish", release);
        reply.raw.off("close", release);
        controller.abort();
        activePDFs--;
      };
      reply.raw.once("finish", release);
      reply.raw.once("close", release);
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(35_000),
      ]);
      if (reply.raw.destroyed) {
        release();
        return;
      }
      const discovery = await locate(doi);
      const pdf = await retrievePDF(discovery, signal);
      if (controller.signal.aborted) return;
      if (!pdf) {
        const candidate = discovery.routes.some(route => route.kind === "open-access-pdf");
        const incomplete = discovery.warnings.length > 0;
        return reply.header("Cache-Control", "no-store").code(candidate || incomplete ? 503 : 404).send({
          error: candidate ? "A PDF was listed but could not be downloaded. Try the source link or import an authorized copy."
            : incomplete ? "No PDF was found in the responding sources. Some repositories could not be checked."
            : "No open PDF was found. Check the publisher or institutional access.",
        });
      }
      const attribution = encodeURIComponent(JSON.stringify(pdf.source));
      return reply
        .header("Cache-Control", "private, no-store")
        .header("Content-Disposition", 'attachment; filename="article.pdf"')
        .header(pdfSourceHeader, attribution)
        .header(legacyPdfSourceHeader, attribution)
        .type("application/pdf")
        .send(pdf.bytes);
    },
  );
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
  app.get("/v1/zotero/status", async (req) => {
    const { user } = await auth(req);
    const {data, error} = await admin().from("external_integrations")
      .select("provider").eq("user_id",user.id).eq("provider","zotero").maybeSingle();
    if (error) throw fail("Integration status unavailable",503);
    return {connected: Boolean(data)};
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
  async function zotero(req: ApiRequest) {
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
    const { user, token, db } = await identity(req);
    const profile = await db.from("profiles").select("*").eq("id",user.id).single();
    if(profile.error) throw fail("Profile unavailable",503);
    z.object({ confirmation: z.literal("DELETE"), username: z.literal(profile.data.username || accountUsername(user.id)) }).parse(req.body);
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
