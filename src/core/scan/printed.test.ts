import { describe, expect, it } from "vitest";
import { findPrinted, resolvePrinted, knownSets } from "./printed";
import { testCatalog } from "./testCatalog";

const cat = testCatalog();
const sets = knownSets(cat);
const keys = (lines: string[]) => findPrinted(lines, sets).map((p) => p.key);

describe("leer el código impreso", () => {
  it("lee_normal", () => {
    expect(findPrinted(["OGN • 001/298"], sets)).toContainEqual({ key: "OGN-001", total: 298, exact: true });
  });
  it("lee_alt_y_firmada", () => {
    expect(keys(["OGN • 007a/298"])).toContain("OGN-007A");
    expect(keys(["OGN • 299*/298"])).toContain("OGN-299*");
  });
  it("lee_promo_runa_showcase", () => {
    expect(keys(["OGN • P247MP"])).toContain("OGN-P247MP");
    expect(keys(["VEN • R01"])).toContain("VEN-R01");
    expect(keys(["RAD • R01a"])).toContain("RAD-R01A");
    expect(keys(["VEN • SP1/006"])).toContain("VEN-SP1");
  });
  it("corrige_confusiones", () => {
    expect(findPrinted(["0GN • 0O1/298"], sets)).toContainEqual({ key: "OGN-001", total: 298, exact: false });
    expect(keys(["OGN • 0l7/298"])).toContain("OGN-017");
  });
  it("linea_partida", () => {
    expect(keys(["OGN •", "001/298"])).toContain("OGN-001");
  });
  it("lee_el_idioma_impreso", () => {
    expect(findPrinted(["VEN • 037/166 • EN"], sets)[0]).toMatchObject({ key: "VEN-037", lang: "EN" });
    expect(findPrinted(["OGN • 001/298 • FR"], sets)[0]).toMatchObject({ key: "OGN-001", lang: "FR" });
    expect(findPrinted(["OGN • 001/298 • ZH"], sets)[0]).toMatchObject({ lang: "CN" });
    expect(findPrinted(["OGN • 001/298"], sets)[0].lang).toBeUndefined();
  });
  it("lee_la_marca_de_promo", () => {
    expect(findPrinted(["OGN • 001 • P • EN"], sets)[0]).toMatchObject({ key: "OGN-001", promo: true, lang: "EN" });
    expect(findPrinted(["OGN • 001/298 • EN"], sets)[0].promo).toBeUndefined();
  });
  it("ignora_basura", () => {
    expect(findPrinted(["Deal 3 damage to a unit", "2025 Riot Games"], sets)).toEqual([]);
  });
});

describe("buscar en el catálogo", () => {
  it("resuelve_con_hermanas", () => {
    const r = resolvePrinted(cat, { key: "OGN-007", total: 298, exact: true });
    expect(r?.card.key).toBe("OGN-007");
    expect(r?.siblings.map((c) => c.key)).toContain("OGN-007A");
  });
  it("promo_es_hermana_de_la_normal", () => {
    expect(resolvePrinted(cat, { key: "OGN-001", total: 298, exact: true })?.siblings.map((c) => c.key)).toEqual(["OGN-P001"]);
  });
  it("total_que_no_cuadra", () => {
    expect(resolvePrinted(cat, { key: "OGN-001", total: 221, exact: true })).toBeNull();
  });
  it("overnumbered_lleva_el_total_base", () => {
    expect(resolvePrinted(cat, { key: "OGN-299", total: 298, exact: true })?.card.key).toBe("OGN-299");
  });
  it("clave_desconocida", () => {
    expect(resolvePrinted(cat, { key: "XXX-001", total: null, exact: true })).toBeNull();
  });
});
