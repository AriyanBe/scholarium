import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../services/api/src/app.js";
import { createApi } from "../services/api/src/routes.js";
import { ApiRouter } from "../services/api/src/transport.js";
import { createWebHandler } from "../services/api/src/web-handler.js";

test("every registered API endpoint preserves its anonymous validation/auth response across transports", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 404 });
  const fastify = await buildApp([]);
  const api = await createApi([]);
  const web = createWebHandler(api, async () => undefined);
  try {
    assert(api.routes.length >= 30);
    for (const route of api.routes) {
      const payload = route.method === "GET" ? undefined : {};
      const url =
        route.path + (route.path === "/v1/search" ? "?q=fixture" : "");
      const previous = await fastify.inject({
        method: route.method,
        url,
        payload,
      });
      const response = await web(
        new Request("http://localhost/api" + url, {
          method: route.method,
          ...(payload
            ? {
                body: JSON.stringify(payload),
                headers: { "Content-Type": "application/json" },
              }
            : {}),
        }),
      );
      assert.equal(
        response.status,
        previous.statusCode,
        `${route.method} ${route.path}`,
      );
      assert.deepEqual(
        await response.json(),
        previous.json(),
        `${route.method} ${route.path}`,
      );
      assert.equal(response.headers.get("cache-control"), "private, no-store");
    }
  } finally {
    await fastify.close();
    globalThis.fetch = originalFetch;
  }
});

test("web transport bounds bodies, rejects malformed JSON, preserves bytes, handles HEAD and isolates verified limiter identities", async () => {
  const api = new ApiRouter();
  api.setErrorHandler((failure, _req, reply) => {
    const e = failure as Error & { statusCode?: number };
    return reply.code(e.statusCode ?? 500).send({ error: e.message });
  });
  api.post("/v1/fixture", { bodyLimit: 20 }, async (req) => req.body);
  api.get("/v1/bytes", { exposeHeadRoute: false }, async (_req, reply) =>
    reply.type("application/pdf").send(Buffer.from("%PDF-1.7\n")),
  );
  api.get("/health", async () => ({ status: "ok" }));
  api.get(
    "/v1/limited",
    { config: { rateLimit: { max: 1, timeWindow: "1 minute" } } },
    async () => ({ ok: true }),
  );
  const web = createWebHandler(
    api,
    async (request) =>
      request.headers.get("x-test-verified-identity") ?? undefined,
  );
  const call = (path: string, init?: RequestInit) =>
    web(new Request("http://localhost/api" + path, init));
  assert.equal(
    (
      await call("/v1/fixture", {
        method: "POST",
        body: "x".repeat(21),
        headers: { "Content-Type": "application/json" },
      })
    ).status,
    413,
  );
  assert.equal(
    (
      await call("/v1/fixture", {
        method: "POST",
        body: "{",
        headers: { "Content-Type": "application/json" },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("/v1/fixture", {
        method: "POST",
        body: "{}",
        headers: { "Content-Type": "text/plain" },
      })
    ).status,
    415,
  );
  assert.equal(await (await call("/v1/bytes")).text(), "%PDF-1.7\n");
  assert.equal((await call("/v1/bytes", { method: "HEAD" })).status, 404);
  assert.equal(await (await call("/health", { method: "HEAD" })).text(), "");
  assert.equal((await call("/v1/limited")).status, 200);
  assert.equal(
    (await call("/v1/limited", { headers: { Authorization: "Bearer forged" } }))
      .status,
    429,
  );
  assert.equal(
    (
      await call("/v1/limited", {
        headers: { "x-test-verified-identity": "user-b" },
      })
    ).status,
    200,
  );
});

test("web transport propagates client cancellation to download lifecycle and never leaks internal failures", async () => {
  const api = await createApi([]);
  let closed = false;
  api.get("/v1/cancellation-test", async (_req, reply) => {
    await new Promise<void>((resolve) =>
      reply.raw.once("close", () => {
        closed = true;
        resolve();
      }),
    );
    throw Error("private upstream credential");
  });
  const web = createWebHandler(api, async () => undefined);
  const controller = new AbortController();
  const pending = web(
    new Request("http://localhost/api/v1/cancellation-test", {
      signal: controller.signal,
    }),
  );
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  const response = await pending;
  assert(closed);
  assert.equal(response.status, 500);
  assert(!(await response.text()).includes("private upstream"));
});

test("large authenticated export payloads keep JSON headers and stream in bounded chunks", async () => {
  const api = new ApiRouter();
  const exportData = { note: "é".repeat(2_500_000) };
  api.get("/v1/library-backup", async () => exportData);
  const response = await createWebHandler(api, async () => "test-user")(new Request("http://localhost/api/v1/library-backup"));
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const reader = response.body!.getReader();
  const chunks = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    assert.ok(value.byteLength <= 65536);
    chunks.push(value);
  }
  assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()), exportData);
});
