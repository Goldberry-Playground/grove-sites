import { expect, test as base, type Locator, type Page, type Response } from "@playwright/test";

/**
 * A `test` that watches the storefront while a spec drives it (2026-10-26, the
 * WV "can't check out" reports). The checkout refuses a cart through `/api/*`
 * 4xx bodies the shopper may never see, and nothing on the storefront logs them,
 * so these specs record every API refusal and fail on the two kinds that are
 * always bugs:
 *
 *   - any `/api/*` 5xx (the backend broke, not the cart);
 *   - an uncaught page error (a crashed client component leaves a dead button).
 *
 * A 4xx is a legitimate refusal (closed wave, unsupported state), so it is only
 * recorded and attached to the report; specs assert that the refusal is SHOWN
 * with {@link expectRefusalVisible}.
 */

export interface ApiCall {
  method: string;
  path: string;
  status: number;
  /** The `error` string of a JSON refusal body, when there is one. */
  error: string | null;
}

/**
 * Marks the browser as a monitor before any page script runs, so the RUM SDK
 * tags the session synthetic (`session_type = "synthetics"`,
 * `context_synthetic = true`) and the prod canary stops counting as shoppers
 * (GOL-4415). Same name as `SYNTHETIC_MARKER` in @grove/analytics; only the
 * analytics sinks read it, so the page under test behaves the same.
 */
export const SYNTHETIC_INIT_SCRIPT = "window.__GROVE_SYNTHETIC__ = true;";

export const test = base.extend<{ apiCalls: ApiCall[]; syntheticMarker: void }>({
  syntheticMarker: [
    async ({ context }, use) => {
      await context.addInitScript(SYNTHETIC_INIT_SCRIPT);
      await use();
    },
    { auto: true },
  ],
  apiCalls: [
    async ({ page }, use, testInfo) => {
      const calls: ApiCall[] = [];
      const pageErrors: string[] = [];
      const onResponse = async (res: Response) => {
        const url = new URL(res.url());
        if (!url.pathname.startsWith("/api/")) return;
        let error: string | null = null;
        if (res.status() >= 400) {
          const body = await res.json().catch(() => null);
          error = typeof body?.error === "string" ? body.error : null;
        }
        calls.push({ method: res.request().method(), path: url.pathname, status: res.status(), error });
      };
      page.on("response", onResponse);
      const apiNetworkFailures: string[] = [];
      page.on("pageerror", (err) => {
        if (isWebKitAbortNoise(err)) return;
        if (isThirdPartyPage(page.url())) return;
        pageErrors.push(err.message);
      });
      // A storefront API call that dies on the wire (DNS, reset, timeout) never
      // produces a response, so the 5xx check cannot see it. A navigation
      // cancelling the call is the spec moving on, not a failure.
      page.on("requestfailed", (req) => {
        const url = new URL(req.url());
        if (!url.pathname.startsWith("/api/")) return;
        const reason = req.failure()?.errorText ?? "";
        if (/cancel|abort/i.test(reason)) return;
        apiNetworkFailures.push(`${req.method()} ${url.pathname}: ${reason}`);
      });

      await use(calls);

      page.off("response", onResponse);
      if (calls.length > 0) {
        await testInfo.attach("api-calls.json", {
          body: JSON.stringify(calls, null, 2),
          contentType: "application/json",
        });
      }
      const serverErrors = calls.filter((c) => c.status >= 500);
      expect(serverErrors, "storefront /api returned a 5xx during the flow").toEqual([]);
      expect(apiNetworkFailures, "a storefront /api call failed on the network").toEqual([]);
      expect(pageErrors, "uncaught error in the page during the flow").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/**
 * Page errors that are WebKit (iPhone, Mac Safari) narrating a fetch the page
 * itself gave up on, not a storefront fault. Chromium reports none of these.
 *
 *   - "... due to access control checks." and "Load failed": a fetch cancelled
 *     by a navigation (the spec's own page.goto). Real /api failures are
 *     caught by the response and requestfailed checks instead.
 *   - Next's router prefetch of an RSC payload cut off by the navigation it was
 *     prefetching for ({@link isWebKitRscPrefetchNoise}).
 *   - Odoo livechat losing its long-poll on navigation
 *     ({@link isLivechatAbortNoise}).
 */
function isWebKitAbortNoise(err: Error): boolean {
  return (
    /due to access control checks\.$/.test(err.message) ||
    /^(TypeError: )?Load failed$/.test(err.message) ||
    isWebKitRscPrefetchNoise(err.message) ||
    isLivechatAbortNoise(err)
  );
}

/**
 * WebKit narrating a Next.js router prefetch that a navigation cancelled
 * (GOL-3786, Train #4 QA gate 2026-11-05: every WebKit run of the qa gate's
 * backend-health spec failed on these alone).
 *
 * Next's app router prefetches the RSC payload of every `<Link>` in view as a
 * `GET <href>?_rsc=<hash>` fetch. When the spec's next `page.goto` (or the
 * shopper's tap) lands before that fetch settles, WebKit aborts it and reports
 * it two ways, both of which the router recovers from by itself:
 *
 *   - `console.error`, logged by Next's `fetchServerResponse`:
 *     "Failed to fetch RSC payload for <url>. Falling back to browser
 *     navigation. TypeError: Load failed" — the fallback IS the recovery: the
 *     router does a full document navigation instead.
 *   - `pageerror` naming the aborted request:
 *     "/<host>/shop/<slug>?_rsc=<hash> due to access control checks."
 *
 * Matches ONLY those two shapes: the Next prefetch sentence followed by a
 * WebKit abort tail, or a `?_rsc=` request URL followed by WebKit's
 * access-control abort tail. A bare "Load failed", a 5xx resource error, or a
 * thrown exception in app code never matches, so a real page error still fails
 * the gate (see watchdog.test.ts). Chromium and Firefox word their aborts
 * differently and never produce either shape; callers that can see the browser
 * should also gate on it (see `collectFailures` in qa-helpers.ts).
 */
export function isWebKitRscPrefetchNoise(text: string): boolean {
  const nextPrefetchFallback =
    /^Failed to fetch RSC payload for \S+\. Falling back to browser navigation\. (TypeError: Load failed|\S* ?due to access control checks\.)$/;
  const abortedRscRequest = /^\S*\?_rsc=\S+ due to access control checks\.$/;
  return nextPrefetchFallback.test(text) || abortedRscRequest.test(text);
}

/**
 * Odoo livechat (`im_livechat`, served from the Odoo host) losing its
 * long-poll on navigation. Third-party widget, not checkout. First seen failing
 * the prod canary in Actions, 2026-10-26 18:50Z. Its `boot()` also injects a
 * `<link>` to `/im_livechat/font-awesome`; a navigation cuts that load off, and
 * the link's `error` Event rejects a promise nobody catches, so the message is
 * only "[object Event]" and the widget shows up in the stack instead (traced on
 * prod, 2026-10-27).
 */
export function isLivechatAbortNoise(err: { message: string; stack?: string }): boolean {
  return /im_livechat\//.test(err.message) || /im_livechat\//.test(err.stack ?? "");
}

/**
 * Whether the page has left the storefront for a page we do not serve, i.e.
 * Stripe's hosted checkout. Errors thrown by Stripe's own scripts there are not a
 * storefront fault and the canary cannot fix them (GOL-3661: Playwright's Linux
 * WebKit build fails Stripe's `payment_pages/:id/init` fetch with "Load failed"
 * on every full run, while Chromium renders the same session fine).
 */
function isThirdPartyPage(url: string): boolean {
  try {
    return /(^|\.)stripe\.com$/.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** The refusal text of the most recent `/api/cart/quote` call, or null when it
 *  succeeded (or none was made). */
export function lastQuoteRefusal(calls: readonly ApiCall[]): string | null {
  const quotes = calls.filter((c) => c.path === "/api/cart/quote");
  return quotes[quotes.length - 1]?.error ?? null;
}

/** Whether a request is the checkout's `/api/cart/quote` for `fulfillment`.
 *  The quote is debounced and the previous one may still land after a toggle,
 *  so matching the URL alone can settle on the stale quote (GOL-4128). */
export function isQuoteFor(
  url: string,
  method: string,
  body: unknown,
  fulfillment: "ship" | "pickup",
): boolean {
  if (method !== "POST" || new URL(url).pathname !== "/api/cart/quote") return false;
  return (body as { fulfillment?: unknown } | null)?.fulfillment === fulfillment;
}

/**
 * Wait for the quote the checkout sends after the shopper picks `fulfillment`,
 * and resolve to its refusal text (null when it quoted). Call it BEFORE the
 * click that changes fulfillment, then await it after.
 * `waitForLoadState("networkidle")` returns on the idle gap before the debounced
 * re-quote fires, so a check made after it lands inside the ~0.5 s window where
 * "Continue to payment" is off while the quote is in flight (GOL-4128).
 */
export async function waitForQuote(page: Page, fulfillment: "ship" | "pickup"): Promise<string | null> {
  const res = await page.waitForResponse((r) => {
    const req = r.request();
    let body: unknown = null;
    try {
      body = req.postDataJSON();
    } catch {
      return false;
    }
    return isQuoteFor(r.url(), req.method(), body, fulfillment);
  });
  if (res.status() < 400) return null;
  const body = await res.json().catch(() => null);
  return typeof body?.error === "string" ? body.error : null;
}

/** Whether any part of `locator` is inside the current viewport. */
export async function isInViewport(page: Page, locator: Locator): Promise<boolean> {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) return false;
  return box.y + box.height > 0 && box.y < viewport.height && box.x + box.width > 0 && box.x < viewport.width;
}

/**
 * A checkout refusal must reach the shopper where they are looking: an alert in
 * the viewport, not one rendered off-screen above the field they just changed.
 * This is the bug behind the 10-26 reports: choosing farm pickup on a fall-wave
 * cart rendered "closed on Oct 15. Choose spring." at the top of the page while
 * the shopper sat at the Fulfillment radios, and the submit button greyed out
 * with no reason beside it. On a phone that looks like a dead checkout.
 */
export async function expectRefusalVisible(page: Page, message: string | RegExp): Promise<void> {
  const alert = page.getByRole("alert").filter({ hasText: message }).first();
  await expect(alert, "the refusal is rendered as an alert").toBeVisible();
  await expect
    .poll(() => isInViewport(page, alert), {
      message: "the refusal is on screen where the shopper is, not scrolled out of view",
      timeout: 5_000,
    })
    .toBe(true);
}
