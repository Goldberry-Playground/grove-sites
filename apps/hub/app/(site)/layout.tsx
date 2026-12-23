import { headers } from "next/headers";
import Link from "next/link";
import { siblingSitesForHost, FooterContact } from "@grove/ui";
import { SiblingStrip, CaptureForm, CaptureSlot } from "@grove/ui-kit";
import { tenantConfig } from "../../tenant.config";
import { HUB_OPT_IN_LINE, POSTAL_ADDRESS_LINE } from "../../lib/newsletter-copy";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  // Resolve cross-tenant URLs once at the server. Same image runs in prod,
  // QA, and previews -- the request's Host header decides which URL set to
  // use. See packages/ui/src/sibling-sites.ts for the resolution logic.
  const host = (await headers()).get("host");
  const sites = siblingSitesForHost(host);
  // Cross-tenant siblings for the footer: all 4 sites minus the hub itself
  // (the hub is implicit on this page; the footer's "Marketplace / Journal /
  // About" links above already cover navigation within the hub).
  const otherSites = sites.filter((s) => s.name !== "Gather at the Grove");
  return (
    <>
      <SiblingStrip currentSiteName="Gather at the Grove" sites={sites} />
      <header className="hub-header">
        <Link href="/" className="hub-header__brand">
          <em>Gather</em> at the Grove
        </Link>
        {/* Both navs are labelled: two unnamed <nav>s share an accessible name
            (none), which axe reports as landmark-unique (prod 2026-11-07). */}
        <nav className="hub-header__nav" aria-label="Primary">
          <Link href="/marketplace">Marketplace</Link>
          <Link href="/journal">Journal</Link>
          <Link href="/about">About</Link>
        </nav>
      </header>

      {children}

      {/* Grove Digest signup, site-wide (GOL-3456). The hub rendered no
          capture form at all before this. A paper band above the ink footer
          so the shared CaptureForm renders in hub tokens without re-theming;
          the newsletter tier yields to any higher-priority capture a page
          registers. */}
      <CaptureSlot priority="newsletter">
        <section className="hub-newsletter" aria-label="Newsletter signup">
          <CaptureForm
            brand="grove"
            source="footer"
            label="hub-digest"
            eyebrow="The Grove Digest"
            heading="News from all our farms and makers"
            optInLine={HUB_OPT_IN_LINE}
            submitLabel="Sign up"
            layout="inline"
            multibrandOptIn
            className="hub-newsletter__form"
          />
        </section>
      </CaptureSlot>

      <footer className="hub-footer">
        <div>
          <strong>Gather at the Grove</strong>
          <p>A federated village of independent Appalachian agroforestry makers. The hub never takes a cut — every checkout goes to the maker who grew it, built it, or wrote it.</p>
        </div>
        <nav aria-label="Footer">
          <Link href="/marketplace">Marketplace</Link>
          <Link href="/journal">Journal</Link>
          <Link href="/about">About</Link>
          {otherSites.map((site) => (
            <a key={site.name} href={site.href}>{site.name}</a>
          ))}
        </nav>
        <FooterContact
          phone={tenantConfig.contact.phone}
          address={POSTAL_ADDRESS_LINE}
          privacyHref="/privacy"
          privacyChoices
          className="hub-footer__contact"
        />
        <p className="hub-footer__small">
          © 2026 Gather at the Grove · The hub never takes a cut.
        </p>
      </footer>
    </>
  );
}
