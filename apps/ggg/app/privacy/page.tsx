import type { Metadata } from "next";
import { PrivacyNotice } from "@grove/ui-kit";
import { tenantConfig } from "../../tenant.config";
import { pageMetadata } from "../../lib/site-metadata";

// George George George Woodworking — /privacy (GOL-4321). The notice itself is
// the shared `PrivacyNotice` from @grove/ui-kit, the same one the farm, nursery
// and hub serve (GOL-3456, updated in grove-sites#1342); this page only adds
// the workshop chrome and leads the opening line with this brand's name.
// Linked from the footer. GA4 cannot switch on until this page is live.
export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  title: `Privacy notice — ${tenantConfig.name}`,
  description: `What ${tenantConfig.name} collects when you order, sign up for a newsletter, ask us a question or browse, why we collect it, and what you can do about it.`,
});

export default function PrivacyPage() {
  return (
    <section>
      <PrivacyNotice brandName={tenantConfig.name} />
    </section>
  );
}
