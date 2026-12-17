// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveAnalyticsConfig, requestSignals } from "./config";
import type { AnalyticsConfig } from "./types";

// GOL-4080 eligibility matrix and the GA4 / Meta sinks.
//
// Done-when on the issue: "with no IDs, or for an ineligible visitor, the network
// panel shows zero requests to Google or Meta". Here that is: no <script> from
// googletagmanager.com or connect.facebook.net is ever added, and no gtag/fbq
// command queue is created.

const ENV = { MARKETING_TAGS_ENABLED: "true", GA4_MEASUREMENT_ID: "G-TEST12345", META_PIXEL_ID: "1234567890" };
const US = { country: "US" };

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() =>
  Promise.resolve(Response.json({ eligible: true })),
);

type W = Window & { gtag?: unknown; fbq?: unknown; dataLayer?: unknown[]; _fbq?: unknown };

function setNav(key: "doNotTrack" | "globalPrivacyControl", value: unknown) {
  Object.defineProperty(window.navigator, key, { value, configurable: true });
}

function tagScripts(): string[] {
  return [...document.querySelectorAll("script")]
    .map((s) => s.src)
    .filter((src) => /googletagmanager\.com|connect\.facebook\.net/.test(src));
}

/** happy-dom never loads scripts; fire `load` the way a browser would. */
function finishScripts() {
  for (const el of document.querySelectorAll("script")) el.dispatchEvent(new Event("load"));
}

async function freshSinks() {
  vi.resetModules();
  return import("./sinks");
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
  window.localStorage.clear();
  for (const name of document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter(Boolean)) {
    document.cookie = `${name}=; Max-Age=0; path=/`;
  }
  const w = window as W;
  delete w.gtag;
  delete w.fbq;
  delete w._fbq;
  delete w.dataLayer;
  for (const s of document.querySelectorAll("script")) s.remove();
  setNav("doNotTrack", null);
  setNav("globalPrivacyControl", undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveAnalyticsConfig — marketing tags (server side)", () => {
  it("is off with no IDs, even with the switch on", () => {
    const cfg = resolveAnalyticsConfig({ MARKETING_TAGS_ENABLED: "true" }, US);
    expect(cfg.marketing.enabled).toBe(false);
    expect(cfg.enabled).toBe(false);
  });

  it("is off with IDs but no switch", () => {
    const cfg = resolveAnalyticsConfig({ GA4_MEASUREMENT_ID: "G-TEST12345" }, US);
    expect(cfg.marketing.enabled).toBe(false);
  });

  it("is independent of RUM_ENABLED in both directions", () => {
    const tagsOnly = resolveAnalyticsConfig(ENV, US);
    expect(tagsOnly.marketing.enabled).toBe(true);
    expect(tagsOnly.enabled).toBe(true);
    expect(tagsOnly.openobserve.enabled).toBe(false);

    const rumOnly = resolveAnalyticsConfig(
      { RUM_ENABLED: "true", OO_RUM_SITE: "oo.example.com", OO_RUM_CLIENT_TOKEN: "t", GA4_MEASUREMENT_ID: "G-TEST12345" },
      US,
    );
    expect(rumOnly.openobserve.enabled).toBe(true);
    expect(rumOnly.marketing.enabled).toBe(false);
  });

  it.each([
    ["a US visitor", { country: "US" }, "eligible"],
    ["a Canadian visitor", { country: "CA" }, "ineligible"],
    ["an unknown country (XX)", { country: "XX" }, "ineligible"],
    ["Tor (T1)", { country: "T1" }, "ineligible"],
    ["no country header", {}, "ineligible"],
    ["US with Sec-GPC: 1", { country: "US", gpc: "1" }, "ineligible"],
    ["US with DNT: 1", { country: "US", dnt: "1" }, "ineligible"],
    ["a cached page (no signals)", undefined, "deferred"],
  ] as const)("%s → %s", (_label, signals, region) => {
    const cfg = resolveAnalyticsConfig(ENV, signals);
    expect(cfg.marketing.region).toBe(region);
    expect(cfg.marketing.enabled).toBe(region !== "ineligible");
  });

  it("never ships the IDs to an ineligible visitor's page", () => {
    const cfg = resolveAnalyticsConfig(ENV, { country: "DE" });
    expect(cfg.marketing.ga4MeasurementId).toBe("");
    expect(cfg.marketing.metaPixelId).toBe("");
    expect(JSON.stringify(cfg)).not.toContain("G-TEST12345");
  });

  it("treats a malformed ID as unset", () => {
    const cfg = resolveAnalyticsConfig({ ...ENV, GA4_MEASUREMENT_ID: "UA-1234-1", META_PIXEL_ID: "abc" }, US);
    expect(cfg.marketing.enabled).toBe(false);
  });

  it("lets a local machine stand in a country only when Cloudflare sent none", () => {
    const env = { ...ENV, MARKETING_TAGS_DEV_COUNTRY: "US" };
    expect(resolveAnalyticsConfig(env, {}).marketing.region).toBe("eligible");
    expect(resolveAnalyticsConfig(env, { country: "FR" }).marketing.region).toBe("ineligible");
  });

  it("reads the signals off request headers", () => {
    const h = new Headers({ "cf-ipcountry": "US", "sec-gpc": "1" });
    expect(requestSignals(h)).toEqual({ country: "US", gpc: "1", dnt: null });
  });
});

describe("marketing sinks — nothing loads for an ineligible visitor", () => {
  async function run(cfg: AnalyticsConfig) {
    const sinks = await freshSinks();
    sinks.startAnalytics(cfg);
    sinks.pageview("/shop");
    sinks.emit("add_to_cart", { variant_id: "7", price: 10, quantity: 1 });
    await new Promise((r) => setTimeout(r, 1700)); // past the idle fallback
    return sinks;
  }

  it("no IDs configured", async () => {
    await run(resolveAnalyticsConfig({ MARKETING_TAGS_ENABLED: "true" }, US));
    expect(tagScripts()).toEqual([]);
    expect((window as W).gtag).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("outside the US", async () => {
    await run(resolveAnalyticsConfig(ENV, { country: "GB" }));
    expect(tagScripts()).toEqual([]);
    expect((window as W).fbq).toBeUndefined();
  });

  it("browser sends Global Privacy Control (server missed it)", async () => {
    setNav("globalPrivacyControl", true);
    await run(resolveAnalyticsConfig(ENV, US));
    expect(tagScripts()).toEqual([]);
    expect((window as W).gtag).toBeUndefined();
  });

  it("browser sends Do-Not-Track", async () => {
    setNav("doNotTrack", "1");
    await run(resolveAnalyticsConfig(ENV, US));
    expect(tagScripts()).toEqual([]);
  });

  it("visitor switched tags off under Privacy choices", async () => {
    window.localStorage.setItem("grove-privacy-choices", "off");
    await run(resolveAnalyticsConfig(ENV, US));
    expect(tagScripts()).toEqual([]);
    expect((window as W).gtag).toBeUndefined();
  });

  it("cached page whose region endpoint says no", async () => {
    fetchMock.mockImplementationOnce(() => Promise.resolve(Response.json({ eligible: false })));
    await run(resolveAnalyticsConfig(ENV));
    expect(fetchMock).toHaveBeenCalledWith("/api/privacy/region", expect.anything());
    expect(tagScripts()).toEqual([]);
  });

  it("cached page whose region endpoint fails", async () => {
    fetchMock.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    await run(resolveAnalyticsConfig(ENV));
    expect(tagScripts()).toEqual([]);
  });
});

describe("marketing sinks — an eligible visitor", () => {
  it("loads both tags after idle with ads signals denied", async () => {
    const sinks = await freshSinks();
    sinks.startAnalytics(resolveAnalyticsConfig(ENV, US));
    // Nothing is fetched synchronously with the first render.
    expect(tagScripts()).toEqual([]);
    sinks.pageview("/shop/29");
    // One vendor script at a time: the second waits for the first to finish.
    await vi.waitFor(() => expect(tagScripts()).toHaveLength(1), { timeout: 3000 });
    await new Promise((r) => setTimeout(r, 100));
    expect(tagScripts()).toHaveLength(1);
    finishScripts();
    await vi.waitFor(() => expect(tagScripts()).toHaveLength(2), { timeout: 3000 });
    expect(tagScripts().some((s) => s.includes("gtag/js?id=G-TEST12345"))).toBe(true);
    expect(tagScripts().some((s) => s.endsWith("/en_US/fbevents.js"))).toBe(true);

    const layer = ((window as W).dataLayer ?? []).map((a) => [...(a as IArguments)]);
    expect(layer[0]).toEqual([
      "consent",
      "default",
      { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" },
    ]);
    const config = layer.find((a) => a[0] === "config");
    expect(config?.[2]).toMatchObject({ send_page_view: false, allow_google_signals: false });
    expect(layer.some((a) => a[0] === "event" && a[1] === "page_view")).toBe(true);
  });

  it("asks the region endpoint once for a cached page, then loads", async () => {
    const sinks = await freshSinks();
    sinks.startAnalytics(resolveAnalyticsConfig(ENV));
    await vi.waitFor(() => expect(tagScripts()).toHaveLength(1), { timeout: 3000 });
    finishScripts();
    await vi.waitFor(() => expect(tagScripts()).toHaveLength(2), { timeout: 3000 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never sends purchase to GA4, but sends Meta Purchase with eventID = order_id_hash", async () => {
    const sinks = await freshSinks();
    sinks.startAnalytics(resolveAnalyticsConfig(ENV, US));
    sinks.emit("purchase", { order_id_hash: "abc123", item_count: 2, total: 80 });
    await vi.waitFor(() => expect((window as W).fbq).toBeDefined());
    const layer = ((window as W).dataLayer ?? []).map((a) => [...(a as IArguments)]);
    expect(layer.some((a) => a[1] === "purchase")).toBe(false);
    const fbqQueue = ((window as W).fbq as { queue: unknown[][] }).queue;
    expect(fbqQueue).toContainEqual([
      "track",
      "Purchase",
      { value: 80, currency: "USD", num_items: 2 },
      { eventID: "abc123" },
    ]);
  });

  it("switching off mid-visit revokes consent and clears the cookies", async () => {
    const sinks = await freshSinks();
    sinks.startAnalytics(resolveAnalyticsConfig(ENV, US));
    await vi.waitFor(() => expect((window as W).gtag).toBeDefined());
    document.cookie = "_ga=GA1.1.111.222; path=/";
    document.cookie = "_fbp=fb.1.1700000000.42; path=/";
    window.localStorage.setItem("grove-privacy-choices", "off");
    window.dispatchEvent(new CustomEvent("grove:privacy-choices", { detail: { marketing: false } }));

    const layer = ((window as W).dataLayer ?? []).map((a) => [...(a as IArguments)]);
    expect(layer.at(-1)).toEqual(["consent", "update", { analytics_storage: "denied" }]);
    // Assert the values are gone, not the names: happy-dom keeps an empty
    // `_ga=` for the domain-variant expiries where a real browser drops it.
    expect(document.cookie).not.toContain("GA1.1.111.222");
    expect(document.cookie).not.toContain("fb.1.1700000000.42");

    // And nothing more is sent afterwards.
    const before = layer.length;
    sinks.emit("add_to_cart", { variant_id: "7", price: 10, quantity: 1 });
    expect(((window as W).dataLayer ?? []).length).toBe(before);
  });
});

describe("privacyRegionRoute (the hub's cached pages)", () => {
  it("answers one boolean, never cached, never the country", async () => {
    const { privacyRegionRoute } = await import("./region-route");
    const yes = privacyRegionRoute(new Request("https://x/api/privacy/region", { headers: { "cf-ipcountry": "US" } }));
    expect(await yes.json()).toEqual({ eligible: true });
    expect(yes.headers.get("cache-control")).toBe("private, no-store");
    // A fetch-spec Request drops Sec-* headers; Next's incoming request keeps them.
    const withGpc = { headers: new Headers({ "cf-ipcountry": "US", "sec-gpc": "1" }) } as unknown as Request;
    const no = privacyRegionRoute(withGpc);
    expect(await no.json()).toEqual({ eligible: false });
    const unknown = privacyRegionRoute(new Request("https://x/api/privacy/region"));
    expect(await unknown.json()).toEqual({ eligible: false });
  });
});
