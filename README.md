# grove-sites

[![CI](https://github.com/Goldberry-Playground/grove-sites/actions/workflows/ci.yml/badge.svg)](https://github.com/Goldberry-Playground/grove-sites/actions/workflows/ci.yml)
![Next.js 15](https://img.shields.io/badge/Next.js-15-black)
![React 19](https://img.shields.io/badge/React-19-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8)
![Turborepo](https://img.shields.io/badge/Turborepo-2-red)

Multi-tenant frontend monorepo for the **Gathering at the Grove** ecosystem — a community of independent businesses sharing a headless Next.js 15 frontend backed by Odoo 19 ERP and Ghost CMS.

| Tenant | Domain | App | Port |
|--------|--------|-----|------|
| Hub Portal | gatheringatthegrove.com | `apps/hub` | 3000 |
| Goldberry Grove Farm | goldberrygrove.farm | `apps/goldberry` | 3001 |
| GGG Woodworking | woodworkingeorge.com | `apps/ggg` | 3002 |
| At The Grove Nursery | atthegrovenursery.com | `apps/nursery` | 3003 |

Internal apps (not storefronts):

| App | Purpose | Port |
|-----|---------|------|
| `apps/discord-bridge` | CMO Discord bridge: weekly Buffer digest, `/insights`, content-approval cards ([README](apps/discord-bridge/README.md)) | n/a |
| `apps/qa-portal` | Component-QA gallery of per-brand design bundles ([README](apps/qa-portal/README.md)) | 3005 |

The staff consult app lives in [AgriforestryOS](https://github.com/Goldberry-Playground/AgriforestryOS) (`apps/consult`, image `grove-consult`). It moved out of this repo in Train #6.

## Table of Contents

- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Repository Structure](#repository-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Available Scripts](#available-scripts)
- [Apps](#apps)
- [Packages](#packages)
- [Multi-Tenant Architecture](#multi-tenant-architecture)
- [CI/CD](#cicd)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Related Repositories](#related-repositories)
- [Contributing](#contributing)
- [Roadmap](#roadmap)

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    grove-sites monorepo                          │
│                                                                 │
│  ┌──────────────────────┐  ┌──────────────────────┐            │
│  │  @grove/hub           │  │  @grove/goldberry     │            │
│  │  :3000 — Marketplace  │  │  :3001 — Farm Store   │            │
│  │  /marketplace /journal│  │  /shop  /blog         │            │
│  └──────┬────────────────┘  └──┬──────────┬─────────┘            │
│  ┌──────────────────────┐  ┌──────────────────────┐            │
│  │  @grove/ggg           │  │  @grove/nursery       │            │
│  │  :3002 — Woodworking  │  │  :3003 — Nursery      │            │
│  │  /shop  /blog         │  │  /shop  /blog         │            │
│  └──────┬────────────────┘  └──┬──────────┬─────────┘            │
│         │                      │          │                      │
│  ┌──────┴──────────────────────┴──────────┴─────────┐            │
│  │              Shared Packages                      │            │
│  │  @grove/ui          Component library             │            │
│  │  @grove/checkout    Shared cart + checkout flow   │            │
│  │  @grove/odoo-client  Odoo REST API client         │            │
│  │  @grove/ghost-client Ghost Content API client     │            │
│  │  @grove/analytics   RUM dual-writer (OO+Plausible)│            │
│  │  @grove/otel        Server-side OTel tracing      │            │
│  │  @grove/config       ESLint / TS / Tailwind       │            │
│  └──────────┬─────────────────────┬──────────────────┘            │
└─────────────┼─────────────────────┼──────────────────────────────┘
              │                     │
              ▼                     ▼
┌─────────────────────┐  ┌─────────────────────┐
│  Odoo 19 ERP         │  │  Ghost CMS (x3)      │
│  grove_headless API  │  │  Content API v5       │
│  /grove/api/v1/*     │  │  Posts, Pages          │
│  Products, Cart      │  │  One per tenant        │
└─────────────────────┘  └─────────────────────┘
```

Each Next.js app acts as a **BFF (Backend-for-Frontend)** — server-to-server calls to Odoo and Ghost. No direct browser-to-backend traffic.

## Tech Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Framework | Next.js (App Router) | 15 |
| UI Library | React | 19 |
| Language | TypeScript | 5 |
| Styling | Tailwind CSS | 4 |
| Monorepo | Turborepo | 2 |
| Package Manager | pnpm | 9.15+ |
| Node Runtime | Node.js | 22+ |
| ERP Backend | Odoo 19 | REST API (`/grove/api/v1/*`) |
| CMS Backend | Ghost | Content API v5 |

## Repository Structure

```
grove-sites/
├── apps/
│   ├── hub/                        # Marketplace hub — gatheringatthegrove.com (:3000)
│   │   ├── app/
│   │   │   ├── marketplace/        # Federated product grid, vendor + product pages
│   │   │   ├── journal/            # Village journal (Ghost editorial)
│   │   │   ├── about/              # About the Grove
│   │   │   └── api/                # BFF: /api/marketplace/products, /api/revalidate
│   │   ├── components/             # BuyAtVendorForm, ProductCard, VendorCard, …
│   │   ├── data/marketplace.ts     # Vendor registry + vendor checkout URL builder
│   │   ├── lib/                    # Federated product fetchers (per-vendor Odoo clients)
│   │   ├── instrumentation.ts      # Registers @grove/otel server tracing
│   │   ├── tenant.config.ts        # Hub tenant identity and colors
│   │   ├── Dockerfile              # Standalone Next.js production image
│   │   ├── .env.local.example      # Env template
│   │   ├── next.config.ts
│   │   └── package.json
│   ├── goldberry/                  # Goldberry Grove Farm — goldberrygrove.farm (:3001)
│   │   ├── app/
│   │   │   ├── layout.tsx          # Root layout with nav (Shop, Blog, Cart)
│   │   │   ├── page.tsx            # Home page
│   │   │   ├── providers.tsx       # Client-side context providers (CartProvider)
│   │   │   ├── shop/               # Shop listing + product detail (Odoo products)
│   │   │   ├── cart/               # Cart review (qty edit, remove)
│   │   │   ├── checkout/           # Checkout form + token-gated order confirmation
│   │   │   ├── api/                # BFF: cart proxy + order creation against Odoo
│   │   │   ├── blog/               # Blog listing (Ghost posts)
│   │   │   ├── about/ visit/       # Farm story + visiting pages
│   │   │   └── globals.css         # Goldberry color tokens
│   │   ├── instrumentation.ts      # Registers @grove/otel server tracing
│   │   ├── tenant.config.ts        # Goldberry identity, colors, backend URLs
│   │   ├── Dockerfile              # Standalone Next.js production image
│   │   ├── .env.local.example      # Env template
│   │   ├── next.config.ts
│   │   └── package.json
│   ├── ggg/                        # GGG Woodworking — woodworkingeorge.com (:3002)
│   │   └── …                       # Same storefront shape as goldberry (shop, cart, checkout, blog)
│   ├── nursery/                    # At The Grove Nursery — atthegrovenursery.com (:3003)
│   │   └── …                       # Same storefront shape as goldberry, plus /plan (order builder)
│   ├── discord-bridge/             # CMO Discord bridge (Buffer digest, /insights, approvals)
│   └── qa-portal/                  # Component-QA gallery of design bundles (:3005)
├── packages/
│   ├── analytics/                  # RUM dual-writer: OpenObserve RUM + Plausible sinks
│   ├── assets/                     # Product-photo ingest → grove-assets Spaces CDN
│   ├── checkout/                   # Shared cart + checkout flow, BFF route factories (./server)
│   ├── config/                     # Shared tooling: ESLint flat config, base tsconfig, Tailwind tokens
│   ├── ghost-client/               # Typed Ghost Content API client — posts, pages, authors
│   ├── grove-brand/                # @grove/brand — brand-asset manifest (logos, CDN renders)
│   ├── grove-tokens/               # @grove/tokens — design-system token contract + brand themes
│   ├── grove-ui/                   # @grove/ui-kit — design-system components on @grove/tokens
│   ├── newsletter/                 # Newsletter opt-in capture into Odoo Email Marketing
│   ├── next-cache/                 # @grove/next-cache — Valkey-backed Next.js Data Cache handler + catalog warmer
│   ├── odoo-client/                # Typed Odoo 19 REST API client — products, cart, orders
│   ├── otel/                       # Server-side OpenTelemetry tracing (@vercel/otel)
│   ├── planner/                    # Order-builder planning engine (pure plan())
│   └── ui/                         # Shared React component library + assetPath() CDN helper
├── infra/
│   └── do/                         # DO App Platform specs, one per app — see infra/do/README.md
├── turbo.json                      # Turborepo pipeline configuration
├── pnpm-workspace.yaml             # Workspace: apps/* + packages/*
├── tsconfig.json                   # Root TypeScript config
├── .npmrc                          # shamefully-hoist=false
└── .github/
    └── workflows/                  # CI, docker matrix builds, previews, release, scans
                                    #   (see CI/CD section)
```

## Getting Started

### Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Node.js | 22+ | [nodejs.org](https://nodejs.org) or `asdf install nodejs 22` |
| pnpm | 9.15+ | Enabled via Corepack (see below) |
| Corepack | (bundled with Node) | `corepack enable` |

### Step-by-Step Setup

```bash
# 1. Clone the repository
git clone git@github.com:Goldberry-Playground/grove-sites.git
cd grove-sites

# 2. Enable Corepack (ensures correct pnpm version)
corepack enable

# 3. Install all dependencies
pnpm install

# 4. Set up environment variables for each app you plan to run
cp apps/goldberry/.env.local.example apps/goldberry/.env.local
cp apps/ggg/.env.local.example apps/ggg/.env.local
cp apps/nursery/.env.local.example apps/nursery/.env.local
cp apps/hub/.env.local.example apps/hub/.env.local
# Edit each .env.local with your Odoo and Ghost credentials

# 5. Start all apps in development mode
pnpm dev
```

The apps run at **http://localhost:3000** (hub), **:3001** (goldberry), **:3002** (ggg), and **:3003** (nursery).

### Running Individual Apps

```bash
# Run only the hub
pnpm --filter @grove/hub dev

# Run only goldberry
pnpm --filter @grove/goldberry dev

# Build only goldberry
pnpm --filter @grove/goldberry build

# Type-check a specific package
pnpm --filter @grove/odoo-client type-check
```

## Environment Variables

### Storefront apps (`apps/goldberry`, `apps/ggg`, `apps/nursery`)

Each storefront's `.env.local` follows the same shape (see the per-app `.env.local.example` for tenant-specific values):

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `TENANT_ID` | No | per app | **Not read by the code.** The `X-Grove-Tenant` header value comes from the hardcoded `tenantId` in each app's `tenant.config.ts`; the entry in `.env.local.example` is informational only |
| `NEXT_PUBLIC_TENANT_ID` | No | per app | Same value, exposed to the client — scopes the localStorage cart key per tenant |
| `ODOO_URL` | Yes | `http://localhost:8069` | Odoo instance URL for the REST API |
| `ODOO_API_KEY` | Yes in production | — | Optional in local dev for browsing only (products and cart are `auth=public`). Creating an order and the checkout routes are `auth=bearer` in `grove_headless`, so local checkout fails without it. In a production runtime `tenant.secrets.ts` refuses to start without it, and newsletter signup (`/api/newsletter/subscribe`) returns 503 when it is missing |
| `GHOST_URL` | Yes | `http://localhost:2368/2369/2370` | Ghost CMS instance URL (one instance per tenant: goldberry 2368, ggg 2369, nursery 2370) |
| `GHOST_CONTENT_KEY` | Yes | — | Ghost Content API key. Generate via `make ghost-setup-<tenant>` in the odoocker stack |
| `GROVE_PUBLISH_WEBHOOK_SECRET` | No | — | HMAC secret for the guides publish webhook (`/api/webhooks/publish`). Unset = the receiver fails closed (401 on every delivery) |
| `VALKEY_URL` / `GROVE_CACHE_NAMESPACE` | No | — | Shared Valkey Data Cache (`@grove/next-cache`, all four apps including the hub). Either unset = per-instance file cache. See `docs/runbooks/isr-multi-instance.md` |
| `CAPTURE_ALERT_WEBHOOK_URL` | No | — | Discord-compatible webhook for capture-route 5xx alerts (`@grove/newsletter`). Unset = log line only |
| `CHECKOUT_HOLD` | No | — | Nursery only. Runtime maintenance hold (GOL-4194, #1336): when exactly `1`, `/api/checkout` and `/api/checkout/session` answer 503 `{"code":"checkout_paused"}` (`Retry-After: 900`) before any Odoo or Stripe call, and `/checkout` shows the paused note with Pay disabled. Unset or any other value = normal checkout. Set by odoocker `var.nursery_checkout_hold` (odoocker `docs/RUNBOOK-nursery-checkout-hold.md`). On `main` only as of 2026-12-11; the prod image `2bd9dd43` predates it |
| `PLANNER_ENABLED` | No | — | Nursery only. Runtime switch for `/plan` and the homepage planner teaser; unset = `/plan` 404s |
| `LIVECHAT_CHANNEL_ID` / `LIVECHAT_ODOO_URL` | No | — | Nursery only. Runtime config for the support chat widget; the widget renders only when a channel id is set (see `apps/nursery/.env.local.example`) |

> **Deployed environments (decided 2026-07-20):** in QA and prod, `GHOST_URL` points at the **prod blogs droplet** (`blog.{domain}`) with a **read-only Content API key** (1Password `Grove Infra`). There is no QA Ghost instance; the values are injected via Terraform (odoocker `qa-app-platform/apps.tf`). The local ports above are for local dev only.

### `apps/hub/.env.local`

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `GROVE_ODOO_URL` | Yes | `http://localhost:8069` | Where each vendor's `grove_headless` API lives (V0: all three storefronts share one Odoo) |
| `HUB_GHOST_URL` | Yes | `http://localhost:2368` | Ghost instance for the hub's village journal |
| `HUB_GHOST_CONTENT_API_KEY` | Yes | — | Ghost Content API key for the journal |
| `GROVE_REVALIDATE_SECRET` | Yes | — | Shared secret for `/api/revalidate` (generate: `openssl rand -hex 32`) |
| `ODOO_API_KEY` | No | — | Bearer key for the hub newsletter signup (`/api/newsletter/subscribe`). Unset = that route returns 503 `newsletter_not_configured` |
| `GROVE_ASSETS_OPTIMIZE_TOKEN` | No | — | Shared secret for the hub asset routes (`/api/assets/*`). Unset = those routes return 503 `not_configured` |

### Shared observability vars (all four apps)

Every `.env.local.example` also carries the `@grove/analytics` and `@grove/otel` configuration — off by default in local dev:

| Variable | Side | Description |
|----------|------|-------------|
| `NEXT_PUBLIC_RUM_ENABLED` / `NEXT_PUBLIC_RUM_ENV` | Client | Master switch for the analytics dual-writer (Do-Not-Track always honored) |
| `NEXT_PUBLIC_OO_RUM_*` (`SITE`, `CLIENT_TOKEN`, `APP_ID`, `SERVICE`, `ORG`, `INSECURE`) | Client | OpenObserve RUM sink — enabled only when `SITE` + `CLIENT_TOKEN` are both set |
| `NEXT_PUBLIC_PLAUSIBLE_HOST` / `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` | Client | Self-hosted Plausible sink — enabled only when both are set |
| `MARKETING_TAGS_ENABLED`, `GA4_MEASUREMENT_ID`, `META_PIXEL_ID` | Runtime, read per request | GA4 and Meta Pixel sinks (GOL-4080). Own switch, independent of `RUM_ENABLED`. Tags load after idle and only for eligible visitors: US by Cloudflare's `cf-ipcountry`, no Global Privacy Control, no Do-Not-Track, not switched off under the footer's Privacy choices. A malformed ID counts as unset. A brand with no `META_PIXEL_ID` never loads the pixel |
| `GA4_DEBUG_MODE`, `MARKETING_TAGS_DEV_COUNTRY` | Local / QA only | `GA4_DEBUG_MODE=true` sends GA4 events to DebugView. `MARKETING_TAGS_DEV_COUNTRY=US` stands in for the Cloudflare country header on a machine that has none; ignored whenever the header is present |
| `OTEL_SERVICE_NAME`, `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` | Server only | `@grove/otel` OTLP export to OpenObserve. Never `NEXT_PUBLIC_*` — the basic-auth header must not reach the browser. Blank endpoint = no-op |

`NEXT_PUBLIC_ASSETS_URL` (unset locally) points `@grove/ui`'s `assetPath()` helper at the CDN in QA/prod; when unset, assets are served from each app's `/public`.

## Available Scripts

### Root (via Turborepo)

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start all apps in parallel (hub :3000, goldberry :3001, ggg :3002, nursery :3003) |
| `pnpm build` | Build all apps and packages |
| `pnpm lint` | Lint all workspaces |
| `pnpm type-check` | Type-check all workspaces |
| `pnpm test` | Run unit tests (Vitest) — also `test:watch`, `test:ui`, `test:coverage` |
| `pnpm clean` | Remove build artifacts (.next, dist) |

### Per App

```bash
# Run any script for a specific app
pnpm --filter @grove/hub dev
pnpm --filter @grove/goldberry build
pnpm --filter @grove/goldberry start    # Start production server
pnpm --filter @grove/goldberry lint
pnpm --filter @grove/goldberry type-check
```

### Per Package

```bash
pnpm --filter @grove/odoo-client type-check
pnpm --filter @grove/ui type-check
```

## Apps

### `@grove/hub` — Marketplace Hub

- **Domain:** gatheringatthegrove.com
- **Port:** 3000
- **Purpose:** Village marketplace for the Gathering at the Grove community. Federates product discovery across the vendor storefronts — server-side fetches against each vendor's `grove_headless` API — and hands purchases off to the vendor: the Buy CTA is a plain form POST (`BuyAtVendorForm`) straight into the vendor's own Odoo checkout, so the hub never touches payment (and stays out of PCI scope). Also hosts the village journal (Ghost editorial).
- **Routes:** `/` (home), `/marketplace`, `/marketplace/vendor/[slug]`, `/marketplace/[vendor]/[productSlug]`, `/journal`, `/about`
- **BFF API routes:** `/api/marketplace/products`, `/api/revalidate`
- **Dependencies:** `@grove/ui`, `@grove/odoo-client`, `@grove/ghost-client`, `@grove/config`, `@grove/analytics`, `@grove/otel`

### `@grove/goldberry` — Goldberry Grove Farm

- **Domain:** goldberrygrove.farm
- **Port:** 3001
- **Purpose:** Farm storefront with shop, cart, checkout, order confirmation, and blog.
- **Routes:** `/` (home), `/shop`, `/shop/[id]`, `/cart`, `/checkout`, `/checkout/success/[id]`, `/blog`, `/about`, `/visit`
- **BFF API routes:** `/api/cart`, `/api/checkout` (server-to-server calls into Odoo)
- **Dependencies:** `@grove/ui`, `@grove/checkout`, `@grove/odoo-client`, `@grove/ghost-client`, `@grove/config`, `@grove/analytics`, `@grove/otel`

### `@grove/ggg` — GGG Woodworking

- **Domain:** woodworkingeorge.com
- **Port:** 3002
- **Purpose:** Woodworking storefront — same shop/cart/checkout/blog shape as goldberry, built on the shared `@grove/checkout` flow.

### `@grove/nursery` — At The Grove Nursery

- **Domain:** atthegrovenursery.com
- **Port:** 3003
- **Purpose:** Nursery storefront — same shop/cart/checkout/blog shape as goldberry, built on the shared `@grove/checkout` flow.

## Packages

| Package | Directory | Purpose |
|---------|-----------|---------|
| `@grove/analytics` | `packages/analytics` | Client RUM dual-writer (OpenObserve RUM + Plausible), page views, e-commerce events, web vitals |
| `@grove/assets` | `packages/assets` | Product-photo ingest: sharp → AVIF/WebP variants → grove-assets Spaces CDN (`pnpm upload-asset`) |
| `@grove/checkout` | `packages/checkout` | Shared cart + checkout flow and BFF route factories (`@grove/checkout/server`) |
| `@grove/config` | `packages/config` | Shared tooling: ESLint flat config, base tsconfig, Tailwind tokens |
| `@grove/ghost-client` | `packages/ghost-client` | Typed Ghost Content API client (posts, pages, authors) |
| `@grove/brand` | `packages/grove-brand` | Brand-asset manifest (SVG logos in git, rasters on the CDN) |
| `@grove/tokens` | `packages/grove-tokens` | Design-system token contract (`--grove-*`) + per-brand themes |
| `@grove/ui-kit` | `packages/grove-ui` | Design-system components (cart, checkout, product cards, capture forms) on `@grove/tokens` |
| `@grove/newsletter` | `packages/newsletter` | Newsletter opt-in capture into Odoo Email Marketing (one list per brand) |
| `@grove/next-cache` | `packages/next-cache` | Valkey-backed Next.js Data Cache handler + catalog warmer (off unless `VALKEY_URL` and `GROVE_CACHE_NAMESPACE` are set) |
| `@grove/odoo-client` | `packages/odoo-client` | Typed Odoo 19 REST client for `grove_headless` (products, cart, orders) |
| `@grove/otel` | `packages/otel` | Server-side OpenTelemetry tracing (`@vercel/otel`), wired via each app's `instrumentation.ts` |
| `@grove/planner` | `packages/planner` | Order-builder planning engine: pure `plan()` from quiz answers + catalog feed (nursery `/plan`) |
| `@grove/ui` | `packages/ui` | Shared React components + `assetPath()` CDN helper |

The sections below cover the most-used packages in more detail. `@grove/newsletter`, `@grove/brand` and `@grove/planner` have their own READMEs.

### `@grove/ui`

Shared React component library themed via CSS custom properties (`--grove-color-*`). Each tenant applies its own palette without code changes.

```typescript
import { Button } from "@grove/ui";

// Variants: "primary" | "secondary" | "ghost"
// Sizes: "sm" | "md" | "lg"
<Button variant="primary" size="md">Shop Now</Button>
```

Also exports `assetPath(tenant, subpath)` — resolves tenant-scoped assets against `NEXT_PUBLIC_ASSETS_URL` (CDN) in QA/prod, falling back to `/public` locally.

### `@grove/checkout`

Shared cart + checkout flow used by all three storefronts. The client entry exports the cart store (`CartProvider`, `useCart`), pure cart-reducer functions, and the shop UI (`AddToCartButton`, `MiniCartDrawer`, `CartNavLink`, `CartPage`, `CheckoutPage`). Server-only route factories live behind `@grove/checkout/server` so backend credentials can't leak into client bundles:

```typescript
// apps/<tenant>/app/api/cart/route.ts
import { createCartRoute } from "@grove/checkout/server";

// apps/<tenant>/app/api/checkout/route.ts
import { createCheckoutRoute } from "@grove/checkout/server";
```

Carts persist in localStorage, keyed per tenant (`NEXT_PUBLIC_TENANT_ID`) so goldberry/ggg/nursery carts never bleed into each other.

### `@grove/odoo-client`

Typed client for the Odoo 19 REST API at `/grove/api/v1/*` (served by the `grove_headless` module). Provides product catalog browsing, cart management, and order creation.

```typescript
import { createOdooClient } from "@grove/odoo-client";

const odoo = createOdooClient({
  tenantId: "goldberry",
  odooUrl: "http://localhost:8069",
  apiKey: "your-api-key",
});

const products = await odoo.products.list({ limit: 20 });
const cart = await odoo.cart.addItem(productId, 2);
```

### `@grove/ghost-client`

Typed client for the Ghost Content API v5. Fetches posts, pages, and authors.

```typescript
import { createGhostClient } from "@grove/ghost-client";

const ghost = createGhostClient({
  ghostUrl: "http://localhost:2368",
  contentKey: "your-content-key",
});

const posts = await ghost.posts.list({ limit: 10, include: "tags,authors" });
const post = await ghost.posts.get("my-post-slug");
```

### `@grove/config`

Shared tooling configuration:

| Export | Contents |
|--------|----------|
| `@grove/config/eslint` | Flat ESLint config for Next.js + TypeScript |
| `@grove/config/typescript` | Base `tsconfig.json` (ES2022, strict, bundler resolution) |
| `@grove/config/tailwind` | `groveColors`, `groveFontFamily`, `groveCSSTokens()` — design tokens for all tenants |

### `@grove/analytics`

Client-side RUM **dual-writer**: every event fans out to two sinks — OpenObserve RUM and self-hosted Plausible — each independently enabled by its own env vars. Gated behind `NEXT_PUBLIC_RUM_ENABLED` (off in local dev) and always honors Do-Not-Track. Ships an `AnalyticsProvider` that fires page views on route changes, e-commerce events (`trackAddToCart`, `trackBeginCheckout`, `trackPurchase`), and web-vitals reporting.

```typescript
import { usePageView, trackEvent } from "@grove/analytics";

usePageView("/shop");
trackEvent("add_to_cart", { productId: 1 });
```

### `@grove/otel`

Server-side OpenTelemetry tracing built on `@vercel/otel`. Each app's `instrumentation.ts` calls `registerGroveOtel()`; `fetch` auto-instrumentation gives every BFF→Odoo/Ghost call a child span, exported over OTLP to OpenObserve where it correlates with Beyla's Odoo spans. No-op unless `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set, so it's silent in local dev. Configured exclusively through server-side `OTEL_*` env vars — never `NEXT_PUBLIC_*`.

## Multi-Tenant Architecture

Each app defines a `tenant.config.ts` at its root declaring the tenant identity:

```typescript
// apps/goldberry/tenant.config.ts
export const tenantConfig = {
  tenantId: "goldberry",
  name: "Goldberry Grove Farm",
  domain: "goldberrygrove.farm",
  colors: {
    primary: "#b45309",
    primaryForeground: "#ffffff",
    secondary: "#fde68a",
    // ...
  },
  odooUrl: process.env.ODOO_URL ?? "http://localhost:8069",
  ghostUrl: process.env.GHOST_URL ?? "http://localhost:2368",
} as const;
```

The layout reads `tenantConfig` to set metadata, navigation, and a `data-tenant` attribute on `<body>`. Shared `@grove/ui` components pick up tenant colors through CSS custom properties (`--grove-color-primary`, etc.), so the same component renders in each tenant's palette.

## CI/CD

GitHub Actions workflows in `.github/workflows/`:

| Workflow | Trigger | What it does |
|----------|---------|--------------|
| `ci.yml` | push / PR to `main` | Rejects tracked `.env` files; `pnpm lint` + `pnpm type-check` + `pnpm test` (Vitest); production build with standalone-output verification; dependency audit with Trivy (blocking; `pnpm audit` was retired 2026-07-15 because the npm audit endpoint it calls returns HTTP 410); secret scan via trufflehog (`--only-verified`) |
| `docker.yml` | push / PR to `main` | Matrix build of all 4 frontend images (`grove-hub`, `grove-goldberry`, `grove-ggg`, `grove-nursery`), smoke test each container, Trivy image scan, publish to GHCR on `main` |
| `preview-up.yml` / `preview-down.yml` | PR labeled `qa` / PR closed or unlabeled | Per-PR full-stack preview droplet: builds images at the PR HEAD, terraform-applies the odoocker `preview/` env, comments per-tenant URLs on the PR; teardown on close |
| `do-spec-validate.yml` | push / PR | `doctl apps spec validate` for every `infra/do/*.yaml` |
| `release.yml` | `workflow_dispatch` or `v*.*.*` tag | **Legacy, not the prod deploy path.** SSH deploy of the Goldberry image to a sandbox / production Droplet, from before the App Platform move. Production storefronts are promoted with odoocker's `promote-storefronts.yml` (see `docs/runbooks/prod-frontend-deploy.md`); do not push a `v*.*.*` tag to deploy |
| `prod-deploy-drift.yml` | schedule (every 30 min) / `workflow_dispatch` | Read-only alarm: compares the digest each prod app serves with the digest its pinned tag resolves to on GHCR |
| `e2e-nursery.yml` / `lighthouse-qa.yml` | `workflow_dispatch` (release-train QA gate) | Playwright checkout specs and Lighthouse audits against QA |
| `actionlint.yml` | push / PR | Lints the workflow files themselves |
| `dependency-review.yml` | PR | GitHub dependency review |
| `claude.yml` | PR / comments | Claude Code assistant (interactive `@claude` helper) |

## Deployment

### QA / Production — DigitalOcean App Platform

Per ADR-007 ("Level 3", in the odoocker repo's `docs/ADR/`), the QA and production frontends deploy to **DO App Platform** — one App per business, so each site owns its domain, billing line, and rollout cadence. The App Platform spec files live in this repo under [`infra/do/`](infra/do/README.md) (`hub.yaml`, `goldberry.yaml`, `ggg.yaml`, `nursery.yaml`); each describes a standalone GitHub → Dockerfile build → App Platform app. **The live QA and production apps are not created from these specs and do not redeploy on push to `main`:** they are Terraform-managed in odoocker from GHCR images, production is pinned to a reviewed 40-char commit SHA (`hub_image_tag` / `tenant_image_tag`), and a new build reaches production only through odoocker's `promote-storefronts.yml`. See [`docs/runbooks/prod-frontend-deploy.md`](docs/runbooks/prod-frontend-deploy.md) for the deploy procedure and `infra/do/README.md` for the spec files.

### Production Build (manual)

> **Build-time network.** The storefront faces are self-hosted through
> `next/font/google` (`@grove/ui/fonts/editorial` for nursery / hub / ggg,
> `apps/goldberry/app/fonts.ts` for goldberry). `next build` downloads the
> woff2 files from `fonts.googleapis.com` / `fonts.gstatic.com` once and bakes
> them into `.next/static/media`, so every build — local, CI (`docker.yml`),
> and the DO App Platform Dockerfile builds — needs outbound HTTPS to those two
> hosts. The runtime image makes no font requests. On an egress-blocked builder
> the build fails with `Failed to fetch font …`; the fix is to vendor the woff2
> files and switch the module to `next/font/local`, not to retry.

```bash
# Build all apps
pnpm build

# Start production servers
pnpm --filter @grove/hub start
pnpm --filter @grove/goldberry start
```

### Local dev backend

The backend stack the frontends talk to in local dev (Odoo, PostgreSQL, Ghost, Docker Compose) lives in the [odoocker-goldberrygrove](https://github.com/Goldberry-Playground/odoocker-goldberrygrove) repository.

## Troubleshooting

### `next dev` looks frozen — no output, no Ready banner

Next.js 15.5 uses interactive (TTY) output by default. When stdout is a pipe
(IDE process manager, `tee`, CI logger, anything that isn't a real terminal)
the entire bootstrap output gets buffered until exit, so the dev server
appears hung even though it's actually running.

**Fix:** force plain output mode with `CI=1`:

```bash
CI=1 pnpm --filter @grove/goldberry dev
```

The repo-root `make goldberry-dev` target sets this automatically.

### Node version mismatch (silent hang)

If `next dev` accepts a TCP connection on its port but then never responds —
or `pnpm install` errors with `Unsupported engine` — check your active Node
version:

```bash
node -v   # must be v22.x.x
```

The repo pins Node 22 via `.nvmrc` and `engines` in `package.json`. With
`fnm` installed and `eval "$(fnm env --use-on-cd)"` in your shell, `cd`-ing
into this directory auto-switches you to Node 22.

Node 25 in particular causes `next dev` to silently fail mid-compile after
listening on the port.

### pnpm version mismatch

```
ERROR: This project is configured to use pnpm 9.15.x
```

**Fix:** Enable Corepack to auto-use the correct pnpm version:

```bash
corepack enable
corepack prepare
```

### Lockfile out of date

```
ERR_PNPM_OUTDATED_LOCKFILE
```

**Fix:**

```bash
pnpm install --no-frozen-lockfile
```

### Module not found: `@grove/*`

Shared packages are consumed as raw TypeScript via `transpilePackages` in `next.config.ts`. If a package isn't resolving:

```bash
# Verify workspace linking
pnpm ls --filter @grove/goldberry --depth 1

# Re-install
rm -rf node_modules apps/*/node_modules packages/*/node_modules
pnpm install
```

### Port already in use

```
Error: listen EADDRINUSE :::3001
```

**Fix:** Kill the process on that port:

```bash
lsof -ti :3001 | xargs kill -9
```

### Backend connection errors (Odoo / Ghost)

If the shop or blog pages show errors, verify:

1. The backend is running (check the [odoocker stack](https://github.com/Goldberry-Playground/odoocker-goldberrygrove))
2. Your `.env.local` has correct URLs and API keys
3. The `grove_headless` Odoo module is installed
4. Ghost has an active integration with a Content API key

### Stale Turbo cache

If builds behave unexpectedly after changing env vars:

```bash
# Clear Turbo cache
rm -rf .turbo node_modules/.cache

# Rebuild
pnpm build
```

### TypeScript errors in packages

```bash
# Type-check a specific package to isolate the error
pnpm --filter @grove/odoo-client type-check
```

## Related Repositories

| Repo | Purpose |
|------|---------|
| [odoocker-goldberrygrove](https://github.com/Goldberry-Playground/odoocker-goldberrygrove) | Docker Compose infrastructure — Odoo, PostgreSQL, nginx, Ghost CMS |
| [grove-odoo-modules](https://github.com/Goldberry-Playground/grove-odoo-modules) | Custom Odoo 19 modules — `grove_headless` REST API |

## Contributing

1. Create a feature branch from `main`
2. Follow conventions: TypeScript strict, Server Components by default, `@grove/*` package imports
3. Run `pnpm lint && pnpm type-check && pnpm test` before pushing
4. Open a PR — CI must pass before merge

## Roadmap

**Phase 1 — Monorepo Foundation (complete)**

- Turborepo + pnpm workspace scaffolding
- Hub portal and Goldberry app with tenant-aware theming
- Shared packages: UI, Odoo client, Ghost client, config, analytics
- CI pipeline (lint + type-check)
- Design token system with per-tenant color palettes

**Phase 2 — Core Integration (complete)**

- Connect `@grove/odoo-client` to live Odoo 19 for product data, cart, and orders
- Connect `@grove/ghost-client` to live Ghost for blog content
- Shop pages: listing, product detail, cart, checkout, order confirmation
- Cart state via React Context with localStorage persistence (`lib/cart-store.tsx`)
- Order creation through `/api/checkout` BFF route, fronted by Odoo's `access_token` for confirmation lookup
- Blog listing page wired to Ghost Content API
- Containerized goldberry deploy (`Dockerfile` + standalone Next.js output)

**Phase 3 — Hardening & Expansion (mostly shipped)**

- ~~Real payment integration (Stripe / direct invoice via Odoo)~~ — shipped: Stripe hosted Checkout via `/api/checkout/session`
- ~~Blog post detail~~ — shipped (`/blog/[slug]`); tag filtering still open
- ~~Unit and integration tests (Vitest + Playwright)~~ — shipped (`pnpm test`, `apps/nursery/e2e`)
- ~~Remaining tenant apps (GGG Woodworking, At The Grove Nursery)~~ — shipped in Sprint 3

## License

Private — Goldberry-Playground
