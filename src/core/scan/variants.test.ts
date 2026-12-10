import { describe, expect, it } from "vitest";
import { foilByRarity, variantsOf } from "./variants";
import { testCatalog, fakeCard } from "./testCatalog";

describe("versiones de una carta", () => {
  it("incluye_la_promo_del_mismo_numero", () => {
    const cat = testCatalog();
    expect(variantsOf(cat, cat.byKey.get("OGN-001")!).map((c) => c.key)).toEqual(["OGN-001", "OGN-P001"]);
  });
  it("incluye_la_overnumbered_con_el_mismo_nombre", () => {
    const cat = testCatalog([fakeCard("OGN-040", "Kai'Sa, Daughter of the Void")]);
    expect(variantsOf(cat, cat.byKey.get("OGN-040")!).map((c) => c.key)).toEqual(["OGN-040", "OGN-299", "OGN-299*"]);
  });
  it("sola_si_no_hay_otras", () => {
    const cat = testCatalog();
    expect(variantsOf(cat, cat.byKey.get("OGN-150")!).map((c) => c.key)).toEqual(["OGN-150"]);
  });
});

describe("foil según la rareza", () => {
  const withRarity = (rarity: string | null) => ({ ...fakeCard("OGN-001", "X"), rarity });
  it("comunes_e_infrecuentes_no", () => {
    expect(foilByRarity(withRarity("common"))).toBe(false);
    expect(foilByRarity(withRarity("uncommon"))).toBe(false);
  });
  it("de_rara_para_arriba_si", () => {
    for (const r of ["rare", "epic", "showcase", "promo", null]) expect(foilByRarity(withRarity(r))).toBe(true);
  });
});
