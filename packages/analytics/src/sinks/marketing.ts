import { PRIVACY_CHOICE_EVENT, clearMarketingCookies, injectScript, marketingAllowed } from "../consent";
import type { AnalyticsConfig, AnalyticsItem, AnalyticsProps, AnalyticsSink, MarketingConfig } from "../types";

type Call = { kind: "page"; path: string } | { kind: "event"; name: string; props: AnalyticsProps; items?: AnalyticsItem[] };

/**
 * What a marketing tag must provide. `install` runs synchronously the moment the
 * visitor is known to be eligible: it sets up the vendor's command queue
 * (`gtag` / `fbq`) so calls can be made at once. `scriptSrc` is only fetched
 * later, when the browser is idle, and the vendor script drains that queue.
 */
interface MarketingTag {
  name: string;
  idFrom(cfg: MarketingConfig): string;
  install(cfg: MarketingConfig, id: string): void;
  scriptSrc(id: string): string;
  page(path: string): void;
  event(name: string, props: AnalyticsProps, items?: AnalyticsItem[]): void;
  /** The visitor switched tags off mid-visit: stop measuring and forget them. */
  revoke(id: string): void;
  /** The visitor switched tags back on after a revoke in the same visit. */
  regrant(id: string): void;
}

const MAX_BUFFER = 50;

/**
 * Wrap a marketing tag in the eligibility gate (GOL-4080). Events that arrive
 * before eligibility is known are buffered (the first page view and an early
 * `purchase` must not be lost), replayed if the visitor is eligible, and
 * dropped if not. Nothing is downloaded until both the server's country check
 * and the browser's checks pass, and then only after idle.
 */
export function marketingSink(tag: MarketingTag, deps: {
  allowed: (cfg: MarketingConfig) => Promise<boolean>;
  /** Loads a vendor script after idle, never two at once. */
  inject: (src: string) => void;
}): AnalyticsSink & { reset(): void } {
  let state: "off" | "deciding" | "on" | "revoked" = "off";
  let cfg: MarketingConfig | null = null;
  let id = "";
  let installed = false;
  let buffer: Call[] = [];

  const replay = (c: Call) => (c.kind === "page" ? tag.page(c.path) : tag.event(c.name, c.props, c.items));

  const decide = () => {
    if (!cfg) return;
    state = "deciding";
    void deps.allowed(cfg).then((ok) => {
      if (state !== "deciding") return;
      if (!ok) {
        state = "off";
        buffer = [];
        return;
      }
      if (!installed) {
        installed = true;
        tag.install(cfg!, id);
        const src = tag.scriptSrc(id);
        // injectScript waits for idle itself, one script at a time.
        deps.inject(src);
      } else {
        tag.regrant(id);
      }
      state = "on";
      for (const c of buffer.splice(0)) replay(c);
    });
  };

  const onChoice = (e: Event) => {
    const on = (e as CustomEvent<{ marketing?: boolean }>).detail?.marketing === true;
    if (!on) {
      if (installed) tag.revoke(id);
      clearMarketingCookies();
      state = "revoked";
      buffer = [];
    } else if (state === "revoked" || state === "off") {
      decide();
    }
  };

  const record = (c: Call) => {
    if (state === "on") replay(c);
    else if (state === "deciding" && buffer.length < MAX_BUFFER) buffer.push(c);
  };

  return {
    name: tag.name,

    init(config: AnalyticsConfig): boolean {
      if (!config.marketing.enabled) return false;
      const tagId = tag.idFrom(config.marketing);
      if (!tagId) return false;
      cfg = config.marketing;
      id = tagId;
      window.addEventListener(PRIVACY_CHOICE_EVENT, onChoice);
      decide();
      // "Active" means configured and listening for a choice, not loaded:
      // an opted-out visitor can still switch tags on from the footer panel.
      return true;
    },

    pageview(path: string): void {
      record({ kind: "page", path });
    },

    event(name: string, props?: AnalyticsProps, items?: AnalyticsItem[]): void {
      record({ kind: "event", name, props: props ?? {}, items });
    },

    reset(): void {
      if (typeof window !== "undefined") window.removeEventListener(PRIVACY_CHOICE_EVENT, onChoice);
      state = "off";
      cfg = null;
      id = "";
      installed = false;
      buffer = [];
    },
  };
}

/** The real gate and script loader. Tests pass their own. */
export const defaultMarketingDeps = { allowed: marketingAllowed, inject: injectScript };
