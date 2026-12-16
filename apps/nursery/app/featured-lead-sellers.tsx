import Link from "next/link";
import { GlyphIcon } from "@grove/ui-kit";
import type { Product, ShippingCalendar } from "@grove/odoo-client";
import { resolveOdooImageUrl, withOdooImageSize } from "@grove/odoo-client";
import { odoo } from "../lib/clients";
import { mockProducts } from "../data/mock-products";
import { ProductImage } from "./product-image";
import {
  selectLeadSellers,
  displayPrice,
} from "../data/featured";
import { varietyCountLabel } from "../lib/catalog-labels";
import { productPath } from "../lib/product-path";
import { cardStock } from "../lib/preorder-label";

/**
 * Data-driven lead-seller row for the homepage (GOL-659).
 *
 * Fetches the live catalog (Odoo first, mock fallback), picks the curated
 * lead sellers via data/featured.ts, and renders each as a card that links to
 * its canonical product page via `productPath` (`/shop/<slug>`, GOL-3601).
 * Every card, and the "browse all" footer, resolves to a real destination.
 */

/**
 * Fetch the catalog for the homepage — Odoo first, mock fallback. Shared by the
 * page (hero "varieties in catalog" stat + total) and the lead-seller row, so
 * both read one consistent count rather than fetching (and disagreeing).
 */
// .var-grid is auto-fit minmax(280px, 1fr) inside a 1400px section, so a full
// row is 1 column to ~620px, 2 to ~945px, 3 to ~1255px, then 4 capped at 316px.
// With fewer cards auto-fit stretches them, so the cap would undersize them.
const FULL_ROW_CARD_COUNT = 4;
const CARD_SIZES_FULL_ROW = "(max-width: 630px) calc(100vw - 32px), (max-width: 960px) 48vw, (max-width: 1270px) 31vw, 320px";
const CARD_SIZES_STRETCHED = "(max-width: 630px) calc(100vw - 32px), (max-width: 960px) 48vw, 33vw";

export async function fetchCatalog(): Promise<{ products: Product[]; total: number }> {
  try {
    const result = await odoo.products.list({ limit: 200 });
    if (result.products.length > 0) {
      return { products: result.products, total: result.count ?? result.products.length };
    }
  } catch {
    // Odoo unreachable — fall through to seed data so the homepage still renders.
  }
  return { products: mockProducts, total: mockProducts.length };
}

/** "from $12.00" for multi-variant products, "$42.00" for single-price ones. */
function priceLabel(p: Product): string {
  return typeof p.priceMin === "number"
    ? `from $${p.priceMin.toFixed(2)}`
    : `$${displayPrice(p).toFixed(2)}`;
}

interface FeaturedLeadSellersProps {
  products: Product[];
  total: number;
  calendar?: ShippingCalendar | null;
}

export function FeaturedLeadSellers({ products, total, calendar = null }: FeaturedLeadSellersProps) {
  const today = new Date();
  const featured = selectLeadSellers(products).map((p) => ({ ...p, stock: cardStock(p, today, calendar) }));
  const odooBase = process.env.ODOO_URL ?? "http://localhost:8069";

  return (
    <section className="section" id="lead-sellers" aria-labelledby="lead-sellers-heading">
      <div className="section-header">
        <h2 id="lead-sellers-heading">
          This season&apos;s <em>lead sellers.</em>
        </h2>
        <span className="section-tag">— Our most-planted, right now</span>
      </div>

      {featured.length === 0 ? (
        // Empty state — the catalog fetch returned nothing selectable. Honest
        // "we're replanting" beats a blank grid, and still routes somewhere real.
        <div className="shop-empty">
          <p>
            Our featured list is being <em>replanted</em>.{" "}
            <Link href="/shop" className="shop-empty__link">
              Browse the full catalog
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="var-grid">
          {featured.map((p, i) => (
            <Link
              key={p.id}
              href={productPath(p)}
              className="var-card"
              style={{ animationDelay: `${i * 80}ms` }}
            >
              <div className="var-img">
                {p.onSale ? (
                  // Color-independent on-sale flag: the word "On sale" + a
                  // CSS-drawn down-triangle (::before, no font dependency) + a
                  // struck compare-at price below — three non-colour signals, so
                  // the state survives grayscale and deuteranopia / protanopia /
                  // tritanopia (verified in the GOL-659 grayscale render).
                  <span className="var-badge sale">On sale</span>
                ) : (
                  p.featured && <span className="var-badge">Featured</span>
                )}
                <ProductImage
                  // The catalog list endpoint hands back the thumbnail rung
                  // (image_128). Rendered raw it upscaled ~128px into ~480px
                  // cards, so the homepage looked visibly softer than the same
                  // products on /shop (GOL-818). Request the 1024 rung and let
                  // next/image downscale it crisply — the same lever the shop
                  // grid already uses (GOL-761). Byte-identical for source
                  // images ≤ 1024px (the current nursery photos).
                  src={resolveOdooImageUrl(withOdooImageSize(p.imageUrl, 1024), odooBase)}
                  alt={p.name}
                  sizes={featured.length >= FULL_ROW_CARD_COUNT ? CARD_SIZES_FULL_ROW : CARD_SIZES_STRETCHED}
                />
              </div>
              <div className="var-info">
                {p.categoryName && <span className="var-latin">{p.categoryName}</span>}
                <h3 className="var-name">{p.name}</h3>
                <span className="var-latin">{varietyCountLabel(p.cultivarCount ?? p.variantCount)}</span>
                <div className="var-foot">
                  <span className="var-price">
                    {p.onSale && p.compareAtPrice != null ? (
                      <>
                        <s className="var-price-was">${p.compareAtPrice.toFixed(2)}</s>{" "}
                        <span className="var-price-now">{priceLabel(p)}</span>
                        <span className="sr-only">
                          {" "}
                          on sale, was ${p.compareAtPrice.toFixed(2)}, now {priceLabel(p)}
                        </span>
                      </>
                    ) : (
                      priceLabel(p)
                    )}
                  </span>
                  <span className={`var-stock var-stock--${p.stock.kind}`}>
                    {p.stock.label}
                  </span>
                </div>
                {p.stock.note && (
                  <span className="var-ships">{p.stock.note}</span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}

      <div style={{ textAlign: "center", marginTop: "3rem" }}>
        <Link href="/shop" className="btn btn-forest">
          Browse all {total} plants <GlyphIcon name="arrow-right" />
        </Link>
      </div>
    </section>
  );
}
