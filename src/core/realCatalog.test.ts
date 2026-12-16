// @ts-expect-error la app no lleva los tipos de Node; solo se usa en las pruebas
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { loadCatalog, type Catalog } from "./catalog";
import { keyFromCode } from "./codes";
import { newestFirst } from "./homeSets";
import { findPrinted, knownSets, resolvePrinted } from "./scan/printed";

// Con los datos de verdad (public/data): que las cartas añadidas de scripts/extra-cards.json estén y se puedan leer.
let cat: Catalog;
beforeAll(async () => {
  vi.stubGlobal("fetch", async (u: string) => ({ ok: true, json: async () => JSON.parse(readFileSync(`public${u}`, "utf8")) }));
  cat = await loadCatalog();
  vi.unstubAllGlobals();
});
const read = (line: string) => { const p = findPrinted([line], knownSets(cat))[0]; return p && resolvePrinted(cat, p)?.card.key; };

describe("portadas de Inicio", () => {
  it("salen_de_la_mas_nueva_a_la_mas_vieja", () => {
    expect(newestFirst(cat.sets).map((s) => s.id)).toEqual(["RAD", "VEN", "UNL", "SFD", "OGN", "OGS"]);
    expect(newestFirst(cat.specials).map((s) => s.id)).toEqual(["GOR", "T1A", "W26", "KDA", "T1S", "SGN", "LNY", "W25"]);
  });
  it("todas_tienen_una_portada_que_existe", () => {
    for (const s of [...cat.sets, ...cat.specials]) expect(readFileSync(`public${s.art}`).length, s.id).toBeGreaterThan(1000);
  });
});

describe("ediciones especiales", () => {
  const inSet = (s: string) => cat.bySet.get(s)?.map((c) => c.key) ?? [];
  it("worlds_2025_tiene_sus_cuatro_cartas_con_la_clave_de_siempre", () => {
    expect(inSet("W25").sort()).toEqual(["OGN-P263A", "OGN-P276A", "OGN-P278A", "OGN-P293A"]);
  });
  it("estan_irelia_china_akali_ramen_y_worlds_2026_con_foto", () => {
    expect(inSet("LNY")).toEqual(["SFD-P195A"]);
    expect(inSet("W26")).toHaveLength(4);
    expect(cat.byKey.get("VEN-P139A")?.key).toBe("GOR-001");
    for (const k of ["SFD-P195A", "GOR-001", "W26-001", "W26-004", "OGN-P263A"]) expect(cat.byKey.get(k)?.image, k).toMatch(/^\/assets\/specials\//);
    expect(cat.cards.filter((c) => c.key === "GOR-001" || c.key === "VEN-P139A")).toHaveLength(1);
  });
  it("se_leen_con_el_escaner_por_su_codigo_impreso", () => {
    expect(read("OGN • P263A/298")).toBe("OGN-P263A");
    expect(read("SFD • P195A/221")).toBe("SFD-P195A");
    expect(read("W26 • 001/004")).toBe("W26-001");
  });
});

describe("catálogo completo", () => {
  it("todas_las_extra_estan_con_foto_y_datos", () => {
    const extras = JSON.parse(readFileSync("scripts/extra-cards.json", "utf8")) as { key: string }[];
    for (const x of extras) {
      const c = cat.byKey.get(x.key);
      expect(c, x.key).toBeTruthy();
      expect(c!.image, x.key).toMatch(/^\/cards\//);
      expect(c!.type, x.key).not.toBe("");
    }
  });
  it("nombres_de_las_nuevas", () => {
    const n = (k: string) => cat.byKey.get(k)?.name;
    expect(n("RAD-168*")).toBe("Ekko, Boy Who Shattered Time");
    expect(n("RAD-P038C")).toBe("Ahri, Confident (Champion)");
    expect(n("OGN-P263A")).toBe("Teemo, Swift Scout");
    expect(n("RAD-T01-T03")).toBe("Bird // Buff");
    expect(n("KDA-001")).toBe("Ahri, Nine-Tailed Fox");
    expect(n("SGN-003")).toBe("Ultrasoft Poro");
  });
  it("se_escriben_con_el_teclado", () => {
    const sp = new Set(cat.specials.map((s) => s.id));
    expect(keyFromCode("ogn-7b", sp)).toBe("OGN-007B");
    expect(keyFromCode("rad-168*", sp)).toBe("RAD-168*");
  });
  it("se_leen_con_el_escaner", () => {
    expect(read("OGN • 007b/298")).toBe("OGN-007B");
    expect(read("RAD • 168*/167 • EN")).toBe("RAD-168*");
    expect(read("KDA • 001*/005")).toBe("KDA-001");
    expect(read("SGN • 003/003")).toBe("SGN-003");
  });
});
