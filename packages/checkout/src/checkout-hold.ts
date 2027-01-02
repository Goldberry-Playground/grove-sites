/**
 * Nursery checkout-hold copy, shared by the server gate and the storefront.
 *
 * GOL-4194 (app side of GOL-4191): the nursery `CHECKOUT_HOLD=1` env flips
 * checkout off. The 503 the server returns and the note the `/checkout` page
 * shows must read identically, so a page loaded before the flag went on
 * surfaces the same words instead of a generic error.
 *
 * The hold began as a short maintenance window (the company-3 detach, GOL-4185).
 * Since 2027-01-01 it is the open-ended sales pause: every plant is waitlist
 * only until Josh reopens the nursery, so the copy points at the waitlist and
 * promises no return time (GOL-4414). The wording is Josh's.
 *
 * Client-safe: no `next/server`, no `server-only` import, so the browser bundle
 * can show the note without pulling route-handler code in.
 */
export const CHECKOUT_PAUSED_CODE = "checkout_paused";

export const CHECKOUT_PAUSED_MESSAGE =
  "Ordering is paused while we get the nursery ready. Join the waitlist on any plant and we'll email you once when it opens.";

/**
 * Where the paused `/checkout` page sends the shopper next: the waitlist
 * capture lives on each plant page, so the way forward is the shop. Page only;
 * the 503 body stays plain text.
 */
export const CHECKOUT_PAUSED_LINK = {
  href: "/shop",
  label: "Browse plants and join a waitlist",
} as const;
