// Is this visitor eligible for GA4 / the Meta Pixel by country? (GOL-4080)
// Only the hub needs it: its pages are cached, so the layout can't read the
// visitor's Cloudflare country header. Answers one boolean, never cached.
export { privacyRegionRoute as GET } from "@grove/analytics/server";
export const dynamic = "force-dynamic";
