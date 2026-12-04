import { createCheckoutRoute } from "@grove/checkout/server";
import { odoo } from "../../../lib/clients";
import { tenantConfig } from "../../../tenant.config";

// CHECKOUT_HOLD=1 (RUN_TIME env, no NEXT_PUBLIC) pauses nursery checkout during
// the company-3 detach window (GOL-4194 / GOL-4191). Read per request via the
// closure so a flag flip takes effect on the prebuilt GHCR image without a
// rebuild. Only nursery passes `hold`; goldberry and GGG stay unchanged.
export const POST = createCheckoutRoute(odoo, {
  allowedOrigins: tenantConfig.allowedOrigins,
  hold: () => process.env.CHECKOUT_HOLD === "1",
});
