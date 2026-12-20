import { describe, expect, it } from "vitest";
import type { ShippingRateFeed } from "@grove/odoo-client";
import {
  CONSULT_PALETTE,
  SNAPSHOT_COMPLIANCE,
  SNAPSHOT_SUBSTITUTES,
  consultMixOutlook,
  evaluateCompliance,
  excludedTaxaForState,
  isTaxonBlocked,
  parseTaxon,
  resolveCompliance,
  resolveSubstitutes,
  ruleFor,
  substituteFor,
  type SubstituteMap,
} from "./plant-compliance";
import { SNAPSHOT_ZONE_MAP } from "./shipping-estimate";

/**
 * Mirror tests for the per-product plant-health carve-out gate (GOL-2973).
 *
 * Backend source of truth: grove-odoo-modules
 * `grove_headless/models/plant_compliance.py`. These assertions are written as
 * the *behaviours* that module guarantees, so a divergence shows up here rather
 * than as a shopper who was promised delivery and refused at checkout.
 */

const map = SNAPSHOT_COMPLIANCE;

describe("parseTaxon — mirror of plant_compliance.parse_taxon", () => {
  it("splits genus + species, lowercased", () => {
    expect(parseTaxon("Castanea mollissima")).toEqual({ genus: "castanea", species: "mollissima" });
  });

  it("ignores a cultivar epithet", () => {
    expect(parseTaxon("Morus alba 'Maple Leaf'")).toEqual({ genus: "morus", species: "alba" });
  });

  it("treats a bare genus as species-less", () => {
    expect(parseTaxon("Cornus")).toEqual({ genus: "cornus", species: null });
  });

  it("drops a non-alphabetic species token like Python's isalpha()", () => {
    // "spp." is NOT alphabetic, so prod template 22's "Castanea spp." resolves
    // to the bare genus — which is what makes the FL chestnut block fire.
    expect(parseTaxon("Castanea spp.")).toEqual({ genus: "castanea", species: null });
  });

  it("returns null for empty, whitespace, and an unparseable first token", () => {
    expect(parseTaxon("")).toBeNull();
    expect(parseTaxon(null)).toBeNull();
    expect(parseTaxon("   ")).toBeNull();
    // The legacy "Bundle: …" naming is deliberately unparseable — fail-safe.
    expect(parseTaxon("Bundle: Food Forest (50)")).toBeNull();
  });
});

describe("carve-out lookup", () => {
  it("prefers the genus+species key over the bare genus", () => {
    expect(ruleFor({ genus: "morus", species: "alba" }, map)?.key).toBe("morus alba");
    // Morus rubra (red mulberry) matches nothing — the restriction is species-level.
    expect(ruleFor({ genus: "morus", species: "rubra" }, map)).toBeNull();
    expect(ruleFor({ genus: "morus", species: null }, map)).toBeNull();
  });

  it("blocks chestnut into FL/OR/WA and nowhere else", () => {
    const castanea = { genus: "castanea", species: null };
    for (const state of ["FL", "OR", "WA"]) {
      expect(isTaxonBlocked(castanea, state, map), `castanea → ${state}`).toBe(true);
    }
    for (const state of ["WV", "VA", "GA", "OH"]) {
      expect(isTaxonBlocked(castanea, state, map), `castanea → ${state}`).toBe(false);
    }
  });

  it("leaves an unrestricted taxon alone everywhere", () => {
    expect(isTaxonBlocked({ genus: "malus", species: "domestica" }, "FL", map)).toBe(false);
  });

  it("regulated_states is exactly the union of every rule's states", () => {
    const union = [
      ...new Set(Object.values(map.carveOuts).flatMap((r) => r.states)),
    ].sort();
    expect(map.regulatedStates.slice().sort()).toEqual(union);
  });
});

describe("evaluateCompliance", () => {
  const base = { compliance: map, substitutes: SNAPSHOT_SUBSTITUTES };

  it("is clear before a state is picked", () => {
    expect(evaluateCompliance({ ...base, state: "", botanicalName: "Castanea spp." }).kind).toBe(
      "clear",
    );
  });

  it("restricts a declared chestnut into Florida and offers NO swap (held, GOL-2952)", () => {
    // Chestnut -> hickory is designed but not board-approved (Josh 2026-12-18),
    // so the PDP must not advertise it.
    const v = evaluateCompliance({ ...base, state: "FL", botanicalName: "Castanea spp." });
    expect(v).toMatchObject({
      kind: "restricted",
      taxonKey: "castanea",
      taxonLabel: "chestnut",
      substitute: null,
    });
  });

  it("offers the approved species-keyed swap: white mulberry into Indiana", () => {
    const v = evaluateCompliance({ ...base, state: "IN", botanicalName: "Morus alba" });
    expect(v).toMatchObject({
      kind: "restricted",
      taxonKey: "morus alba",
      substitute: { label: "Red Mulberry", botanical: "Morus rubra" },
    });
  });

  it("clears the same chestnut into a green state with no carve-out", () => {
    expect(evaluateCompliance({ ...base, state: "WV", botanicalName: "Castanea spp." }).kind).toBe(
      "clear",
    );
  });

  it("fail-safes an undeclared botanical into a REGULATED state only", () => {
    // Consult-built mix (templates 134/135): no declared botanical by design.
    expect(evaluateCompliance({ ...base, state: "FL", botanicalName: "" }).kind).toBe("unconfirmed");
    expect(evaluateCompliance({ ...base, state: "OH", botanicalName: null }).kind).toBe(
      "unconfirmed",
    );
    // Unregulated green states are untouched — the gate only ever tightens.
    expect(evaluateCompliance({ ...base, state: "WV", botanicalName: "" }).kind).toBe("clear");
    expect(evaluateCompliance({ ...base, state: "GA", botanicalName: null }).kind).toBe("clear");
  });

  it("the four green states a consult-built mix fail-safes into are FL/IN/OH/WI", () => {
    // The GOL-2971 blast radius: every green destination that carries a rule.
    const green = SNAPSHOT_ZONE_MAP.greenStates;
    const failsafed = green.filter(
      (s) => evaluateCompliance({ ...base, state: s, botanicalName: "" }).kind === "unconfirmed",
    );
    expect(failsafed.sort()).toEqual(["FL", "IN", "OH", "WI"]);
  });

  it("stays silent for a compliance-exempt product, exactly like checkout", () => {
    expect(
      evaluateCompliance({
        ...base,
        state: "FL",
        botanicalName: "Castanea spp.",
        complianceExempt: true,
      }).kind,
    ).toBe("clear");
    expect(
      evaluateCompliance({ ...base, state: "FL", botanicalName: "", complianceExempt: true }).kind,
    ).toBe("clear");
  });

  it("stays silent for a substitution bundle, exactly like checkout (GOL-3015)", () => {
    // Template 132 is deliberately Castanea-led: a bundle declares the CEILING
    // of its palette (GOL-2961/GOL-2972), so the taxon gate WOULD block it into
    // Florida. Checkout doesn't: the phantom Kit BoM explodes the bundle and
    // swaps the chestnut out per destination (GOL-2237), so the line ships. The
    // PDP must not say "Not cleared for Florida" about an order we will fulfil.
    const blocked = evaluateCompliance({ ...base, state: "FL", botanicalName: "Castanea spp." });
    expect(blocked.kind).toBe("restricted");
    expect(
      evaluateCompliance({
        ...base,
        state: "FL",
        botanicalName: "Castanea spp.",
        shipsAllGreenStates: true,
      }).kind,
    ).toBe("clear");
    // Also lifts the undeclared-botanical fail-safe into a regulated state: a
    // substituted bundle is resolved per destination, so there is nothing left
    // to fail safe about.
    expect(
      evaluateCompliance({ ...base, state: "FL", botanicalName: "", shipsAllGreenStates: true })
        .kind,
    ).toBe("clear");
  });

  it("the substitution flag clears every regulated state, and only green ones (GOL-3015)", () => {
    // Green ∩ regulated is FL/IN/OH/WI (GOL-2971). All four go quiet for a
    // substituted bundle. The flag does NOT widen the green list — that gate
    // runs before this module is ever consulted (`shipsTo` in the estimator),
    // which is why there is no non-green case to assert here.
    for (const state of ["FL", "IN", "OH", "WI"]) {
      expect(
        evaluateCompliance({
          ...base,
          state,
          botanicalName: "Morus alba",
          shipsAllGreenStates: true,
        }).kind,
      ).toBe("clear");
    }
    // Sanity: without the flag, Morus alba is blocked out of IN/OH/WI.
    expect(
      evaluateCompliance({ ...base, state: "IN", botanicalName: "Morus alba" }).kind,
    ).toBe("restricted");
  });

  it("absent / false substitution flag changes nothing (no GOL-2973 regression)", () => {
    // The field is absent on a grove_headless build predating 19.0.1.63.0 and
    // false catalog-wide while prod holds zero mrp.bom (GOL-2949), so "inert
    // until the BoMs are seeded" has to be a pinned behaviour, not a hope.
    for (const extra of [{}, { shipsAllGreenStates: false }, { shipsAllGreenStates: undefined }]) {
      expect(
        evaluateCompliance({ ...base, state: "FL", botanicalName: "Castanea spp.", ...extra }).kind,
      ).toBe("restricted");
      expect(
        evaluateCompliance({ ...base, state: "FL", botanicalName: null, ...extra }).kind,
      ).toBe("unconfirmed");
    }
  });

  it("falls back to the botanical name when a taxon has no plain-language label", () => {
    const v = evaluateCompliance({
      ...base,
      state: "FL",
      botanicalName: "Castanea dentata",
      compliance: {
        carveOuts: { "castanea dentata": { kind: "block", states: ["FL"] } },
        regulatedStates: ["FL"],
      },
    });
    expect(v).toMatchObject({ kind: "restricted", taxonLabel: "Castanea dentata" });
  });

  it("honours an allow-only rule as 'blocked everywhere else'", () => {
    const only = {
      carveOuts: { quercus: { kind: "allow" as const, states: ["WV"] } },
      regulatedStates: ["WV"],
    };
    expect(evaluateCompliance({ ...base, state: "WV", botanicalName: "Quercus alba", compliance: only }).kind).toBe("clear");
    expect(evaluateCompliance({ ...base, state: "GA", botanicalName: "Quercus alba", compliance: only }).kind).toBe("restricted");
  });
});

describe("feed resolution", () => {
  const feed = {
    schema: 2,
    compliance: {
      schema: 1,
      carve_outs: { quercus: { kind: "block" as const, states: ["ME"] } },
      regulated_states: ["ME"],
    },
    bundle_substitution: {
      schema: 1,
      substitutes: { quercus: { botanical: "Acer rubrum", label: "Red Maple", native: true } },
    },
  } as unknown as ShippingRateFeed;

  it("prefers the live feed over the baked snapshot", () => {
    expect(resolveCompliance(feed).regulatedStates).toEqual(["ME"]);
    expect(resolveSubstitutes(feed).quercus).toMatchObject({ label: "Red Maple" });
    // The feed is authoritative, so a snapshot-only taxon must NOT leak through.
    expect(resolveCompliance(feed).carveOuts.castanea).toBeUndefined();
  });

  it("falls back to the snapshot on a missing, null, or empty compliance block", () => {
    expect(resolveCompliance(null)).toBe(SNAPSHOT_COMPLIANCE);
    expect(resolveCompliance(undefined)).toBe(SNAPSHOT_COMPLIANCE);
    expect(resolveCompliance({ schema: 2 } as ShippingRateFeed)).toBe(SNAPSHOT_COMPLIANCE);
    expect(
      resolveCompliance({
        schema: 2,
        compliance: { schema: 1, carve_outs: {}, regulated_states: [] },
      } as unknown as ShippingRateFeed),
    ).toBe(SNAPSHOT_COMPLIANCE);
    expect(resolveSubstitutes(null)).toBe(SNAPSHOT_SUBSTITUTES);
  });
});

describe("consult-built deferral (GOL-3019 / GOL-3028)", () => {
  it("keys on the flag, not on the empty botanical", () => {
    // Same empty botanical, same regulated state, two different truths: a
    // consult-built mix is constrained (deposit accepted, list settled later);
    // an undeclared ordinary product is still refused outright.
    expect(
      evaluateCompliance({
        botanicalName: "",
        consultBuilt: true,
        state: "FL",
        compliance: SNAPSHOT_COMPLIANCE,
      }),
    ).toEqual({ kind: "consult-constrained", excludedTaxa: ["castanea", "cornus"] });
    expect(
      evaluateCompliance({
        botanicalName: "",
        state: "FL",
        compliance: SNAPSHOT_COMPLIANCE,
      }),
    ).toEqual({ kind: "unconfirmed" });
  });

  it("an unregulated destination constrains nothing, so the mix is clear", () => {
    expect(
      evaluateCompliance({
        botanicalName: "",
        consultBuilt: true,
        state: "WV",
        compliance: SNAPSHOT_COMPLIANCE,
      }),
    ).toEqual({ kind: "clear" });
  });

  it("a declared botanical wins, exactly like the backend branch order", () => {
    // grove_headless takes its deferral branch only on `not botanical.strip()`.
    expect(
      evaluateCompliance({
        botanicalName: "Castanea dentata",
        consultBuilt: true,
        state: "FL",
        compliance: SNAPSHOT_COMPLIANCE,
      }).kind,
    ).toBe("restricted");
  });

  it("the exemption still wins over everything", () => {
    expect(
      evaluateCompliance({
        botanicalName: "",
        consultBuilt: true,
        complianceExempt: true,
        state: "FL",
        compliance: SNAPSHOT_COMPLIANCE,
      }).kind,
    ).toBe("clear");
  });
});

describe("excludedTaxaForState — mirror of plant_compliance.excluded_taxa_for_state", () => {
  it("matches the backend's four reachable answers", () => {
    expect(excludedTaxaForState("FL", SNAPSHOT_COMPLIANCE)).toEqual(["castanea", "cornus"]);
    for (const state of ["IN", "OH", "WI"]) {
      expect(excludedTaxaForState(state, SNAPSHOT_COMPLIANCE)).toEqual(["morus alba"]);
    }
  });

  it("is empty for an unregulated state and for no state at all", () => {
    expect(excludedTaxaForState("WV", SNAPSHOT_COMPLIANCE)).toEqual([]);
    expect(excludedTaxaForState("", SNAPSHOT_COMPLIANCE)).toEqual([]);
  });

  it("honours an allow-list rule by inverting it, like the Python does", () => {
    const allowOnly = {
      carveOuts: { quercus: { kind: "allow" as const, states: ["WV"] } },
      regulatedStates: ["WV"],
    };
    expect(excludedTaxaForState("WV", allowOnly)).toEqual([]);
    expect(excludedTaxaForState("FL", allowOnly)).toEqual(["quercus"]);
  });
});

describe("consultMixOutlook — the numbers the customer is shown", () => {
  it("pins the three live answers for the published palette", () => {
    // These are the only numbers the notice ever quotes today, and they are a
    // delivery promise. A catalog change that moves them must fail here rather
    // than ship a wrong count (GOL-3028; refreshed 2026-10-08 from the prod
    // Odoo catalog, 17 single-species SKUs + 6 bundles/kits).
    expect(CONSULT_PALETTE).toHaveLength(17);

    const fl = consultMixOutlook("FL", SNAPSHOT_COMPLIANCE);
    expect(fl.clearedCount).toBe(14);
    expect(fl.paletteCount).toBe(17);
    expect(fl.excluded.map((s) => s.label)).toEqual([
      "American Chestnut",
      "Chinese Chestnut",
      "Flowering Dogwood",
    ]);
    expect(fl.excludedTaxonLabels).toEqual(["chestnut", "dogwood"]);

    for (const state of ["IN", "OH", "WI"]) {
      const out = consultMixOutlook(state, SNAPSHOT_COMPLIANCE);
      expect(out.clearedCount).toBe(16);
      expect(out.excluded.map((s) => s.label)).toEqual(["Mulberry"]);
      expect(out.excludedTaxonLabels).toEqual(["white mulberry"]);
    }

    // Every other green destination restricts nothing we grow.
    const wv = consultMixOutlook("WV", SNAPSHOT_COMPLIANCE);
    expect(wv.clearedCount).toBe(17);
    expect(wv.excluded).toEqual([]);
  });

  it("every palette botanical parses — an unparseable one would silently clear", () => {
    for (const species of CONSULT_PALETTE) {
      expect(parseTaxon(species.botanical), species.label).not.toBeNull();
    }
  });

  it("re-counts off the LIVE feed, so a rule change moves the number", () => {
    // The palette membership is a snapshot; the verdict per species is not. A
    // feed that newly restricts apples must drop the cleared count by one.
    const feedMap = {
      carveOuts: { malus: { kind: "block" as const, states: ["FL"] } },
      regulatedStates: ["FL"],
    };
    const out = consultMixOutlook("FL", feedMap);
    expect(out.clearedCount).toBe(16);
    expect(out.excluded.map((s) => s.label)).toEqual(["Apple"]);
  });

  it("names no species before a state is picked", () => {
    expect(consultMixOutlook("", SNAPSHOT_COMPLIANCE).excluded).toEqual([]);
  });
});

describe("substituteFor — mirror of _rule_for + _clearing_candidate (GOL-4330 / GOL-2975)", () => {
  it("reads the multi-candidate list form and ships the first that clears", () => {
    const dogwood = parseTaxon("Cornus florida")!;
    expect(substituteFor(dogwood, "FL", map, SNAPSHOT_SUBSTITUTES)?.label).toBe("Serviceberry");
    // A carve-out on the first candidate skips it, never swaps blocked for blocked.
    const amelBlocked = {
      ...map,
      carveOuts: { ...map.carveOuts, amelanchier: { kind: "block" as const, states: ["FL"] } },
    };
    expect(substituteFor(dogwood, "FL", amelBlocked, SNAPSHOT_SUBSTITUTES)?.label).toBe("Buttonbush");
  });

  it("species key wins: Morus alba swaps, Morus rubra has no rule", () => {
    expect(substituteFor(parseTaxon("Morus alba")!, "OH", map, SNAPSHOT_SUBSTITUTES)?.label).toBe(
      "Red Mulberry",
    );
    expect(substituteFor(parseTaxon("Morus rubra")!, "OH", map, SNAPSHOT_SUBSTITUTES)).toBeNull();
  });

  it("a present-but-empty feed map means no approved swaps, not the snapshot", () => {
    const feed = {
      schema: 2,
      bundle_substitution: { schema: 1, substitutes: {} },
    } as unknown as ShippingRateFeed;
    expect(resolveSubstitutes(feed)).toEqual({});
  });
});

describe("declared bundle components — mirror of swaps_for_state (GOL-2952 / GOL-4349)", () => {
  const subs: SubstituteMap = SNAPSHOT_SUBSTITUTES;
  const base = { compliance: map, substitutes: subs };
  // Synthetic bundle in the shape of tmpl 132 (2 chestnut, 2 pawpaw, 1 redbud)
  // plus a dogwood, so one destination exercises both outcomes.
  const chestnutMix = [
    { name: "American Chestnut", botanicalName: "Castanea dentata" },
    { name: "PawPaw", botanicalName: "Asimina triloba" },
    { name: "Redbud", botanicalName: "Cercis canadensis" },
  ];
  const dogwoodMix = [
    { name: "Flowering Dogwood", botanicalName: "Cornus florida" },
    { name: "PawPaw", botanicalName: "Asimina triloba" },
  ];

  it("refuses a bundle whose restricted component has no approved swap, naming it", () => {
    const v = evaluateCompliance({ ...base, state: "FL", bundleComponents: chestnutMix });
    expect(v).toMatchObject({
      kind: "bundle-refused",
      blocked: [{ componentName: "American Chestnut", taxonKey: "castanea", taxonLabel: "chestnut" }],
    });
  });

  it("clears with the approved swap listed, so a rate is still quoted", () => {
    const v = evaluateCompliance({ ...base, state: "FL", bundleComponents: dogwoodMix });
    expect(v.kind).toBe("clear");
    expect(v.kind === "clear" && v.swaps).toEqual([
      expect.objectContaining({
        componentName: "Flowering Dogwood",
        taxonLabel: "dogwood",
        substitute: expect.objectContaining({ label: "Serviceberry" }),
      }),
    ]);
  });

  it("an unrestricted destination is a plain clear", () => {
    expect(evaluateCompliance({ ...base, state: "WV", bundleComponents: chestnutMix })).toEqual({
      kind: "clear",
    });
  });

  it("judges the components, not the bundle's display botanical", () => {
    // A Castanea-led display botanical with chestnut-free components ships.
    const v = evaluateCompliance({
      ...base,
      state: "FL",
      botanicalName: "Castanea spp.",
      bundleComponents: [{ name: "PawPaw", botanicalName: "Asimina triloba" }],
    });
    expect(v).toEqual({ kind: "clear" });
  });

  it("an unparseable component passes through, like the engine", () => {
    const v = evaluateCompliance({
      ...base,
      state: "FL",
      bundleComponents: [{ name: "Mystery", botanicalName: "" }],
    });
    expect(v.kind).toBe("clear");
  });

  it("gate order: the exemption wins, then components, then the kit-BoM flag", () => {
    expect(
      evaluateCompliance({ ...base, state: "FL", bundleComponents: chestnutMix, complianceExempt: true })
        .kind,
    ).toBe("clear");
    expect(
      evaluateCompliance({ ...base, state: "FL", bundleComponents: chestnutMix, shipsAllGreenStates: true })
        .kind,
    ).toBe("bundle-refused");
  });

  it("renders what the feed says: an approved chestnut swap would clear it", () => {
    const approved: SubstituteMap = {
      castanea: { botanical: "Carya ovata", label: "Shagbark Hickory", native: true },
    };
    const v = evaluateCompliance({ compliance: map, substitutes: approved, state: "FL", bundleComponents: chestnutMix });
    expect(v.kind).toBe("clear");
  });
});
