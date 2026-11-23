import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { supabasePublicConfig } from "./config.js";
import type { ApiRouter, ApiReply, ApiRequest } from "./transport.js";

const error = (message: string, statusCode: number) =>
  Object.assign(new Error(message), { statusCode });
// No token decoding or caller-supplied user IDs: limiter identities are Auth-verified.
async function identity(request: Request): Promise<string | undefined> {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return;
  const { url, key } = supabasePublicConfig();
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error: failure } = await db.auth.getUser(token);
  if (failure || !data.user) return;
  return data.user.id;
}
export function createWebHandler(api: ApiRouter, identify = identity) {
  const buckets = new Map<string, { count: number; until: number }>();
  function allowed(key: string, max: number) {
    const now = Date.now();
    for (const [id, bucket] of buckets)
      if (bucket.until <= now) buckets.delete(id);
    let bucket = buckets.get(key);
    if (!bucket) {
      if (buckets.size >= 5000) return false; // Fail closed under cardinality abuse.
      bucket = { count: 0, until: now + 60000 };
      buckets.set(key, bucket);
    }
    return ++bucket.count <= max;
  }
  return async function handle(
    request: Request,
    pathname?: string,
  ): Promise<Response> {
    const url = new URL(request.url);
    const path = pathname ?? url.pathname.replace(/^\/api(?=\/)/, "");
    const id = randomUUID(),
      started = Date.now();
    const headers = new Headers({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Request-Id": id,
    });
    let status = 200,
      payload: unknown,
      sent = false;
    const raw = Object.assign(new EventEmitter(), {
      destroyed: request.signal.aborted,
    });
    const close = () => {
      raw.destroyed = true;
      raw.emit("close");
    };
    request.signal.addEventListener("abort", close, { once: true });
    const req: ApiRequest = {
      headers: {
        authorization: request.headers.get("authorization") ?? undefined,
      },
      query: {},
      body: undefined,
      log: {
        warn(fields, message) {
          console.warn(
            JSON.stringify({
              level: "warn",
              requestId: id,
              ...fields,
              message,
            }),
          );
        },
      },
    };
    const reply: ApiReply = {
      raw,
      header(name, value) {
        headers.set(name, value);
        return this;
      },
      code(value) {
        status = value;
        return this;
      },
      type(value) {
        headers.set("Content-Type", value);
        return this;
      },
      send(value) {
        sent = true;
        payload = value;
        return this;
      },
    };
    try {
      const candidates = api.routes.filter((r) => r.path === path);
      const route = candidates.find(
        (r) =>
          r.method === request.method ||
          (request.method === "HEAD" &&
            r.method === "GET" &&
            r.options.exposeHeadRoute !== false),
      );
      if (request.method === "OPTIONS" && candidates.length) {
        headers.set(
          "Allow",
          [...new Set([...candidates.map((r) => r.method), "OPTIONS"])].join(
            ", ",
          ),
        );
        return new Response(null, { status: 204, headers });
      }
      if (!route) throw error("Unknown endpoint", 404);
      // Forwarded IP headers are ignored unless an operator configures a header the hosting edge overwrites.
      const ipHeader = process.env.TRUSTED_CLIENT_IP_HEADER;
      const peer = ipHeader
        ? (request.headers.get(ipHeader)?.slice(0, 128) ?? "unknown")
        : "instance";
      if (!allowed(`pre:${peer}`, 600))
        throw error("Too many requests; retry in one minute", 429);
      const user = await identify(request).catch(() => undefined);
      const scope = user ? `user:${user}` : `anonymous:${peer}`;
      const limit = route.options.config?.rateLimit?.max ?? 60;
      if (!allowed(`${scope}:${route.path}`, limit))
        throw error("Too many requests; retry in one minute", 429);
      const query: Record<string, string | string[]> = Object.create(null);
      for (const [key, value] of url.searchParams) {
        const prior = query[key];
        query[key] =
          prior === undefined
            ? value
            : Array.isArray(prior)
              ? [...prior, value]
              : [prior, value];
      }
      req.query = query;
      if (!["GET", "HEAD"].includes(request.method) && request.body) {
        const bodyLimit = route.options.bodyLimit ?? 256000;
        const reader = request.body.getReader();
        const chunks: Uint8Array[] = [];
        let size = 0;
        try {
          for (;;) {
            if (request.signal.aborted) throw error("Request cancelled", 499);
            const chunk = await reader.read();
            if (chunk.done) break;
            size += chunk.value.byteLength;
            if (size > bodyLimit) throw error("Request body is too large", 413);
            chunks.push(chunk.value);
          }
        } finally {
          await reader.cancel().catch(() => {});
        }
        if (
          !request.headers
            .get("content-type")
            ?.toLowerCase()
            .startsWith("application/json")
        )
          throw error("Unsupported Media Type", 415);
        try {
          req.body = JSON.parse(
            Buffer.concat(chunks, size).toString("utf8"),
            (key, value) => {
              if (key === "__proto__" || key === "constructor")
                throw Error("Unsafe object");
              return value;
            },
          );
        } catch {
          throw error("Body is not valid JSON", 400);
        }
      }
      if (request.signal.aborted) throw error("Request cancelled", 499);
      const result = await route.handler(req, reply);
      if (!sent) payload = result;
      if (
        status === 200 &&
        request.method === "GET" &&
        (path === "/v1/library-backup" || path === "/v1/account/export")
      ) {
        headers.set("Content-Type", "application/json; charset=utf-8");
        payload = Buffer.from(JSON.stringify(payload));
      }
    } catch (failure) {
      if ((failure as { statusCode?: number }).statusCode === 429)
        headers.set("Retry-After", "60");
      api.errorHandler(failure, req, reply);
    } finally {
      if (!(payload instanceof Uint8Array) || request.method === "HEAD") {
        raw.emit("finish");
        request.signal.removeEventListener("abort", close);
      }
      // Do not log URL queries, bodies, headers, token values, or provider errors.
      console.info(
        JSON.stringify({
          level: "info",
          requestId: id,
          method: request.method,
          path: api.routes.some((r) => r.path === path) ? path : "unknown",
          status,
          elapsedMs: Date.now() - started,
        }),
      );
    }
    if (request.method === "HEAD" || payload === undefined)
      return new Response(null, { status, headers });
    if (payload instanceof Uint8Array) {
      const bytes = payload;
      let offset = 0;
      const finish = () => {
        raw.emit("finish");
        request.signal.removeEventListener("abort", close);
      };
      // Reuse the validated buffer without another 100 MB copy. Keep the PDF
      // concurrency slot until the client consumes or cancels the response.
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (raw.destroyed) {
            controller.error(new Error("Request cancelled"));
            finish();
          } else if (offset === bytes.length) {
            controller.close();
            finish();
          } else {
            const end = Math.min(offset + 65536, bytes.length);
            controller.enqueue(bytes.subarray(offset, end));
            offset = end;
          }
        },
        cancel() { close(); finish(); },
      });
      return new Response(body, { status, headers });
    }
    if (typeof payload === "string")
      return new Response(payload, { status, headers });
    headers.set("Content-Type", "application/json; charset=utf-8");
    return new Response(JSON.stringify(payload), { status, headers });
  };
}
