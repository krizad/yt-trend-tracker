FROM node:24-bookworm-slim AS workspace
WORKDIR /app
RUN npm install --global pnpm@10.33.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

FROM workspace AS api-build
COPY apps/api/ apps/api/
RUN pnpm --filter api build \
    && mkdir -p /out/apps/api /out/apps/web \
    && cp package.json pnpm-lock.yaml pnpm-workspace.yaml /out/ \
    && cp apps/api/package.json /out/apps/api/ \
    && cp apps/web/package.json /out/apps/web/ \
    && pnpm --dir /out --filter api install --prod --offline --frozen-lockfile \
    && cp -r apps/api/dist /out/apps/api/

FROM node:24-bookworm-slim AS api
ENV NODE_ENV=production
WORKDIR /app
COPY --from=api-build --chown=node:node /out/ ./
RUN install -d -o node -g node /data
USER node
EXPOSE 8080
CMD ["node", "apps/api/dist/main.js"]

FROM workspace AS web-build
COPY apps/web/ apps/web/
ARG NEXT_PUBLIC_APP_TITLE
ARG NEXT_PUBLIC_APP_DESCRIPTION
ENV NEXT_OUTPUT_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter web build

FROM node:24-bookworm-slim AS web
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone/ ./
COPY --from=web-build --chown=node:node /app/apps/web/.next/static/ ./apps/web/.next/static/
COPY --from=web-build --chown=node:node /app/apps/web/public/ ./apps/web/public/
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
