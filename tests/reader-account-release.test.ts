import test from "node:test";
import assert from "node:assert/strict";
import type { User } from "@supabase/supabase-js";
import {
  usernameControls,
  verifiedOrcid,
  canDisconnectOrcid,
} from "../apps/research/lib/account-identity.js";
import { profileOrcid, normalizeOrcid } from "../packages/shared-types/src/orcid.js";
import { fullText } from "../packages/source-adapters/src/reader.js";
import { publicationKind } from "../packages/source-adapters/src/index.js";
import { MetadataCache } from "../services/api/src/cache.js";

test("username edits require a fresh available result after each save or edit", () => {
  assert.deepEqual(usernameControls("first", "FIRST", null, false), {
    check: false,
    save: false,
  });
  assert.deepEqual(usernameControls("first", "second", null, false), {
    check: true,
    save: false,
  });
  assert.equal(usernameControls("first", "second", "second", true).save, false);
  assert.equal(usernameControls("first", "second", "second", false).save, true);
  assert.equal(
    usernameControls("second", "second", "second", false).check,
    false,
  );
  assert.deepEqual(usernameControls("second", "third", "second", false), {
    check: true,
    save: false,
  });
  assert.equal(usernameControls("second", "admin", null, false).check, false);
});

test("ORCID verification uses the provider subject even with private email and guards the final method", () => {
  const id = "0000-0002-1825-0097";
  const user = {
    id: "uid",
    user_metadata: { orcid: id },
    identities: [],
  } as unknown as User;
  assert.equal(verifiedOrcid(user), null);
  const linked = {
    user_id: "uid",
    provider: "custom:orcid",
    id,
    identity_id: "oidc",
  };
  user.identities = [linked];
  assert.equal(verifiedOrcid(user), id);
  assert.equal(profileOrcid(user, null), id);
  assert.equal(profileOrcid(user, "0000-0001-5109-3700"), null);
  assert.equal(profileOrcid(user, id), id);
  assert.equal(normalizeOrcid(" https://orcid.org/"+id+" "), id);
  assert.equal(normalizeOrcid(id.slice(0,-1)+"9"), null);
  assert.equal(canDisconnectOrcid(user, true), false);
  user.identities = [
    { ...linked, id: "0000-0002-1825-0098", identity_data: { sub: id } },
  ];
  assert.equal(verifiedOrcid(user), null);
  user.identities = [
    linked,
    { ...linked, id: "google-id", provider: "google" },
  ];
  assert.equal(canDisconnectOrcid(user, true), true);
  assert.equal(canDisconnectOrcid(user, false), false);
  user.identities = [user.identities[1]!];
  assert.equal(verifiedOrcid(user), null);
});

test("a licensed PMC copy renders when Europe PMC is unavailable", async (t) => {
  const doi = "10.1234/example",
    pmcid = "PMC123",
    version = pmcid + ".1";
  t.mock.method(globalThis, "fetch", async (input: URL) => {
    if (input.hostname === "pmc.ncbi.nlm.nih.gov")
      return Response.json({
        status: "ok",
        records: [
          { doi, pmcid, versions: [{ pmcid: version, current: true }] },
        ],
      });
    if (input.pathname.startsWith("/metadata/"))
      return Response.json({
        pmcid,
        doi,
        is_pmc_openaccess: true,
        license_code: "CC BY",
        xml_url: "s3://pmc-oa-opendata/" + version + "/" + version + ".xml",
      });
    assert.equal(
      input.href,
      "https://pmc-oa-opendata.s3.amazonaws.com/" +
        version +
        "/" +
        version +
        ".xml",
    );
    return new Response(
      "<article><body><sec><title>Methods</title><p>Sample scientific text.</p></sec></body></article>",
    );
  });
  const result = await fullText(doi);
  assert.equal(result.available, true);
  assert.equal(result.sections[0]?.heading, "Methods");
  assert.equal(result.license, "CC BY");
});

test("missing PMC records and timeouts remain distinguishable", async (t) => {
  const doi = "10.1234/unknown";
  let offline = false;
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    if (url.hostname === "pmc.ncbi.nlm.nih.gov")
      return Response.json({
        status: "ok",
        records: [
          { doi, status: "error", errmsg: "Identifier not found in PMC" },
        ],
      });
    if (offline) throw new Error("provider deadline");
    return Response.json({ resultList: { result: [] } });
  });
  assert.equal((await fullText(doi)).available, false);
  offline = true;
  assert.equal((await fullText(doi)).partial, true);
});

test("a partial repository result can be retried immediately", async () => {
  const cache = new MetadataCache<number>(60000, 2, (n) => n > 0);
  assert.equal(await cache.get("doi", async () => 0), 0);
  assert.equal(await cache.get("doi", async () => 1), 1);
  assert.equal(await cache.get("doi", async () => 2), 1);
});
test("provider publication types retain book, chapter, review and other distinctions", () => {
  assert.deepEqual(
    ["monograph", "book-chapter", "review", "journal-article", "dataset"].map(
      publicationKind,
    ),
    ["book", "book chapter", "review", "article", "other"],
  );
});

test("only explicit closed metadata with no conflicting open locations is reported as closed", async () => {
  const { discoverPDFs } = await import("../services/api/src/pdf.js");
  const result = await discoverPDFs(
    "10.1234/book",
    async (url) =>
      String(url).includes("openalex")
        ? Response.json({ locations: [], open_access: { oa_status: "closed" } })
        : Response.json({ resultList: { result: [] } }),
    {},
  );
  assert.equal(result.closedAccessSource, "OpenAlex");
});
