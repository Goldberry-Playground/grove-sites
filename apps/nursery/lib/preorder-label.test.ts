import { describe, expect, it } from "vitest";
import { cardStock, preorderStockLabel } from "./preorder-label";
import { firstOpenWave, pickupWaves, preorderWaves } from "./preorder-waves";

const WINTER = new Date("2026-12-16T12:00:00Z");
const FALL = new Date("2026-10-25T12:00:00Z"); // potted season over, fall wave still open
const SEPTEMBER = new Date("2026-09-10T12:00:00Z"); // potted season and pre-orders overlap
const SUMMER = new Date("2026-07-01T12:00:00Z");

const tree = { available: true, saleOk: true, preorderCapReached: false, hasBareroot: true };

describe("cardStock", () => {
  it("calls every bareroot tree a spring pre-order in winter, on hand or not", () => {
    for (const available of [true, false]) {
      expect(cardStock({ ...tree, available }, WINTER)).toEqual({
        kind: "preorder",
        label: "Pre-order",
        note: "Ships in spring, dates by zone",
      });
    }
  });

  it("never says a farm-pickup-only tree ships", () => {
    expect(cardStock({ ...tree, pickupOnly: true }, WINTER).note).toBe("Farm pickup in spring");
    // Its fall pickup closed Oct 15, though shipped fall waves are still open.
    expect(cardStock({ ...tree, pickupOnly: true }, FALL).note).toBe("Farm pickup in spring");
  });

  it("offers fall or spring while a fall wave is open", () => {
    expect(cardStock(tree, FALL).note).toBe("Ships in fall or spring, dates by zone");
  });

  it("stays In stock when the tree can be bought today", () => {
    expect(cardStock(tree, SEPTEMBER).label).toBe("In stock");
    expect(cardStock(tree, SUMMER).label).toBe("In stock");
  });

  it("offers a pre-order on a potted sell-out once pre-orders open", () => {
    expect(cardStock({ ...tree, available: false }, SEPTEMBER).label).toBe("Pre-order");
    expect(cardStock({ ...tree, available: false }, SUMMER).label).toBe("Sold out");
  });

  it("never offers a pre-order that does not exist", () => {
    const out = { ...tree, available: false };
    expect(cardStock({ ...out, hasBareroot: false }, WINTER).label).toBe("Sold out");
    expect(cardStock({ ...out, preorderCapReached: true }, WINTER).label).toBe("Sold out");
    expect(cardStock({ ...out, saleOk: false }, WINTER).label).toBe("Coming soon");
  });

  it("reads as before on a feed without has_bareroot", () => {
    expect(cardStock({ ...tree, hasBareroot: undefined }, WINTER).label).toBe("In stock");
    expect(cardStock({ ...tree, hasBareroot: undefined, available: false }, WINTER).label).toBe("Sold out");
  });
});

describe("preorderStockLabel", () => {
  const shipped = (zone: number | null, date: Date) => {
    const waves = zone == null ? [] : preorderWaves(zone, date);
    return preorderStockLabel({ method: "ship", zone, waves, wave: firstOpenWave(waves), date });
  };

  it("says a winter order waits for spring, with the zone's own dates", () => {
    expect(shipped(6, WINTER)).toBe("Pre-order. Won't ship until spring: about Apr 5 to Apr 15 for zone 6.");
    expect(shipped(8, WINTER)).toBe("Pre-order. Won't ship until spring: about Mar 1 to Apr 15 for zone 8.");
  });

  it("still says spring before a zone is chosen", () => {
    expect(shipped(null, WINTER)).toBe("Pre-order. Won't ship until spring; the dates depend on your zone.");
    expect(shipped(null, FALL)).toContain("Ships in fall or spring;");
  });

  it("names the fall wave while it is the chosen one", () => {
    expect(shipped(6, FALL)).toBe("Pre-order. Ships this fall: about Nov 9 to Nov 26 for zone 6.");
  });

  it("uses pickup words and the farm's dates for farm pickup", () => {
    const waves = pickupWaves(WINTER);
    expect(
      preorderStockLabel({ method: "pickup", zone: 6, waves, wave: firstOpenWave(waves), date: WINTER }),
    ).toBe("Pre-order. Ready for farm pickup in spring, about Apr 5 to Apr 15.");
  });

  it("never promises a date when no wave is open", () => {
    expect(shipped(6, SUMMER)).toBe("Pre-orders open Sep 1.");
    expect(shipped(null, SUMMER)).toBe("Pre-orders open Sep 1.");
  });
});
