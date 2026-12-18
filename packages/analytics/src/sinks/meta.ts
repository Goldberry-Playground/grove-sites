import type { AnalyticsItem, AnalyticsProps } from "../types";
import { defaultMarketingDeps, marketingSink } from "./marketing";

// Meta Pixel (GOL-4080). One dataset per selling brand; a brand with no
// META_PIXEL_ID simply never loads it.
type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push?: Fbq;
  loaded?: boolean;
  version?: string;
  disablePushState?: boolean;
};
type FbqWindow = Window & { fbq?: Fbq; _fbq?: Fbq };

const CURRENCY = "USD";

function fbq(...args: unknown[]): void {
  (window as FbqWindow).fbq?.(...args);
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/**
 * Our event names → Meta standard events. Allowlist: anything else is not sent.
 * `Purchase` carries `eventID` = `order_id_hash` (SHA-256 of the order name),
 * the same ID Odoo's Conversions API call uses, so Meta counts the sale once.
 * Only IDs, prices and counts go to Meta: no names, emails or addresses.
 */
export function metaEvent(
  name: string,
  props: AnalyticsProps,
  items?: AnalyticsItem[],
): [string, Record<string, unknown>, { eventID: string }?] | null {
  const ids = items?.length ? items.map((i) => i.id) : str(props.variant_id) ? [String(props.variant_id)] : undefined;
  switch (name) {
    case "view_item":
      return ["ViewContent", { content_ids: ids, content_type: "product", value: num(props.price), currency: CURRENCY }];
    case "add_to_cart": {
      const price = num(props.price) ?? 0;
      const quantity = num(props.quantity) ?? 1;
      return [
        "AddToCart",
        { content_ids: ids, content_type: "product", value: price * quantity, currency: CURRENCY },
      ];
    }
    case "begin_checkout":
      return [
        "InitiateCheckout",
        { content_ids: ids, num_items: num(props.item_count), value: num(props.subtotal), currency: CURRENCY },
      ];
    case "purchase": {
      const eventID = str(props.order_id_hash);
      if (!eventID) return null; // never send a Purchase Meta can't deduplicate
      return ["Purchase", { value: num(props.total), currency: CURRENCY, num_items: num(props.item_count) }, { eventID }];
    }
    case "generate_lead":
      return ["Lead", { content_category: str(props.brand) }];
    default:
      return null;
  }
}

export const metaSink = marketingSink(
  {
    name: "meta",
    idFrom: (cfg) => cfg.metaPixelId,
    install(_cfg, id) {
      const w = window as FbqWindow;
      if (!w.fbq) {
        // Meta's documented command-queue stub, minus the script tag (we add it after idle).
        const n = function fbqStub(...args: unknown[]) {
          if (n.callMethod) n.callMethod(...args);
          else n.queue.push(args);
        } as Fbq;
        n.push = n;
        n.loaded = true;
        n.version = "2.0";
        n.queue = [];
        w.fbq = n;
        w._fbq = n;
      }
      // We send PageView ourselves on each route change; stop the pixel adding
      // its own on history changes, which would double-count every navigation.
      w.fbq!.disablePushState = true;
      // No automatic button-click and page-metadata collection: we send only the
      // events listed in metaEvent().
      fbq("set", "autoConfig", false, id);
      fbq("init", id);
    },
    scriptSrc: () => "https://connect.facebook.net/en_US/fbevents.js",
    page() {
      fbq("track", "PageView");
    },
    event(name, props, items) {
      const mapped = metaEvent(name, props, items);
      if (!mapped) return;
      const [event, data, options] = mapped;
      if (options) fbq("track", event, data, options);
      else fbq("track", event, data);
    },
    revoke() {
      fbq("consent", "revoke");
    },
    regrant() {
      fbq("consent", "grant");
    },
  },
  defaultMarketingDeps,
);
