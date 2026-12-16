import Link from "next/link";
import type { Product, ShippingCalendar } from "@grove/odoo-client";
import { resolveOdooImageUrl, withOdooImageSize } from "@grove/odoo-client";
import { CaptureForm, CaptureSlot, REQUEST_CONSENT_TEXT } from "@grove/ui-kit";
import { ProductImage } from "../product-image";
import { varietyCountLabel } from "../../lib/catalog-labels";
import { productPath } from "../../lib/product-path";
import { showsDealBadge } from "../../lib/deals";
import { cardStock } from "../../lib/preorder-label";

// LCP priming (GOL-2074): mark only the first grid row as `priority` so those
// images get `fetchpriority=high` + a preload link and skip lazy loading — they
// are the above-the-fold LCP candidates on desktop. Everything past the first
// row keeps native lazy loading; priming the whole grid would preload dozens of
// below-fold photos and defeat that. The grid is a fluid `auto-fit
// minmax(280px, 1fr)`; three columns is the reference desktop first row inside
// the sidebar'd shop layout, so three is a conservative "first row" that never
// over-primes a narrower viewport by more than a card or two.
const LCP_PRIORITY_COUNT = 3;

// Desktop cards stop at ~342px because the page is capped and shares the row
// with the filter column. `auto-fit` stretches cards when fewer than three
// results fill a row, so those keep the viewport-relative size to stay sharp.
const FULL_ROW_CARD_COUNT = 3;
// Measured: 46vw below 768, one column at ~65vw from 768 to 899, then 33vw.
const CARD_SIZES_FULL_ROW = "(max-width: 767px) 46vw, (max-width: 899px) 65vw, (max-width: 1024px) 34vw, 360px";
const CARD_SIZES_STRETCHED = "(max-width: 767px) 46vw, (max-width: 899px) 65vw, 33vw";

export interface ProductGridProps {
  products: Product[];
  /** Odoo origin, for resolving relative image paths. */
  odooBase: string;
  /**
   * Volume-discount badge text ("5+ save"), or null when the loyalty program
   * has no tiers. Resolved once per page by the caller rather than per card, so
   * one `/promotions/auto` read covers the whole grid.
   */
  dealLabel?: string | null;
  /** Live ship calendar, so a pre-order card names the right season. Null uses the bundled one. */
  calendar?: ShippingCalendar | null;
  /** Offset into the page's overall card sequence, so the LCP priming and the
   *  stagger animation stay correct when several grids stack (grouped search). */
  indexOffset?: number;
}

/**
 * The /shop card grid (GOL-2745 — extracted from `shop/page.tsx` unchanged, so
 * department pages and grouped search render exactly the same card as the
 * orchard grid rather than growing a near-identical second one).
 *
 * `var-grid--dense` gives phones a 2-up layout (spec § Responsive) while the
 * homepage's editorial grid keeps its 1-up lede card.
 */
export function ProductGrid({
  products,
  odooBase,
  dealLabel = null,
  calendar = null,
  indexOffset = 0,
}: ProductGridProps) {
  const today = new Date();
  return (
    <div className="var-grid var-grid--dense">
      {products.map((product, gridIndex) => {
        const i = gridIndex + indexOffset;
        // Restock reachability on /shop (GOL-2178). The list endpoint carries no
        // live stock (`available` mirrors website_published, GOL-1896), so the
        // only sold-out signal the grid can see is the preorder cap
        // (`preorderCapReached`) plus the coming-soon placeholder
        // (`saleOk === false`). Either makes the product unavailable → it earns
        // the restock capture.
        // A tree that still takes a pre-order is neither: see `cardStock`.
        const stock = cardStock(product, today, calendar);
        const comingSoon = stock.kind === "soon";
        const soldOut = stock.kind === "out";
        const notifyEligible = comingSoon || soldOut;
        // Deal badge (GOL-2745): only on something you can actually buy today —
        // advertising a volume discount on a sold-out card is a dead end.
        const showsDeal = dealLabel !== null && !soldOut && showsDealBadge(product);
        return (
          <div
            key={product.id}
            className="var-card"
            style={{ animationDelay: `${i * 80}ms` }}
          >
            {/* Main clickable area. The restock capture is interactive (a form),
                which is invalid inside an <a>, so the card is a <div> and only
                the image + info sit in the link — the notify disclosure is a
                sibling below it (GOL-2178). */}
            <Link href={productPath(product)} className="var-card__link">
              <div className="var-img">
                <ProductImage
                  // The list endpoint hands back thumbnail (image_128) paths;
                  // cards render far larger, so request the 1024px rung and let
                  // next/image downscale it crisply (GOL-761).
                  src={resolveOdooImageUrl(
                    withOdooImageSize(product.imageUrl, 1024),
                    odooBase,
                  )}
                  alt={product.name}
                  sizes={products.length >= FULL_ROW_CARD_COUNT ? CARD_SIZES_FULL_ROW : CARD_SIZES_STRETCHED}
                  priority={i < LCP_PRIORITY_COUNT}
                />
                {product.featured && <span className="var-badge">Featured</span>}
                {showsDeal && (
                  // Top-RIGHT so it never collides with "Featured", and the TEXT
                  // carries the meaning — the marigold only draws the eye, so
                  // the badge survives greyscale and every CVD type.
                  <span className="var-badge var-badge--deal">{dealLabel}</span>
                )}
              </div>
              <div className="var-info">
                {product.categoryName && (
                  <span className="var-latin">{product.categoryName}</span>
                )}
                <h3 className="var-name">{product.name}</h3>
                <span className="var-latin">
                  {varietyCountLabel(product.cultivarCount ?? product.variantCount)}
                </span>
                <div className="var-foot">
                  {(() => {
                    // Coming-soon / unpriced: never print "$0.00" — a $0.00
                    // reads as "free" (GOL-408/GOL-1655). The "Coming soon"
                    // badge carries the state; a muted "Price TBD" keeps the
                    // foot row balanced.
                    const priced =
                      typeof product.priceMin === "number"
                        ? product.priceMin
                        : product.price;
                    const isTbd = product.saleOk === false || priced <= 0;
                    return (
                      <span className={`var-price${isTbd ? " var-price--tbd" : ""}`}>
                        {isTbd
                          ? "Price TBD"
                          : typeof product.priceMin === "number"
                            ? `from $${product.priceMin.toFixed(2)}`
                            : `$${product.price.toFixed(2)}`}
                      </span>
                    );
                  })()}
                  <span className={`var-stock var-stock--${stock.kind}`}>{stock.label}</span>
                </div>
                {stock.note && <span className="var-ships">{stock.note}</span>}
              </div>
            </Link>

            {notifyEligible && (
              // One-CTA-per-page (GOL-2178): registering this restock capture
              // suppresses the shared footer newsletter for the whole page.
              <CaptureSlot priority="restock">
                <details className="var-notify">
                  <summary className="var-notify__toggle">
                    {comingSoon
                      ? "Notify me when it's available"
                      : "Notify me when it's back"}
                  </summary>
                  <div className="var-notify__body">
                    <CaptureForm
                      brand="nursery"
                      source="notify-me"
                      endpoint={`/api/notify/restock?product=${product.id}`}
                      label={`nursery-restock-${product.id}`}
                      interests={["nursery", "restock"]}
                      description="One email when it's ready. That's it."
                      submitLabel="Notify me"
                      successMessage="You're on the list."
                      consentText={REQUEST_CONSENT_TEXT}
                      layout="stacked"
                    />
                  </div>
                </details>
              </CaptureSlot>
            )}
          </div>
        );
      })}
    </div>
  );
}
