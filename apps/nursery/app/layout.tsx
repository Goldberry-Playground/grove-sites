import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { siblingSitesForHost, GroveProviders, FooterContact } from "@grove/ui";
import { SiblingStrip, CaptureForm, CaptureSlot } from "@grove/ui-kit";
import { tenantConfig } from "../tenant.config";
import {
  SITE_URL,
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_WIDTH,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_ALT,
} from "../lib/site-metadata";
import { Providers } from "./providers";
import { requestSignals, resolveAnalyticsConfig } from "@grove/analytics/server";
import { CartNavLink } from "./cart-nav-link";
import { NavLink } from "./nav-link";
import { SupportChat } from "./support-chat";
import { resolveLivechatConfig } from "./livechat-config";
import { fontVariables } from "@grove/ui/fonts/editorial";
import { NURSERY_OPT_IN_LINE, POSTAL_ADDRESS_LINE } from "../lib/newsletter-copy";
import "./globals.css";

// Site-wide metadata defaults (GOL-2878 Phase 1).
//
// `metadataBase` was unset in every storefront, which is why `<link
// rel="canonical">` and `og:url` could not resolve: Next silently drops a
// relative URL in either field without it. Everything below is a DEFAULT —
// routes override `title`/`description`/`openGraph` per page.
//
// Deliberately NOT set here: `alternates.canonical` and `openGraph.url`. Both
// are inherited by any route that does not set its own, so a value in the root
// layout would point every page's canonical at the homepage — the classic
// self-inflicted duplicate-content bug. Each page supplies its own.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    // 22 chars of suffix against a ~60-char target leaves each page ~38. Every
    // staged PDP title fits inside that, so no route needs `title.absolute`.
    default: tenantConfig.name,
    template: `%s | ${tenantConfig.name}`,
  },
  description: tenantConfig.description,
  openGraph: {
    type: "website",
    siteName: tenantConfig.name,
    locale: "en_US",
    title: {
      default: tenantConfig.name,
      template: `%s | ${tenantConfig.name}`,
    },
    description: tenantConfig.description,
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: DEFAULT_OG_IMAGE_WIDTH,
        height: DEFAULT_OG_IMAGE_HEIGHT,
        alt: DEFAULT_OG_IMAGE_ALT,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: {
      default: tenantConfig.name,
      template: `%s | ${tenantConfig.name}`,
    },
    description: tenantConfig.description,
    images: [DEFAULT_OG_IMAGE],
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host");
  // RUM/analytics config, resolved from the container runtime env per request
  // (NOT NEXT_PUBLIC_*, which bakes at image build) and handed to the client.
  const analyticsConfig = resolveAnalyticsConfig(process.env, requestSignals(requestHeaders));
  const sites = siblingSitesForHost(host);
  const livechat = resolveLivechatConfig(process.env);
  return (
    // Fonts are self-hosted via next/font (@grove/ui/fonts/editorial); the old render-blocking
    // fonts.googleapis.com <link> cost ~850 ms before first paint on mobile.
    <html lang="en" className={fontVariables}>
      <body
        className="min-h-screen bg-background text-foreground font-sans antialiased"
        data-tenant={tenantConfig.tenantId}
      >
        <GroveProviders>
        <SiblingStrip currentSiteName="At The Grove Nursery" sites={sites} />
        <Providers analyticsConfig={analyticsConfig}>
          <header className="border-b border-primary/10 px-6 py-4">
            <nav className="mx-auto flex max-w-6xl items-center justify-between">
              <Link href="/" className="text-xl font-bold font-display text-primary">
                {tenantConfig.name}
              </Link>
              <ul className="flex gap-6 text-sm font-medium">
                <li>
                  <NavLink href="/shop">Shop</NavLink>
                </li>
                <li>
                  <NavLink href="/blog">Blog</NavLink>
                </li>
                <li>
                  <CartNavLink />
                </li>
              </ul>
            </nav>
          </header>
          <main>{children}</main>
          <footer className="mt-auto border-t border-primary/10 px-6 py-8 text-sm text-ink-soft">
            <div className="mx-auto flex max-w-6xl flex-col items-center gap-6">
              {/* Nursery logo, centered atop the footer like Goldberry's
                  brand-footer__logo; the header keeps the text name. */}
              <Image
                src="/brand/nursery-logo-horizontal.png"
                alt={tenantConfig.name}
                width={900}
                height={261}
                // The source is 900px so DPR 3 has real detail to draw on, but
                // without `sizes` next/image falls back to a 1x/2x density
                // srcset off the `width` prop and hands a 1x screen the whole
                // 900px file. Describing the clamp instead lets the optimizer
                // pick per rung: ~384px at 1x, 640 at DPR 2, 900 at DPR 3.
                // 26vw crosses the clamp floor at 846px and the cap at 1154px.
                sizes="(max-width: 846px) 220px, (min-width: 1154px) 300px, 26vw"
                className="h-auto w-[clamp(220px,26vw,300px)]"
              />
              {/* One-CTA-per-page (GOL-2178): the shared footer newsletter is the
                  lowest-priority capture tier, so it renders ONLY when the page
                  registers nothing higher-priority (a restock/state capture).
                  Homepage keeps it because nothing higher applies — GOL-931
                  superseded by generalisation, not reverted. */}
              <CaptureSlot priority="newsletter">
                {/* Newsletter list of record = Odoo Email Marketing (GOL-3456).
                    Copy under the field, the multibrand box, the fine print and
                    the privacy link are Josh's approved consent copy, verbatim. */}
                <CaptureForm
                  brand="nursery"
                  source="footer"
                  label="nursery-general"
                  eyebrow="Newsletter"
                  heading="News from the nursery"
                  optInLine={NURSERY_OPT_IN_LINE}
                  submitLabel="Sign up"
                  layout="inline"
                  multibrandOptIn
                />
              </CaptureSlot>
              <FooterContact
                phone={tenantConfig.contact.phone}
                email={tenantConfig.contact.email}
                address={POSTAL_ADDRESS_LINE}
                privacyHref="/privacy"
                privacyChoices
                className="text-center"
              />
              <p className="text-center">
                &copy; {new Date().getFullYear()} {tenantConfig.legalName}. All rights reserved.
              </p>
            </div>
          </footer>
        </Providers>
        </GroveProviders>
        {/* grove_support live chat (GOL-2023 / GOL-3302). Resolved from the
            RUNTIME env here (this layout is an async Server Component, so it
            runs per request inside the container) because NEXT_PUBLIC_* is
            inlined at image-build time in CI and cannot be set per environment
            on the App Platform spec. null => the widget renders nothing. */}
        <SupportChat channelId={livechat?.channelId} odooUrl={livechat?.odooUrl} />
      </body>
    </html>
  );
}
