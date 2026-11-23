FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/research/package.json apps/research/package.json
RUN npm ci
COPY tsconfig.json ./
COPY services services
COPY packages packages
RUN npx tsc
RUN npm prune --omit=dev
FROM node:24-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 4000
CMD ["node", "dist/services/api/src/server.js"]
