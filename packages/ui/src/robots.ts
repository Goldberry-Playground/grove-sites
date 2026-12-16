import type { MetadataRoute } from "next";

/**
 * One AI-crawler policy for every Grove site (GOL-4321, board ruling
 * 2026-12-16): block AI training, allow AI search.
 *
 * The list is Cloudflare's managed "training crawlers" block, copied as served
 * on gatheringatthegrove.com on 2026-12-16. Putting it in each app's
 * `robots.ts` makes all four sites say the same thing whether or not Cloudflare
 * prepends its own block (the nursery zone had none).
 *
 * AI search and user-fetch bots (OAI-SearchBot, ChatGPT-User, PerplexityBot,
 * Claude-SearchBot, Claude-User) are deliberately NOT named. They fall through
 * to the `*` group, so they are allowed under the same rules as Googlebot and
 * Bingbot. Naming them in an allow group would also exempt them from the `*`
 * disallows, because a crawler obeys only the most specific group that matches.
 *
 * Baiduspider and PetalBot are ordinary search engines that Cloudflare's list
 * blocks too. Harmless for a US-only business, so the list keeps them.
 */
export const AI_TRAINING_CRAWLERS = [
  "Amazonbot",
  "Applebot-Extended",
  "Bytespider",
  "CCBot",
  "ClaudeBot",
  "Diffbot",
  "Google-Extended",
  "GPTBot",
  "omgili",
  "anthropic-ai",
  "Claude-Web",
  "cohere-ai",
  "MistralAI-Training",
  "meta-externalagent",
  "GoogleOther",
  "Baiduspider",
  "PetalBot",
  "AwarioSmartBot",
  "AwarioRssBot",
  "Google-CloudVertexBot",
  "QualifiedBot",
  "Cotoyogi",
  "ICC-Crawler",
  "atlassian-bot",
  "FishBot",
  "BorderxBot",
  "NavuBot",
  "SemrushBot-SWA",
  "WARDBot",
  "magpie-crawler",
  "KimiBot",
  "CitibotSiteCrawler",
] as const;

export interface GroveRobotsInput {
  /** Absolute site origin, e.g. `https://atthegrovenursery.com`. */
  siteUrl: string;
  /** Paths every crawler should skip (BFF, cart, checkout…). */
  disallow: string[];
}

/**
 * `robots.txt` for a Grove site: the site's own disallows for every crawler,
 * then one group that keeps the AI training crawlers out entirely.
 */
export function groveRobots({ siteUrl, disallow }: GroveRobotsInput): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      { userAgent: [...AI_TRAINING_CRAWLERS], disallow: "/" },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
