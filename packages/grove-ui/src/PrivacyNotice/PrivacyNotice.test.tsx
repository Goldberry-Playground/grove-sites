// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrivacyNotice, GROVE_BRAND_NAMES } from "./index";

describe("<PrivacyNotice /> (GOL-3456)", () => {
  it("leads with the host brand and names all four Grove brands", () => {
    render(<PrivacyNotice brandName="At The Grove Nursery" />);
    const lede = screen.getByText(/is run by the same family as/);
    expect(lede.textContent?.startsWith("At The Grove Nursery is run by the same family as")).toBe(true);
    for (const name of GROVE_BRAND_NAMES) expect(lede.textContent).toContain(name);
  });

  it("renders the Armstrong Road postal address and the contact email", () => {
    render(<PrivacyNotice brandName="Gather at the Grove" />);
    const address = screen.getByText(/2291 Armstrong Road/).closest("address");
    expect(address?.textContent).toContain("Summersville, WV 26651");
    expect(screen.getAllByRole("link", { name: "sales@goldberrygrove.farm" }).length).toBeGreaterThan(0);
  });

  it("renders every section the draft has, with an on-page contents nav", () => {
    render(<PrivacyNotice brandName="Goldberry Grove Farm" />);
    for (const h of ["What we collect", "Why we use it", "Analytics and ads", "Who helps us", "Your choices", "Children", "Changes", "Contact us"]) {
      expect(screen.getByRole("heading", { level: 2, name: h })).toBeDefined();
    }
    expect(screen.getByRole("navigation", { name: "On this page" })).toBeDefined();
    expect(screen.getByText(/Last updated:/).textContent).toContain("January 2027");
  });

  it("discloses the visit-measurement cookie the RUM SDK sets (GOL-2331)", () => {
    render(<PrivacyNotice brandName="At The Grove Nursery" />);
    const cookies = screen.getByText("Cookies:").closest("li")?.textContent ?? "";
    expect(cookies).not.toContain("only the cookies needed");
    expect(cookies).toContain("to measure visits");
    expect(cookies).toContain("lasts up to a year");
    expect(cookies).toContain("Do Not Track");
  });

  it("carries the analytics and ads statements Josh approved on GOL-4074 (GOL-4080)", () => {
    render(<PrivacyNotice brandName="At The Grove Nursery" />);
    const section = screen.getByRole("heading", { level: 2, name: "Analytics and ads" }).closest("section");
    const text = (section?.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("We use Google Analytics to count visits and see which pages and posts are useful. It sets cookies.");
    expect(text).toContain(
      "On sites where we run it, we use the Meta Pixel so we can measure and show our ads on Facebook and Instagram. It sets cookies and shares your browsing on our site with Meta.",
    );
    expect(text).toContain(
      "When you place an order we tell Google and Meta that an order happened and its total. We do not send your name, email, address or what you paid with.",
    );
    expect(text).toContain("Global Privacy Control or Do-Not-Track setting, which we honor automatically.");
    // No sentence elsewhere may still deny advertising trackers.
    render(<PrivacyNotice brandName="Gather at the Grove" />);
    expect(document.body.textContent).not.toContain("use advertising trackers");
    const helpers = screen.getAllByRole("heading", { level: 2, name: "Who helps us" })[0].closest("section");
    expect(helpers?.textContent).toContain("Google Analytics");
    expect(helpers?.textContent).toContain("Meta");
  });

  it("honours the no-em-dash rule in everything a customer reads (GOL-589)", () => {
    const src = readFileSync(path.join(__dirname, "index.tsx"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
    expect(src.includes("—")).toBe(false);
  });
});
