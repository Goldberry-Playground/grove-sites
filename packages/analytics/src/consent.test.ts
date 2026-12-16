import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { PRIVACY_CHOICE_EVENT, PRIVACY_CHOICE_KEY } from "./consent";

// The Privacy choices panel lives in @grove/ui-kit and must not import this
// package. They share two strings; pin them so neither side drifts alone.
describe("privacy-choices contract with @grove/ui-kit", () => {
  it("uses the same storage key and event name as PrivacyChoices", () => {
    const panel = readFileSync(
      resolve(__dirname, "../../grove-ui/src/PrivacyChoices/index.tsx"),
      "utf8",
    );
    expect(panel).toContain(`"${PRIVACY_CHOICE_KEY}"`);
    expect(panel).toContain(`"${PRIVACY_CHOICE_EVENT}"`);
  });
});
