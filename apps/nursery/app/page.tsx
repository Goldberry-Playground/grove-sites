import type { Metadata } from "next";
import Link from "next/link";
import { GlyphIcon } from "@grove/ui-kit";
import Image from "next/image";
import { assetPath, GROVE_PICKUP_ADDRESS, JsonLd, localBusinessJsonLd } from "@grove/ui";
import { CategoryBar } from "./category-bar";
import { DepartmentNav } from "./department-nav";
import { getCatalogNav } from "../lib/catalog-nav";
import { NURSERY_CATEGORIES } from "../data/categories";
import { FeaturedLeadSellers, fetchCatalog } from "./featured-lead-sellers";
import { PlanTeaser } from "./plan-teaser";
import type { ShippingCalendar } from "@grove/odoo-client";
import { odoo } from "../lib/clients";
import {
  resolveShippableMode,
  barerootTimingShort,
  formatMonthDay,
  depositByDate,
  DEPOSIT_CUTOVER,
} from "../lib/fulfillment-mode";
import { fieldNoteWaves } from "../lib/preorder-waves";
import { FieldNotesWaves } from "./field-notes-waves";
import { tenantConfig } from "../tenant.config";
import { SITE_URL } from "../lib/site-metadata";

// GOL-2878 Phase 1. Title and description stay inherited from the root layout
// — a brand-only homepage title is correct, and a keyword-tuned one is CMO's
// call, not engineering's. What was actually missing is the self-canonical:
// without it the homepage had no canonical at all, so any tracking-param copy
// of it (`/?utm_source=…`, the `/?` the mail client appends) was a separate
// indexable URL.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

// USDA zones offered by the qsearch band above (line ~93) — the Field Notes
// card mirrors that same zone set so the two never disagree.
const FIELD_NOTE_ZONES = [3, 4, 5, 6, 7] as const;

// At The Grove Nursery homepage — port of wireframes/nursery/index.html.
// Sections in wireframe order: cat-bar → pano-hero → qsearch → lead-sellers →
// with-sidebar → split-band.
//
// The category bar is now a shared server component that fetches the live
// product list (Odoo or mock) and renders counts. Clicking a pill navigates
// to /shop?cat=<slug>, which filters the catalog. On the homepage no pill is
// "active" — the bar is purely a discovery surface.
//
// GOL-659 — Josh: "none of those [links] navigate anywhere specific." Every
// hero CTA, the quick-search band, and each featured card now resolves to a
// real route, and the featured row is data-driven (see FeaturedLeadSellers)
// around our curated lead sellers rather than hardcoded markup.

// Render per-request so the data-driven lead-seller row (and the CategoryBar
// counts) reflect current Odoo state, and the build never bakes the mock
// fallback statically. Matches /shop; ISR returns once Odoo posts a
// revalidation webhook (Sprint 5).
export const dynamic = "force-dynamic";

export default async function HomePage() {
  // One catalog fetch for the whole page — feeds the hero "varieties" stat and
  // the data-driven lead-seller row so their counts always agree.
  const { products, total } = await fetchCatalog();

  // Department tree for the tab row (GOL-2745). Same seam /shop uses, so the
  // homepage and the shop always show the same departments and Guilds link.
  const { nav } = await getCatalogNav();

  // Live per-USDA-zone bareroot calendar (GOL-1172/1177), same feed + resolver
  // the product page uses (lib/fulfillment-mode.ts). Previously this section
  // hand-typed a spring calendar (Mar 7-30, zones 6/7 "now shipping") that went
  // stale the moment the season turned — the fix is to stop hand-typing dates
  // and read the same live calendar checkout prices against. Best-effort: a
  // missing/degraded feed falls back to zone-agnostic copy, never a wrong date.
  let shippingCalendar: ShippingCalendar | null = null;
  try {
    shippingCalendar = (await odoo.shipping.rateFeed())?.calendar ?? null;
  } catch {
    shippingCalendar = null;
  }
  const now = new Date();
  const heroResolution = shippingCalendar
    ? resolveShippableMode(now, shippingCalendar)
    : null;
  // Fall and spring shipped pre-order waves side by side (Josh 2026-11-02), each
  // labelled, from the same resolver as the PDP wave picker. Feed-gated like
  // before: no feed → zone-agnostic copy, never a bundled date.
  const waveBlocks = shippingCalendar
    ? fieldNoteWaves(now, shippingCalendar, FIELD_NOTE_ZONES)
    : null;
  // The deposit RULE needs no feed (grove-sites#815): GOL-2233 is
  // `soldOut || afterCutover` and the cutover is a local constant, so only the
  // per-zone WINDOWS below are feed-gated. Falling back to `?.depositNow` (falsy
  // when the feed is down) told a November shopper deposits start "after Oct 15"
  // as though still ahead, while checkout would already take one. Stock is
  // unknown here, so the date-only answer is the honest degraded value.
  const depositNow = heroResolution?.depositNow ?? depositByDate(now);

  return (
    <>
      {/* LocalBusiness structured data (GOL-4086, GOL-4321): pickup by
          appointment, so no opening hours. `sameAs` lists only the
          social profiles this site's footer links to, and it links to none. */}
      <JsonLd
        data={localBusinessJsonLd({
          type: "GardenStore",
          name: tenantConfig.name,
          url: SITE_URL,
          address: GROVE_PICKUP_ADDRESS,
          phone: tenantConfig.contact.phone,
          logo: "/brand/nursery-logo-horizontal.png",
        })}
      />
      {/* Departments above the Orchard pills, as on /shop. The homepage is
          not a department, so no tab is marked current. */}
      <DepartmentNav nav={nav} activeSlug="" />
      <CategoryBar />

      <section className="pano-hero">
        {/* GOL-2224: the hero was an inline CSS `background-image`, so the
            browser could not discover it until CSS parsed and could not
            fetchpriority/srcset it — the single 578 KB 1800×1350 master was
            most of the 8.8 s mobile LCP. Rendering it as a `next/image` with
            `fill`+`priority`+`sizes="100vw"` gives the optimizer's responsive
            AVIF/WebP srcset (a 390 px phone pulls a ~640 px rung, not 1800 px)
            plus `fetchpriority=high` and a `<link rel=preload>`, so it paints
            as the LCP element without the full-master penalty. The legibility
            scrim (`.pano-hero::after`) still layers above it; `.pano-content`
            (z-index:1) still sits on top. Verified content: a spring apple
            orchard in full white bloom over dandelion-covered grass (Wikimedia
            Commons Apple_orchard_Moscow_State_University_05.JPG, CC BY-SA 3.0). */}
        <Image
          className="pano-hero-img"
          src={assetPath("nursery", "hero/spring-orchard.webp")}
          alt="A spring apple orchard with rows of trees in full white bloom over grass dotted with yellow dandelions."
          fill
          priority
          sizes="100vw"
          style={{ objectFit: "cover", objectPosition: "center" }}
        />
        <div className="pano-content">
          <div>
            <div className="pano-eyebrow">
              {heroResolution
                ? `Bareroot: ${barerootTimingShort(heroResolution)}`
                : "Bare-root & potted trees, shipped to your zone"}
            </div>
            <h1>
              Fruit trees, berries &amp;<br />
              edible perennials —<br />
              <em>cold-climate, hard-grown,</em><br />
              shipped at the right week.
            </h1>
            <div className="pano-cta">
              <Link href="/shop" className="btn">
                Shop the catalog <GlyphIcon name="arrow-right" />
              </Link>
              <Link href="#lead-sellers" className="btn btn-outline">
                See this season&apos;s sellers <GlyphIcon name="arrow-down" />
              </Link>
            </div>
          </div>
          <div className="pano-stats">
            <div className="pano-stat">
              <div className="num">{total}</div>
              <div className="label">Plants in catalog</div>
            </div>
            <div className="pano-stat">
              <div className="num">USDA 3–7</div>
              <div className="label">Cold-hardy range</div>
            </div>
            <div className="pano-stat">
              <div className="num">2 yrs</div>
              <div className="label">Propagation in-house</div>
            </div>
            <div className="pano-stat">
              <div className="num">7-day</div>
              <div className="label">Bare-root ship window</div>
            </div>
          </div>
        </div>
      </section>

      {/* Real GET form → /shop?cat=<slug>. The category select drives the
          filter (its values are the live category slugs); the zone/pollination
          /rootstock selects are refinement hints not yet wired to the /shop
          facet params (sibling taxonomy issue) and so carry no `name` — the
          band always resolves to a real, filtered catalog page. */}
      <form className="qsearch" action="/shop" method="get">
        <h3>Find your tree.</h3>
        <div>
          <label htmlFor="qs-zone">USDA Zone</label>
          <select id="qs-zone" defaultValue="5">
            <option value="3">Zone 3</option>
            <option value="4">Zone 4</option>
            <option value="5">Zone 5 (the default)</option>
            <option value="6">Zone 6</option>
            <option value="7">Zone 7</option>
          </select>
        </div>
        <div>
          <label htmlFor="qs-cat">Category</label>
          {/* Options are the live taxonomy slugs (data/categories.ts), so this
              GET form resolves to a real, filtered /shop?cat=<slug> page. The
              old apple/pear/stone/nuts values were never real category slugs —
              filterByCategory fell through to the *full* catalog, so picking
              "Nuts" and searching returned everything. Data-driven off the same
              list the cat-bar uses keeps the two in lockstep (GOL-659). */}
          <select id="qs-cat" name="cat" defaultValue="fruit-trees">
            {NURSERY_CATEGORIES.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="qs-poll">Pollination</label>
          <select id="qs-poll" defaultValue="self">
            <option value="self">Self-fertile</option>
            <option value="partner">Needs partner</option>
            <option value="either">Either</option>
          </select>
        </div>
        <div>
          <label htmlFor="qs-root">Rootstock</label>
          <select id="qs-root" defaultValue="standard">
            <option value="standard">Standard</option>
            <option value="semi-dwarf">Semi-dwarf</option>
            <option value="dwarf">Dwarf</option>
            <option value="bush">Bush</option>
          </select>
        </div>
        <button type="submit">
          Browse <GlyphIcon name="arrow-right" />
        </button>
      </form>

      {/* Order builder (GOL-3383): four questions, handed to /plan. Behind
          PLANNER_ENABLED (runtime env); renders nothing while the flag is off. */}
      <PlanTeaser />

      <FeaturedLeadSellers products={products} total={total} calendar={shippingCalendar} />

      <section className="with-sidebar">
        <div>
          <div className="section-header" style={{ marginBottom: "1.5rem" }}>
            <h2><em>How</em> we ship a fruit tree.</h2>
            <span className="section-tag">— A short field-guide</span>
          </div>
          <p style={{ fontSize: "1.05rem", marginBottom: "1.5rem", maxWidth: "60ch" }}>
            Every tree in our catalog is bare-root unless it says otherwise. We
            dig in late February when the wood is fully dormant, hold in a
            damp-sawdust cooler at 34°F, and ship in a seven-day window timed
            to your zone's last hard frost. The roots are wrapped in moist
            newspaper, the graft is sealed with horticultural wax, and a
            hand-written tag identifies the variety, rootstock, and the bed it
            was lifted from.
          </p>
          <p style={{ fontSize: "1.05rem", marginBottom: "1.5rem", maxWidth: "60ch" }}>
            Plant within ten days of arrival. Soak the roots in cool water for
            four hours before going in the ground. Don't fertilize the first
            year — let the tree spend its energy putting down roots, not
            pushing leaves it can't yet support.
          </p>
          {/* GOL-659 — /blog/planting-guide and /videos/bare-root were 404s.
              Point at real routes: the live blog hub and the catalog (GOL-931
              removed the on-page #notify CTA — back-in-stock alerts now live
              on individual product pages when stock is unavailable). */}
          <div style={{ display: "flex", gap: "1rem", marginTop: "2rem", flexWrap: "wrap" }}>
            <Link href="/blog" className="btn btn-forest">Read the field guide</Link>
            <Link href="/shop" className="btn btn-outline">Browse the catalog</Link>
          </div>
        </div>

        <aside className="field-notes">
          <div className="field-notes-eyebrow">Field Notes — This Week</div>
          <h3>If you reserve, here&apos;s when your zone ships.</h3>
          <p>
            {depositNow
              ? "Reserve your whole order with a flat $10 deposit and we charge the balance when your trees ship, timed to your zone's window."
              : `In-stock bareroot is charged in full today and ships in your zone's window. After ${formatMonthDay(DEPOSIT_CUTOVER)}, or once a size sells out, reserve with a flat $10 deposit per order and we charge the balance when your zone's window opens.`}
          </p>
          {heroResolution && (
            <p>
              In-stock potted trees ship now, peat &amp; bagged, in {heroResolution.fulfillmentDays[0]}–
              {heroResolution.fulfillmentDays[1]} business days.
            </p>
          )}
          {waveBlocks && waveBlocks.length > 0 ? (
            <FieldNotesWaves waves={waveBlocks} />
          ) : waveBlocks ? (
            <p>Fall and spring pre-orders open Sep 1.</p>
          ) : (
            <p>Ship windows are confirmed at checkout for your zone.</p>
          )}
        </aside>
      </section>

      <section className="split-band">
        {/* GOL-2224: second CSS-background hero → lazy `next/image` (no
            `priority` — it is well below the fold). It shrinks the 87 KB
            master to a viewport-fit AVIF/WebP rung and stops the background
            from re-downloading at full width on phones. Verified content: a
            honeybee perched on a pale-pink apple blossom in direct sun
            (Wikimedia Commons Honey_bee_on_apple_blossom_Sandy_Bedfordshire.jpg
            by Orangeaurochs, CC BY 2.0). */}
        <div className="split-img">
          <Image
            className="split-img-photo"
            src={assetPath("nursery", "hero/pollination.webp")}
            alt="A honeybee resting in the center of a pale-pink apple blossom, with another open blossom in the foreground."
            fill
            sizes="(max-width: 900px) 100vw, 50vw"
            style={{ objectFit: "cover", objectPosition: "center" }}
          />
        </div>
        <div>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: "11px", letterSpacing: "0.2em", color: "var(--orange-on-dark)", textTransform: "uppercase" }}>
            A Note on Pollination
          </span>
          <h2>“Most fruit trees<br />are not single players.”</h2>
          <p>
            Roughly two-thirds of the catalog needs a second variety blooming
            within the same five-day window to set fruit. We tag every listing
            with its bloom period and a recommended partner from the same
            group. If you want one tree, plant a self-fertile.
          </p>
          <p>
            If the goal is a productive small orchard, we'll do the
            variety-matching for you — send us your zone, your space, and your
            harvest preferences, and we'll send back a three-tree plan and the
            partner-pollination calendar.
          </p>
          {/* /planting-plan was a 404 — no such route. GOL-931 removed the
              on-page #notify CTA; route this to the catalog instead. A
              dedicated planting-plan request form is a follow-up. */}
          <Link href="/shop" className="btn" style={{ marginTop: "1rem" }}>
            Browse the catalog <GlyphIcon name="arrow-right" />
          </Link>
        </div>
      </section>

    </>
  );
}
