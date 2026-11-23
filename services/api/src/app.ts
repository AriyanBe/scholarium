// Retained reference transport for parity tests and existing native clients.
import Fastify from "fastify";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import cors from "@fastify/cors";
import { createApi } from "./routes.js";
import type { SourceAdapter } from "../../../packages/shared-types/src/index.js";
export async function buildApp(sources?: SourceAdapter[]) {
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
  const api = await createApi(sources);
  app.setErrorHandler((error, req, reply) =>
    api.errorHandler(error, req, reply),
  );
  for (const route of api.routes) {
    app.route({
      method: route.method,
      url: route.path,
      ...route.options,
      handler: (req, reply) => route.handler(req, reply),
    });
  }
  return app;
}
