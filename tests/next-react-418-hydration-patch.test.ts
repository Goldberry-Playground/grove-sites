import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, it, expect } from "vitest";

// Repo-wide invariant guard (GOL-4429).
//
// We carry upstream React PR facebook/react#35494 ("[Fiber] Correctly handle
// replaying when hydrating") as a pnpm patch on `next`, to kill the intermittent
// `Minified React error #418` (args[]=HTML) hydration-replay bug on nursery
// product pages (diagnosed in GOL-4407, decided in GOL-4428). If the patch is
// accidentally dropped, un-name-keyed, or mangled, the bug silently returns in
// prod. These assertions fail loudly in that case — complementing the install-time
// loud-fail when a `next` bump changes the bundled React (see patches/README.md).

const repoRoot = path.resolve(__dirname, "..");
const PATCH_PATH = "patches/next.patch";

// The two edits the patch must contain (see patches/README.md).
const NEW_FN = "function popHydrationStateOnInterruptedWork(fiber)";
const CALL_SITE = "popHydrationStateOnInterruptedWork(next);";

describe("next React #418 hydration-replay patch (GOL-4429)", () => {
  it("package.json name-keys the patch as `next` (not `next@<version>`)", () => {
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
    const patched = pkg?.pnpm?.patchedDependencies ?? {};
    // Name-keying is what lets the patch apply across the whole 15.5.x CVE line.
    expect(patched.next).toBe(PATCH_PATH);
    expect(Object.keys(patched).some((k) => k.startsWith("next@"))).toBe(false);
  });

  it("the patch file exists and carries both upstream #35494 edits", () => {
    const patchFile = path.join(repoRoot, PATCH_PATH);
    expect(existsSync(patchFile)).toBe(true);
    const patch = readFileSync(patchFile, "utf8");
    expect(patch).toContain("dist/compiled/react-dom/cjs/react-dom-client.production.js");
    // Added lines in a unified diff are prefixed with "+".
    expect(patch).toContain("+" + NEW_FN);
    expect(patch).toContain("+      " + CALL_SITE);
  });

  it("the installed next bundle actually contains the fix", () => {
    // Best-effort: resolve the react-dom client bundle next ships and confirm the
    // patch was applied on install. Skips only if next is not installed.
    const require = createRequire(import.meta.url);
    let nextPkgJson: string;
    try {
      nextPkgJson = require.resolve("next/package.json", { paths: [repoRoot] });
    } catch {
      return; // next not installed in this context; the checks above still guard the wiring.
    }
    const bundle = path.join(
      path.dirname(nextPkgJson),
      "dist/compiled/react-dom/cjs/react-dom-client.production.js",
    );
    expect(existsSync(bundle)).toBe(true);
    const src = readFileSync(bundle, "utf8");
    expect(src).toContain(NEW_FN);
    expect(src).toContain(CALL_SITE);
  });
});
