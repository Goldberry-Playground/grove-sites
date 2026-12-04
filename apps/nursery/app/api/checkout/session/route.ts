import { createCheckoutSessionRoute } from "@grove/checkout/server";
import { odoo } from "../../../../lib/clients";
import { tenantConfig } from "../../../../tenant.config";

// Stripe Checkout session. Same validated order payload as /api/checkout plus
// successUrl/cancelUrl; returns a CheckoutSession whose `checkoutUrl` the client
// redirects the browser to. The Stripe secret key never reaches the browser.
// CHECKOUT_HOLD=1 (RUN_TIME env, no NEXT_PUBLIC) pauses nursery checkout during
// the company-3 detach window (GOL-4194 / GOL-4191). Read per request so the
// gate fails closed before any Stripe session can start. Nursery-only.
export const POST = createCheckoutSessionRoute(odoo, {
  allowedOrigins: tenantConfig.allowedOrigins,
  hold: () => process.env.CHECKOUT_HOLD === "1",
});
