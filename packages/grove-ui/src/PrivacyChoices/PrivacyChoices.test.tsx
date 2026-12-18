// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PrivacyChoices } from "./index";

function setNav(key: "doNotTrack" | "globalPrivacyControl", value: unknown) {
  Object.defineProperty(window.navigator, key, { value, configurable: true });
}

beforeEach(() => {
  window.localStorage.clear();
  setNav("doNotTrack", null);
  setNav("globalPrivacyControl", undefined);
  // happy-dom's <dialog> may lack showModal; the component only needs it to exist.
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

afterEach(cleanup);

describe("<PrivacyChoices /> (GOL-4080)", () => {
  it("renders a footer link that opens the panel", () => {
    render(<PrivacyChoices />);
    fireEvent.click(screen.getByRole("button", { name: "Privacy choices" }));
    expect(screen.getByRole("switch", { name: "Measurement and advertising cookies" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Read the privacy notice" }).getAttribute("href")).toBe("/privacy");
  });

  it("defaults to On (opt-out model) and states it in words", () => {
    render(<PrivacyChoices />);
    fireEvent.click(screen.getByRole("button", { name: "Privacy choices" }));
    const sw = screen.getByRole("switch");
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(sw.textContent).toContain("On");
  });

  it("switching off is remembered on the device and announced to the analytics layer", () => {
    const heard = vi.fn();
    window.addEventListener("grove:privacy-choices", heard);
    render(<PrivacyChoices />);
    fireEvent.click(screen.getByRole("button", { name: "Privacy choices" }));
    fireEvent.click(screen.getByRole("switch"));
    expect(window.localStorage.getItem("grove-privacy-choices")).toBe("off");
    expect((heard.mock.calls[0][0] as CustomEvent).detail).toEqual({ marketing: false });
    expect(screen.getByRole("switch").textContent).toContain("Off");
    expect(document.body.textContent).toContain("Saved on this device. Google and Meta tags won't load here.");
    window.removeEventListener("grove:privacy-choices", heard);
  });

  it("reopens showing the stored choice", () => {
    window.localStorage.setItem("grove-privacy-choices", "off");
    render(<PrivacyChoices />);
    fireEvent.click(screen.getByRole("button", { name: "Privacy choices" }));
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  it("locks the switch Off, with the reason, when the browser sends GPC", () => {
    setNav("globalPrivacyControl", true);
    render(<PrivacyChoices />);
    fireEvent.click(screen.getByRole("button", { name: "Privacy choices" }));
    const sw = screen.getByRole("switch") as HTMLButtonElement;
    expect(sw.disabled).toBe(true);
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(document.body.textContent).toContain("Global Privacy Control");
  });
});
