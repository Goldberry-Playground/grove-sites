# Nursery checkout E2E acceptance suite (GOL-1074)

Playwright acceptance suite for the itemized review-and-pay checkout
(parent GOL-1057). Runs against a **deployed** nursery instance — normally the
per-PR preview droplet — not a Playwright-bundled dev server.

## Ownership

- **Runner / preview / CI infra** — DevOps (Terra). `playwright.config.ts`,
  `smoke.spec.ts`, the `e2e-nursery.yml` workflow, and the preview-URL plumbing.
- **The 6 acceptance specs** — Ada. Author them in this directory as
  `*.spec.ts`; the config already discovers `e2e/**/*.spec.ts`.

## Run contract

```bash
# Against a preview droplet (or any deployed nursery):
E2E_NURSERY_BASE_URL=https://<nursery-preview-url> pnpm --filter @grove/nursery test:e2e

# Against a local `next dev` on :3003 (spins the server up for you):
E2E_LOCAL=1 pnpm --filter @grove/nursery test:e2e
```

First run needs browsers: `pnpm --filter @grove/nursery exec playwright install --with-deps chromium`.

In CI use `.github/workflows/e2e-nursery.yml` (manual `workflow_dispatch` with a
`base_url` input today; see "Automation" below for the post-unblock hook).

## Blockers (must be green before the suite can pass end-to-end)

1. **Preview + QA Odoo backend up** — the target `E2E_NURSERY_BASE_URL` must
   resolve to a running nursery + its BFF/Odoo. In CI that's a `qa`-labelled PR
   preview droplet (`preview-up.yml`). Owner: Terra.
2. **Stripe TEST keys on the QA droplet** — the Stripe-session specs (#1, #2, #5)
   drive `/api/checkout/session`, which **503s without test keys**. Tracked by
   **GOL-899, which LANDED**: QA carries test keys and sessions mint as `cs_test_`,
   so these specs **run by default**. `--grep-invert @stripe` (or
   `e2e-nursery.yml`'s `skip_stripe=true`) is now only for a target that genuinely
   lacks test keys — a bare preview droplet, say. See :71 below, which already said
   this.

## The 6 specs (scope — Ada authors)

Tag Stripe-dependent specs with `@stripe` so they can be excluded on a target
without Stripe TEST keys. (GOL-899 landed, so QA is not such a target.)

1. **Happy path** `@stripe` — all-in-stock cart → review shows itemized
   goods + shipping + tax → Stripe test card `4242 4242 4242 4242` succeeds →
   `/checkout/success` → cart empty.
2. **Mixed cart** `@stripe` — in-stock + reserve items → review shows goods +
   per-unit **Deposit** lines with **Ships now** / **Reserve** badges; the
   due-today vs due-later split reconciles against the session `line_items`
   (each tagged by `kind`, summing to `amount_due_today`).
3. **Unsupported ship-to state** — a non-green-list state is blocked with the
   31-state message (server 400 surfaced in the UI).
4. **Unparseable / missing state** — with the state `<select>` this is now
   un-submittable; assert the guard (submit disabled / no session call).
5. **Declined card** `@stripe` — Stripe decline card `4000 0000 0000 0002` →
   error surfaced, order **not** marked paid, cart **retained**. Runs on a
   full-charge session when one is available AND on a $10-deposit session, so the
   invariant is gated year-round (GOL-3787).
6. **Cart-cleared-after-success** `@stripe` — validates GOL-1039 item 1 in a
   real browser across **both** success routes: `/checkout/success` and
   `/checkout/success/[id]`, plus the id-route cart-clear on a $10-deposit
   success (the path live after the season cutover, GOL-3787).

**Season / deposit (GOL-2233) and skips (GOL-3787).** The checkout money path
splits by the buy CTA, not the calendar: an **"Add to cart"** line charges in
full (potted / peat-and-bagged in the leafed season through Oct 15, or a
bareroot line in its ship window); a **"Pre-order for $10"** line is a flat
per-order deposit (a bareroot wave pre-order, the path that is live after the
Oct 15 season cutover). The full-charge specs (happy path, declined card,
cart-cleared, eligible-promo) therefore find their product with
`findProductByCtaOrNull("Add to cart")` and `test.skip` with a
**product-availability** reason (`NO_FULL_CHARGE_PRODUCT_REASON`) when none is
offered — **never on the date**. Deposit behaviour is gated by
`checkout-deposit-happy-path` and the deposit variants in the declined-card,
cart-cleared and promo specs. `E2E_DEPOSIT_CUTOVER_MD` stays as the override on
`afterDepositCutover` (the documented backend mirror), but no spec skips the
money path on it.

Selector source of truth is `packages/checkout/src/components/CheckoutPage.tsx`
and `CartPage.tsx`. Prefer role/text selectors; add `data-testid`s in the
component (coordinate with Ada) rather than brittle CSS where a stable hook is
missing.

## QA release gate (2026-09-07) — `qa-*.spec.ts` + the new-feature specs

Run against the **deployed QA nursery** before a build is promoted to prod:

```bash
# Everything, including Stripe TEST-mode payments (QA has test keys — GOL-899 is unblocked):
E2E_NURSERY_BASE_URL=https://nursery.qa.gatheringatthegrove.com pnpm --filter @grove/nursery test:e2e

# Read-only-ish pass (no Stripe sessions; still submits the checkout form):
E2E_NURSERY_BASE_URL=https://nursery.qa.gatheringatthegrove.com pnpm --filter @grove/nursery test:e2e:no-stripe
```

Or dispatch `.github/workflows/e2e-nursery.yml` — `base_url` now defaults to the
QA nursery and `skip_stripe` defaults to **false**.

| Spec | Gate | What it proves |
| --- | --- | --- |
| `qa-photos.spec.ts` | accurate photos | every catalog card, a PDP sample **and every lead-seller card on `/`** (GOL-3785) renders a *real* product photo (`img.product-photo`, decoded, ≥ 20 KB, from that product's Odoo image record) — never the "Photo coming soon" fallback and never Odoo's silent HTTP-200 gray placeholder |
| `qa-perf.spec.ts` | no major slowdowns | live-path smoke budget per route (TTFB / DCL / LCP / HTML weight) + hero images served through the Next optimizer; the *lab* budget stays in `lighthouse-ci.yml` / `perf-budget.yml` |
| `qa-backend-health.spec.ts` | backend has no major errors | zero 5xx / page errors / console errors across the shopper journey; `grove_headless` health + product feed; checkout answers the JSON contract, never an edge error page (the 2026-09-06 incident signature) |
| `checkout-promo-code.spec.ts` | #700 / GOL-2088 | promo input offered + upper-cased; ineligible code (deposit cart) rejected server-side and surfaced; eligible code itemizes a `discount` line that reconciles (`@stripe @promo`) |
| `shop-buy-state-arbitration.spec.ts` | #719 / GOL-2178 | grid stock line ↔ PDP buy box agree; one-CTA-per-page: restock capture on unavailable products suppresses the footer newsletter, and only there |
| `checkout-ship-to-states.spec.ts` | #705 / GOL-2128 | checkout State select offers **exactly** the 31-state green list; PDP estimator prices a green state and captures a non-green one |

**Known-issue tag.** A spec that documents a confirmed product bug awaiting a
fix carries `{ tag: "@known-issue" }`, a comment naming the bug/issue, and a
`test.skip(!!process.env.CI && !process.env.E2E_INCLUDE_KNOWN_ISSUES, …)` so
the CI gate reports it as *skipped with the reason* instead of sitting
permanently red and masking a new regression (`E2E_INCLUDE_KNOWN_ISSUES=1`
opts a CI run back in; locally it always runs). `test:e2e:gate` /
`test:e2e:gate:no-stripe` exclude the tag for local gate runs. Removing the
tag + skip is how the fix is proven. Current: the sold-out arbitration spec
([#730](https://github.com/Goldberry-Playground/grove-sites/issues/730) —
the `/shop` grid says "Sold out" on cap-reached products the PDP still sells;
first caught on QA 2026-09-08).

**Planner specs and the empty-feed skip (GOL-3997).** `planner-build-order` and
`planner-winter-beta` assert a *built* plan, which only renders when the target's
planner catalog feed carries plants. Both skip — with a reason — on two correct
no-plan conditions, via `skipIfPlannerDisabled` / `skipIfPlannerFeedEmpty` in
`planner-helpers.ts`: (1) `PLANNER_ENABLED` is off, so `/plan` 404s (the rollback state;
prod has it on, odoocker `nursery_planner_enabled = true`, GOL-3547); (2) the target's Odoo returns a present-but-empty feed
(`plants: []`) — e.g. an ephemeral QA that bring-up does not seed with planner
facts. The feed guard reads `/api/planner/catalog` in `beforeEach`. A release-gate
run that shows the planner specs **skipped** is covering the planner render path
only once QA carries planner data; until then the skip is expected, not a pass.

Shared helpers for these live in `qa-helpers.ts` (`readShopGrid`, `probeImage`,
`collectFailures`, `navTiming`, `lcpMs`, `fillPromoCode`); keep checkout/Stripe
helpers in `helpers.ts`.

**Guardrail (docs/QA-AGENT-GUARDRAILS.md §1):** QA Odoo is system-of-record. Every
checkout-submitting spec creates a draft `sale.order` on QA (and `@stripe` specs a
Stripe TEST session). Tear them down afterwards with odoocker's
`make qa-test-data-cleanup` (dry-run) → `make qa-test-data-cleanup-apply`; the
fixtures are `AAA QA E2E …` (seeded by grove-odoo-modules
`scripts/seed_e2e_test_inventory.py`) and are excluded from photo assertions.

**Selector note:** GOL-2178 (#719) changed the shop card from a single `a.var-card`
to `div.var-card > a.var-card__link`; `collectProductHrefs` was updated to match.
Any build before #719 (e.g. prod on `e3ae053`) fails specs 3/4 at that helper —
that is the expected signal, not a checkout regression.

## Automation (follow-up — GOL-899 landed; this wiring has not)

Today the CI job is manual (`workflow_dispatch`) because it needs a live deployed
target — the suite is intentionally **not** a required check. The remaining
follow-up is to wire `e2e-nursery.yml` to `workflow_run` after a
successful `preview-up` and read the `nursery` URL from the uploaded
`preview-urls` artifact (already emitted by `preview-up.yml`).

## Devices, refusal watchdog and the prod canary (2026-10-26)

Every spec runs on four projects: `desktop-windows` (Chrome 1920×1080),
`desktop-mac` (Safari 1440×900), `iphone` (iPhone 15, WebKit) and `android`
(Pixel 7). Narrow with `--project=iphone`. CI installs `chromium webkit`.

`e2e/watchdog.ts` exports a `test` that records every `/api/*` call, fails on
any 5xx or uncaught page error, and attaches `api-calls.json` to the report.
`expectRefusalVisible()` asserts a checkout refusal is an alert **inside the
viewport**, the class of bug behind the WV "can't check out" reports (a refusal
rendered off-screen above a phone's viewport while the button greys out).

`e2e/synthetic/checkout-canary.spec.ts` (`@synthetic`) is the prod canary run by
`.github/workflows/synthetic-nursery.yml`. It never pays. Only the twice-daily
full run (`SYNTHETIC_CREATE_SESSION=1`) creates a Stripe session, which writes a
draft order to prod Odoo under `synthetic-canary+…@goldberrygrove.farm`.

    E2E_NURSERY_BASE_URL=https://atthegrovenursery.com pnpm exec playwright test --grep @synthetic

While nursery sales are paused the workflow sets `SYNTHETIC_SALES_PAUSED=1`
(its `SALES_PAUSED` env). The two checkout walks skip, and the canary checks
that the shop grid and a product page render, offer the waitlist, and show no
buy button. Set `SALES_PAUSED` back to `"0"` when sales reopen.
