# One Node.js application; no Fastify service and no database migration at build/start.
FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/research/package.json apps/research/package.json
RUN npm ci
COPY . .
# Only these public build values may be supplied as build arguments.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN npm run build:unified
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3002
USER node
EXPOSE 3002
CMD ["node", "scripts/start-unified.mjs", "start"]
