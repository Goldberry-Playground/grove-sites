import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { GlyphIcon } from "@grove/ui-kit";
import { notFound } from "next/navigation";
import { resolveOdooImageUrl } from "@grove/odoo-client";
import { odoo } from "../../../lib/clients";
import { AddToCartButton } from "./add-to-cart-button";
import { GuideBlock } from "./guide-block";
import { StickyAddToCartBar, ViewItemTracker } from "@grove/checkout";
import { sanitizeGuideHtml } from "../../../lib/sanitize";

export const dynamic = "force-dynamic";

// Self-canonical only (GOL-3585), so `?utm_…` copies collapse to one URL. Built
// from the route params alone — no extra Ghost/Odoo round-trip for metadata.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return { alternates: { canonical: `/shop/${id}` } };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const productId = Number(id);

  if (Number.isNaN(productId)) {
    notFound();
  }

  // No mock fallback here: GGG's shop is in coming-soon state (no
  // inventory), so an unknown or unreachable product is a 404 — demo
  // pieces must never render as buyable.
  let product;
  try {
    product = await odoo.products.get(productId, { freshness: "display" });
  } catch {
    product = null;
  }
  if (!product) notFound();

  // Care/use guide from Odoo's eCommerce Description (`website_description`),
  // gated by `grove_guide_ready`. Publish-pipeline v2 makes Odoo the single
  // source of truth for guide prose; Ghost is OFF the product path (GOL-1019 /
  // grove-sites#341, correcting #338's Ghost fallback) — Ghost stays wired for
  // /blog only. Commerce never blocks on content: no prose or gate closed →
  // coming-soon collapse. HTML is sanitized server-side before injection.
  const guideHtml =
    product.guideReady && product.websiteDescription
      ? sanitizeGuideHtml(product.websiteDescription)
      : null;

  const odooBase = process.env.ODOO_URL ?? "http://localhost:8069";
  // Build the absolute image URL only when the product actually has an image
  // path; otherwise leave it empty so we don't store a bare host in the cart
  // (which would fail next/image remotePatterns and 404 on render).
  const fullImageUrl = resolveOdooImageUrl(product.imageUrl, odooBase);

  return (
    <div className="mx-auto max-w-6xl px-6 py-12">
      <ViewItemTracker
        variantId={product.variants.length > 0 ? product.variants[0].id : product.id}
        name={product.name}
        price={product.variants.length > 0 ? product.variants[0].price : product.price}
      />
      <Link
        href="/shop"
        className="text-sm text-foreground/60 hover:text-primary transition-colors mb-6 inline-block"
      >
        <GlyphIcon name="arrow-left" /> Back to Shop
      </Link>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-12 mt-4">
        {/* Product Image */}
        <div className="relative aspect-square bg-secondary/20 rounded-lg overflow-hidden">
          {fullImageUrl && (
            <Image
              src={fullImageUrl}
              alt={product.name}
              fill
              className="object-cover"
              sizes="(max-width: 767px) 100vw, 50vw"
              priority
            />
          )}
          {product.featured && (
            <span className="absolute top-3 right-3 bg-[var(--grove-color-accent-fg)] text-white text-xs font-medium px-2 py-1 rounded">
              Featured
            </span>
          )}
        </div>

        {/* Product Info */}
        <div>
          <h1 className="text-3xl font-display font-bold text-foreground mb-2">
            {product.name}
          </h1>

          {product.categoryName && (
            <p className="text-sm text-foreground/50 mb-4">
              {product.categoryName}
            </p>
          )}

          <p className="text-2xl font-bold text-primary mb-6">
            ${product.price.toFixed(2)}
            {product.currency && (
              <span className="text-sm font-normal text-foreground/40 ml-1">
                {product.currency}
              </span>
            )}
          </p>

          {/* Description is HTML (Odoo description_ecommerce, or the escaped
              description_sale fallback) — sanitize before injecting (GOL-2386). */}
          {product.description && (
            <div
              className="prose prose-sm text-foreground/80 mb-6"
              dangerouslySetInnerHTML={{ __html: sanitizeGuideHtml(product.description) }}
            />
          )}

          {product.sku && (
            <p className="text-xs text-foreground/40 mb-4">
              SKU: {product.sku}
            </p>
          )}

          <p className="text-sm mb-6">
            {product.available ? (
              <span className="text-green-700">In stock</span>
            ) : (
              <span className="text-red-600">Out of stock</span>
            )}
          </p>

          {/* Variants */}
          {product.variants.length > 0 && (
            <div className="mb-6">
              <h3 className="text-sm font-semibold text-foreground mb-3">
                Available Options
              </h3>
              <div className="space-y-2">
                {product.variants.map((variant) => (
                  <div
                    key={variant.id}
                    className="flex items-center justify-between rounded border border-primary/10 px-3 py-2 text-sm"
                  >
                    <span>{variant.name}</span>
                    <div className="flex items-center gap-3">
                      <span className="font-medium">
                        ${variant.price.toFixed(2)}
                      </span>
                      <span
                        className={
                          variant.available
                            ? "text-green-700 text-xs"
                            : "text-red-600 text-xs"
                        }
                      >
                        {variant.available ? "In stock" : "Out of stock"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div data-add-to-cart-anchor>
            <AddToCartButton
              variantId={
                product.variants.length > 0 ? product.variants[0].id : product.id
              }
              templateId={product.id}
              name={
                product.variants.length > 0
                  ? product.variants[0].name
                  : product.name
              }
              price={
                product.variants.length > 0
                  ? product.variants[0].price
                  : product.price
              }
              imageUrl={fullImageUrl}
              disabled={!product.available}
            />
          </div>
        </div>
      </div>

      <GuideBlock html={guideHtml} />

      <StickyAddToCartBar
        variantId={
          product.variants.length > 0 ? product.variants[0].id : product.id
        }
        templateId={product.id}
        name={
          product.variants.length > 0 ? product.variants[0].name : product.name
        }
        price={
          product.variants.length > 0 ? product.variants[0].price : product.price
        }
        imageUrl={fullImageUrl}
        disabled={!product.available}
      />
    </div>
  );
}
