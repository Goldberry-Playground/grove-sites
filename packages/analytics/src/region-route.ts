import { regionFor, requestSignals } from "./config";

/**
 * GET handler for `/api/privacy/region` (GOL-4080). Only a statically cached
 * page needs it (the hub's layout can't read per-visitor headers without giving
 * up its cache), and the client only calls it after the browser-side checks
 * already passed. It answers a single boolean, never the country itself, and is
 * never cached so one visitor's answer can't be served to another.
 *
 * Mount it in an app with:
 *   export { privacyRegionRoute as GET } from "@grove/analytics/server";
 *   export const dynamic = "force-dynamic";
 */
export function privacyRegionRoute(request: Request): Response {
  const region = regionFor(process.env, requestSignals(request.headers));
  return Response.json(
    { eligible: region === "eligible" },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
