// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalyticsConfig } from "./types";

// Stand in for the heavy browser-RUM SDK so tests never load the real one. The
// sink imports it dynamically, so a spy here also proves the import only happens
// when a sink is actually enabled (lazy load — no cost when inert).
const rumInit = vi.fn();
const rumAddAction = vi.fn();
const rumSetGlobalContextProperty = vi.fn();
vi.mock("@openobserve/browser-rum", () => ({
  openobserveRum: {
    init: rumInit,
    addAction: rumAddAction,
    setGlobalContextProperty: rumSetGlobalContextProperty,
  },
}));

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() =>
  Promise.resolve(new Response(null, { status: 202 })),
);

function ooConfig(over: Partial<AnalyticsConfig> = {}): AnalyticsConfig {
  return {
    enabled: true,
    tenant: "nursery",
    env: "qa",
    openobserve: {
      enabled: true,
      site: "oo.example.com",
      clientToken: "tok",
      applicationId: "grove-nursery",
      organizationIdentifier: "default",
      service: "grove-nursery",
      insecureHTTP: false,
    },
    plausible: { enabled: false, host: "", domain: "" },
    ...over,
  };
}

function plausibleConfig(): AnalyticsConfig {
  return {
    enabled: true,
    tenant: "nursery",
    env: "qa",
    openobserve: {
      enabled: false,
      site: "",
      clientToken: "",
      applicationId: "",
      organizationIdentifier: "",
      service: "",
      insecureHTTP: false,
    },
    plausible: { enabled: true, host: "https://plausible.example.com", domain: "atthegrovenursery.com" },
  };
}

// Fresh module graph per test so the one-shot `started`/`active` state resets.
async function freshSinks() {
  vi.resetModules();
  rumInit.mockClear();
  rumAddAction.mockClear();
  rumSetGlobalContextProperty.mockClear();
  fetchMock.mockClear();
  return import("./sinks");
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("startAnalytics — inert unless configured", () => {
  it("does nothing on a null config: no SDK import, no network, not active", async () => {
    const sinks = await freshSinks();
    expect(sinks.startAnalytics(null)).toBe(false);
    expect(sinks.analyticsActive()).toBe(false);
    sinks.pageview("/shop");
    sinks.emit("add_to_cart", { variant_id: "1" });
    await Promise.resolve();
    expect(rumInit).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does nothing on a disabled config", async () => {
    const sinks = await freshSinks();
    const cfg = ooConfig({ enabled: false });
    expect(sinks.startAnalytics(cfg)).toBe(false);
    expect(sinks.analyticsActive()).toBe(false);
    expect(rumInit).not.toHaveBeenCalled();
  });

  it("stays inert under Do-Not-Track even when fully configured", async () => {
    Object.defineProperty(window.navigator, "doNotTrack", { value: "1", configurable: true });
    const sinks = await freshSinks();
    expect(sinks.startAnalytics(ooConfig())).toBe(false);
    await Promise.resolve();
    expect(rumInit).not.toHaveBeenCalled();
    Object.defineProperty(window.navigator, "doNotTrack", { value: null, configurable: true });
  });
});

describe("startAnalytics — active when configured", () => {
  it("lazily imports + inits the OpenObserve SDK only once enabled", async () => {
    const sinks = await freshSinks();
    expect(sinks.startAnalytics(ooConfig())).toBe(true);
    await vi.waitFor(() => expect(rumInit).toHaveBeenCalledTimes(1));
    // session replay disabled; user input masked (privacy defaults)
    const initArg = rumInit.mock.calls[0][0];
    expect(initArg.sessionReplaySampleRate).toBe(0);
    expect(initArg.defaultPrivacyLevel).toBe("mask-user-input");
  });

  it("POSTs a cookieless Plausible pageview to the self-hosted events API", async () => {
    const sinks = await freshSinks();
    expect(sinks.startAnalytics(plausibleConfig())).toBe(true);
    sinks.pageview("/shop/29");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://plausible.example.com/api/event");
    expect(JSON.parse(init?.body as string)).toMatchObject({
      name: "pageview",
      domain: "atthegrovenursery.com",
    });
  });

  it("is idempotent — a second start does not re-init", async () => {
    const sinks = await freshSinks();
    sinks.startAnalytics(ooConfig());
    sinks.startAnalytics(ooConfig());
    await vi.waitFor(() => expect(rumInit).toHaveBeenCalledTimes(1));
  });
});

describe("OpenObserve sink — synthetic monitor sessions (GOL-4415)", () => {
  const w = window as unknown as Record<string, unknown>;
  const setWebdriver = (value: boolean) =>
    Object.defineProperty(window.navigator, "webdriver", { value, configurable: true });

  const reset = () => {
    delete w.__GROVE_SYNTHETIC__;
    delete w._OO_SYNTHETICS_PUBLIC_ID;
    delete w._OO_SYNTHETICS_RESULT_ID;
    setWebdriver(false);
  };
  // happy-dom reports itself as automated, so the suites above already ran as
  // a monitor; start every case here as a shopper.
  beforeEach(reset);
  afterEach(reset);

  it("leaves a shopper's session untagged", async () => {
    const sinks = await freshSinks();
    sinks.startAnalytics(ooConfig());
    await vi.waitFor(() => expect(rumInit).toHaveBeenCalledTimes(1));
    expect(rumSetGlobalContextProperty).not.toHaveBeenCalled();
    expect(w._OO_SYNTHETICS_PUBLIC_ID).toBeUndefined();
    expect(w._OO_SYNTHETICS_RESULT_ID).toBeUndefined();
  });

  it("tags the session before init when the monitor's marker is set", async () => {
    w.__GROVE_SYNTHETIC__ = true;
    const sinks = await freshSinks();
    sinks.startAnalytics(ooConfig());
    await vi.waitFor(() => expect(rumInit).toHaveBeenCalledTimes(1));
    expect(rumSetGlobalContextProperty).toHaveBeenCalledWith("synthetic", true);
    // Before init, so the first view event already carries the tag.
    expect(rumSetGlobalContextProperty.mock.invocationCallOrder[0]).toBeLessThan(
      rumInit.mock.invocationCallOrder[0],
    );
    // The SDK's own synthetics detection needs both ids to report
    // session.type = "synthetics".
    expect(w._OO_SYNTHETICS_PUBLIC_ID).toBe("grove-synthetic");
    expect(w._OO_SYNTHETICS_RESULT_ID).toBe("grove-synthetic");
  });

  it("tags any automation-driven browser (navigator.webdriver)", async () => {
    setWebdriver(true);
    const sinks = await freshSinks();
    sinks.startAnalytics(ooConfig());
    await vi.waitFor(() => expect(rumInit).toHaveBeenCalledTimes(1));
    expect(rumSetGlobalContextProperty).toHaveBeenCalledWith("synthetic", true);
  });

  it("ignores a marker that is not exactly true", async () => {
    w.__GROVE_SYNTHETIC__ = "true";
    const sinks = await freshSinks();
    sinks.startAnalytics(ooConfig());
    await vi.waitFor(() => expect(rumInit).toHaveBeenCalledTimes(1));
    expect(rumSetGlobalContextProperty).not.toHaveBeenCalled();
  });

  it("keeps ids a real synthetics runner already set", async () => {
    w.__GROVE_SYNTHETIC__ = true;
    w._OO_SYNTHETICS_PUBLIC_ID = "runner-test";
    w._OO_SYNTHETICS_RESULT_ID = "runner-result";
    const sinks = await freshSinks();
    sinks.startAnalytics(ooConfig());
    await vi.waitFor(() => expect(rumInit).toHaveBeenCalledTimes(1));
    expect(w._OO_SYNTHETICS_PUBLIC_ID).toBe("runner-test");
    expect(w._OO_SYNTHETICS_RESULT_ID).toBe("runner-result");
  });
});

describe("monitors set the marker the sink reads (GOL-4415)", () => {
  // The Playwright drivers cannot import this package, so they spell the marker
  // out. If it is renamed here and not there, monitors go back to looking like
  // shoppers with nothing failing — this pins the three copies together.
  it.each([
    "apps/nursery/e2e/watchdog.ts",
    "scripts/mobile-matrix.mjs",
  ])("%s injects window.<SYNTHETIC_MARKER> = true", async (file) => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const { SYNTHETIC_MARKER } = await import("./synthetic");
    const source = readFileSync(resolve(__dirname, "../../..", file), "utf8");
    expect(source).toContain(`SYNTHETIC_INIT_SCRIPT = "window.${SYNTHETIC_MARKER} = true;"`);
  });

  it("the storefront canary injects it into every context", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const source = readFileSync(resolve(__dirname, "../../../scripts/storefront-canary.mjs"), "utf8");
    expect(source).toContain("context.addInitScript(SYNTHETIC_INIT_SCRIPT)");
  });
});
