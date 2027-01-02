# syntax=docker/dockerfile:1.7

# Multi-stage build for the Hub (gatheringatthegrove.com) Next.js portal.
#
# Build context expected: grove-sites/ (the monorepo root), NOT apps/hub.
# This is so we can install workspace dependencies and trace the Next standalone
# output against the full monorepo:
#   docker build -f apps/hub/Dockerfile grove-sites/
#
# Output: a ~250MB image running `node server.js` on port 3000.

ARG NODE_VERSION=22-alpine

# ── 1. install dependencies (with pnpm fetch + frozen-lockfile) ───────────
FROM node:${NODE_VERSION} AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /workspace
RUN corepack enable

# Copy only the manifests so this layer caches across source changes.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/hub/package.json apps/hub/
COPY packages/ui/package.json packages/ui/
COPY packages/odoo-client/package.json packages/odoo-client/
# @grove/newsletter now depends on @grove/odoo-client (workspace:*), so its
# manifest must be present at install time for pnpm to link odoo-client under
# packages/newsletter/node_modules — otherwise the app build's type-check can't
# resolve the import from newsletter/src/odoo.ts (GOL-1319).
COPY packages/newsletter/package.json packages/newsletter/
COPY packages/ghost-client/package.json packages/ghost-client/
COPY packages/config/package.json packages/config/
COPY packages/analytics/package.json packages/analytics/
COPY packages/otel/package.json packages/otel/
COPY packages/next-cache/package.json packages/next-cache/
# @grove/ui-kit (packages/grove-ui) + its token dep — the kit builds to
# dist/ inside the image before the app build (grove-tokens has no deps,
# so it gets no node_modules copy below).
COPY packages/grove-ui/package.json packages/grove-ui/
COPY packages/grove-tokens/package.json packages/grove-tokens/
# @grove/assets (native sharp + @aws-sdk) and @grove/brand (deps-free) back the
# /api/assets/* ingest endpoints. assets' package.json must be present so pnpm
# installs its @aws-sdk/client-s3 + sharp deps into the image (GOL-290).
COPY packages/assets/package.json packages/assets/
COPY packages/grove-brand/package.json packages/grove-brand/
# pnpm.patchedDependencies (patches/next.patch — React #418 hydration fix, GOL-4429)
# is read during install, so the patch must be in the build context first.
COPY patches/ patches/

RUN pnpm install --frozen-lockfile

# ── 2. build the standalone Next.js bundle ───────────────────────────────
FROM node:${NODE_VERSION} AS builder
WORKDIR /workspace
RUN corepack enable

# Bring forward the resolved node_modules (top-level + each workspace's).
COPY --from=deps /workspace/node_modules ./node_modules
COPY --from=deps /workspace/apps/hub/node_modules ./apps/hub/node_modules
COPY --from=deps /workspace/packages/ui/node_modules ./packages/ui/node_modules
COPY --from=deps /workspace/packages/odoo-client/node_modules ./packages/odoo-client/node_modules
COPY --from=deps /workspace/packages/newsletter/node_modules ./packages/newsletter/node_modules
COPY --from=deps /workspace/packages/ghost-client/node_modules ./packages/ghost-client/node_modules
COPY --from=deps /workspace/packages/config/node_modules ./packages/config/node_modules
COPY --from=deps /workspace/packages/analytics/node_modules ./packages/analytics/node_modules
COPY --from=deps /workspace/packages/otel/node_modules ./packages/otel/node_modules
COPY --from=deps /workspace/packages/next-cache/node_modules ./packages/next-cache/node_modules
COPY --from=deps /workspace/packages/grove-ui/node_modules ./packages/grove-ui/node_modules
# @grove/assets' external deps (@aws-sdk/client-s3 + sharp) resolve from here.
# grove-brand is deps-free, so it has no node_modules to forward.
COPY --from=deps /workspace/packages/assets/node_modules ./packages/assets/node_modules

# Then copy the rest of the source.
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1

# NEXT_PUBLIC_* vars must be present at build time — Next inlines them into
# the client bundle. Unset defaults to empty so assetPath() falls back to
# /public/ paths (local dev + tests). QA/prod builds pass this via compose.
ARG NEXT_PUBLIC_ASSETS_URL=""
ENV NEXT_PUBLIC_ASSETS_URL=$NEXT_PUBLIC_ASSETS_URL

# RUM / analytics (@grove/analytics → grove-obs OpenObserve RUM). NEXT_PUBLIC_*
# inline into the client bundle at build time, so they must be ARGs here. Tenant
# identity is intrinsic to this app (defaults below); the shared endpoint, the
# master switch, and the browser-public ingest token are passed by CI
# (.github/workflows/docker.yml) / App Platform spec (infra/do/hub.yaml). Unset
# → the OpenObserve sink stays disabled (needs SITE + CLIENT_TOKEN both set).
ARG NEXT_PUBLIC_RUM_ENABLED=""
ENV NEXT_PUBLIC_RUM_ENABLED=$NEXT_PUBLIC_RUM_ENABLED
ARG NEXT_PUBLIC_RUM_ENV=""
ENV NEXT_PUBLIC_RUM_ENV=$NEXT_PUBLIC_RUM_ENV
ARG NEXT_PUBLIC_OO_RUM_SITE=""
ENV NEXT_PUBLIC_OO_RUM_SITE=$NEXT_PUBLIC_OO_RUM_SITE
ARG NEXT_PUBLIC_OO_RUM_CLIENT_TOKEN=""
ENV NEXT_PUBLIC_OO_RUM_CLIENT_TOKEN=$NEXT_PUBLIC_OO_RUM_CLIENT_TOKEN
ARG NEXT_PUBLIC_OO_RUM_APP_ID="grove-hub"
ENV NEXT_PUBLIC_OO_RUM_APP_ID=$NEXT_PUBLIC_OO_RUM_APP_ID
ARG NEXT_PUBLIC_OO_RUM_SERVICE="grove-hub"
ENV NEXT_PUBLIC_OO_RUM_SERVICE=$NEXT_PUBLIC_OO_RUM_SERVICE
ARG NEXT_PUBLIC_OO_RUM_ORG="default"
ENV NEXT_PUBLIC_OO_RUM_ORG=$NEXT_PUBLIC_OO_RUM_ORG
ARG NEXT_PUBLIC_OO_RUM_INSECURE="false"
ENV NEXT_PUBLIC_OO_RUM_INSECURE=$NEXT_PUBLIC_OO_RUM_INSECURE

# Build-time network: `next/font/google` (app/fonts.ts, @grove/ui/fonts/editorial)
# downloads the brand woff2 files from fonts.googleapis.com / fonts.gstatic.com
# DURING `next build` and bakes them into .next/static/media. The builder stage
# therefore needs outbound HTTPS to those two hosts (GitHub Actions and DO App
# Platform builders both have it); behind an egress-blocked builder the build
# fails with "Failed to fetch font …" — the fix is to vendor the woff2 files and
# switch the module to `next/font/local`, not to retry. The runtime image makes
# no font requests. (GOL-3479)
# Build the ui-kit first — pnpm --filter does NOT build workspace deps,
# and @grove/ui-kit resolves to dist/ which only exists after tsup runs.
# Same for @grove/next-cache: next.config.ts resolves its bundled dist/handler.js.
RUN pnpm --filter @grove/ui-kit build \
    && pnpm --filter @grove/next-cache build \
    && pnpm --filter @grove/hub build

# ── 3. minimal runtime image ─────────────────────────────────────────────
FROM node:${NODE_VERSION} AS runner
WORKDIR /app

# Strip npm/npx/corepack from the runtime image — we run `node server.js` only.
# Mirrors the goldberry/ggg/nursery Dockerfiles; removes the bundled vulnerable
# picomatch (CVE-2026-33671) and similar future bundled-CLI CVEs.
RUN rm -rf /usr/local/lib/node_modules/npm \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx \
    && (rm -f /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg || true)

# Pull current Alpine security patches on top of node:22-alpine, so HIGH CVEs
# fixed upstream (e.g. CVE-2026-45447 in libcrypto3/libssl3) stop blocking the
# Trivy gate in .github/workflows/docker.yml.
# APK_UPGRADE_EPOCH (CI passes the UTC date) busts the GHA layer cache for
# this step at least daily; without it the cached layer keeps serving the
# packages from whenever it was first built and Trivy goes red (GOL-4131).
ARG APK_UPGRADE_EPOCH=unset
RUN echo "apk upgrade epoch: ${APK_UPGRADE_EPOCH}" && apk upgrade --no-cache

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Non-root runtime user.
RUN addgroup --system --gid 1001 nodejs \
 && adduser  --system --uid 1001 nextjs

# Standalone server + static assets + public/. Next's standalone output does
# NOT include public/, so it must be copied beside server.js — without it every
# /brand/* and /photos/* file 404s and next/image 400s on them (the /alliance
# logos and hero photo were broken in prod until this was added, 2026-09-30).
COPY --from=builder --chown=nextjs:nodejs /workspace/apps/hub/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /workspace/apps/hub/.next/static ./apps/hub/.next/static
COPY --from=builder --chown=nextjs:nodejs /workspace/apps/hub/public ./apps/hub/public

USER nextjs
EXPOSE 3000

CMD ["node", "apps/hub/server.js"]
