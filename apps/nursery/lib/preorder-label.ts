import type { PreorderWave, Product, ShippingCalendar, ShipWave } from "@grove/odoo-client";
import { isPottedSeason, type FulfillmentMethod } from "./fulfillment-method";
import { formatMonthDay } from "./fulfillment-mode";
import { pickupWaves, preorderWaves, waveZones } from "./preorder-waves";

/**
 * How a pre-order says WHEN it ships (Josh 2026-12-16).
 *
 * Outside the potted season every bareroot tree is a pre-order, on hand or not, and ships in its
 * zone's wave. The shop used to call those trees "In stock" or "Sold out", so shoppers passed over
 * trees they could reserve and were not told that a winter order waits for spring.
 */

export interface CardStock {
  kind: "in" | "out" | "soon" | "preorder";
  label: string;
  /** When a pre-order ships; null for every other kind. */
  note: string | null;
}

/** Waves still open for at least one zone: the season a card can promise without knowing the zone. */
function openWaves(date: Date, calendar?: ShippingCalendar | null): Set<ShipWave> {
  return new Set(
    waveZones(calendar)
      .flatMap((zone) => preorderWaves(zone, date, calendar))
      .filter((w) => w.open)
      .map((w) => w.wave),
  );
}

/**
 * The stock line on a catalog card. A feed that predates `has_bareroot` leaves it undefined, and
 * the card then reads as it did before: guessing would offer a pre-order on a potted-only tree.
 */
export function cardStock(
  product: Pick<Product, "available" | "saleOk" | "preorderCapReached" | "hasBareroot" | "pickupOnly">,
  date: Date,
  calendar?: ShippingCalendar | null,
): CardStock {
  if (product.saleOk === false) return { kind: "soon", label: "Coming soon", note: null };
  if (product.preorderCapReached) return { kind: "out", label: "Sold out", note: null };
  // In the potted season a tree on hand goes home or ships now, so "In stock" is the truth.
  const buyNow = product.available && isPottedSeason(date, calendar);
  if (product.hasBareroot && !buyNow) {
    // A pickup-only tree never ships, and follows the farm's own pickup waves.
    const open = product.pickupOnly
      ? new Set(pickupWaves(date, calendar).filter((w) => w.open).map((w) => w.wave))
      : openWaves(date, calendar);
    if (open.size > 0) {
      const season = open.has("fall") ? (open.has("spring") ? "fall or spring" : "fall") : "spring";
      const note = product.pickupOnly ? `Farm pickup in ${season}` : `Ships in ${season}, dates by zone`;
      return { kind: "preorder", label: "Pre-order", note };
    }
  }
  return product.available
    ? { kind: "in", label: "In stock", note: null }
    : { kind: "out", label: "Sold out", note: null };
}

/**
 * The product page's stock line for a bareroot pre-order: the season in words, then the dates for
 * the shopper's zone. `zone` is the farm's for pickup and null until a shipped shopper picks one.
 */
export function preorderStockLabel({
  method,
  zone,
  waves,
  wave,
  date,
  calendar,
}: {
  method: FulfillmentMethod;
  zone: number | null;
  waves: readonly PreorderWave[];
  wave: ShipWave | null;
  date: Date;
  calendar?: ShippingCalendar | null;
}): string {
  const chosen = waves.find((w) => w.wave === wave && w.open);
  if (chosen) {
    const dates = `about ${formatMonthDay(chosen.ship_window[0])} to ${formatMonthDay(chosen.ship_window[1])}`;
    const spring = chosen.wave === "spring";
    if (method === "pickup") return `Pre-order. Ready for farm pickup ${spring ? "in spring" : "this fall"}, ${dates}.`;
    return spring
      ? `Pre-order. Won't ship until spring: ${dates} for zone ${zone}.`
      : `Pre-order. Ships this fall: ${dates} for zone ${zone}.`;
  }
  if (method === "ship" && zone == null) {
    const open = openWaves(date, calendar);
    if (open.size > 0) {
      // The pre-order card right above already asks for the zone, so this only says why it matters.
      const when = open.has("fall") ? "Ships in fall or spring" : "Won't ship until spring";
      return `Pre-order. ${when}; the dates depend on your zone.`;
    }
  }
  return "Pre-orders open Sep 1.";
}
