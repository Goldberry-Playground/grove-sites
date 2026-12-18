/** Flat, PII-free event properties. Values are primitives so every sink can serialise them. */
export type AnalyticsPropValue = string | number | boolean;
export type AnalyticsProps = Record<string, AnalyticsPropValue>;

/**
 * One cart line, for the ecommerce sinks (GA4 `items`, Meta `contents`). Kept
 * out of `AnalyticsProps` so the flat-props sinks (OpenObserve, Plausible)
 * never receive product names: they stay low-cardinality.
 */
export interface AnalyticsItem {
  id: string;
  name?: string;
  price: number;
  quantity: number;
}

/**
 * A destination for analytics signals. OpenObserve RUM, Plausible, GA4 and the
 * Meta Pixel all implement this; the writer just fans out to each.
 */
export interface AnalyticsSink {
  readonly name: string;
  /** Initialise on the client. Return true if the sink became active. */
  init(config: AnalyticsConfig): boolean;
  /** Record a page view for `path`. */
  pageview(path: string): void;
  /** Record a named custom event with optional flat, already-PII-safe props. */
  event(name: string, props?: AnalyticsProps, items?: AnalyticsItem[]): void;
}

export interface OpenObserveConfig {
  enabled: boolean;
  site: string;
  clientToken: string;
  applicationId: string;
  organizationIdentifier: string;
  service: string;
  insecureHTTP: boolean;
}

export interface PlausibleConfig {
  enabled: boolean;
  host: string;
  domain: string;
}

/**
 * Where the visitor's country was decided (GOL-4080). Marketing tags only ever
 * run for US visitors, read from Cloudflare's `cf-ipcountry` header on the server.
 * - "eligible" / "ineligible": the layout rendered per request and already knew.
 * - "deferred": the page is statically cached (the hub), so the HTML can't vary
 *   per visitor; the client asks the same-site `regionEndpoint` once, after idle.
 */
export type MarketingRegion = "eligible" | "ineligible" | "deferred";

/**
 * GA4 + Meta Pixel (GOL-4080). Independent of the RUM master switch: RUM and
 * marketing tags are switched on separately and neither gates the other. IDs are
 * public by nature (they appear in page source). When the server already knows
 * the visitor is ineligible, both IDs are blanked so the page never even names a
 * Google or Meta property.
 */
export interface MarketingConfig {
  enabled: boolean;
  ga4MeasurementId: string;
  metaPixelId: string;
  region: MarketingRegion;
  /** Same-site endpoint answering `{ eligible: boolean }` when region is "deferred". */
  regionEndpoint: string;
  /** Send GA4 events with `debug_mode` so they show in DebugView (QA/local only). */
  debug: boolean;
}

export interface AnalyticsConfig {
  /** True if at least one sink (RUM or marketing) is configured and switched on. */
  enabled: boolean;
  tenant: string;
  env: string;
  openobserve: OpenObserveConfig;
  plausible: PlausibleConfig;
  marketing: MarketingConfig;
}
