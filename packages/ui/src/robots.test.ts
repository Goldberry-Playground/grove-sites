import { describe, it, expect } from "vitest";
import { AI_TRAINING_CRAWLERS, groveRobots } from "./robots";

describe("groveRobots", () => {
  const robots = groveRobots({ siteUrl: "https://example.com", disallow: ["/api/"] });
  const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];

  it("keeps the site's own disallows for every crawler", () => {
    expect(rules[0]).toEqual({ userAgent: "*", allow: "/", disallow: ["/api/"] });
    expect(robots.sitemap).toBe("https://example.com/sitemap.xml");
    expect(robots.host).toBe("https://example.com");
  });

  it("blocks the AI training crawlers from the whole site", () => {
    expect(rules[1]).toEqual({ userAgent: [...AI_TRAINING_CRAWLERS], disallow: "/" });
    for (const bot of ["GPTBot", "ClaudeBot", "CCBot", "Google-Extended", "Applebot-Extended", "meta-externalagent"]) {
      expect(AI_TRAINING_CRAWLERS).toContain(bot);
    }
  });

  it("never names an AI search, user-fetch or ordinary search bot", () => {
    const named = rules.flatMap((r) => (Array.isArray(r.userAgent) ? r.userAgent : [r.userAgent]));
    for (const bot of [
      "OAI-SearchBot",
      "ChatGPT-User",
      "PerplexityBot",
      "Claude-SearchBot",
      "Claude-User",
      "Googlebot",
      "Bingbot",
      "Applebot",
    ]) {
      expect(named).not.toContain(bot);
    }
  });
});
