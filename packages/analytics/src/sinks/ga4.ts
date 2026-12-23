import type { AnalyticsItem, AnalyticsProps } from "../types";
import { defaultMarketingDeps, marketingSink } from "./marketing";

// Google Analytics 4 through gtag.js, loaded directly (no Tag Manager), GOL-4080.
type Gtag = (...args: unknown[]) => void;
type GtagWindow = Window & { dataLayer?: unknown[]; gtag?: Gtag } & Record<string, unknown>;

const CURRENCY = "USD";

function gtag(...args: unknown[]): void {
  const w = window as unknown as GtagWindow;
  w.gtag?.(...args);
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

function itemsFrom(props: AnalyticsProps, items?: AnalyticsItem[]) {
  if (items?.length) {
    return items.map((i) => ({ item_id: i.id, item_name: i.name, price: i.price, quantity: i.quantity }));
  }
  const id = str(props.variant_id);
  if (!id) return undefined;
  return [{ item_id: id, item_name: str(props.item_name), price: num(props.price), quantity: num(props.quantity) ?? 1 }];
}

/**
 * Our event names → GA4's recommended ecommerce events. Anything not listed is
 * not sent to Google at all (allowlist, not blocklist). `purchase` is
 * deliberately absent: Odoo sends it through the Measurement Protocol once
 * Stripe confirms payment, so the browser never double-counts a sale.
 * `checkout_error` and `web_vitals` stay in OpenObserve.
 */
export function ga4Event(name: string, props: AnalyticsProps, items?: AnalyticsItem[]): [string, Record<string, unknown>] | null {
  switch (name) {
    case "view_item": {
      const price = num(props.price);
      return ["view_item", { currency: CURRENCY, value: price, items: itemsFrom(props, items) }];
    }
    case "add_to_cart": {
      const price = num(props.price) ?? 0;
      const quantity = num(props.quantity) ?? 1;
      return ["add_to_cart", { currency: CURRENCY, value: price * quantity, items: itemsFrom(props, items) }];
    }
    case "begin_checkout":
      return ["begin_checkout", { currency: CURRENCY, value: num(props.subtotal), items: itemsFrom(props, items) }];
    case "generate_lead":
      return ["generate_lead", { lead_source: str(props.location), brand: str(props.brand) }];
    default:
      return null;
  }
}

export const ga4Sink = marketingSink(
  {
    name: "ga4",
    idFrom: (cfg) => cfg.ga4MeasurementId,
    install(cfg, id) {
      const w = window as unknown as GtagWindow;
      w.dataLayer = w.dataLayer || [];
      // gtag.js reads the `arguments` object, not an array: this exact shape matters.
      w.gtag = function gtagStub() {
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments);
      };
      // Consent defaults first, before any config or hit. Ads signals are
      // denied for everyone, always; only measurement is granted, and only to
      // visitors who already passed the eligibility check.
      gtag("consent", "default", {
        analytics_storage: "granted",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      });
      gtag("js", new Date());
      gtag("config", id, {
        // Page views come from our router listener, once per navigation.
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        ...(cfg.debug ? { debug_mode: true } : {}),
      });
    },
    scriptSrc: (id) => `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`,
    page(path) {
      gtag("event", "page_view", {
        page_location: window.location.origin + path + window.location.search,
        page_title: document.title,
      });
    },
    event(name, props, items) {
      const mapped = ga4Event(name, props, items);
      if (mapped) gtag("event", mapped[0], mapped[1]);
    },
    revoke(id) {
      gtag("consent", "update", { analytics_storage: "denied" });
      (window as unknown as GtagWindow)[`ga-disable-${id}`] = true;
    },
    regrant(id) {
      (window as unknown as GtagWindow)[`ga-disable-${id}`] = false;
      gtag("consent", "update", { analytics_storage: "granted" });
    },
  },
  defaultMarketingDeps,
);
