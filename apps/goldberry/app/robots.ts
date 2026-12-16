import type { MetadataRoute } from "next";
import { groveRobots } from "@grove/ui";
import { SITE_URL } from "../lib/site-metadata";

/**
 * `robots.txt` (GOL-3585). Before this the route 404'd (or, behind Cloudflare,
 * served only the content-signals stub) and nothing pointed a crawler at the
 * sitemap. Same shape as apps/nursery/app/robots.ts: transactional, per-session
 * surfaces and the JSON BFF are disallowed — crawling them is harmless, indexing
 * them (order ids on `/checkout/success/[id]`) is not.
 *
 * AI training crawlers are blocked and AI search is allowed by the shared
 * `groveRobots` policy (GOL-4321), the same on all four sites.
 */
export default function robots(): MetadataRoute.Robots {
  return groveRobots({ siteUrl: SITE_URL, disallow: ["/api/", "/cart", "/checkout"] });
}
