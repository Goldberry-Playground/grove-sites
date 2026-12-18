import { browserAllowsMarketing } from "./consent";

/**
 * The tag identifiers checkout sends with the order (GOL-4080 → the attribution
 * contract on GOL-4077), so Odoo can attach its server-side `purchase` to the
 * visitor's GA4 session and deduplicate Meta's browser and server `Purchase`.
 *
 * Every field is omitted unless this visitor is eligible right now; an opted-out
 * or GPC/DNT visitor sends only `marketing_tags_eligible: false`, and Odoo then
 * sends nothing to Google or Meta for that order.
 */
export interface MarketingIds {
  marketing_tags_eligible: boolean;
  ga_client_id?: string;
  ga_session_id?: string;
  fbp?: string;
  fbc?: string;
}

function cookies(): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof document === "undefined") return out;
  for (const part of document.cookie.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out.set(part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim()));
  }
  return out;
}

/** `_ga=GA1.1.123456789.1700000000` → `123456789.1700000000`. */
export function gaClientId(raw: string | undefined): string | undefined {
  const m = raw?.match(/^GA\d\.\d+\.(\d+\.\d+)$/);
  return m?.[1];
}

/**
 * Session ID from the `_ga_<stream>` cookie. Two formats are live:
 * `GS1.1.1700000000.3.1...` (ID is the 3rd field) and
 * `GS2.1.s1700000000$o3$g1...` (ID follows `s`).
 */
export function gaSessionId(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const v2 = raw.match(/^GS2\.\d+\.s(\d+)/);
  if (v2) return v2[1];
  const v1 = raw.match(/^GS1\.\d+\.(\d+)\./);
  return v1?.[1];
}

export function readMarketingIds(measurementId?: string): MarketingIds {
  if (!browserAllowsMarketing()) return { marketing_tags_eligible: false };
  const jar = cookies();
  const tagLoaded = jar.has("_ga") || jar.has("_fbp");
  // Eligible means the tags actually ran for this visitor (the server's country
  // check passed too, which only shows up as the cookies existing).
  if (!tagLoaded) return { marketing_tags_eligible: false };
  const streamCookie = measurementId
    ? jar.get(`_ga_${measurementId.replace(/^G-/, "")}`)
    : [...jar.entries()].find(([k]) => k.startsWith("_ga_"))?.[1];
  const ids: MarketingIds = { marketing_tags_eligible: true };
  const cid = gaClientId(jar.get("_ga"));
  const sid = gaSessionId(streamCookie);
  if (cid) ids.ga_client_id = cid;
  if (sid) ids.ga_session_id = sid;
  const fbp = jar.get("_fbp");
  const fbc = jar.get("_fbc");
  if (fbp) ids.fbp = fbp;
  if (fbc) ids.fbc = fbc;
  return ids;
}
