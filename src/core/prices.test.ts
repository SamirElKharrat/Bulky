// @ts-expect-error la app no lleva los tipos de Node; solo se usa en las pruebas
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalog, type Catalog } from "./catalog";
import { matchPrices, newestRaw, pricesStale, sortByPrice } from "./prices";

const json = (u: string) => JSON.parse(readFileSync(`public${u}`, "utf8"));

describe("precios con los datos de verdad", () => {
  let cat: Catalog;
  beforeEach(async () => {
    vi.stubGlobal("fetch", async (u: string) => ({ ok: true, json: async () => json(u) }));
    cat = await loadCatalog();
    vi.unstubAllGlobals();
  });
  it("las_runas_b_no_le_quitan_el_precio_a_las_a", () => {
    const { map } = matchPrices(cat, { products: json("/data/cm-products.json").products, guides: json("/data/cm-prices.json").priceGuides, createdAt: "" });
    expect(map.has("OGN-007")).toBe(true);
    expect(map.has("OGN-007A")).toBe(true);
    expect(map.has("RAD-168*")).toBe(true); // con la firmada ya cuadran las versiones
    expect(map.has("SGN-003")).toBe(true);
    expect(map.get("W26-001")?.idProduct).toBe(922967);
    expect(map.get("SFD-P195A")?.idProduct).toBe(873230); // en otra expansión de Cardmarket: va por su número de producto
    expect(map.get("OGN-P263A")?.idProduct).toBe(862802);
  });
});

describe("precios al día", () => {
  const at = (s: string) => Date.parse(s);
  const now = at("2026-12-12T18:00:00+01:00");
  it("los_de_hoy_valen", () => expect(pricesStale("2026-12-12T03:00:00+0100", 0, now)).toBe(false));
  it("los_de_ayer_se_actualizan", () => expect(pricesStale("2026-12-11T09:09:13+0100", 0, now)).toBe(true));
  it("sin_fecha_se_actualizan", () => expect(pricesStale(null, 0, now)).toBe(true));
  it("si_se_ha_mirado_hace_menos_de_una_hora_no_se_repite", () => {
    expect(pricesStale("2026-12-11T09:09:13+0100", now - 30 * 60000, now)).toBe(false);
    expect(pricesStale("2026-12-11T09:09:13+0100", now - 61 * 60000, now)).toBe(true);
  });
  it("entre_lo_descargado_y_lo_que_trae_la_app_gana_lo_mas_nuevo", () => {
    const a = { products: [], guides: [], createdAt: "2026-11-26T09:09:13+0100" };
    const b = { products: [], guides: [], createdAt: "2026-12-10T09:09:13+0100" };
    expect(newestRaw(a, b)).toBe(b);
    expect(newestRaw(b, a)).toBe(b);
    expect(newestRaw(undefined, a)).toBe(a);
  });
});

describe("ordenar por precio", () => {
  const price: Record<string, number | null> = { a: 2, b: null, c: 10, d: 2, e: 0.02 };
  const of = (k: string) => price[k];
  const list = ["a", "b", "c", "d", "e"];
  it("mas_caras_primero_y_sin_precio_al_final", () => expect(sortByPrice(list, of, "desc")).toEqual(["c", "a", "d", "e", "b"]));
  it("mas_baratas_primero_y_sin_precio_al_final", () => expect(sortByPrice(list, of, "asc")).toEqual(["e", "a", "d", "c", "b"]));
  it("no_toca_la_lista_original", () => { sortByPrice(list, of, "asc"); expect(list).toEqual(["a", "b", "c", "d", "e"]); });
});
