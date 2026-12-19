// Pure normalizers — translate the grove_headless REST API's wire shape
// into the React-facing types defined in ./types.
//
// These are extracted from client.ts so they can be unit-tested without
// the fetch wrapper. Every UI bug class we've hit so far (qty_available
// missing, currency_id false, variant display_name) routes through here
// — high ROI for tests.

import type {
  ApiProductListItem,
  ApiProductDetail,
  ApiFacts,
  ApiProductImage,
  ApiCategory,
  ApiCartResponse,
  ApiOrderCreateResponse,
  ApiOrderDetail,
  ApiCheckoutSessionResponse,
  ApiCheckoutQuoteResponse,
  ApiPromoPreviewResponse,
  ApiPromotionTier,
  ApiZoneResponse,
  ApiSeedSeason,
  SeedSeason,
  Product,
  ProductVariant,
  GrowingFacts,
  ProductImage,
  ProductCategory,
  Cart,
  CartItem,
  OrderSummary,
  OrderDetail,
  CheckoutSession,
  CheckoutQuote,
  PromoPreview,
  PromotionTier,
  ZoneLookupResult,
  ApiCatalogNavNode,
  ApiCatalogNavResponse,
  CatalogNav,
  CatalogNavNode,
  CatalogNavCategory,
  CatalogNodeKind,
  CatalogFacet,
  DepartmentStatus,
  ComingSoonItem,
} from "./types";
import { CATALOG_FACETS } from "./types";

/** Odoo Selection/Char fields serialize "" when unset — collapse to null so
 * the UI can `??`-fall-back uniformly instead of testing for empty strings. */
function emptyToNull(value: string | null | false | undefined): string | null {
  return value ? value : null;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** True when an HTML fragment has visible text once tags, entities-as-space
 *  and whitespace are stripped. Odoo's editor leaves `<p><br></p>` behind in
 *  an "empty" HTML field, which must still count as empty. */
function hasVisibleText(html: string): boolean {
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;|\u00a0/g, " ").trim().length > 0;
}

/** Plain text → HTML: escape, blank lines become paragraphs, single newlines
 *  become `<br>`. */
function plainTextToHtml(text: string): string {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((para) => para.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]).replace(/\n/g, "<br>"))
    .map((para) => `<p>${para}</p>`)
    .join("");
}

/**
 * Storefront description (GOL-2386, listing-content spec §E): Odoo's
 * `description_ecommerce` HTML, falling back to the plain-text
 * `description_sale` only while the HTML field is empty (backfill window).
 * Always HTML out; the app sanitizes on render.
 */
export function normalizeDescription(
  html: string | false | undefined,
  sale: string | false | undefined,
): string | null {
  if (html && hasVisibleText(html)) return html;
  if (sale && sale.trim()) return plainTextToHtml(sale);
  return null;
}

/**
 * Which serializer contract is the API speaking? Two generations exist:
 *
 *  - GOL-684 (grove-odoo-modules #41) and later: `image_url` is the
 *    authoritative signal — a real path when a photo exists, `null` when not.
 *    `image_128` is always `null` (the base64 payload was dropped for size).
 *  - Pre-GOL-684: `image_url` is ALWAYS a path (Odoo serves a gray placeholder
 *    at HTTP 200 for photo-less products), so the authoritative signal is
 *    `image_128`: base64 when a photo is set, `false` when empty (GOL-680).
 *
 * Collapse to "" when there's no real photo so <ProductImage> renders the
 * branded botanical placeholder instead of Odoo's gray box. `null` image_128
 * (new contract) must NOT be read as "no photo" — that regression blanked
 * every uploaded product photo on QA (2026-07-23). Undefined `image_128`
 * (older/partial payload omitting the field) still means "trust the URL".
 */
function photoUrlOrEmpty(
  imageUrl: string | null,
  image128: string | false | null | undefined,
): string {
  if (!imageUrl) return ""; // new contract: null/empty URL = no photo
  if (image128 === false) return ""; // old contract: explicit no-photo marker
  return imageUrl; // base64 present, or null/undefined image_128 = trust the URL
}

export function normalizeProductListItem(raw: ApiProductListItem): Product {
  return {
    id: raw.id,
    slug: raw.slug,
    name: raw.name,
    sku: raw.default_code || null,
    description: null,
    seoDescription: null,
    price: raw.list_price,
    currency: null,
    imageUrl: photoUrlOrEmpty(raw.image_url, raw.image_128),
    categoryId: null,
    categoryName: null,
    tags: (raw.tags ?? []).map((t) => t.name),
    categories: (raw.categories ?? []).map(normalizeCategory),
    priceMin: raw.price_min,
    variantCount: raw.variant_count,
    cultivarCount: raw.cultivar_count,
    // Live stock (GOL-2517): the card can finally show a sell-out. `available`
    // = in stock AND published. Fall back to website_published when the field
    // is absent (mocks / a grove_headless build without the stock signal) so
    // those payloads stay purchasable rather than flipping to sold out.
    // Printify items are printed to order: Odoo holds no stock for them, so
    // in_stock is always false and must not read as a sell-out.
    available:
      raw.in_stock === undefined || raw.fulfillment_route === "printify"
        ? raw.website_published
        : raw.in_stock && raw.website_published,
    // Coming-soon placeholders (sale_ok=false) now appear in the grid and
    // ?cat= facets (GOL-760). Default true so mocks and older payloads that
    // omit the field stay purchasable.
    saleOk: raw.sale_ok ?? true,
    // Preorder cap crossed (GOL-2171): the card renders sold-out + restock,
    // identical to a stock sell-out. Default false so mocks and pre-field
    // payloads stay uncapped.
    preorderCapReached: raw.preorder_cap_reached ?? false,
    hasBareroot: raw.has_bareroot,
    // Fulfillment flags from `_fulfillment_flags`, served on BOTH list and detail
    // (GOL-2587 P1; `consult_built` added by GOL-3019). All three default false so
    // mocks and a grove_headless build that predates a field behave exactly as
    // before: shippable, subject to the per-product carve-out, and not
    // consult-built (so the deposit-time fail-safe copy still applies).
    pickupOnly: raw.pickup_only ?? false,
    complianceExempt: raw.compliance_exempt ?? false,
    // Third fulfillment flag (GOL-2988): the template is a phantom/Kit-BoM
    // bundle, so checkout substitutes restricted components per destination and
    // skips the carve-out gate. Same default-false reasoning — a build predating
    // 19.0.1.63.0 omits it, and prod has zero mrp.bom either way (GOL-2949).
    shipsAllGreenStates: raw.ships_all_green_states ?? false,
    consultBuilt: raw.consult_built ?? false,
    // Declared bundle composition (GOL-2952 / GOL-4349). Empty on non-bundles
    // and on a build that predates the field, which keeps today's behaviour.
    bundleComponents: (raw.bundle_components ?? []).map((c) => ({
      name: c.name ?? "",
      botanicalName: c.botanical_name ?? "",
    })),
    // Printify merch (GOL-3315). Default in_house / null so mocks and a build
    // that predates the field keep today's in-house behaviour.
    fulfillmentRoute: raw.fulfillment_route ?? "in_house",
    leadTime: raw.lead_time || null,
    // Department tree fields (GOL-2745). All three are left UNDEFINED when the
    // backend omits them so the UI can tell "no department / no offers yet"
    // apart from a real `false` — the deal badge and the conditional "On offer"
    // facet both branch on that distinction.
    department: raw.department
      ? { id: raw.department.id ?? 0, slug: raw.department.slug, name: raw.department.name }
      : null,
    onOffer: raw.on_offer,
    qualifiesForVolume: raw.qualifies_for_volume,
    featured: raw.grove_featured,
    variants: [],
  };
}

export function normalizeProductDetail(raw: ApiProductDetail): Product {
  // Authoritative "has a real photo" flag for this template (see photoUrlOrEmpty).
  // Variants don't carry their own image_128, and in this catalog a variant only
  // shows the template photo (or Odoo's inherited gray default) — so when the
  // template has no photo, blank the variants' URLs too, otherwise the buy box's
  // variant thumbnail (product-view: hero = variantImage ?? heroImage) would
  // resurrect Odoo's gray box over the branded placeholder.
  const hasTemplatePhoto = raw.image_128 === undefined || Boolean(raw.image_128);
  const printify = raw.fulfillment_route === "printify";
  return {
    id: raw.id,
    // The detail endpoint returns `grove_slug`, not the list endpoint's aliased
    // `slug`. Reading `raw.slug` alone yielded `undefined`, which rendered
    // featured ProductCard links as `/marketplace/<vendor>/undefined` (GOL-400).
    // Featured products resolve via getBySlug → this normalizer, so this is the
    // single choke point for that bug.
    slug: raw.slug ?? raw.grove_slug,
    name: raw.name,
    sku: raw.default_code || null,
    description: normalizeDescription(raw.description_html, raw.description_sale),
    seoDescription: raw.grove_seo_description || null,
    // Guide prose from Odoo's eCommerce Description (publish-pipeline v2 SoR).
    // `false`/"" collapse to null so the UI can `??`-fall-back uniformly.
    websiteDescription: raw.website_description || null,
    // Two-tier guide gate — default CLOSED when the field is absent so a
    // grove_headless build that predates `grove_guide_ready` can't leak an
    // un-reviewed draft as a live guide (GOL-888 / GOL-1012).
    guideReady: raw.grove_guide_ready ?? false,
    price: raw.list_price,
    currency: raw.currency_id ? raw.currency_id.name : null,
    imageUrl: photoUrlOrEmpty(raw.image_url, raw.image_128),
    categoryId: raw.categ_id ? raw.categ_id.id : null,
    categoryName: raw.categ_id ? raw.categ_id.name : null,
    tags: (raw.tags ?? []).map((t) => t.name),
    categories: (raw.categories ?? []).map(normalizeCategory),
    // qty_available is only present when the Odoo `stock` module is installed.
    // Fall back to the parent product's website_published flag so the page
    // still distinguishes "out of stock" from "we don't track stock at all".
    // Printify items are printed to order: qty_available is always 0, so they
    // follow publish state alone, as on the list normalizer (GOL-3315).
    available:
      raw.qty_available === undefined || printify
        ? raw.website_published
        : raw.qty_available > 0,
    // sale_ok gates purchasability independently of stock: a "coming soon"
    // placeholder is published (page renders) but not for sale (buy box locked).
    // Default true so list items, mocks, and older payloads that omit the field
    // stay purchasable (GOL-760).
    saleOk: raw.sale_ok ?? true,
    // Preorder cap crossed (GOL-2171): buy box flips to sold-out + restock even
    // for a preorder format. Default false so older payloads stay uncapped.
    preorderCapReached: raw.preorder_cap_reached ?? false,
    // Fulfillment flags from `_fulfillment_flags`, served on BOTH list and detail
    // (GOL-2587 P1; `consult_built` added by GOL-3019). All three default false so
    // mocks and a grove_headless build that predates a field behave exactly as
    // before: shippable, subject to the per-product carve-out, and not
    // consult-built (so the deposit-time fail-safe copy still applies).
    pickupOnly: raw.pickup_only ?? false,
    complianceExempt: raw.compliance_exempt ?? false,
    // Third fulfillment flag (GOL-2988): the template is a phantom/Kit-BoM
    // bundle, so checkout substitutes restricted components per destination and
    // skips the carve-out gate. Same default-false reasoning — a build predating
    // 19.0.1.63.0 omits it, and prod has zero mrp.bom either way (GOL-2949).
    shipsAllGreenStates: raw.ships_all_green_states ?? false,
    consultBuilt: raw.consult_built ?? false,
    // Declared bundle composition (GOL-2952 / GOL-4349). Empty on non-bundles
    // and on a build that predates the field, which keeps today's behaviour.
    bundleComponents: (raw.bundle_components ?? []).map((c) => ({
      name: c.name ?? "",
      botanicalName: c.botanical_name ?? "",
    })),
    // Printify merch (GOL-3315); same defaults as the list normalizer.
    fulfillmentRoute: raw.fulfillment_route ?? "in_house",
    leadTime: raw.lead_time || null,
    featured: raw.grove_featured,
    // Variants carry no fulfillment route of their own, so a printify
    // template's publish state decides theirs too.
    variants: (raw.variants ?? [])
      .map(normalizeVariant)
      .map((v) => (printify ? { ...v, available: raw.website_published } : v))
      .map((v) => (hasTemplatePhoto ? v : { ...v, imageUrl: "" })),
    facts: raw.facts ? normalizeFacts(raw.facts) : undefined,
    images: (raw.images ?? []).map(normalizeImage),
    seedSeason: normalizeSeedSeason(raw.seed_season ?? raw.seedSeason),
  };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Seed pre-order season (GOL-3257/3258). Accepts the API's snake_case and the
 * spec's camelCase spelling. Returns null unless the year and all three dates
 * are usable: a seed card with a missing ship window would promise nothing
 * true, so the PDP treats a malformed season as "not taking reservations".
 */
export function normalizeSeedSeason(raw: ApiSeedSeason | null | undefined): SeedSeason | null {
  if (!raw || typeof raw !== "object" || !Number.isInteger(raw.year)) return null;
  const shipStart = raw.ship_start ?? raw.shipStart;
  const shipEnd = raw.ship_end ?? raw.shipEnd;
  const orderBy = raw.order_by ?? raw.orderBy;
  if (![shipStart, shipEnd, orderBy].every((d) => typeof d === "string" && ISO_DATE.test(d))) {
    return null;
  }
  const reason = raw.reason === "order_by_passed" || raw.reason === "cap_reached" ? raw.reason : null;
  return {
    year: raw.year,
    shipStart: shipStart as string,
    shipEnd: shipEnd as string,
    orderBy: orderBy as string,
    rolledOver: (raw.rolled_over ?? raw.rolledOver) === true,
    reason,
    // Default closed: only an explicit `open: true` takes a reservation.
    open: raw.open === true,
  };
}

export function normalizeVariant(raw: ApiProductDetail["variants"][number]): ProductVariant {
  return {
    id: raw.id,
    name: raw.display_name,
    sku: raw.sku || null,
    price: raw.price,
    // Same fallback story as normalizeProductDetail — see comment there. The
    // v1 API always sends qty_available (stock is a hard dep), but keep the
    // defensive default so an older/partial payload can't render a live product
    // as sold out.
    available: raw.qty_available === undefined ? true : raw.qty_available > 0,
    // Exact on-hand count for the "N in stock" line (catalog API v1 always
    // sends it). null on an older/partial payload that omits qty_available —
    // the page then shows the boolean state only, never a fabricated "0".
    qtyAvailable: raw.qty_available ?? null,
    // GOL-684 contract: null image_url = no variant photo → "" renders the placeholder.
    imageUrl: raw.image_url ?? "",
    cultivar: emptyToNull(raw.cultivar),
    format: emptyToNull(raw.format),
    rootstock: emptyToNull(raw.rootstock),
    shippingTier: raw.shipping_tier || null,
    treeCount: normalizeTreeCount(raw.tree_count),
    packSize: emptyToNull(raw.pack_size),
    packLb: typeof raw.pack_lb === "number" && raw.pack_lb > 0 ? raw.pack_lb : null,
    // Printify axes (GOL-3315): "" when the product has no Color / Size
    // attribute, matching the backend contract (empty string, not null).
    color: raw.color ?? "",
    size: raw.size ?? "",
  };
}

/** A non-negative integer tree count, else null ("unknown" — never guessed). */
function normalizeTreeCount(raw: unknown): number | null {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 0 ? raw : null;
}

export function normalizePromoPreview(raw: ApiPromoPreviewResponse): PromoPreview {
  const applied = raw.applied === "code" || raw.applied === "tier" ? raw.applied : null;
  return {
    ok: raw.ok === true,
    applied,
    code: raw.code || null,
    discountAmount: applied && Number.isFinite(raw.discount_amount) ? Math.abs(raw.discount_amount) : 0,
    subtotalAfter: raw.subtotal_after,
    message: typeof raw.message === "string" && raw.message ? raw.message : null,
    tier:
      applied === "tier" && raw.tier && Number.isFinite(raw.tier.min_qty) && Number.isFinite(raw.tier.percent)
        ? { minQty: raw.tier.min_qty, percent: raw.tier.percent }
        : null,
  };
}

/**
 * Normalize the automatic-tier feed: drop malformed rows (a tier with no
 * positive threshold or percent can't drive a nudge) and sort ascending by
 * threshold so "next tier" is always the first one above the cart's count.
 */
export function normalizePromotionTiers(raw: unknown): PromotionTier[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (t): t is ApiPromotionTier =>
        !!t &&
        typeof t === "object" &&
        Number.isInteger((t as ApiPromotionTier).min_qty) &&
        (t as ApiPromotionTier).min_qty > 0 &&
        typeof (t as ApiPromotionTier).percent === "number" &&
        (t as ApiPromotionTier).percent > 0 &&
        (t as ApiPromotionTier).percent <= 100,
    )
    .map((t) => ({ minQty: t.min_qty, percent: t.percent, label: typeof t.label === "string" ? t.label : "" }))
    .sort((a, b) => a.minQty - b.minQty);
}

/**
 * "9,10,11" → [9, 10, 11]. The planner facts store harvest months as a comma
 * list on a Char field (§A); anything that is not a month 1..12 is dropped so a
 * typo in Odoo never becomes a bogus season on the storefront.
 */
export function parseHarvestMonths(raw: string | null | undefined): number[] {
  if (!raw) return [];
  const months: number[] = [];
  for (const part of raw.split(",")) {
    const n = Number(part.trim());
    if (Number.isInteger(n) && n >= 1 && n <= 12 && !months.includes(n)) months.push(n);
  }
  return months;
}

export function normalizeFacts(raw: ApiFacts): GrowingFacts {
  return {
    botanicalName: emptyToNull(raw.botanical_name),
    zoneMin: raw.zone_min ?? null,
    zoneMax: raw.zone_max ?? null,
    layer: emptyToNull(raw.layer),
    sun: emptyToNull(raw.sun),
    matureSize: emptyToNull(raw.mature_size),
    spacing: emptyToNull(raw.spacing),
    soil: emptyToNull(raw.soil),
    growthRate: emptyToNull(raw.growth_rate),
    bloomSeason: emptyToNull(raw.bloom_season),
    harvestSeason: emptyToNull(raw.harvest_season),
    watering: emptyToNull(raw.watering),
    wildlife: emptyToNull(raw.wildlife),
    matureSpread: emptyToNull(raw.mature_spread),
    chillHours: emptyToNull(raw.chill_hours),
    pollination: emptyToNull(raw.pollination),
    yearsToFruit: emptyToNull(raw.years_to_fruit),
    yearsToFruitMin: raw.years_to_fruit_min ?? null,
    pollinationMin: raw.pollination_min ?? null,
    harvestMonths: parseHarvestMonths(raw.harvest_months),
    toleratesWet: raw.tolerates_wet === true,
    toleratesPoorSoil: raw.tolerates_poor_soil === true,
    toleratesShade: raw.tolerates_shade === true,
    wildlifeValue: emptyToNull(raw.wildlife_value),
    plannerPriority: raw.planner_priority ?? null,
    plannerReady: raw.planner_ready === true,
  };
}

export function normalizeCategory(raw: ApiCategory): ProductCategory {
  return {
    id: raw.id,
    name: raw.name,
    slug: raw.slug,
  };
}

export function normalizeImage(raw: ApiProductImage): ProductImage {
  return {
    id: raw.id,
    url: raw.url,
    thumbUrl: raw.thumb_url,
  };
}

export function normalizeZone(raw: ApiZoneResponse): ZoneLookupResult {
  return {
    zip: raw.zip,
    zone: raw.zone,
  };
}

export function normalizeCart(raw: ApiCartResponse): Cart {
  return {
    id: raw.id ?? null,
    items: raw.lines.map(normalizeCartItem),
    subtotal: raw.amount_untaxed ?? 0,
    tax: raw.amount_tax ?? 0,
    total: raw.amount_total,
    currency: raw.currency?.name ?? null,
  };
}

export function normalizeCartItem(raw: ApiCartResponse["lines"][number]): CartItem {
  return {
    id: raw.id,
    productId: raw.product_id,
    name: raw.product_name,
    quantity: raw.quantity,
    unitPrice: raw.price_unit,
    totalPrice: raw.price_subtotal,
    imageUrl: raw.image_url,
  };
}

export function normalizeOrderSummary(raw: ApiOrderCreateResponse): OrderSummary {
  return {
    id: raw.id,
    name: raw.name,
    state: raw.state,
    accessToken: raw.access_token,
    amountUntaxed: raw.amount_untaxed,
    amountTax: raw.amount_tax,
    amountTotal: raw.amount_total,
    currency: raw.currency.name,
    lineCount: raw.line_count,
  };
}

export function normalizeCheckoutSession(
  raw: ApiCheckoutSessionResponse
): CheckoutSession {
  return {
    sessionId: raw.session_id,
    checkoutUrl: raw.checkout_url,
    orderId: raw.order_id,
    orderRef: raw.order_ref,
    accessToken: raw.access_token,
    hasPreorder: raw.has_preorder,
    amountDueToday: raw.amount_due_today,
    amountTotal: raw.amount_total,
    currency: raw.currency,
    lineItems: (raw.line_items ?? []).map((li) => ({
      name: li.name,
      kind: li.kind,
      unitAmount: li.unit_amount,
      quantity: li.quantity,
    })),
  };
}

export function normalizeCheckoutQuote(raw: ApiCheckoutQuoteResponse): CheckoutQuote {
  return {
    depositNow: raw.deposit_now,
    depositReason: raw.deposit_reason ?? null,
    shipWave: raw.ship_wave ?? null,
    seedHarvestYear: quotedSeedHarvestYear(raw),
    depositAmount: raw.deposit_amount,
    amountDueToday: raw.amount_due_today ?? null,
    afterCutover: raw.after_cutover,
    fulfillmentRoute: raw.fulfillment_route ?? "in_house",
    // A Printify quote is a live carrier figure or nothing: anything that is not
    // a finite number stays null so the checkout never renders a guess.
    shippingAmount:
      typeof raw.shipping_amount === "number" && Number.isFinite(raw.shipping_amount) ? raw.shipping_amount : null,
    // The consult offer is a strict boolean from Odoo (GOL-3381): anything else,
    // including an older pin that omits it, reads as not offered. The variant id
    // must be a positive integer or the storefront has nothing to add.
    consultEligible: raw.consult_eligible === true,
    consultVariantId:
      typeof raw.consult_variant_id === "number" && Number.isInteger(raw.consult_variant_id) && raw.consult_variant_id > 0
        ? raw.consult_variant_id
        : null,
    lines: (raw.lines ?? []).map((l) => ({
      variantId: l.variant_id,
      quantity: l.quantity,
      bareroot: l.bareroot,
      soldOut: l.sold_out,
      freeQty: l.free_qty ?? null,
      seedHarvestYear: typeof l.seed_harvest_year === "number" ? l.seed_harvest_year : null,
    })),
  };
}

/**
 * The harvest year the backend would book a seed cart into, read from the
 * quote's top level (GOL-3257 adds it there) with a fallback to the first seed
 * line (the first seed-aware build only stamped `lines[]`). The mixing rule
 * keeps every seed line in one cart on one year, so the first line is the
 * cart's year. Null when no line carries one (a tree cart).
 */
function quotedSeedHarvestYear(raw: ApiCheckoutQuoteResponse): number | null {
  if (typeof raw.seed_harvest_year === "number") return raw.seed_harvest_year;
  for (const line of raw.lines ?? []) {
    if (typeof line.seed_harvest_year === "number") return line.seed_harvest_year;
  }
  return null;
}

export function normalizeOrderDetail(raw: ApiOrderDetail): OrderDetail {
  return {
    id: raw.id,
    name: raw.name,
    state: raw.state,
    contactName: raw.contact.name,
    contactEmail: raw.contact.email,
    lines: raw.lines.map((line) => ({
      id: line.id,
      productName: line.product_name,
      quantity: line.quantity,
      unitPrice: line.price_unit,
      totalPrice: line.price_subtotal,
    })),
    amountUntaxed: raw.amount_untaxed,
    amountTax: raw.amount_tax,
    amountTotal: raw.amount_total,
    currency: raw.currency.name,
  };
}

/* ─────────────────────────────────────────────────────────────────────────
   Catalog navigation (GOL-2745).

   Odoo stores the two list-ish fields as free text — `grove_facets` is a Char
   comma-list and `grove_coming_list` is a Text field with one `Name | detail`
   per line — so parsing them is this layer's job, not the component's. Both
   also accept an already-structured array, so a later grove_headless build can
   serialize them properly without a lockstep storefront release.
   ───────────────────────────────────────────────────────────────────────── */

const FACET_ALLOWLIST: ReadonlySet<string> = new Set(CATALOG_FACETS);

/** Parse `grove_facets` into allowlisted facet keys, preserving Odoo's order
 *  and dropping duplicates. An unknown key is dropped rather than rendered —
 *  a typo in Odoo must never paint a filter control the storefront can't run. */
function normalizeFacets(raw: ApiCatalogNavNode["facets"]): CatalogFacet[] {
  const parts = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const out: CatalogFacet[] = [];
  for (const part of parts) {
    const key = String(part).trim().toLowerCase();
    if (FACET_ALLOWLIST.has(key) && !out.includes(key as CatalogFacet)) {
      out.push(key as CatalogFacet);
    }
  }
  return out;
}

/** Parse one `Name | detail` line. A line with no pipe is all name, which is
 *  the common case for a short list ("Ramps"). */
function parseComingLine(line: string): ComingSoonItem | null {
  const trimmed = line.trim();
  if (trimmed.length === 0) return null;
  const pipe = trimmed.indexOf("|");
  if (pipe === -1) return { name: trimmed, detail: "" };
  return {
    name: trimmed.slice(0, pipe).trim(),
    detail: trimmed.slice(pipe + 1).trim(),
  };
}

/** Parse `grove_coming_list` (newline-delimited text, or a structured array). */
function normalizeComingList(raw: ApiCatalogNavNode["coming_list"]): ComingSoonItem[] {
  if (typeof raw === "string") {
    return raw.split(/\r?\n/).map(parseComingLine).filter((i): i is ComingSoonItem => i !== null);
  }
  if (Array.isArray(raw)) {
    const out: ComingSoonItem[] = [];
    for (const entry of raw) {
      if (typeof entry === "string") {
        const parsed = parseComingLine(entry);
        if (parsed) out.push(parsed);
      } else if (entry && typeof entry === "object") {
        const name = String(entry.name ?? "").trim();
        if (name) out.push({ name, detail: String(entry.detail ?? "").trim() });
      }
    }
    return out;
  }
  return [];
}

const NODE_KINDS: ReadonlySet<string> = new Set(["department", "category", "collection"]);
const DEPT_STATUSES: ReadonlySet<string> = new Set(["live", "coming_soon", "hidden"]);

function normalizeNavNode(
  raw: ApiCatalogNavNode,
  fallbackKind: CatalogNodeKind,
): CatalogNavNode {
  const kind = typeof raw.kind === "string" && NODE_KINDS.has(raw.kind)
    ? (raw.kind as CatalogNodeKind)
    : fallbackKind;
  // An unrecognized status fails CLOSED to `hidden` (GOL-2745): a department
  // whose lifecycle the storefront can't read must not be advertised on the tab
  // row, because it may not be ready to be seen at all.
  // A collection (Guilds) carries no lifecycle on the live backend, so an
  // ABSENT status there means "live"; a present-but-unknown one still fails
  // closed.
  const status = typeof raw.status === "string" && DEPT_STATUSES.has(raw.status)
    ? (raw.status as DepartmentStatus)
    : raw.status == null && kind === "collection"
      ? "live"
      : "hidden";
  const categories: CatalogNavCategory[] = (raw.categories ?? raw.children ?? []).map((c) => ({
    slug: c.slug,
    name: c.name,
    count: typeof c.count === "number" ? c.count : 0,
  }));
  return {
    slug: raw.slug,
    name: raw.name,
    kind,
    status,
    teaser: emptyToNull(typeof raw.teaser === "string" ? raw.teaser.trim() : null),
    facets: normalizeFacets(raw.facets),
    comingList: normalizeComingList(raw.coming_list),
    categories,
    count:
      typeof raw.product_count === "number"
        ? raw.product_count
        : typeof raw.count === "number"
          ? raw.count
          : categories.reduce((sum, c) => sum + c.count, 0),
  };
}

/** Normalize `GET /catalog/nav`. The live backend sends Guilds as a top-level
 *  `guilds` node; the draft shape sent it as the first of `collections` (any
 *  further collection is ignored until it has a page to land on). */
export function normalizeCatalogNav(raw: ApiCatalogNavResponse): CatalogNav {
  const departments = (raw.departments ?? []).map((d) => normalizeNavNode(d, "department"));
  const guildsRaw = raw.guilds ?? raw.collections?.[0] ?? null;
  const guilds = guildsRaw ? normalizeNavNode(guildsRaw, "collection") : null;
  // A Guilds node whose status fails closed is not advertised: DepartmentNav
  // and the search grouping only test `nav.guilds` for presence.
  return { departments, guilds: guilds && guilds.status !== "hidden" ? guilds : null };
}
