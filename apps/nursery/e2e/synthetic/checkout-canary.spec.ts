import { expectRefusalVisible, lastQuoteRefusal, test, expect } from "../watchdog";
import {
  ANY_BUY_LABEL,
  PREORDER_CTA,
  addCurrentProductToCart,
  collectProductHrefs,
  expectOnReview,
  fillCheckoutForm,
  findProductByCta,
  payAtReview,
  submitAndCaptureSession,
} from "../helpers";

/**
 * Production checkout canary (@synthetic). Runs on a schedule against PROD
 * (.github/workflows/synthetic-nursery.yml) on iPhone, Android, Mac and Windows
 * viewports, and with the rest of the suite against QA. It walks what a WV buyer
 * walks: shop grid, a bareroot pre-order PDP, cart, checkout (shipped AND farm
 * pickup), and fails on any /api 5xx, any page crash, any quote refusal the
 * shopper cannot see, or a Continue button that never enables.
 *
 * It NEVER pays. Creating a Stripe session also creates a draft sale order in
 * Odoo, so the session step only runs when SYNTHETIC_CREATE_SESSION=1 (the
 * workflow's twice-daily full run) and always uses a `synthetic-canary+…`
 * address, so the drafts are easy to filter and clean up. It stops once
 * Stripe's hosted page has rendered its Pay button (Chromium; on WebKit it
 * stops at the checkout.stripe.com hand-off, see GOL-3661).
 *
 * While nursery sales are paused (waitlist only, GOL-4398) the workflow sets
 * SYNTHETIC_SALES_PAUSED=1. Nothing is buyable then, so the two checkout walks
 * are skipped and the canary checks the paused storefront instead: the grid
 * and a product page still render, offer the waitlist, and sell nothing.
 */

const CREATE_SESSION = process.env.SYNTHETIC_CREATE_SESSION === "1";
const SALES_PAUSED = process.env.SYNTHETIC_SALES_PAUSED === "1";
const ANY_BUY_BUTTON = new RegExp(
  `^(${ANY_BUY_LABEL.map((label) => label.replace("$", "\\$")).join("|")})$`,
);
const canaryEmail = () => `synthetic-canary+${Date.now().toString(36)}@goldberrygrove.farm`;
const WV = { state: "WV", city: "Summersville", zip: "26651" } as const;

test.describe("@synthetic nursery checkout canary", () => {
  test("shop grid lists buyable products", async ({ page }) => {
    const hrefs = await collectProductHrefs(page);
    expect(hrefs.length, "shop grid rendered no products").toBeGreaterThan(5);
  });

  test("paused sales: the shop offers the waitlist and nothing to buy", async ({ page }) => {
    test.skip(!SALES_PAUSED, "nursery sales are open");
    const buyButtons = page.getByRole("button", { name: ANY_BUY_BUTTON });
    const hrefs = await collectProductHrefs(page);
    await expect(
      page.getByText("Notify me when it's available").first(),
      "the paused shop grid offers no waitlist signup",
    ).toBeVisible();
    await expect(buyButtons, "a shop card is buyable while sales are paused").toHaveCount(0);

    await page.goto(hrefs[0]);
    await expect(page.locator("h1").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(buyButtons, `${hrefs[0]} is buyable while sales are paused`).toHaveCount(0);
  });

  test("a WV shipped pre-order reaches payment", async ({ page, apiCalls, browserName }) => {
    test.skip(SALES_PAUSED, "nursery sales are paused (waitlist only)");
    const product = await findProductByCta(page, PREORDER_CTA, {
      preorder: { method: "ship", zone: 6 },
    });
    await page.goto(product.href);
    await addCurrentProductToCart(page, 1, PREORDER_CTA, { method: "ship", zone: 6 });

    await page.goto("/cart");
    await expect(page.getByRole("heading", { name: "Your Cart" })).toBeVisible();

    await page.goto("/checkout");
    await fillCheckoutForm(page, { ...WV, name: "Synthetic Canary", email: canaryEmail() });
    const submit = page.locator(".grove-checkout__submit");
    await expect(submit, "Continue to payment never enabled for a WV shipped order").toBeEnabled();
    const refused = apiCalls.filter((c) => c.path === "/api/cart/quote" && c.status >= 400);
    expect(refused, "the cart quote refused a fresh WV shipped pre-order").toEqual([]);

    if (!CREATE_SESSION) return;
    const { status, errorBody } = await submitAndCaptureSession(page);
    expect(status, `checkout session refused: ${errorBody}`).toBe(200);
    await expectOnReview(page);
    await payAtReview(page);
    await page.waitForURL(/checkout\.stripe\.com/, { timeout: 30_000 });
    // Our part ends at the hand-off to a live Stripe session. Playwright's Linux
    // WebKit build cannot load Stripe's hosted page (its `payment_pages/:id/init`
    // fetch fails with "Load failed" on every run, GOL-3661), so the Pay button is
    // only checked in Chromium. That is a test-browser limit, not real Safari.
    if (browserName === "webkit") return;
    // Stripe sometimes renders the payment form (Pay button included) inside an
    // iframe that a main-frame locator can't see (GOL-3745), so look in every frame.
    const payButtonVisible = async () => {
      for (const frame of page.frames()) {
        const pay = frame.getByRole("button", { name: /^(Pay|Subscribe|Reserve)/ }).last();
        if (await pay.isVisible().catch(() => false)) return true;
      }
      return false;
    };
    await expect
      .poll(payButtonVisible, {
        message: "Stripe's hosted page did not render its Pay button",
        timeout: 30_000,
      })
      .toBe(true);
  });

  test("a WV farm pickup pre-order reaches payment or explains why not", async ({
    page,
    apiCalls,
  }) => {
    test.skip(SALES_PAUSED, "nursery sales are paused (waitlist only)");
    const product = await findProductByCta(page, PREORDER_CTA, { preorder: { method: "pickup" } });
    await page.goto(product.href);
    await addCurrentProductToCart(page, 1, PREORDER_CTA, { method: "pickup" });

    await page.goto("/checkout");
    await fillCheckoutForm(page, { ...WV, name: "Synthetic Canary", email: canaryEmail() });
    const pickup = page.locator("form.grove-checkout__grid").getByText(/^Farm pickup/);
    // A pickup-only cart locks the form to pickup and may render no radio.
    if ((await pickup.count()) > 0) await pickup.click();
    await page.waitForLoadState("networkidle");

    const refusal = lastQuoteRefusal(apiCalls);
    if (refusal) {
      await expectRefusalVisible(page, refusal);
      const requoted = page.waitForResponse((r) => r.url().includes("/api/cart/quote"));
      await page.getByRole("button", { name: /^Switch this order to the/ }).click();
      expect((await requoted).status(), "the offered wave switch was refused too").toBe(200);
    }
    await expect(
      page.locator(".grove-checkout__submit"),
      "Continue to payment never enabled for a WV farm pickup",
    ).toBeEnabled();
  });
});
