import { describe, it, expect } from "vitest";
import {
  GROVE_PICKUP_ADDRESS,
  localBusinessJsonLd,
  organizationJsonLd,
  serializeJsonLd,
} from "./json-ld";

describe("organizationJsonLd", () => {
  it("emits name, url, an absolute logo and sameAs", () => {
    expect(
      organizationJsonLd({
        name: "Goldberry Grove Farm",
        url: "https://goldberrygrove.farm",
        logo: "/photos/logo-wordmark.png",
        sameAs: ["https://www.instagram.com/goldberrygrove/"],
      }),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Goldberry Grove Farm",
      url: "https://goldberrygrove.farm",
      logo: "https://goldberrygrove.farm/photos/logo-wordmark.png",
      sameAs: ["https://www.instagram.com/goldberrygrove/"],
    });
  });

  it("keeps an already-absolute logo (asset CDN) as is", () => {
    const { logo } = organizationJsonLd({
      name: "x",
      url: "https://example.com",
      logo: "https://cdn.example.net/goldberry/photos/logo.png",
    });
    expect(logo).toBe("https://cdn.example.net/goldberry/photos/logo.png");
  });

  it("omits logo and sameAs when there are none", () => {
    const block = organizationJsonLd({ name: "x", url: "https://example.com", sameAs: [] });
    expect(block).not.toHaveProperty("logo");
    expect(block).not.toHaveProperty("sameAs");
  });
});

describe("serializeJsonLd", () => {
  it("escapes < so a value cannot close the script tag", () => {
    const out = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)</script>");
  });
});

describe("localBusinessJsonLd (GOL-4321)", () => {
  const block = localBusinessJsonLd({
    type: "GardenStore",
    name: "At The Grove Nursery",
    url: "https://atthegrovenursery.com",
    logo: "/brand/nursery-logo-horizontal.png",
    address: GROVE_PICKUP_ADDRESS,
    phone: "4457875140",
  });

  it("carries the board-approved address and phone", () => {
    expect(block).toMatchObject({
      "@context": "https://schema.org",
      "@type": "GardenStore",
      name: "At The Grove Nursery",
      logo: "https://atthegrovenursery.com/brand/nursery-logo-horizontal.png",
      address: {
        "@type": "PostalAddress",
        streetAddress: "2291 Armstrong Rd",
        addressLocality: "Summersville",
        addressRegion: "WV",
        postalCode: "26651",
        addressCountry: "US",
      },
      telephone: "+1-445-787-5140",
    });
  });

  it("publishes no opening hours (pickup by appointment)", () => {
    expect(block).not.toHaveProperty("openingHours");
    expect(block).not.toHaveProperty("openingHoursSpecification");
  });

  it("defaults to plain LocalBusiness", () => {
    expect(
      localBusinessJsonLd({ name: "x", url: "https://example.com", address: GROVE_PICKUP_ADDRESS, phone: "(445) 787-5140" }),
    ).toMatchObject({ "@type": "LocalBusiness", telephone: "+1-445-787-5140" });
  });
});
