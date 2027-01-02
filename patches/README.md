# `patches/` — pnpm dependency patches

## `next.patch` — React #418 hydration-replay fix (GOL-4429)

**What it does.** Carries upstream React PR [facebook/react#35494](https://github.com/facebook/react/pull/35494)
("[Fiber] Correctly handle replaying when hydrating") into the React copy that `next`
bundles at `dist/compiled/react-dom/cjs/react-dom-client.production.js`.

It adds one reconciler function, `popHydrationStateOnInterruptedWork`, and calls it from
`replaySuspendedUnitOfWork`'s `HostComponent` (`case 5`) branch so the hydration cursor is
restored before a suspended host component is replayed. Without it, when a streamed document
arrives in pieces and hydration resumes mid-flight, the cursor is left offset and React throws
a false `Minified React error #418` (`args[]=HTML`), forcing a full client re-render. See
GOL-4407 for the diagnosis and GOL-4428 for the decision to patch rather than wait for Next 16.

**Why a name-key (`"next"`, not `"next@15.5.29"`).** `next` 15.5.29 and 15.5.31 bundle the
identical React canary (`19.2.0-canary-0bdb9206-20250818`), so the patch context matches and
applies cleanly across the whole 15.5.x CVE-bump line. The key is pinned by the root
`pnpm.overrides.next` version.

## Re-cut / drop runbook

When a `next` minor/major bump changes the bundled React, `pnpm install` will **loud-fail**
applying this patch (hunks no longer match). That failure is the signal — do one of:

1. **Next >= 16:** the fix is already upstream — **delete** `patches/next.patch` and the
   `pnpm.patchedDependencies.next` entry. No patch needed.
2. **Still a pre-fix React canary:** re-cut against the new version:
   - `pnpm patch next@<new-version>`
   - In the edit dir, open `dist/compiled/react-dom/cjs/react-dom-client.production.js` and
     re-apply the two hunks from this patch (add `popHydrationStateOnInterruptedWork` after
     `resetHydrationState`; add the `popHydrationStateOnInterruptedWork(next)` call after
     `resetHooksOnUnwind(next)` in the `case 5:` arm of `replaySuspendedUnitOfWork`).
   - `pnpm patch-commit <edit-dir>`, then re-name-key to `"next"`.
   - Verify: `SLUG=<slug> DELAY=150 node /paperclip/work/gol4407/split.mjs` shows no
     `Minified React error #418` across ~10 loads, and the nursery product-walk canary
     (`apps/nursery/e2e/watchdog.ts`) no longer fails on `#418 ... args[]=HTML`.
