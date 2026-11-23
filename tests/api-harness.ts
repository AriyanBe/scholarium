import { buildApp as fastify } from "../services/api/src/app.js";
import { createApi } from "../services/api/src/routes.js";
import { createWebHandler } from "../services/api/src/web-handler.js";
import type { SourceAdapter } from "../packages/shared-types/src/index.js";
export async function buildApp(sources?: SourceAdapter[]) {
  if (process.env.TEST_API_TRANSPORT !== "web") return fastify(sources);
  const handle = createWebHandler(await createApi(sources));
  return {
    async close() {},
    async inject(
      input:
        | string
        | {
            url: string;
            method?: string;
            headers?: Record<string, string>;
            payload?: unknown;
          },
    ) {
      const options = typeof input === "string" ? { url: input } : input;
      const headers = new Headers(options.headers);
      if (options.payload !== undefined)
        headers.set("Content-Type", "application/json");
      const response = await handle(
        new Request("http://localhost/api" + options.url, {
          method: options.method ?? "GET",
          headers,
          ...(options.payload !== undefined
            ? { body: JSON.stringify(options.payload) }
            : {}),
        }),
      );
      const body = await response.text();
      return {
        statusCode: response.status,
        headers: Object.fromEntries(response.headers),
        body,
        json<T = unknown>(): T {
          return JSON.parse(body);
        },
      };
    },
  };
}
