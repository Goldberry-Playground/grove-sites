import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "../Button";
import { TierNudge } from "../TierNudge";
import {
  type GroveCartLineItem,
  type GroveDueToday,
} from "../cart-contract";
import { useGroveLink } from "../link-context";
import type { GroveTrustItem } from "../trust-items";
import { GlyphIcon } from "../GlyphIcon";
import { TrustIcon } from "../TrustIcon";

export interface GroveCheckoutContact {
  name: string;
  email: string;
  phone: string;
}

export interface GroveCheckoutShipping {
  street: string;
  street2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
}

/** How the order is handed to the buyer: shipped to their address, or picked up
 *  at the nursery. Pickup is the one legitimate $0-shipping case. */
export type GroveFulfillment = "ship" | "pickup";

/** The order the shopper composed — handed to the app's `onPlaceOrder`. */
export interface GroveCheckoutOrder {
  contact: GroveCheckoutContact;
  shipping: GroveCheckoutShipping;
  paymentMethod: string;
  /** Ship-to-address vs farm pickup. `"ship"` when the pickup option is off. */
  fulfillment: GroveFulfillment;
  /** Storefront promo code the shopper entered, trimmed; `undefined` when the
   *  field is empty or not shown. The server validates + applies it (GOL-2088). */
  promoCode?: string;
}

/**
 * Result of pressing Apply on a promo code (GOL-2432) — the consumer asks the
 * backend's read-only preview and maps its answer to what the summary shows.
 * The backend decides everything: whether the code qualifies, whether the
 * automatic volume tier beats it (best single discount wins), and the copy.
 */
export interface GrovePromoPreview {
  /** A discount will be applied at payment (the code, or a tier that beat it). */
  applied: boolean;
  /** Dollars off, positive. Ignored when `applied` is false. */
  discountAmount: number;
  /** Summary row label, e.g. "FLATWOODS applied" or
   *  "Volume discount (10% for 5+ trees)". */
  label: string;
  /**
   * Backend sentence, shown verbatim. With `applied: false` it is the reason
   * the code didn't apply ("needs 2 qualifying trees … add 1 more") and renders
   * under the field; with `applied: true` it explains the choice ("Your 20%
   * volume discount is worth more than FLATWOODS…") and renders in the summary.
   */
  message?: string | null;
}

/** A selectable ship-to state or country: 2-letter `code` sent to the server,
 *  human `name` shown in the dropdown. */
export interface GroveShipToOption {
  code: string;
  name: string;
}

/** Fallback country list when the app supplies none. US-only today; a select
 *  (not free text) so `shipping.country` is always a clean code. */
const DEFAULT_COUNTRIES: GroveShipToOption[] = [
  { code: "US", name: "United States" },
];

export interface GroveCheckoutPaymentMethod {
  value: string;
  label: string;
}

/**
 * Brand-NEUTRAL payment labels (GOL-1314). These render on every storefront
 * that doesn't pass `paymentMethods`, so they must describe the mechanism only
 * — never the business. "Check (mail to nursery)" told woodwork and pantry
 * customers to post a cheque to a nursery; a consumer with its own destination
 * supplies its own labels via the `paymentMethods` prop, exactly like the trust
 * strip and pickup copy.
 */
const DEFAULT_PAYMENT_METHODS: GroveCheckoutPaymentMethod[] = [
  { value: "card", label: "Card (we'll contact you to process)" },
  { value: "check", label: "Check (by mail)" },
  { value: "cash", label: "Cash on pickup" },
  { value: "invoice", label: "Invoice — Net 30 (wholesale only)" },
];

export interface CheckoutPageProps {
  /** Cart lines being ordered. */
  items: GroveCartLineItem[];
  /** Cart subtotal. */
  subtotal: number;
  /** True while hydrating the cart from storage. */
  loading?: boolean;
  /**
   * Place the order. The app owns the network call, cart-clear, analytics, and
   * navigation on success; throw (or reject) with an Error to surface a message
   * inline. Resolving means success — the app has already navigated away.
   */
  onPlaceOrder: (order: GroveCheckoutOrder) => Promise<void> | void;
  /** @deprecated Ignored: the form no longer estimates tax; Review & pay shows
   *  the backend's tax line (GOL-2432). Kept so existing callers compile. */
  taxRateEstimate?: number;
  /** Selectable payment methods. */
  paymentMethods?: GroveCheckoutPaymentMethod[];
  /** Hide the on-page payment-method chooser — e.g. when payment is collected
   *  on a hosted provider page (Stripe). `paymentMethods[0]` is still reported
   *  as the order's `paymentMethod`. */
  hidePaymentMethods?: boolean;
  /** Primary submit label (banner + summary button). */
  /**
   * Primary CTA copy. The forward arrow is NOT part of this string — the button
   * draws it (`<GlyphIcon name="arrow-right">`), because a `→` typed into a
   * label here paints an empty box on a client with no symbol font, and every
   * call site was free to retype it. The shared `@grove/checkout` wrapper did
   * exactly that, so fixing only this default would have changed nothing that
   * ships (GOL-3123).
   */
  submitLabel?: string;
  /** Primary submit label while submitting. */
  submitPendingLabel?: string;
  /** Note under the payment section (shown only when methods are visible). */
  paymentNote?: React.ReactNode;
  /** Reassurance line under the summary submit button. */
  reassure?: React.ReactNode;
  /**
   * Trust-strip badges (icon + text; the icon is decorative). Defaults to `[]`
   * — the strip is omitted unless a consumer opts in. The presentational kit
   * must never bake a brand claim (e.g. the nursery "arrive-alive guarantee")
   * in as a default: any surface that dropped the prop would silently advertise
   * a promise false for its products. Brand copy is owned per-brand in
   * `@grove/checkout`'s `BRAND_TRUST` (GOL-1090, GOL-1314).
   */
  trustItems?: GroveTrustItem[];
  /** Shop route (empty state). */
  shopHref?: string;
  /** Cart route (back link). */
  cartHref?: string;
  /**
   * Supported ship-to states. When provided, the State field is a `<select>`
   * limited to these codes — an unsupported/free-typed state (the "Ohio" vs
   * "OH" bug class) becomes impossible to submit (GOL-1055). Omit to fall back
   * to a 2-letter free-text field.
   */
  shipStates?: GroveShipToOption[];
  /**
   * Help note under the address when `shipStates` limits the ship-to list.
   * Receives the supported-state count. Defaults to brand-neutral copy — the
   * kit never hardcodes "we ship live trees" (a nursery-only claim that would
   * leak onto woodwork/pantry storefronts); the nursery supplies its own
   * phrasing through the brand layer (GOL-1314).
   */
  shipStatesNote?: (supportedCount: number) => React.ReactNode;
  /**
   * Destination-specific notice rendered under the ship-to address whenever the
   * buyer has picked a state. Receives the chosen 2-letter code; return `null` to
   * render nothing (the usual answer). Mirrors `shipStatesNote` deliberately: the
   * kit owns placement and the live-region announcement, the consumer owns the
   * claim, because only a brand knows its own plant-health carve-outs. Keeping
   * the copy out of the kit is the same rule `trustItems` follows — a surface
   * that dropped the prop must not silently inherit another brand's promise
   * (GOL-1314).
   *
   * Used by the nursery to disclose that a consult-built mix is CONSTRAINED for
   * the chosen state before the deposit is charged (GOL-3019 §4 / GOL-3028).
   */
  shipStateNotice?: (state: string) => React.ReactNode;
  /** Supported ship-to countries. Rendered as a `<select>` (default: US only). */
  countries?: GroveShipToOption[];
  /**
   * Offer a Ship-to-me vs Farm-pickup choice. When true, a Fulfillment fieldset
   * renders above the address; choosing pickup hides the ship-to fields and
   * relaxes their required state, and the order reports `fulfillment: "pickup"`.
   * Off by default — consumers without a pickup location keep the ship-only form
   * and always report `"ship"`.
   */
  allowPickup?: boolean;
  /**
   * Fulfillment copy for the ship-vs-pickup fieldset (only rendered when
   * `allowPickup`). Defaults are brand-neutral and make no product-specific
   * claim — a pickup-enabled consumer supplies its own truthful copy (the
   * nursery's "collect at our WV nursery" / "live trees … planting window"
   * strings live in `@grove/checkout`'s brand seam, not baked in here so they
   * can never leak onto a non-nursery storefront — GOL-1314).
   */
  pickupCopy?: GrovePickupCopy;
  /**
   * Offer a "Promo code" input. Off by default so brands without an active
   * promotion keep the leaner form; a promo-enabled consumer sets it true (the
   * nursery, for FLATWOODS — GOL-2088). The code is validated + applied
   * server-side; an invalid/ineligible code surfaces as the form error.
   */
  allowPromoCode?: boolean;
  /**
   * Check a promo code before payment (GOL-2432). When provided, an Apply
   * button sits beside the code field (Enter in the field applies, it never
   * submits the order) and the answer renders as a discount row in the summary
   * or a message under the field. While `autoPromoPreview` is on it is also
   * called once with `undefined` on load and on each ship/pickup switch, so an
   * automatic volume discount shows in the summary without the buyer typing
   * anything. Reject/throw with an Error to show its message under the field.
   */
  onApplyPromo?: (
    code: string | undefined,
    context: { fulfillment: GroveFulfillment },
  ) => Promise<GrovePromoPreview>;
  /**
   * Whether to run the no-code preview described above. Pass false while the
   * cart is not known to earn an automatic discount, so a checkout with nothing
   * to preview makes no call until the buyer applies a code (GOL-4415). An
   * applied code is still re-checked on a ship/pickup switch. Default true.
   */
  autoPromoPreview?: boolean;
  /**
   * One-line volume-discount nudge ("Add 2 more trees to unlock 10% off"),
   * rendered in the summary. Omit/null to hide (e.g. a deposit cart).
   */
  tierNudge?: string | null;
  /**
   * What the buyer pays today when the order takes a flat reservation deposit
   * instead of the full total (GOL-2233). Rendered as an emphasised row above
   * the estimated total and in the sticky banner. Omit / null when the cart is
   * charged in full.
   */
  dueToday?: GroveDueToday | null;
  /**
   * Fired when the buyer switches between ship and pickup, so the consumer can
   * re-quote what is due today (pickup changes the charge rule).
   */
  onFulfillmentChange?: (fulfillment: GroveFulfillment) => void;
  /**
   * Fired on every edit of the ship-to ZIP, with the raw field value, so the
   * consumer can re-quote against the destination once the ZIP is complete
   * (a pre-order wave is validated against the destination's zone).
   */
  onShippingZipChange?: (zip: string) => void;
  /**
   * Fired on every change of the ship-to state (select or free text), with the
   * two-letter code, so the consumer can re-quote shipping against the
   * destination (a Printify shirt cart is quoted live per state + ZIP).
   */
  onShippingStateChange?: (state: string) => void;
  /**
   * Overrides the summary's shipping value for a shipped order (the kit's own
   * "On the next step"). The farm passes Printify's live amount, "Enter your
   * address" or "Unavailable" here; omit to keep the default.
   */
  shippingValue?: ReactNode;
  /**
   * Banner eyebrow for a charged-in-full shipped order, after the item count
   * (default "ready to ship"). A printed-to-order cart passes "printed to
   * order" so the banner never claims stock that does not exist yet.
   */
  readyEyebrow?: string;
  /**
   * Lock fulfillment to pickup because the cart cannot be shipped at all — it
   * holds at least one farm-pickup-only line (GOL-2588). The Fulfillment
   * fieldset then offers pickup ALONE (a disabled "Ship to me" would be a dead
   * control, and one fewer choice is one fewer decision — Hick's Law); the
   * ship-to address collapses and the order always reports `"pickup"`. What
   * replaces the missing option is `forcePickupNote`, which must say why.
   *
   * This mirrors a hard backend gate (grove_headless rejects such a SHIP order
   * with a plain 400), so it is honesty, not a dark pattern: without it the
   * buyer fills a whole address and is refused after submitting. Requires
   * `allowPickup`; ignored otherwise, since a consumer with no pickup point has
   * nothing to lock to.
   */
  forcePickup?: boolean;
  /**
   * Why fulfillment is locked, shown in place of the ship/pickup note. Required
   * in spirit whenever `forcePickup` is set: removing a control without stating
   * why is the failure this prop exists to avoid, and it is the ONLY thing
   * explaining where shipping went. Falls back to `pickupCopy.pickupNote` when
   * omitted.
   */
  forcePickupNote?: string;
  /**
   * Block submitting (both submit buttons) while the host knows the order cannot
   * go through, e.g. a mixed pre-order cart. The host renders the reason; this
   * only keeps the buyer from posting an order that is certain to be refused.
   */
  submitDisabled?: boolean;
  /**
   * Order-level notices the host owns (the order type, a seed-harvest move),
   * rendered under the page title so they sit inside the page grid, ahead of the
   * form they govern. A submit-blocking *refusal* does NOT go here — it rides
   * `blockingMessage` so it stays on screen beside the greyed CTA (GOL-3648).
   */
  notice?: ReactNode;
  /**
   * Host-owned content in the summary after the discounts group and before the
   * submit (the free planting-consult checkbox, GOL-3384). Rendered as given.
   */
  summaryExtra?: ReactNode;
  /**
   * Why the order cannot be submitted right now (a quote refusal, a mixed cart,
   * an unconfirmed deposit). Rendered as the single live `role="alert"` in the
   * sticky banner, which stays on screen as the shopper scrolls — so the reason
   * the greyed "Continue to payment" won't fire is never stranded off-screen
   * above the control that caused it (the 2026-10-26 WV "can't check out" bug,
   * GOL-3648). Pair with `submitDisabled`.
   */
  blockingMessage?: ReactNode;
  /**
   * A one-click fix for `blockingMessage`, rendered right after the Fulfillment
   * fieldset — the control a wave/pickup refusal comes from (e.g. a "Switch this
   * order to the spring wave" button). Omit when there is no self-service fix
   * (a mixed cart the shopper must edit, a transient deposit failure).
   */
  blockingAction?: ReactNode;
  /**
   * Seed the form from a prior round so going back from Review & pay does not
   * wipe what the shopper already typed (GOL-3648). The host hands back the
   * order it last submitted; omitted fields fall back to the empty defaults.
   */
  initialContact?: GroveCheckoutContact;
  initialShipping?: GroveCheckoutShipping;
  initialFulfillment?: GroveFulfillment;
  initialPromoCode?: string;
}

/**
 * Copy for the ship-vs-pickup fulfillment fieldset. The presentational kit
 * ships brand-neutral defaults; brand-specific, product-true wording (live
 * trees, a named pickup location, a specific tax jurisdiction) is supplied by
 * the consumer so no claim is ever false-by-default (GOL-1314).
 */
export interface GrovePickupCopy {
  /** Label for the "ship to me" radio. */
  shipLabel: string;
  /** Label for the "pickup" radio. */
  pickupLabel: string;
  /** Note shown when pickup is selected. */
  pickupNote: string;
  /** Note shown when ship is selected. */
  shipNote: string;
}

/** Id of the ship/pickup note, so a locked fulfillment group can point its
 *  `aria-describedby` at the sentence explaining why there is only one option. */
const FULFILLMENT_NOTE_ID = "grove-checkout-fulfillment-note";

/** Id of the submit-blocking error, so a field the message names can point its
 *  `aria-describedby` at it (GOL-2789). */
const FORM_ERROR_ID = "grove-checkout-form-error";

const DEFAULT_SHIP_STATES_NOTE = (supportedCount: number): React.ReactNode =>
  `We currently ship to ${supportedCount} states. Don't see yours? It's not on our route yet.`;

const DEFAULT_PICKUP_COPY: GrovePickupCopy = {
  shipLabel: "Ship to me — delivered to your address",
  pickupLabel: "Local pickup — collect your order ($0 shipping)",
  pickupNote:
    "Pick up your order — no shipping charge. Local sales tax applies. We'll email you when it's ready.",
  shipNote: "We'll ship your order to the address above.",
};

function formatPrice(amount: number): string {
  return amount.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/**
 * Checkout page. Presentational: cart lines + subtotal arrive as props, and the
 * order is placed through `onPlaceOrder` — the app owns fetch, cart-clear,
 * analytics, and routing. Contact/shipping/payment form state and the
 * submitting/error UI are local. No store, no `next/*`. Styled against
 * `--grove-*`, with validation/error surfaces on the status tokens.
 */
export function CheckoutPage({
  items,
  subtotal,
  loading = false,
  onPlaceOrder,
  paymentMethods = DEFAULT_PAYMENT_METHODS,
  hidePaymentMethods = false,
  submitLabel = "Place Order",
  submitPendingLabel = "Placing Order…",
  paymentNote,
  reassure,
  trustItems = [],
  shopHref = "/shop",
  cartHref = "/cart",
  shipStates,
  shipStatesNote = DEFAULT_SHIP_STATES_NOTE,
  shipStateNotice,
  countries = DEFAULT_COUNTRIES,
  allowPickup = false,
  pickupCopy = DEFAULT_PICKUP_COPY,
  allowPromoCode = false,
  onApplyPromo,
  autoPromoPreview = true,
  tierNudge = null,
  dueToday = null,
  onFulfillmentChange,
  onShippingZipChange,
  onShippingStateChange,
  shippingValue,
  readyEyebrow = "ready to ship",
  forcePickup = false,
  forcePickupNote,
  submitDisabled = false,
  notice,
  summaryExtra,
  blockingMessage = null,
  blockingAction = null,
  initialContact,
  initialShipping,
  initialFulfillment,
  initialPromoCode,
}: CheckoutPageProps) {
  const Link = useGroveLink();
  const formRef = useRef<HTMLFormElement | null>(null);

  const [chosenFulfillment, setChosenFulfillment] = useState<GroveFulfillment>(
    initialFulfillment ?? "ship",
  );
  // A pickup-only cart has exactly one lawful answer, so the lock wins over the
  // radio state (GOL-2588). Derived rather than seeded into state so a cart that
  // becomes pickup-only after mount (the buyer adds such a line in another tab,
  // or the quote resolves late) can never leave a stale "ship" selected.
  const lockedToPickup = allowPickup && forcePickup;
  const fulfillment: GroveFulfillment = lockedToPickup ? "pickup" : chosenFulfillment;
  function chooseFulfillment(next: GroveFulfillment) {
    if (lockedToPickup) return;
    setChosenFulfillment(next);
    onFulfillmentChange?.(next);
  }
  // Pickup collapses the ship-to address; ship keeps it required.
  const isPickup = allowPickup && fulfillment === "pickup";
  // The kit's default reassurance says nothing is charged today, which is false
  // beside a due-today deposit row, so a deposit cart gets no default line
  // (Josh, 2026-10-13). A consumer's own `reassure` is used as given.
  const reassureLine =
    reassure !== undefined ? (
      reassure
    ) : dueToday ? null : (
      <>
        You will not be charged today. We confirm every order by email
        before processing payment.
      </>
    );

  // Seeded from `initial*` on mount so a Review & pay → back round-trip restores
  // what the shopper typed instead of clearing the form (GOL-3648). `initial*`
  // is read once (initializer form); later edits stay local, as before.
  const [contact, setContact] = useState<GroveCheckoutContact>(
    () => initialContact ?? { name: "", email: "", phone: "" },
  );
  const [shipping, setShipping] = useState<GroveCheckoutShipping>(
    () =>
      initialShipping ?? {
        street: "",
        street2: "",
        city: "",
        // With a state <select>, start unset so the shopper makes an explicit,
        // valid choice (no silent default to WV). Free-text fallback keeps WV.
        state: shipStates ? "" : "WV",
        zip: "",
        country: countries[0]?.code ?? "US",
      },
  );
  const [paymentMethod, setPaymentMethod] = useState<string>(
    paymentMethods[0]?.value ?? "",
  );
  const [promoCode, setPromoCode] = useState(initialPromoCode ?? "");
  // Last Apply/auto-preview answer. Cleared whenever the code is edited so the
  // summary never shows a discount for a code other than the one in the field.
  const [promo, setPromo] = useState<GrovePromoPreview | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  // The code the current preview was run with ("" = automatic tier only), so a
  // ship/pickup switch re-runs the same question.
  const appliedCodeRef = useRef("");
  const previewSeq = useRef(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The whitespace-only phone guard's error renders in the summary rail, a
  // screenful (desktop) to a whole page (mobile) below the field it names. The
  // ref + flag let the guard send focus back to the input and mark it invalid,
  // so the alert and the field agree instead of leaving the buyer to hunt for
  // it (GOL-2789). Empty-phone needs neither: native validation focuses it.
  const phoneRef = useRef<HTMLInputElement | null>(null);
  const [phoneInvalid, setPhoneInvalid] = useState(false);

  async function runPreview(code: string, silent: boolean) {
    if (!onApplyPromo) return;
    const seq = ++previewSeq.current;
    appliedCodeRef.current = code;
    if (!silent) {
      setApplying(true);
      setPromoError(null);
    }
    try {
      const result = await onApplyPromo(code || undefined, { fulfillment });
      if (seq !== previewSeq.current) return; // a newer preview superseded this one
      if (result.applied) {
        setPromo(result);
        setPromoError(null);
      } else {
        setPromo(null);
        // A silent (no-code) preview that finds nothing says nothing.
        if (!silent) setPromoError(result.message || "This code can't be applied to your order.");
      }
    } catch (e) {
      if (seq !== previewSeq.current) return;
      setPromo(null);
      if (!silent) setPromoError(e instanceof Error ? e.message : "This code can't be applied to your order.");
    } finally {
      if (seq === previewSeq.current) setApplying(false);
    }
  }

  // Automatic volume tier: preview with no code on load and on every
  // ship/pickup switch (re-using an applied code, loudly, so a code that stops
  // qualifying says why). Cart lines can't change on this page. The no-code
  // preview only runs while `autoPromoPreview` is on, and starts as soon as it
  // turns on (the consumer may learn the cart qualifies after first paint).
  const cartKey = items.map((i) => `${i.variantId}x${i.quantity}`).join(",");
  useEffect(() => {
    if (loading || items.length === 0 || !onApplyPromo) return;
    const code = appliedCodeRef.current;
    if (code === "" && !autoPromoPreview) return;
    void runPreview(code, code === "");
    // runPreview is recreated each render; the inputs are fulfillment + cart.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fulfillment, cartKey, loading, autoPromoPreview]);

  function applyPromo() {
    const code = promoCode.trim();
    if (!code || applying) return;
    void runPreview(code, false);
  }

  if (loading) {
    return (
      <div className="grove-checkout grove-checkout--narrow">
        <h1 className="grove-checkout__title">Checkout</h1>
        <p className="grove-checkout__loading">Loading…</p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="grove-checkout grove-checkout--narrow">
        <h1 className="grove-checkout__title">Checkout</h1>
        <div className="grove-checkout__empty">
          <p className="grove-checkout__empty-text">
            Your cart is empty. Add something before checking out.
          </p>
          <Link href={shopHref} className="grove-checkout__empty-cta">
            <Button variant="primary" size="md">
              Browse the Shop
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  // The backend preview's discount comes off the goods. Shipping and tax are
  // backend numbers that exist only once the ship-to is known, so the form
  // does no tax math: both are shown on Review & pay (Josh, 2026-09-22).
  const discount = promo?.applied ? Math.min(promo.discountAmount, subtotal) : 0;
  const total = subtotal - discount;
  const totalQuantity = items.reduce((n, it) => n + it.quantity, 0);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitDisabled) return;
    // `required` stops an empty field; this also stops a whitespace-only one.
    if (!contact.phone.trim()) {
      setError("Please add a phone number so we can reach you about your order.");
      setPhoneInvalid(true);
      // Plain `focus()` scrolls the input into view without animating, so there
      // is no motion to gate on `prefers-reduced-motion`.
      phoneRef.current?.focus();
      return;
    }
    setPhoneInvalid(false);
    setSubmitting(true);
    setError(null);
    try {
      await onPlaceOrder({
        contact,
        shipping,
        paymentMethod,
        fulfillment,
        promoCode: allowPromoCode ? promoCode.trim() || undefined : undefined,
      });
      // On success the app navigates away; keep the button in its submitting
      // state so it doesn't flash back to idle during the route transition.
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setSubmitting(false);
    }
  }

  // The top-banner CTA submits the same form so the bold action stays visible
  // without scrolling to the right-rail button.
  function submitFromTop() {
    formRef.current?.requestSubmit();
  }

  return (
    <>
      <div className="grove-checkout__banner">
        <div className="grove-checkout__banner-inner">
          <div>
            <div className="grove-checkout__banner-eyebrow">
              {totalQuantity} {totalQuantity === 1 ? "item" : "items"} ·{" "}
              {dueToday
                ? isPickup
                  ? `farm pickup · ${dueToday.eyebrow ?? "reservation"}`
                  : (dueToday.eyebrow ?? "reservation")
                : isPickup
                  ? "farm pickup"
                  : readyEyebrow}
            </div>
            <div className="grove-checkout__banner-total">
              {dueToday ? (
                <>
                  {formatPrice(dueToday.amount)}
                  <span className="grove-checkout__banner-note">
                    due today · {dueToday.balanceNote ?? "balance when your trees ship"}
                  </span>
                </>
              ) : (
                <>
                  {formatPrice(total)}
                  <span className="grove-checkout__banner-note">
                    {isPickup ? "before tax" : "before shipping & tax"}
                  </span>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={submitFromTop}
            disabled={submitting || submitDisabled}
            className="grove-checkout__banner-cta"
          >
            {submitting ? (
              submitPendingLabel
            ) : (
              <>
                {submitLabel} <GlyphIcon name="arrow-right" />
              </>
            )}
          </button>
        </div>
        {/* The one authoritative "why you can't continue" alert. It rides the
            sticky banner so it is in view beside the CTA no matter where the
            shopper has scrolled — the fix for a refusal that used to render at
            the top of the page while the shopper sat at the Fulfillment radios
            two screens down, with both CTAs greyed and no reason in sight
            (GOL-3648). The full sentence carries the reason (never colour
            alone), so the text node stays exactly the message hosts assert on. */}
        {blockingMessage && (
          <div className="grove-checkout__banner-alert">
            <p role="alert" className="grove-checkout__error">
              {blockingMessage}
            </p>
          </div>
        )}
      </div>

      {trustItems.length > 0 && (
        <div className="grove-checkout__trust">
          <div className="grove-checkout__trust-inner">
            {trustItems.map((t, i) => (
              <span key={i} className="grove-checkout__trust-item">
                <TrustIcon name={t.icon} /> {t.text}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="grove-checkout">
        <h1 className="grove-checkout__title">Checkout</h1>
        {notice ? <div className="grove-checkout__notice">{notice}</div> : null}

        <form ref={formRef} onSubmit={handleSubmit} className="grove-checkout__grid">
          <div className="grove-checkout__col">
            <fieldset className="grove-checkout__fieldset">
              <legend className="grove-checkout__legend">Contact</legend>
              <div className="grove-checkout__fields">
                <Field
                  label="Full name"
                  required
                  value={contact.name}
                  onChange={(v) => setContact({ ...contact, name: v })}
                  autoComplete="name"
                  span2
                />
                <Field
                  label="Email"
                  type="email"
                  required
                  value={contact.email}
                  onChange={(v) => setContact({ ...contact, email: v })}
                  autoComplete="email"
                />
                {/* Required on every checkout (Josh, 2026-09-30): the number lands on
                    the Odoo partner, which shipping labels and pickup coordination
                    read — Stripe's page never writes one back. */}
                <Field
                  label="Phone"
                  type="tel"
                  required
                  value={contact.phone}
                  onChange={(v) => {
                    setContact({ ...contact, phone: v });
                    // Forgiveness: drop the invalid mark (and its message) the
                    // moment the value would pass, rather than nagging until
                    // the next submit. Another space keeps it — still invalid.
                    if (phoneInvalid && v.trim()) {
                      setPhoneInvalid(false);
                      setError(null);
                    }
                  }}
                  autoComplete="tel"
                  inputRef={phoneRef}
                  aria-invalid={phoneInvalid || undefined}
                  aria-describedby={phoneInvalid ? FORM_ERROR_ID : undefined}
                />
                {/* Same element, same copy, same single `role="alert"` — just
                    rendered where the field is. Focusing the input scrolls the
                    summary rail's copy off screen on mobile (the two sit ~1700px
                    apart), which would trade "message without field" for "field
                    without message". Reuses `__error` + `--span2`: no new CSS. */}
                {phoneInvalid && error && (
                  <p
                    id={FORM_ERROR_ID}
                    role="alert"
                    className="grove-checkout__error grove-checkout__field--span2"
                  >
                    <span aria-hidden="true" className="grove-checkout__error-icon">
                      <GlyphIcon name="warning" />
                    </span>
                    {error}
                  </p>
                )}
              </div>
            </fieldset>

            {allowPickup && (
              /* Reuses the payment radio-card styles (__payments/__payment) —
                 same visual pattern, no extra CSS against the 6 KB budget. */
              <fieldset className="grove-checkout__fieldset">
                <legend className="grove-checkout__legend">Fulfillment</legend>
                <div
                  className="grove-checkout__payments"
                  role="radiogroup"
                  aria-label="How to receive your order"
                  // On a locked cart the note IS the explanation for why there is
                  // only one option, so bind it to the group: a screen-reader user
                  // in forms mode hears it on focus instead of having to browse
                  // past the group to find it (GOL-2588).
                  aria-describedby={lockedToPickup ? FULFILLMENT_NOTE_ID : undefined}
                >
                  {/* A pickup-only cart simply cannot ship, so the ship option is
                      not rendered at all rather than rendered dead (GOL-2588).
                      `forcePickupNote` below carries the reason in words, which is
                      what a screen reader, a grayscale screen and a colour-blind
                      reader all get equally. */}
                  {!lockedToPickup && (
                    <label className="grove-checkout__payment">
                      <input
                        type="radio"
                        name="fulfillment"
                        value="ship"
                        checked={fulfillment === "ship"}
                        onChange={() => chooseFulfillment("ship")}
                      />
                      <span>{pickupCopy.shipLabel}</span>
                    </label>
                  )}
                  <label className="grove-checkout__payment">
                    <input
                      type="radio"
                      name="fulfillment"
                      value="pickup"
                      checked={fulfillment === "pickup"}
                      // Deliberately NOT disabled on a locked cart: it is the only
                      // option and already selected, so re-picking it is a no-op,
                      // and leaving it focusable keeps the fieldset in the tab
                      // order where the bound note above can be announced. A
                      // disabled radio would silently skip both (GOL-2588).
                      onChange={() => chooseFulfillment("pickup")}
                    />
                    <span>{pickupCopy.pickupLabel}</span>
                  </label>
                </div>
                <p
                  id={FULFILLMENT_NOTE_ID}
                  className="grove-checkout__field-note grove-checkout__field-note--block"
                >
                  {lockedToPickup
                    ? (forcePickupNote ?? pickupCopy.pickupNote)
                    : isPickup
                      ? pickupCopy.pickupNote
                      : pickupCopy.shipNote}
                </p>
              </fieldset>
            )}

            {/* The self-service fix for a wave/pickup refusal sits right under the
                Fulfillment control it belongs to — where the shopper is looking
                when the change triggers the refusal — not stranded with the
                alert at the top of the page (GOL-3648). The col is a flex column
                with gap, so the bare wrapper already spaces correctly. */}
            {blockingAction && <div>{blockingAction}</div>}

            {!isPickup && (
            <fieldset className="grove-checkout__fieldset">
              <legend className="grove-checkout__legend">Shipping Address</legend>
              <div className="grove-checkout__fields">
                <Field
                  label="Street"
                  required
                  value={shipping.street}
                  onChange={(v) => setShipping({ ...shipping, street: v })}
                  autoComplete="address-line1"
                  span2
                />
                <Field
                  label="Apt / Suite (optional)"
                  value={shipping.street2}
                  onChange={(v) => setShipping({ ...shipping, street2: v })}
                  autoComplete="address-line2"
                  span2
                />
                <Field
                  label="City"
                  required
                  value={shipping.city}
                  onChange={(v) => setShipping({ ...shipping, city: v })}
                  autoComplete="address-level2"
                />
                {shipStates ? (
                  <SelectField
                    label="State"
                    required
                    value={shipping.state}
                    onChange={(v) => {
                      setShipping({ ...shipping, state: v });
                      onShippingStateChange?.(v);
                    }}
                    autoComplete="address-level1"
                    placeholder="Select a state"
                    options={shipStates.map((s) => ({ value: s.code, label: s.name }))}
                  />
                ) : (
                  <Field
                    label="State"
                    required
                    value={shipping.state}
                    onChange={(v) => {
                      setShipping({ ...shipping, state: v.toUpperCase() });
                      onShippingStateChange?.(v.toUpperCase());
                    }}
                    autoComplete="address-level1"
                    maxLength={2}
                  />
                )}
                <Field
                  label="ZIP"
                  required
                  value={shipping.zip}
                  onChange={(v) => {
                    setShipping({ ...shipping, zip: v });
                    onShippingZipChange?.(v);
                  }}
                  autoComplete="postal-code"
                />
                <SelectField
                  label="Country"
                  required
                  value={shipping.country}
                  onChange={(v) => setShipping({ ...shipping, country: v })}
                  autoComplete="country"
                  options={countries.map((c) => ({ value: c.code, label: c.name }))}
                />
                {shipStates && (
                  <p className="grove-checkout__field-note grove-checkout__field--span2">
                    {shipStatesNote(shipStates.length)}
                  </p>
                )}
                {/* Destination-specific disclosure (GOL-3028). aria-live so a
                    screen-reader user hears it when they change the State select
                    rather than only on a later tab-through, and it sits directly
                    under the field that caused it (proximity / common region).
                    The region is always mounted so the announcement fires on the
                    first notice too, not just on a change between notices. */}
                {shipStateNotice && (
                  <div
                    aria-live="polite"
                    className="grove-checkout__field--span2 grove-checkout__state-notice"
                  >
                    {shipping.state ? shipStateNotice(shipping.state) : null}
                  </div>
                )}
              </div>
            </fieldset>
            )}

            {!hidePaymentMethods && (
              <fieldset className="grove-checkout__fieldset">
                <legend className="grove-checkout__legend">Payment Method</legend>
                <div className="grove-checkout__payments">
                  {paymentMethods.map((method) => (
                    <label key={method.value} className="grove-checkout__payment">
                      <input
                        type="radio"
                        name="payment"
                        value={method.value}
                        checked={paymentMethod === method.value}
                        onChange={() => setPaymentMethod(method.value)}
                      />
                      <span>{method.label}</span>
                    </label>
                  ))}
                </div>
                <p className="grove-checkout__payment-note">
                  {paymentNote ?? (
                    <>
                      Payment is collected after order confirmation. We&apos;ll
                      contact you with details.
                    </>
                  )}
                </p>
              </fieldset>
            )}
          </div>

          <aside className="grove-checkout__summary">
            <h2 className="grove-checkout__summary-title">Your Order</h2>
            <ul className="grove-checkout__order-list">
              {items.map((item) => (
                <li key={item.variantId} className="grove-checkout__order-row">
                  <span className="grove-checkout__order-name">
                    {item.name}
                    <span className="grove-checkout__order-qty"> × {item.quantity}</span>
                  </span>
                  <span>{formatPrice(item.price * item.quantity)}</span>
                </li>
              ))}
            </ul>

            {/* Same rows, same order as Review & pay (Josh, 2026-09-22):
                goods, Discount, Shipping, tax, then the emphasised figure.
                Shipping is priced server-side once the destination is known;
                the row still shows so the figure here never reads as the
                charged total (GOL-1823). Pickup is the $0-shipping case. */}
            <dl className="grove-checkout__summary-list">
              {promo?.applied && discount > 0 && (
                <div className="grove-checkout__summary-row grove-checkout__summary-row--discount">
                  <dt>
                    Discount
                    {promo.label && (
                      <span className="grove-checkout__summary-detail">{promo.label}</span>
                    )}
                  </dt>
                  {/* U+2212, deliberately, and deliberately NOT drawn like the
                      marks above: this sign is part of the number, so it has to
                      stay a real character — selectable, copyable, and announced
                      with the amount. GOL-3123 checked the premise that it was
                      tofu and it was not: a cmap read of Fraunces, Newsreader
                      and IBM Plex Mono shows all three carry U+2212. */}
                  <dd>−{formatPrice(discount)}</dd>
                </div>
              )}
              <div className="grove-checkout__summary-row">
                <dt>Shipping</dt>
                <dd>{isPickup ? "Free (pickup)" : (shippingValue ?? "On the next step")}</dd>
              </div>
              <div className="grove-checkout__summary-row">
                <dt>Sales tax</dt>
                <dd>On the next step</dd>
              </div>
              {dueToday && (
                <div className="grove-checkout__summary-row grove-checkout__summary-row--due">
                  <dt>{dueToday.label}</dt>
                  <dd>{formatPrice(dueToday.amount)}</dd>
                </div>
              )}
              <div className="grove-checkout__summary-total">
                <dt>{dueToday ? "Order subtotal" : "Subtotal"}</dt>
                <dd>{formatPrice(total)}</dd>
              </div>
            </dl>

            {promo?.applied && discount > 0 && (
              <p className="grove-checkout__field-note grove-checkout__field-note--block">
                {promo.message && (
                  <>
                    {promo.message}
                    <br />
                  </>
                )}
                The discount is applied on the secure payment page.
              </p>
            )}

            {dueToday && (
              <p className="grove-checkout__field-note grove-checkout__field-note--block">
                {dueToday.note}
              </p>
            )}

            {/* With a live shipping figure in the row above, only tax is still
                to come; the default wording would wrongly defer shipping too. */}
            <p className="grove-checkout__field-note grove-checkout__field-note--block">
              {isPickup || shippingValue !== undefined ? "Sales tax is" : "Shipping and sales tax are"} added on
              the next step, Review &amp; pay. You&apos;ll see and confirm the
              full total before you&apos;re charged.
            </p>

            {/* Nudge sits with the promo field: one "discounts" group. */}
            {tierNudge && <TierNudge>{tierNudge}</TierNudge>}

            {allowPromoCode && (
              // Spacing reuses the form's existing `--block` top-spacer idiom
              // (group off the summary; note off the input) so no bespoke rule
              // is needed — CheckoutPage.css is at its CSS-budget ceiling.
              <div className="grove-checkout__field grove-checkout__field-note--block">
                <label
                  htmlFor="grove-checkout-promo"
                  className="grove-checkout__field-label"
                >
                  Promo code
                </label>
                <div className="grove-checkout__promo-row">
                  <input
                    id="grove-checkout-promo"
                    type="text"
                    className="grove-checkout__input"
                    value={promoCode}
                    onChange={(e) => {
                      setPromoCode(e.target.value.toUpperCase());
                      // A typed-over code no longer matches the preview.
                      if (appliedCodeRef.current) {
                        previewSeq.current++;
                        appliedCodeRef.current = "";
                        setPromo(null);
                        setApplying(false);
                      }
                      setPromoError(null);
                    }}
                    onKeyDown={(e) => {
                      // Enter applies the code; it must never submit the order.
                      if (e.key === "Enter" && onApplyPromo) {
                        e.preventDefault();
                        applyPromo();
                      }
                    }}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={64}
                    inputMode="text"
                    placeholder="Enter a code"
                    aria-invalid={promoError ? true : undefined}
                    aria-describedby={promoError ? "grove-checkout-promo-msg" : undefined}
                  />
                  {onApplyPromo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      onClick={applyPromo}
                      disabled={applying || promoCode.trim() === ""}
                      aria-busy={applying || undefined}
                      className="grove-checkout__promo-apply"
                    >
                      {applying ? "Applying…" : "Apply"}
                    </Button>
                  )}
                </div>
                {promoError ? (
                  <p
                    id="grove-checkout-promo-msg"
                    role="alert"
                    className="grove-checkout__error grove-checkout__promo-error"
                  >
                    <span aria-hidden="true" className="grove-checkout__error-icon">
                      <GlyphIcon name="warning" />
                    </span>
                    {promoError}
                  </p>
                ) : (
                  !(promo?.applied && discount > 0) && (
                    <p className="grove-checkout__field-note grove-checkout__field-note--block">
                      The discount is applied on the secure payment page.
                    </p>
                  )
                )}
              </div>
            )}

            {summaryExtra}

            {/* Everything else that can block a submit — a declined card, a
                network failure — belongs beside the CTA that triggered it. The
                phone guard is the one error with a field to point at, so it
                renders up in the Contact fieldset instead. */}
            {error && !phoneInvalid && (
              <p role="alert" className="grove-checkout__error">
                <span aria-hidden="true" className="grove-checkout__error-icon">
                  <GlyphIcon name="warning" />
                </span>
                {error}
              </p>
            )}

            <button type="submit" disabled={submitting || submitDisabled} className="grove-checkout__submit">
              {submitting ? (
                submitPendingLabel
              ) : (
                <>
                  {submitLabel} <GlyphIcon name="arrow-right" />
                </>
              )}
            </button>

            {reassureLine ? <p className="grove-checkout__reassure">{reassureLine}</p> : null}

            <Link href={cartHref} className="grove-checkout__back">
              Back to Cart
            </Link>
          </aside>
        </form>
      </div>
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  span2 = false,
  inputRef,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  span2?: boolean;
  /** Handle on the `<input>` itself — the label wrapper is not focusable, so a
   *  caller that needs to send focus to the field asks for this (GOL-2789). */
  inputRef?: React.Ref<HTMLInputElement>;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <label className={`grove-checkout__field${span2 ? " grove-checkout__field--span2" : ""}`}>
      <span className="grove-checkout__field-label">
        {label}
        {rest.required && (
          <span className="grove-checkout__required" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </span>
      <input
        {...rest}
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="grove-checkout__input"
      />
    </label>
  );
}

/**
 * Constrained field: a `<select>` matched to `Field`'s look. Only listed option
 * values are choosable, so an unsupported/unparseable value can't be submitted.
 * A `placeholder` renders a disabled empty option so `required` forces a real
 * choice when the field starts unset.
 */
function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder,
  span2 = false,
  required,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  span2?: boolean;
  required?: boolean;
  autoComplete?: string;
}) {
  return (
    <label className={`grove-checkout__field${span2 ? " grove-checkout__field--span2" : ""}`}>
      <span className="grove-checkout__field-label">
        {label}
        {required && (
          <span className="grove-checkout__required" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </span>
      <select
        required={required}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="grove-checkout__input grove-checkout__select"
      >
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
