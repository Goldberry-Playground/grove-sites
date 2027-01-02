/**
 * Synthetic (monitor) session detection (GOL-4415).
 *
 * The prod canaries drive the real storefront in real browsers, so without a
 * marker their sessions are indistinguishable from shoppers in RUM and swamp
 * the web-vitals and funnel numbers. A monitor marks itself by setting
 * `window.__GROVE_SYNTHETIC__ = true` in an init script, before any page script
 * runs (Playwright: `syntheticInitScript()` via `addInitScript`). Any browser
 * driven through WebDriver/CDP automation (`navigator.webdriver`) counts too,
 * so a new monitor that forgets the marker is still caught.
 *
 * Neither signal can be set by a shopper by accident: both need a script
 * injected ahead of page load or an automation-controlled browser. Nothing on
 * the page reads this except the analytics sinks, so it never changes what a
 * monitor sees or measures.
 */
export const SYNTHETIC_MARKER = "__GROVE_SYNTHETIC__";

export function isSyntheticSession(): boolean {
  if (typeof window === "undefined") return false;
  if ((window as unknown as Record<string, unknown>)[SYNTHETIC_MARKER] === true) return true;
  return typeof navigator !== "undefined" && navigator.webdriver === true;
}
