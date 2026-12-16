import { describe, expect, it } from "vitest";

import { gaClientId, gaSessionId } from "./identifiers";
import { ga4Event } from "./sinks/ga4";
import { metaEvent } from "./sinks/meta";

describe("GA4 event mapping", () => {
  it("builds view_item / add_to_cart items from the flat props", () => {
    expect(ga4Event("view_item", { variant_id: "29", item_name: "Pawpaw", price: 35 })).toEqual([
      "view_item",
      { currency: "USD", value: 35, items: [{ item_id: "29", item_name: "Pawpaw", price: 35, quantity: 1 }] },
    ]);
    expect(ga4Event("add_to_cart", { variant_id: "29", price: 35, quantity: 2 })?.[1]).toMatchObject({ value: 70 });
  });

  it("uses the cart lines for begin_checkout when given", () => {
    const [, p] = ga4Event("begin_checkout", { item_count: 3, subtotal: 90 }, [
      { id: "1", name: "A", price: 30, quantity: 3 },
    ])!;
    expect(p).toEqual({
      currency: "USD",
      value: 90,
      items: [{ item_id: "1", item_name: "A", price: 30, quantity: 3 }],
    });
  });

  it.each(["purchase", "checkout_error", "web_vitals", "something_custom"])("does not send %s", (name) => {
    expect(ga4Event(name, { total: 1 })).toBeNull();
  });
});

describe("Meta event mapping", () => {
  it("maps the funnel to standard events with IDs and values only", () => {
    expect(metaEvent("view_item", { variant_id: "29", item_name: "Pawpaw", price: 35 })).toEqual([
      "ViewContent",
      { content_ids: ["29"], content_type: "product", value: 35, currency: "USD" },
    ]);
    expect(metaEvent("generate_lead", { brand: "nursery", location: "footer" })).toEqual([
      "Lead",
      { content_category: "nursery" },
    ]);
  });

  it("refuses a Purchase it can't deduplicate", () => {
    expect(metaEvent("purchase", { total: 10 })).toBeNull();
  });

  it("does not send checkout_error or web_vitals", () => {
    expect(metaEvent("checkout_error", { stage: "network" })).toBeNull();
    expect(metaEvent("web_vitals", { metric: "LCP" })).toBeNull();
  });
});

describe("GA cookie parsing", () => {
  it("reads the client ID", () => {
    expect(gaClientId("GA1.1.123456789.1700000000")).toBe("123456789.1700000000");
    expect(gaClientId("garbage")).toBeUndefined();
  });

  it("reads both live session-cookie formats", () => {
    expect(gaSessionId("GS1.1.1700000000.3.1.1700000100.0.0.0")).toBe("1700000000");
    expect(gaSessionId("GS2.1.s1700000000$o3$g1$t1700000100$j60$l0$h0")).toBe("1700000000");
    expect(gaSessionId(undefined)).toBeUndefined();
  });
});
