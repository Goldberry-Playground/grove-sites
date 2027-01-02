import { NextResponse } from "next/server";
import { CHECKOUT_PAUSED_CODE, CHECKOUT_PAUSED_MESSAGE } from "../checkout-hold";

/**
 * Fail-closed 503 for a held nursery checkout (GOL-4194 / GOL-4191).
 *
 * Returned right after the Origin check and before the body is parsed or any
 * Odoo/Stripe call runs, so a held route creates no draft order and starts no
 * payment. Body carries the shopper copy plus the `checkout_paused` code so the
 * storefront can show the note rather than a generic error. `Retry-After: 900`
 * (15 min) dates from the maintenance-window cadence in the odoocker#1077
 * runbook; under the open-ended sales pause (GOL-4414) it is only a polite
 * re-check interval for clients, not a promise of when ordering returns.
 */
export function checkoutPausedResponse(): Response {
  return NextResponse.json(
    { error: CHECKOUT_PAUSED_MESSAGE, code: CHECKOUT_PAUSED_CODE },
    { status: 503, headers: { "Retry-After": "900" } },
  );
}
