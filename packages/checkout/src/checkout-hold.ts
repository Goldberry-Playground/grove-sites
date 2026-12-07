/**
 * Nursery maintenance-hold copy, shared by the server gate and the storefront.
 *
 * GOL-4194 (app side of GOL-4191): during the company-3 detach→bootstrap window
 * (GOL-4185), the nursery `CHECKOUT_HOLD=1` env flips checkout off. The 503 the
 * server returns and the note the `/checkout` page shows must read identically,
 * so a page loaded before the flag went on surfaces the same words instead of a
 * generic error. The voice is brand/Josh's: reassure that the cart is saved.
 *
 * Client-safe: no `next/server`, no `server-only` import, so the browser bundle
 * can show the note without pulling route-handler code in.
 */
export const CHECKOUT_PAUSED_CODE = "checkout_paused";

export const CHECKOUT_PAUSED_MESSAGE =
  "Nursery checkout is paused for a short maintenance window. Your cart is saved — please check back in a little while.";
