import { doNotTrackEnabled } from "./config";
import type { MarketingConfig } from "./types";

/**
 * Client-side half of the marketing-tag eligibility check (GOL-4080). The
 * server already decided the country (see `regionFor`); these are the signals
 * only the browser holds. Every check fails closed: any doubt means no tags.
 *
 * The "Privacy choices" panel (`PrivacyChoices` in @grove/ui-kit) owns the
 * switch. The two packages share only this storage key and event name, so the
 * design system doesn't depend on the analytics layer; consent.test.ts pins
 * both strings to the values the panel uses.
 */
export const PRIVACY_CHOICE_KEY = "grove-privacy-choices";
export const PRIVACY_CHOICE_EVENT = "grove:privacy-choices";

/** Global Privacy Control, the browser-level "do not sell or share" signal. */
export function globalPrivacyControlEnabled(): boolean {
  if (typeof navigator === "undefined") return false;
  return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

/** True when the visitor switched measurement and advertising cookies off on this device. */
export function marketingOptedOut(): boolean {
  try {
    return window.localStorage.getItem(PRIVACY_CHOICE_KEY) === "off";
  } catch {
    // Storage blocked (some private modes): we can't remember a choice, so we
    // can't prove there wasn't one. Fail closed.
    return true;
  }
}

/** Every browser-side check, without the country. */
export function browserAllowsMarketing(): boolean {
  if (typeof window === "undefined") return false;
  return !doNotTrackEnabled() && !globalPrivacyControlEnabled() && !marketingOptedOut();
}

let regionAnswer: Promise<boolean> | null = null;

/**
 * Resolve whether marketing tags may load for this visit. Only asks the region
 * endpoint when the page couldn't decide server-side, and only once per page
 * session. A failed or odd answer is a "no".
 */
export function marketingAllowed(cfg: MarketingConfig): Promise<boolean> {
  if (!cfg.enabled || !browserAllowsMarketing()) return Promise.resolve(false);
  if (cfg.region === "eligible") return Promise.resolve(true);
  if (cfg.region === "ineligible") return Promise.resolve(false);
  regionAnswer ??= fetch(cfg.regionEndpoint, { credentials: "same-origin", cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((body: unknown) => (body as { eligible?: unknown } | null)?.eligible === true)
    .catch(() => false);
  return regionAnswer;
}

/** Run `fn` once the main thread is idle, so tags never compete with the first render or input. */
export function whenIdle(fn: () => void): void {
  const run = () => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(fn, { timeout: 4000 });
    else setTimeout(fn, 1500);
  };
  if (document.readyState === "complete") run();
  else window.addEventListener("load", run, { once: true });
}

let injectChain: Promise<void> = Promise.resolve();

/**
 * Append an async third-party script, one at a time. gtag.js and fbevents.js
 * each cost a long task to parse and run (measured on GOL-4080: roughly 250 to
 * 450 ms apiece under Lighthouse's 4x CPU throttle). Back to back they made one
 * ~1.2 s busy stretch; serialised, each waits for the previous script to finish
 * and for the next idle period, so a tap in between still gets handled (INP).
 * A script that fails to load only loses its own events.
 */
export function injectScript(src: string): void {
  injectChain = injectChain.then(
    () =>
      new Promise<void>((done) => {
        whenIdle(() => {
          const el = document.createElement("script");
          el.async = true;
          el.src = src;
          el.onload = el.onerror = () => done();
          // A script that hangs (blocked CDN, stalled connection) must not hold
          // the next one back forever.
          setTimeout(done, 10_000);
          document.head.appendChild(el);
        });
      }),
  );
}

/**
 * Remove the first-party cookies GA4 and the Meta Pixel set (`_ga`, `_ga_<id>`,
 * `_fbp`, `_fbc`), on this host and on the registrable domain they are written to.
 */
export function clearMarketingCookies(): void {
  const names = document.cookie
    .split(";")
    .map((c) => c.split("=")[0].trim())
    .filter((n) => n === "_ga" || n.startsWith("_ga_") || n === "_fbp" || n === "_fbc" || n === "_gid");
  const host = window.location.hostname;
  const parts = host.split(".");
  const domains = ["", host, parts.length > 2 ? `.${parts.slice(-2).join(".")}` : `.${host}`];
  for (const n of names) {
    for (const d of domains) {
      document.cookie = `${n}=; Max-Age=0; path=/${d ? `; domain=${d}` : ""}`;
    }
  }
}
