/**
 * Structured data (schema.org JSON-LD) helpers shared by the storefronts
 * (GOL-4086).
 */

/**
 * Serialize a JSON-LD object for a `<script>` body. Escapes `<` so a value
 * containing `</script>` cannot close the tag early, same as the farm Recipe
 * and hub alliance blocks.
 */
export function serializeJsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** One `application/ld+json` script tag. Server-rendered; no client JS. */
export function JsonLd({ data }: { data: object }) {
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />
  );
}

export interface OrganizationJsonLdInput {
  name: string;
  /** Absolute site origin, e.g. `https://atthegrovenursery.com`. */
  url: string;
  /** Logo URL. A site-relative path is resolved against `url`. */
  logo?: string | null;
  /**
   * Social profile URLs. Pass only the profiles the site's own footer links
   * to, so the block never claims an account the page does not show.
   */
  sameAs?: readonly string[];
}

/**
 * `Organization` block for a site homepage: name, URL, logo and `sameAs`.
 * Empty `logo` / `sameAs` are left out rather than emitted blank.
 */
export function organizationJsonLd({ name, url, logo, sameAs = [] }: OrganizationJsonLdInput) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name,
    url,
    ...(logo ? { logo: new URL(logo, url).toString() } : {}),
    ...(sameAs.length > 0 ? { sameAs: [...sameAs] } : {}),
  };
}

export interface PostalAddressInput {
  streetAddress: string;
  addressLocality: string;
  addressRegion: string;
  postalCode: string;
  addressCountry: string;
}

/**
 * The farm's address, as on its Google Business listing and the site footers
 * (board-approved 2026-12-16, GOL-4321). Orders are picked up here by
 * appointment; the farm and nursery share it.
 */
export const GROVE_PICKUP_ADDRESS: PostalAddressInput = {
  streetAddress: "2291 Armstrong Rd",
  addressLocality: "Summersville",
  addressRegion: "WV",
  postalCode: "26651",
  addressCountry: "US",
};

export interface LocalBusinessJsonLdInput extends OrganizationJsonLdInput {
  /**
   * A schema.org `LocalBusiness` subtype when one fits (the nursery is a
   * `GardenStore`); plain `LocalBusiness` otherwise.
   */
  type?: "LocalBusiness" | "GardenStore";
  address: PostalAddressInput;
  /** US phone, any format with ten digits, e.g. `4457875140`. */
  phone: string;
}

/** `4457875140` → `+1-445-787-5140`, the form schema.org examples use. */
function usPhone(phone: string): string {
  const d = phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return `+1-${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

/**
 * `LocalBusiness` block for a site homepage: everything the `Organization`
 * block carries, plus address and phone. Pickup is by appointment only, so
 * the block deliberately has no `openingHours` / `openingHoursSpecification`
 * (board ruling 2026-12-16): publishing hours would invite drop-in visits.
 */
export function localBusinessJsonLd({
  type = "LocalBusiness",
  address,
  phone,
  ...org
}: LocalBusinessJsonLdInput) {
  return {
    ...organizationJsonLd(org),
    "@type": type,
    address: { "@type": "PostalAddress", ...address },
    telephone: usPhone(phone),
  };
}
